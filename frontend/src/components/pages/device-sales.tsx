import { useEffect, useState } from "react"
import { Link } from "@tanstack/react-router"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Checkbox } from "@/components/ui/checkbox"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { ShareQr } from "@/components/ui/share-qr"
import { WorkspaceCombobox, WorkspaceSelect } from "@/components/workspace-combobox"
import { deviceMenus, deviceProducts, recordDeviceSale, recordDeviceStock, updateDeviceSale, type DeviceBill, type DeviceStore } from "@/lib/device-sale"
import type { DeviceOperator } from "@/lib/offline-device"

export function DeviceSales({ store, device, account }: { store: DeviceStore; device: string; account: DeviceOperator }) {
  const [snapshot, setSnapshot] = useState<Awaited<ReturnType<DeviceStore["snapshot"]>>>()
  const [bills, setBills] = useState<DeviceBill[]>([])
  const [activeId, setActiveId] = useState("")
  const [lines, setLines] = useState([{ id: "first", product: "", qty: "1" }])
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)
  const [stockSaved, setStockSaved] = useState(false)
  const active = bills.find(bill => bill.id === activeId)
  const canReturn = account.role_code === "VENDOR_OWNER" || account.permissions.includes("tenant.order.return")
  const discountCap = account.role_code === "VENDOR_OWNER" ? null
    : { bps: account.discount_limit_bps, max: account.discount_max_minor }
  useEffect(() => {
    let active = true
    void Promise.all([store.snapshot(), store.projections<DeviceBill>("sale:")]).then(([nextSnapshot, records]) => {
      if (!active) return
      setSnapshot(nextSnapshot)
      setBills(records.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)))
    }, () => { if (active) setError("The device sales could not be loaded.") })
    return () => { active = false }
  }, [store])
  const products = snapshot ? deviceProducts(snapshot) : []
  const menus = snapshot ? deviceMenus(snapshot) : []
  const tracked = products.filter(product => product.track_inventory)
  async function run(work: () => Promise<void>) {
    setBusy(true)
    setError("")
    try {
      await work()
      setBills((await store.projections<DeviceBill>("sale:")).sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)))
      window.dispatchEvent(new Event("bizly-cash-saved"))
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "The device record could not be saved.")
    } finally { setBusy(false) }
  }
  function format(bill: DeviceBill, value: number) {
    return new Intl.NumberFormat(undefined, { style: "currency", currency: bill.settings.currency_code,
      minimumFractionDigits: bill.settings.currency_exponent, maximumFractionDigits: bill.settings.currency_exponent })
      .format(value / 10 ** bill.settings.currency_exponent)
  }
  return <Card><CardContent className="flex flex-col gap-4">
    <h2 className="text-lg font-semibold">Device sales</h2>
    {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
    <form onSubmit={event => {
      event.preventDefault()
      const form = new FormData(event.currentTarget)
      const orderType = form.get("order_type") === "take_away" ? "take_away" : "dine_in"
      const menuId = String(form.get("menu") ?? "")
      void run(async () => {
        const id = await recordDeviceSale(store, device, crypto.randomUUID(), orderType,
          lines.map(line => ({ productId: line.product, qty: Number(line.qty) })), discountCap, menuId || undefined)
        setActiveId(id)
        setLines([{ id: "first", product: "", qty: "1" }])
      })
    }}><FieldGroup className="gap-3">
      <Field><FieldLabel htmlFor="device-sale-type">Order type</FieldLabel>
        <WorkspaceSelect id="device-sale-type" placeholder="Choose an order type" name="order_type" defaultValue="dine_in"
          options={[{ value: "dine_in", label: "Dine-in" }, { value: "take_away", label: "Take-away" }]} required />
      </Field>
      {!!menus.length && <Field><FieldLabel htmlFor="device-sale-menu">Menu</FieldLabel>
        <WorkspaceCombobox id="device-sale-menu" name="menu" placeholder="Standard catalog pricing"
          options={menus.map(menu => ({ value: menu.uuid, label: menu.name }))} />
      </Field>}
      {lines.map((line, index) => <div key={line.id} className="grid items-end gap-2 sm:grid-cols-[2fr_1fr_auto]">
        <Field><FieldLabel htmlFor={"device-product-" + line.id}>Product {index + 1}</FieldLabel>
          <WorkspaceCombobox id={"device-product-" + line.id} placeholder="Search products or variants" value={line.product} required
            options={products.map(product => ({ value: product.uuid, label: product.name + (product.variant_name ? ` (${product.variant_name})` : "") }))}
            onValueChange={product => setLines(current => current.map(item => item.id === line.id ? { ...item, product } : item))} />
        </Field>
        <Field><FieldLabel htmlFor={"device-qty-" + line.id}>Quantity</FieldLabel>
          <Input id={"device-qty-" + line.id} placeholder="Qty" type="number" min={1} max={1_000_000} value={line.qty} required
            onChange={event => setLines(current => current.map(item => item.id === line.id ? { ...item, qty: event.target.value } : item))} />
        </Field>
        <Button type="button" variant="outline" disabled={lines.length === 1} onClick={() => setLines(current =>
          current.filter(item => item.id !== line.id))}>Remove</Button>
      </div>)}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => setLines(current => [...current, { id: crypto.randomUUID(), product: "", qty: "1" }])}>Add item</Button>
        <Button type="submit" disabled={busy || !snapshot || !products.length || lines.some(line => !line.product)}>Save sale on device</Button>
      </div>
    </FieldGroup></form>
    {(account.role_code === "VENDOR_OWNER" || account.permissions.includes("tenant.inventory.adjust")) && !!tracked.length &&
      <Collapsible className="border-t pt-3">
        <CollapsibleTrigger render={<Button variant="link" size="sm" />}>Record a stock change</CollapsibleTrigger>
        <CollapsibleContent>
          <form onSubmit={event => {
            event.preventDefault()
            const form = new FormData(event.currentTarget)
            const kind = form.get("kind") === "count" ? "stock_count" : "stock_movement"
            setStockSaved(false)
            void run(async () => {
              await recordDeviceStock(store, crypto.randomUUID(), String(form.get("product") ?? ""), kind,
                Number(form.get("quantity")), String(form.get("reason") ?? ""))
              setStockSaved(true)
            })
          }}><FieldGroup className="mt-3 grid gap-2 sm:grid-cols-2">
            <Field><FieldLabel htmlFor="device-stock-product">Tracked product</FieldLabel>
              <WorkspaceCombobox id="device-stock-product" placeholder="Choose a product" name="product" required
                options={tracked.map(product => ({ value: product.uuid, label: [product.name, product.variant_name].filter(Boolean).join(" · ") }))} />
            </Field>
            <Field><FieldLabel htmlFor="device-stock-kind">Adjustment type</FieldLabel>
              <WorkspaceSelect id="device-stock-kind" placeholder="Choose an adjustment type" name="kind" defaultValue="count" required
                options={[{ value: "count", label: "Physical count" }, { value: "movement", label: "Units added or removed" }]} />
            </Field>
            <Field><FieldLabel htmlFor="device-stock-quantity">Quantity</FieldLabel>
              <Input id="device-stock-quantity" placeholder="Enter stock units" name="quantity" type="number" required />
            </Field>
            <Field><FieldLabel htmlFor="device-stock-reason">Reason</FieldLabel>
              <Input id="device-stock-reason" name="reason" maxLength={200} placeholder="Delivery, damage, or stocktake" required />
            </Field>
            <Button type="submit" disabled={busy} className="justify-self-start">Save stock change</Button>
            {stockSaved && <p role="status" className="self-center text-sm text-muted-foreground">Stock change saved on this device.</p>}
          </FieldGroup></form>
        </CollapsibleContent>
      </Collapsible>}
    {!!bills.length && <Field><FieldLabel htmlFor="device-sale-history">Saved device bills</FieldLabel>
      <WorkspaceCombobox id="device-sale-history" placeholder="Choose a saved sale" value={activeId} onValueChange={setActiveId}
        options={bills.map(bill => ({ value: bill.id, label: bill.number }))} />
    </Field>}
    {active && <>
      <section aria-label="Local device bill" className="space-y-2 rounded-lg border p-3" data-device-bill>
        <style>{`@media print {
          body:has([data-device-bill]) * { visibility: hidden; }
          [data-device-bill], [data-device-bill] * { visibility: visible !important; }
          [data-device-bill] { position: absolute; top: 0; left: 0; width: 100%; border: 0; }
        }`}</style>
        <h3 className="font-semibold">Bill {active.number}</h3>
        {active.settings.receipt_header && <p>{active.settings.receipt_header}</p>}
        <p><time dateTime={active.occurredAt}>{new Date(active.occurredAt).toLocaleString()}</time></p>
        <ul>{active.items.map(item => <li key={item.uuid} className="flex justify-between gap-2">
          <span>{item.name} × {item.quantity}</span><span>{format(active, item.totalMinor)}</span>
        </li>)}</ul>
        <dl className="space-y-1 text-sm">
          {Object.entries({ Subtotal: active.totals.subtotal_minor, Discount: active.totals.discount_minor,
            Tax: active.totals.tax_minor, Charges: active.totals.charge_minor, Total: active.totals.grand_minor }).map(([label, value]) =>
            <div key={label} className="flex justify-between"><dt>{label}</dt><dd>{format(active, value)}</dd></div>)}
        </dl>
        {active.settings.receipt_footer && <p>{active.settings.receipt_footer}</p>}
        <ShareQr value={window.location.origin + "/bill/" + encodeURIComponent(active.id)} label="Bill retrieval QR code" />
      </section>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" onClick={() => window.print()}>Print local bill</Button>
        <Link className="text-sm underline" to="/bill/$code" params={{ code: active.id }}>Open synced bill</Link>
        {!active.completedAt && <Button type="button" variant="outline" disabled={busy}
          onClick={() => void run(() => updateDeviceSale(store, active, { kind: "complete" }))}>
          {active.paid || !active.totals.grand_minor ? "Complete sale" : "Complete with payment due"}
        </Button>}
      </div>
      {!active.paid && active.totals.grand_minor > 0 && <form className="flex items-end gap-2" onSubmit={event => {
        event.preventDefault()
        const method = String(new FormData(event.currentTarget).get("method"))
        void run(() => updateDeviceSale(store, active, { kind: "settlement", method }))
      }}>
        <Field><FieldLabel htmlFor="device-sale-payment">Payment method</FieldLabel>
          <WorkspaceSelect id="device-sale-payment" placeholder="Choose a payment method" name="method" required
            options={["Cash", "UPI", "Card"].map(method => ({ value: method, label: method }))} />
        </Field>
        <Button type="submit" disabled={busy}>Record payment</Button>
      </form>}
      {canReturn && active.completedAt && active.items.some(item => item.quantity > item.returned) &&
        <form className="grid gap-2 sm:grid-cols-2" onSubmit={event => {
          event.preventDefault()
          const fields = new FormData(event.currentTarget)
          void run(() => updateDeviceSale(store, active, {
            kind: "return", itemId: String(fields.get("item")), quantity: Number(fields.get("quantity")),
            reason: String(fields.get("reason") ?? ""), restock: fields.has("restock"),
          }))
        }}>
          <Field><FieldLabel htmlFor="device-return-item">Item to return</FieldLabel>
            <WorkspaceCombobox id="device-return-item" placeholder="Choose an item to return" name="item" required
              options={active.items.filter(item => item.quantity > item.returned)
                .map(item => ({ value: item.uuid, label: `${item.name} (${item.quantity - item.returned} remaining)` }))} />
          </Field>
          <Field><FieldLabel htmlFor="device-return-qty">Return quantity</FieldLabel>
            <Input id="device-return-qty" placeholder="Enter return quantity" name="quantity" type="number" min={1} step={1} required /></Field>
          <Field><FieldLabel htmlFor="device-return-reason">Return reason</FieldLabel>
            <Input id="device-return-reason" placeholder="Describe why the item was returned" name="reason" maxLength={500} required /></Field>
          <Field orientation="horizontal">
            <Checkbox id="device-return-restock" name="restock" />
            <FieldLabel htmlFor="device-return-restock">Restock returned items</FieldLabel>
          </Field>
          <Button type="submit" disabled={busy}>Save return on device</Button>
        </form>}
    </>}
  </CardContent></Card>
}
