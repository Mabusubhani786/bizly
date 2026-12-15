import { useEffect, useState } from "react"
import { Plus, Trash2 } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Skeleton } from "@/components/ui/skeleton"
import { workspaceApi } from "@/lib/api"
import { productLabel, type RecordRow } from "@/config/vendor-records"

type Product = { id: number; uuid: string; name: string; variant_name?: string | null; price_minor: number; is_available: boolean }
type Location = { id: number; uuid: string; name: string; is_active: boolean; is_default: boolean }
type Business = { currency_code: string; currency_exponent: number }
type DraftLine = { id: string; product_id: string | number; qty: number }

export function VendorOrderForm({ formId, draft, onSave }: {
  formId: string
  draft?: RecordRow
  onSave: (work: () => Promise<void>) => void
}) {
  const [sources, setSources] = useState<{ products: Product[]; locations: Location[]; business: Business } | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const original = Array.isArray(draft?.items) ? draft.items as DraftLine[] : []
  const [lines, setLines] = useState(() => original.length ? original.map(line => line.id) : ["first"])
  useEffect(() => {
    const abort = new AbortController()
    void Promise.all([
      workspaceApi.list<Product>("/products?is_available=true", abort.signal),
      workspaceApi.list<Location>("/locations", abort.signal),
      workspaceApi.get<Business>("/business", abort.signal),
    ]).then(([products, locations, business]) => {
      if (abort.signal.aborted) return
      setSources({ products: products.data, locations: locations.data.filter(location => location.is_active), business })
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
    return <Alert><AlertDescription>An order needs an available product and an assigned active location.</AlertDescription></Alert>
  }
  const { products, locations, business } = sources
  const draftLocation = draft?.location as { id?: string | number } | undefined
  const locationDefault = draft ? locations.find(item => item.uuid === draftLocation?.id || item.id === draftLocation?.id)?.uuid ?? ""
    : locations.find(item => item.is_default)?.uuid ?? locations[0].uuid

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const location = locations.find(item => item.uuid === fields.get("location"))
    if (!location) return
    const items = lines.flatMap(line => {
      const product = products.find(item => item.uuid === fields.get("product-" + line))
      return product ? [{ ...(original.some(item => item.id === line) ? { id: line } : {}), product_id: product.uuid,
        name: productLabel(product), qty: Number(fields.get("qty-" + line)), unit_price_minor: product.price_minor }] : []
    })
    const payload: RecordRow = {
      order_type: fields.get("order_type"), location: { id: location.uuid, name: location.name },
      currency_code: draft?.currency_code ?? business.currency_code,
      currency_exponent: draft?.currency_exponent ?? business.currency_exponent, items,
    }
    const name = String(fields.get("customer_name") ?? "").trim()
    payload.customer_name = name || null
    onSave(async () => {
      if (typeof draft?.uuid === "string") await workspaceApi.update("/orders", draft.uuid, payload)
      else await workspaceApi.create("/orders", payload)
    })
  }

  return <form id={formId} onSubmit={submit}>
    <FieldGroup>
      <Field>
        <FieldLabel htmlFor="order-type">Order type</FieldLabel>
        <NativeSelect id="order-type" name="order_type" className="w-full" defaultValue={String(draft?.order_type ?? "dine_in")} required>
          <NativeSelectOption value="dine_in">Dine-in</NativeSelectOption>
          <NativeSelectOption value="take_away">Take-away</NativeSelectOption>
        </NativeSelect>
      </Field>
      <Field>
        <FieldLabel htmlFor="order-location">Location</FieldLabel>
        <NativeSelect id="order-location" name="location" className="w-full" required defaultValue={locationDefault}>
          <NativeSelectOption value="">Choose a location</NativeSelectOption>
          {locations.map(location => <NativeSelectOption key={location.uuid} value={location.uuid}>{location.name}</NativeSelectOption>)}
        </NativeSelect>
      </Field>
      <Field>
        <FieldLabel htmlFor="order-customer">Customer name</FieldLabel>
        <Input id="order-customer" name="customer_name" maxLength={150} defaultValue={String(draft?.customer_name ?? "")} />
      </Field>
      {lines.map((line, index) => {
        const existing = original.find(item => item.id === line)
        return <div className="flex items-end gap-2" key={line}>
        <Field className="min-w-0 flex-1">
          <FieldLabel htmlFor={"product-" + line}>Product {index + 1}</FieldLabel>
          <NativeSelect id={"product-" + line} name={"product-" + line} className="w-full"
            defaultValue={products.find(product => product.uuid === existing?.product_id || product.id === existing?.product_id)?.uuid ?? ""} required>
            <NativeSelectOption value="">Choose product</NativeSelectOption>
            {products.map(product => <NativeSelectOption key={product.uuid} value={product.uuid}>{productLabel(product)}</NativeSelectOption>)}
          </NativeSelect>
        </Field>
        <Field className="w-20">
          <FieldLabel htmlFor={"qty-" + line}>Quantity</FieldLabel>
          <Input id={"qty-" + line} name={"qty-" + line} type="number" min={1} step={1} defaultValue={existing?.qty ?? 1} required />
        </Field>
        <Button type="button" variant="outline" size="icon" aria-label={"Remove item " + (index + 1)}
          disabled={lines.length === 1} onClick={() => setLines(current => current.filter(item => item !== line))}><Trash2 aria-hidden /></Button>
      </div>})}
      <Button type="button" variant="outline" className="self-start" onClick={() => setLines(current => [...current, crypto.randomUUID()])}>
        <Plus aria-hidden data-icon="inline-start" /> Add item
      </Button>
    </FieldGroup>
  </form>
}
