import { computeOrderTotals, type OrderTotals, type TotalRule } from "../../../backend/src/helper/order-totals.ts"
import type { openDeviceDatabase } from "./device-db"

export type DeviceStore = Awaited<ReturnType<typeof openDeviceDatabase>>
type OrderType = "dine_in" | "take_away"
type Snapshot = NonNullable<Awaited<ReturnType<DeviceStore["snapshot"]>>>
type DeviceProduct = {
  uuid: string; name: string; variant_name?: string; is_available: boolean; price_minor: number
  track_inventory: boolean; units_per_sale: number
}
type DeviceRule = TotalRule & {
  uuid: string; name: string; version: number; is_auto_apply: boolean
  applies_to: string; scope: string; order_types: OrderType[]
}
type Settings = { currency_code: string; currency_exponent: number; receipt_header?: string; receipt_footer?: string }
export type DeviceBill = {
  id: string; number: string; occurredAt: string; settings: Settings; totals: OrderTotals
  items: { uuid: string; name: string; productUuid: string; quantity: number; unitPriceMinor: number; totalMinor: number;
    stockUnits: number; returned: number }[]
  revision: number; paid?: boolean; completedAt?: string
}

export function deviceProducts(snapshot: Snapshot) {
  return (snapshot.payload.products as DeviceProduct[]).filter(product => product.is_available)
}

export async function recordDeviceSale(db: DeviceStore, device: string, reference: string, orderType: OrderType,
  selections: { productId: string; qty: number }[], discountCap: { bps: number; max: number | null } | null) {
  if (!selections.length || selections.length > 250 ||
      selections.some(line => !Number.isInteger(line.qty) || line.qty < 1 || line.qty > 1_000_000)) {
    throw new Error("Choose a product and a valid quantity for every line.")
  }
  const queued = await db.savePrepared(reference, (sequence, snapshot) => {
    const settings = snapshot.payload.settings as Settings
    const catalog = deviceProducts(snapshot)
    const rules = (snapshot.payload.rules as DeviceRule[]).filter(rule =>
      rule.is_auto_apply && rule.applies_to === "all" && rule.scope === "order" && rule.order_types.includes(orderType))
    const products = selections.map(({ productId, qty }) => {
      const product = catalog.find(row => row.uuid === productId)
      if (!product) throw new Error("This product is unavailable in the current device snapshot.")
      return { product, qty, unit_price_minor: product.price_minor }
    })
    const totals = computeOrderTotals(products, rules, null)
    if (!Object.values(totals).every(Number.isSafeInteger)) throw new Error("Order value exceeds the supported range.")
    if (discountCap && (BigInt(totals.discount_minor) * 10000n > BigInt(totals.subtotal_minor) * BigInt(discountCap.bps) ||
      (discountCap.max !== null && totals.discount_minor > discountCap.max))) throw new Error("Discount exceeds your allowed limit.")
    const movements = new Map<string, number>()
    for (const { product, qty } of products) {
      if (!product.track_inventory) continue
      const units = (movements.get(product.uuid) ?? 0) + qty * product.units_per_sale
      if (!Number.isInteger(units) || units > 2147483647) throw new Error("Stock quantity exceeds the supported range.")
      movements.set(product.uuid, units)
    }
    const number = `D-${device.replaceAll("-", "")}-${sequence}`
    const occurredAt = new Date().toISOString()
    let weight = 0n
    let allocated = 0
    const items = products.map(({ product, qty }, index) => {
      weight += BigInt(product.price_minor) * BigInt(qty)
      const cumulative = totals.subtotal_minor ? Number(BigInt(totals.grand_minor) * weight / BigInt(totals.subtotal_minor))
        : index === products.length - 1 ? totals.grand_minor : 0
      const totalMinor = cumulative - allocated
      allocated = cumulative
      return {
        uuid: crypto.randomUUID(), productUuid: product.uuid, quantity: qty, unitPriceMinor: product.price_minor, totalMinor,
        returned: 0, stockUnits: product.track_inventory ? product.units_per_sale : 0,
        name: product.variant_name ? `${product.name} (${product.variant_name})` : product.name,
      }
    })
    const bill: DeviceBill = { id: reference, number, occurredAt, settings, totals, items, revision: 0 }
    return {
      event: { kind: "sale", occurredAt, payload: {
        orderUuid: reference, number, orderType, snapshotUuid: snapshot.uuid, currencyCode: settings.currency_code,
        currencyExponent: settings.currency_exponent, items,
        totals: { subtotal: totals.subtotal_minor, discount: totals.discount_minor, taxableBase: totals.taxable_base_minor,
          tax: totals.tax_minor, charges: totals.charge_minor, rounding: totals.rounding_minor, grand: totals.grand_minor },
        rules: rules.map(rule => ({ uuid: rule.uuid, name: rule.name, version: rule.version, kind: rule.kind, valueType: rule.value_type,
          value: rule.value, inclusive: rule.is_inclusive, taxable: rule.is_taxable ?? false, amountMinor: computeOrderTotals(products, [rule], null)[
            rule.kind === "tax" ? "tax_minor" : rule.kind === "charge" ? "charge_minor" : "discount_minor"] })),
      } },
      projections: [{ key: "sale:" + reference, value: bill }],
      stock: [...movements].map(([productId, units]) => ({ productId, delta: -units })),
    }
  })
  return queued.reference
}

export async function updateDeviceSale(db: DeviceStore, bill: DeviceBill, action:
  { kind: "settlement"; method: string } |
  { kind: "complete" } |
  { kind: "return"; itemId: string; quantity: number; reason: string; restock: boolean }) {
  const occurredAt = new Date().toISOString()
  const reference = crypto.randomUUID()
  const key = "sale:" + bill.id
  await db.savePrepared(reference, (_sequence, snapshot) => {
    const payload: Record<string, unknown> = { orderUuid: bill.id }
    const updated = { ...bill, revision: bill.revision + 1 }
    const stock = []
    if (action.kind === "settlement") {
      if (bill.paid || !["Cash", "UPI", "Card"].includes(action.method)) throw new Error("Choose a valid payment for an unpaid sale.")
      payload.method = action.method
      updated.paid = true
    } else if (action.kind === "complete") {
      if (bill.completedAt) throw new Error("This sale is already complete.")
      if (!bill.paid && bill.totals.grand_minor > 0) payload.payLater = true
      updated.completedAt = occurredAt
    } else {
      const settings = snapshot.payload.settings as { return_window_days?: number }
      if (!bill.completedAt || Date.now() - Date.parse(bill.completedAt) > (settings.return_window_days ?? 7) * 86400000) {
        throw new Error("The sale is outside the return window.")
      }
      const line = bill.items.find(item => item.uuid === action.itemId)
      if (!line || !Number.isInteger(action.quantity) || action.quantity < 1 || action.quantity > line.quantity - line.returned ||
          !action.reason.trim()) throw new Error("Enter a valid return quantity and reason.")
      payload.reason = action.reason.trim()
      payload.items = [{ lineUuid: line.uuid, quantity: action.quantity, restock: action.restock }]
      updated.items = bill.items.map(item => item.uuid === line.uuid ? { ...item, returned: item.returned + action.quantity } : item)
      if (action.restock && line.stockUnits) stock.push({ productId: line.productUuid, delta: action.quantity * line.stockUnits })
    }
    return { event: { kind: action.kind, occurredAt, payload }, projections: [{ key, value: updated }], stock }
  }, { key, revision: bill.revision })
}
