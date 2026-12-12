import { useEffect, useState } from "react"
import { Plus, Trash2 } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Skeleton } from "@/components/ui/skeleton"
import { listWorkspaceRecords, saveWorkspaceRecord } from "@/lib/api"
import type { RecordRow } from "@/config/vendor-records"

type Product = { uuid: string; name: string; price_minor: number; is_available: boolean }
type Location = { uuid: string; name: string; is_active: boolean; is_default: boolean }
type Business = { currency_code: string; currency_exponent: number }

export function VendorOrderForm({ formId, onSave }: {
  formId: string
  onSave: (work: () => Promise<void>) => void
}) {
  const [sources, setSources] = useState<{ products: Product[]; locations: Location[]; business: Business } | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [lines, setLines] = useState(["first"])
  useEffect(() => {
    const abort = new AbortController()
    void Promise.all([
      listWorkspaceRecords<Product>("/products?is_available=true", abort.signal),
      listWorkspaceRecords<Location>("/locations", abort.signal),
      listWorkspaceRecords<Business>("/business", abort.signal),
    ]).then(([products, locations, business]) => {
      if (abort.signal.aborted) return
      if (!business.data[0]) { setLoadFailed(true); return }
      setSources({ products: products.data, locations: locations.data.filter(location => location.is_active), business: business.data[0] })
    }, () => { if (!abort.signal.aborted) setLoadFailed(true) })
    return () => abort.abort()
  }, [])
  if (loadFailed) return <Alert variant="destructive"><AlertDescription>Could not load the order form.</AlertDescription></Alert>
  if (!sources) return <Skeleton className="h-48" />
  if (!sources.products.length || !sources.locations.length) {
    return <Alert><AlertDescription>An order needs an available product and an assigned active location.</AlertDescription></Alert>
  }
  const { products, locations, business } = sources

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const location = locations.find(item => item.uuid === fields.get("location"))
    if (!location) return
    const items = lines.flatMap(line => {
      const product = products.find(item => item.uuid === fields.get("product-" + line))
      return product ? [{ product_id: product.uuid, name: product.name, qty: Number(fields.get("qty-" + line)), unit_price_minor: product.price_minor }] : []
    })
    const payload: RecordRow = {
      order_type: fields.get("order_type"), location: { id: location.uuid, name: location.name },
      currency_code: business.currency_code, currency_exponent: business.currency_exponent, items,
    }
    const name = String(fields.get("customer_name") ?? "").trim()
    if (name) payload.customer_name = name
    onSave(async () => { await saveWorkspaceRecord("/orders", "POST", payload) })
  }

  return <form id={formId} onSubmit={submit}>
    <FieldGroup>
      <Field>
        <FieldLabel htmlFor="order-type">Order type</FieldLabel>
        <NativeSelect id="order-type" name="order_type" className="w-full" required>
          <NativeSelectOption value="dine_in">Dine-in</NativeSelectOption>
          <NativeSelectOption value="take_away">Take-away</NativeSelectOption>
        </NativeSelect>
      </Field>
      <Field>
        <FieldLabel htmlFor="order-location">Location</FieldLabel>
        <NativeSelect id="order-location" name="location" className="w-full" required defaultValue={locations.find(item => item.is_default)?.uuid ?? locations[0].uuid}>
          {locations.map(location => <NativeSelectOption key={location.uuid} value={location.uuid}>{location.name}</NativeSelectOption>)}
        </NativeSelect>
      </Field>
      <Field>
        <FieldLabel htmlFor="order-customer">Customer name</FieldLabel>
        <Input id="order-customer" name="customer_name" maxLength={150} />
      </Field>
      {lines.map((line, index) => <div className="flex items-end gap-2" key={line}>
        <Field className="min-w-0 flex-1">
          <FieldLabel htmlFor={"product-" + line}>Product {index + 1}</FieldLabel>
          <NativeSelect id={"product-" + line} name={"product-" + line} className="w-full" required>
            <NativeSelectOption value="">Choose product</NativeSelectOption>
            {products.map(product => <NativeSelectOption key={product.uuid} value={product.uuid}>{product.name}</NativeSelectOption>)}
          </NativeSelect>
        </Field>
        <Field className="w-20">
          <FieldLabel htmlFor={"qty-" + line}>Quantity</FieldLabel>
          <Input id={"qty-" + line} name={"qty-" + line} type="number" min={1} step={1} defaultValue={1} required />
        </Field>
        <Button type="button" variant="outline" size="icon" aria-label={"Remove item " + (index + 1)}
          disabled={lines.length === 1} onClick={() => setLines(current => current.filter(item => item !== line))}><Trash2 /></Button>
      </div>)}
      <Button type="button" variant="outline" className="self-start" onClick={() => setLines(current => [...current, crypto.randomUUID()])}>
        <Plus /> Add item
      </Button>
    </FieldGroup>
  </form>
}
