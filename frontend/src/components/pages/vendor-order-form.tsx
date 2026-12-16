import { useEffect, useState } from "react"
import { Plus, Trash2 } from "lucide-react"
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
      <WorkspaceRadioField name="order_type" label="Order type" defaultValue={String(draft?.order_type ?? "dine_in")}
        options={[{ value: "dine_in", label: "Dine-in" }, { value: "take_away", label: "Take-away" }]} />
      <Field>
        <FieldLabel htmlFor="order-location">Location</FieldLabel>
        <WorkspaceCombobox id="order-location" name="location" required defaultValue={locationDefault} placeholder="Choose a location"
          options={locations.map(location => ({ value: location.uuid, label: location.name }))} />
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
          <WorkspaceCombobox id={"product-" + line} name={"product-" + line} placeholder="Choose product"
            defaultValue={products.find(product => product.uuid === existing?.product_id || product.id === existing?.product_id)?.uuid} required
            options={products.map(product => ({ value: product.uuid, label: productLabel(product) }))} />
        </Field>
        <Field className="w-20">
          <FieldLabel htmlFor={"qty-" + line}>Quantity</FieldLabel>
          <Input id={"qty-" + line} name={"qty-" + line} type="number" min={1} step={1} defaultValue={existing?.qty ?? 1} required />
        </Field>
        <Button type="button" variant="outline" size="default" className="size-8 p-0" aria-label={"Remove item " + (index + 1)}
          disabled={lines.length === 1} onClick={() => setLines(current => current.filter(item => item !== line))}><Trash2 aria-hidden /></Button>
      </div>})}
      <Button type="button" variant="outline" className="self-start" onClick={() => setLines(current => [...current, crypto.randomUUID()])}>
        <Plus aria-hidden data-icon="inline-start" /> Add item
      </Button>
    </FieldGroup>
  </form>
}
