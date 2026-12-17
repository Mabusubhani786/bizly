import { useEffect, useState } from "react"
import { Minus, Plus, Trash2 } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { WorkspaceCombobox } from "@/components/workspace-combobox"
import { WorkspaceRadioField } from "@/components/workspace-radio-field"
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { workspaceApi } from "@/lib/api"
import { productLabel, type RecordRow } from "@/config/vendor-records"

type Product = { id: number; uuid: string; name: string; variant_name?: string | null; price_minor: number; is_available: boolean }
type Location = { id: number; uuid: string; name: string; is_active: boolean; is_default: boolean }
type Business = { currency_code: string; currency_exponent: number }
type DraftLine = { id: string; product_id: string | number; qty: number }
const totalFields = {
  subtotal_minor: "Subtotal", discount_minor: "Discount", taxable_base_minor: "Taxable base",
  tax_minor: "Tax", charge_minor: "Charges", grand_minor: "Total",
} as const
type PricePreview = Record<keyof typeof totalFields, number>
const totalKeys = Object.keys(totalFields) as (keyof typeof totalFields)[]

function OrderTotalsPreview({ body, format }: { body: string; format: (minor: number) => string }) {
  const [result, setResult] = useState<{ totals?: PricePreview; error?: string }>()
  useEffect(() => {
    const abort = new AbortController()
    const timer = window.setTimeout(() => {
      void workspaceApi.previewOrder<PricePreview>(body, abort.signal).then(
        totals => { if (!abort.signal.aborted) setResult({ totals }) },
        error => { if (!abort.signal.aborted) setResult({ error: error instanceof Error ? error.message : "Totals are unavailable." }) },
      )
    }, 180)
    return () => { window.clearTimeout(timer); abort.abort() }
  }, [body])
  if (!result) return <p role="status" className="text-sm text-muted-foreground">Calculating totals…</p>
  if (!result.totals) return <p role="status" className="text-sm text-destructive">{result.error}</p>
  const totals = result.totals
  return <dl aria-label="Order totals" className="grid gap-1 border-t pt-2 text-sm tabular-nums">
    {totalKeys.map(key => <div key={key} className={key === "grand_minor" ? "flex justify-between gap-2 font-semibold" : "flex justify-between gap-2"}>
      <dt>{totalFields[key]}</dt><dd>{format(totals[key])}</dd>
    </div>)}
  </dl>
}

export function VendorOrderForm({ formId, draft, onSave }: {
  formId: string
  draft?: RecordRow
  onSave: (work: () => Promise<void>) => void
}) {
  const [sources, setSources] = useState<{ products: Product[]; locations: Location[]; business: Business } | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [orderType, setOrderType] = useState(String(draft?.order_type ?? "dine_in"))
  const [locationChoice, setLocationChoice] = useState<string>()
  const original = Array.isArray(draft?.items) ? draft.items as DraftLine[] : []
  const [lines, setLines] = useState(() => original.length ? original.map(line => ({ id: line.id, product: line.product_id, quantity: String(line.qty) }))
    : [{ id: "first", product: "", quantity: "1" }])
  useEffect(() => {
    const abort = new AbortController()
    void Promise.all([
      workspaceApi.all<Product>("/products?is_available=true", abort.signal),
      workspaceApi.all<Location>("/locations", abort.signal),
      workspaceApi.get<Business>("/business", abort.signal),
    ]).then(([products, locations, business]) => {
      if (abort.signal.aborted) return
      setSources({ products, locations: locations.filter(location => location.is_active), business })
    }, () => { if (!abort.signal.aborted) setLoadFailed(true) })
    return () => abort.abort()
  }, [attempt])
  if (loadFailed) return <Alert variant="destructive"><AlertDescription>Could not load the order form.
    <Button type="button" variant="link" onClick={() => { setLoadFailed(false); setAttempt(current => current + 1) }}>Retry</Button>
  </AlertDescription></Alert>
  if (!sources) return <div role="status" aria-label="Loading order form" className="grid gap-4">
    {[0, 1, 2, 3].map(field => <Skeleton key={field} className="h-9 motion-reduce:animate-none" />)}
  </div>
  if (!sources.products.length || !sources.locations.length) {
    return <Empty><EmptyHeader><EmptyDescription>An order needs an available product and an assigned active location.</EmptyDescription></EmptyHeader></Empty>
  }
  const { products, locations, business } = sources
  const productOptions = products.map(product => ({ value: product.uuid, label: productLabel(product) }))
  const productFor = (id: string | number) => products.find(product => product.uuid === id || product.id === id)
  const currency = typeof draft?.currency_code === "string" ? draft.currency_code : business.currency_code
  const exponent = typeof draft?.currency_exponent === "number" ? draft.currency_exponent : business.currency_exponent
  const money = new Intl.NumberFormat(undefined, { style: "currency", currency,
    minimumFractionDigits: exponent, maximumFractionDigits: exponent })
  const formatAmount = (minor: number) => money.format(minor / 10 ** exponent)
  const selected = lines.flatMap(line => {
    const product = productFor(line.product)
    const quantity = Number(line.quantity)
    return product && Number.isSafeInteger(quantity) && quantity > 0 ? [{
      id: line.id, product_id: product.uuid, name: productLabel(product), qty: quantity, unit_price_minor: product.price_minor,
    }] : []
  })
  function updateLine(id: string, change: { product?: string; quantity?: string }) {
    setLines(current => current.map(line => line.id === id ? { ...line, ...change } : line))
  }
  const draftLocation = draft?.location as { id?: string | number } | undefined
  const locationDefault = draft ? locations.find(item => item.uuid === draftLocation?.id || item.id === draftLocation?.id)?.uuid ?? ""
    : locations.find(item => item.is_default)?.uuid ?? locations[0].uuid
  const locationValue = locationChoice ?? locationDefault
  const location = locations.find(item => item.uuid === locationValue)
  const items = selected.map(({ id, ...item }) => original.some(line => line.id === id) ? { ...item, id } : item)
  const payload = {
    order_type: orderType, location: location ? { id: location.uuid, name: location.name } : undefined,
    currency_code: currency, currency_exponent: exponent, items,
  }
  const quoteBody = location && items.length === lines.length ? JSON.stringify({ ...payload, draft_id: draft?.uuid }) : null

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    if (!location || items.length !== lines.length) return
    const name = String(fields.get("customer_name") ?? "").trim()
    const values = { ...payload, customer_name: name || null }
    onSave(async () => {
      if (typeof draft?.uuid === "string") await workspaceApi.update("/orders", draft.uuid, values)
      else await workspaceApi.create("/orders", values)
    })
  }

  return <form id={formId} onSubmit={submit}>
    <FieldGroup>
      <div className="grid gap-4 sm:grid-cols-2">
        <WorkspaceRadioField name="order_type" label="Order type" value={orderType} onValueChange={setOrderType}
          options={[{ value: "dine_in", label: "Dine-in" }, { value: "take_away", label: "Take-away" }]} />
        <Field>
          <FieldLabel htmlFor="order-location">Location</FieldLabel>
          <WorkspaceCombobox id="order-location" name="location" required value={locationValue} onValueChange={setLocationChoice} placeholder="Choose a location"
            options={locations.map(location => ({ value: location.uuid, label: location.name }))} />
        </Field>
      </div>
      <Field>
        <FieldLabel htmlFor="order-customer">Customer name</FieldLabel>
        <Input id="order-customer" name="customer_name" maxLength={150} defaultValue={String(draft?.customer_name ?? "")} />
      </Field>
      <section aria-labelledby="draft-products" className="flex flex-col gap-3 rounded-lg border bg-card p-3 sm:p-4">
        <h3 id="draft-products" className="font-semibold">Products</h3>
        {lines.map((line, index) => <div className="flex flex-wrap items-end gap-2" key={line.id}>
        <Field className="min-w-0 flex-1">
          <FieldLabel htmlFor={"product-" + line.id}>Product {index + 1}</FieldLabel>
          <WorkspaceCombobox id={"product-" + line.id} name={"product-" + line.id} placeholder="Search products or variants"
            value={productFor(line.product)?.uuid ?? ""} required options={productOptions}
            onValueChange={product => updateLine(line.id, { product })} />
        </Field>
        <Field className="w-auto">
          <FieldLabel htmlFor={"qty-" + line.id}>Quantity</FieldLabel>
          <div className="flex items-center gap-1">
            <Button type="button" variant="outline" size="icon-sm" aria-label={`Decrease quantity for item ${index + 1}`}
              disabled={Number(line.quantity) <= 1} onClick={() => updateLine(line.id, { quantity: String(Number(line.quantity) - 1) })}><Minus aria-hidden /></Button>
            <Input id={"qty-" + line.id} name={"qty-" + line.id} className="w-14 text-center tabular-nums" type="number" min={1} step={1}
              value={line.quantity} onChange={event => updateLine(line.id, { quantity: event.target.value })} required />
            <Button type="button" variant="outline" size="icon-sm" aria-label={`Increase quantity for item ${index + 1}`}
              onClick={() => updateLine(line.id, { quantity: String(Number(line.quantity) + 1) })}><Plus aria-hidden /></Button>
          </div>
        </Field>
        <Button type="button" variant="outline" size="icon-sm" aria-label={"Remove item " + (index + 1)}
          disabled={lines.length === 1} onClick={() => setLines(current => current.filter(item => item.id !== line.id))}><Trash2 aria-hidden /></Button>
      </div>)}
        <Button type="button" variant="outline" className="self-start" onClick={() => setLines(current => [...current, { id: crypto.randomUUID(), product: "", quantity: "1" }])}>
          <Plus aria-hidden data-icon="inline-start" /> Add item
        </Button>
      </section>
      {selected.length > 0 && <section aria-labelledby="draft-summary" className="rounded-lg border bg-card p-4">
        <h3 id="draft-summary" className="font-semibold">Current draft items</h3>
        <ul className="mt-2 divide-y text-sm">
          {selected.map(item => <li key={item.id} className="flex justify-between gap-3 py-2 tabular-nums">
            <span>{item.name} × {item.qty}</span><span>{formatAmount(item.unit_price_minor * item.qty)}</span>
          </li>)}
        </ul>
        {quoteBody && <OrderTotalsPreview key={quoteBody} body={quoteBody} format={formatAmount} />}
      </section>}
    </FieldGroup>
  </form>
}
