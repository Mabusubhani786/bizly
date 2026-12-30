import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { BizlyIcon } from "@/components/bizly-icon"
import { useEffect, useState, type ReactNode } from "react"
import { Minus, Trash2 } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { WorkspaceCombobox, WorkspaceSelect } from "@/components/workspace-combobox"
import { WorkspaceRadioField } from "@/components/workspace-radio-field"
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty"
import { LoadingLayout, SkeletonFields } from "@/components/loading-layout"
import { Spinner } from "@/components/ui/spinner"
import { workspaceApi } from "@/lib/api"
import { productLabel, type RecordRow } from "@/config/vendor-records"

type Product = { id: number; uuid: string; name: string; variant_name?: string | null; price_minor: number; is_available: boolean; sku?: string; image_url?: string; categories?: { id: string | number; name: string }[] }
type Location = { id: number; uuid: string; name: string; is_active: boolean; is_default: boolean }
type Business = { currency_code: string; currency_exponent: number }
type OrderMenu = { uuid: string; name: string; items: { product_id: string | number; price_minor: number | null }[] }
type DraftLine = { id: string; product_id: string | number; qty: number; unit_price_minor: number }
const totalFields = {
  subtotal_minor: "Subtotal", discount_minor: "Discount", taxable_base_minor: "Taxable base",
  tax_minor: "Tax", charge_minor: "Charges", grand_minor: "Total",
} as const
type PricePreview = Record<keyof typeof totalFields, number> & { pricing_version: string }
const totalKeys = Object.keys(totalFields) as (keyof typeof totalFields)[]

function OrderTotalsPreview({ body, format, onQuote }: {
  body: string; format: (minor: number) => string
  onQuote: (quote: { body: string; totals: PricePreview }) => void
}) {
  const [result, setResult] = useState<{ totals?: PricePreview; error?: string }>()
  useEffect(() => {
    const abort = new AbortController()
    const timer = window.setTimeout(() => {
      void workspaceApi.previewOrder<PricePreview>(body, abort.signal).then(
        totals => {
          if (abort.signal.aborted) return
          setResult({ totals })
          onQuote({ body, totals })
        },
        error => { if (!abort.signal.aborted) setResult({ error: error instanceof Error ? error.message : "Totals are unavailable." }) },
      )
    }, 180)
    return () => { window.clearTimeout(timer); abort.abort() }
  }, [body, onQuote])
  if (!result) return <p role="status" className="text-sm text-muted-foreground">Calculating totals…</p>
  if (!result.totals) return <p role="status" className="text-sm text-destructive">{result.error}</p>
  const totals = result.totals
  return <dl aria-label="Order totals" className="grid gap-1 border-t pt-2 text-sm tabular-nums">
    {totalKeys.map(key => <div key={key} className={key === "grand_minor" ? "flex justify-between gap-2 font-semibold" : "flex justify-between gap-2"}>
      <dt>{totalFields[key]}</dt><dd>{format(totals[key])}</dd>
    </div>)}
  </dl>
}

export function VendorOrderForm({ formId, draft, busy, onSave, renderSheet }: {
  formId: string
  draft?: RecordRow
  busy: boolean
  onSave: (work: () => Promise<void>) => void
  renderSheet: (body: ReactNode, actions?: ReactNode) => ReactNode
}) {
  const [sources, setSources] = useState<{ products: Product[]; locations: Location[]; business: Business; menus: OrderMenu[] } | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [orderType, setOrderType] = useState(String(draft?.order_type ?? "dine_in"))
  const [locationChoice, setLocationChoice] = useState<string>()
  const draftMenu = draft?.menu as { id: string; name: string } | undefined
  const [menuChoice, setMenuChoice] = useState(draftMenu?.id ?? "regular")
  const savedDiscount = draft?.discount as { type: "fixed" | "percent"; value: number } | null | undefined
  const [catalogSearch, setCatalogSearch] = useState("")
  const [category, setCategory] = useState("")
  const [catalogView, setCatalogView] = useState<"grid" | "list">("grid")
  const [discountMode, setDiscountMode] = useState(savedDiscount?.type ?? "fixed")
  const [discountValue, setDiscountValue] = useState(savedDiscount ? String(savedDiscount.value) : "")
  const confirmed = draft?.status === "confirmed"
  const [quote, setQuote] = useState<{ body: string; totals: PricePreview }>()
  const [quoteAttempt, setQuoteAttempt] = useState(0)
  const original = Array.isArray(draft?.items) ? draft.items as DraftLine[] : []
  const [lines, setLines] = useState(() => original.length ? original.map(line => ({ id: line.id, product: line.product_id, quantity: String(line.qty) }))
    : [{ id: "first", product: "", quantity: "1" }])
  useEffect(() => {
    const abort = new AbortController()
    void Promise.all([
      workspaceApi.all<Product>("/products?is_available=true", abort.signal),
      workspaceApi.all<Location>("/locations", abort.signal),
      workspaceApi.get<Business>("/business", abort.signal),
      workspaceApi.all<OrderMenu>("/orders/menus", abort.signal),
    ]).then(([products, locations, business, menus]) => {
      if (abort.signal.aborted) return
      setSources({ products, locations: locations.filter(location => location.is_active), business, menus })
    }, () => { if (!abort.signal.aborted) setLoadFailed(true) })
    return () => abort.abort()
  }, [attempt])
  if (loadFailed) return renderSheet(<Alert variant="destructive"><AlertDescription>Could not load the order form.
    <Button type="button" variant="link" onClick={() => { setLoadFailed(false); setAttempt(current => current + 1) }}>Retry</Button>
  </AlertDescription></Alert>)
  if (!sources) return renderSheet(<LoadingLayout label="Loading order form">
    <SkeletonFields count={4} className="sm:grid-cols-2" />
    <SkeletonFields count={2} />
  </LoadingLayout>)
  if (!sources.products.length || !sources.locations.length) {
    return renderSheet(<Empty><EmptyHeader><EmptyDescription>An order needs an available product and an assigned active location.</EmptyDescription></EmptyHeader></Empty>)
  }
  const { products, locations, business, menus } = sources
  const activeMenu = menus.find(menu => menu.uuid === menuChoice)
  const menuItem = (product: Product) => activeMenu?.items.find(item => item.product_id === product.uuid || item.product_id === product.id)
  const catalog = activeMenu ? products.filter(product => menuItem(product)) : products
  const categories = new Map(catalog.flatMap(product => product.categories?.map(item => [String(item.id), item.name] as const) ?? []))
  const categoryChoice = categories.has(category) ? category : ""
  const search = catalogSearch.trim().toLowerCase()
  const visibleProducts = catalog.filter(product =>
    (!categoryChoice || product.categories?.some(item => String(item.id) === categoryChoice))
    && (!search || [productLabel(product), product.sku, ...(product.categories?.map(item => item.name) ?? [])]
      .some(value => value?.toLowerCase().includes(search))))
  const addProduct = (product: Product) => setLines(current => {
    const target = current.find(line => line.product === product.uuid || line.product === product.id)
      ?? current.find(line => !line.product)
    return target ? current.map(line => line.id === target.id ? {
      ...line, product: product.uuid, quantity: line.product ? String(Math.max(0, Number(line.quantity) || 0) + 1) : "1",
    } : line) : [...current, { id: crypto.randomUUID(), product: product.uuid, quantity: "1" }]
  })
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
    if (!product || !Number.isSafeInteger(quantity) || quantity <= 0) return []
    const offer = menuItem(product)
    const captured = confirmed && menuChoice === (draftMenu?.id ?? "regular")
      ? original.find(item => item.id === line.id && (item.product_id === product.uuid || item.product_id === product.id))
      : undefined
    return [{ id: line.id, product_id: product.uuid, name: productLabel(product), qty: quantity,
      unit_price_minor: captured?.unit_price_minor ?? offer?.price_minor ?? product.price_minor }]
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
  const discount = discountValue ? { type: discountMode, value: Number(discountValue) } : null
  const payload = {
    order_type: orderType, location: location ? { id: location.uuid, name: location.name } : undefined,
    currency_code: currency, currency_exponent: exponent, items, discount,
    menu: activeMenu ? { id: activeMenu.uuid, name: activeMenu.name } : menuChoice === "regular" ? null : draftMenu,
  }
  const quoteBody = location && items.length === lines.length ? JSON.stringify({ ...payload, draft_id: draft?.uuid }) : null

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    if (!location || items.length !== lines.length) return
    const name = String(fields.get("customer_name") ?? "").trim()
    if (!quote || quote.body !== quoteBody) {
      onSave(async () => { throw new Error("Wait for the latest order totals before saving.") })
      return
    }
    const values = { ...payload, customer_name: name || null, expected_totals: quote.totals }
    onSave(async () => {
      try {
        if (typeof draft?.uuid === "string" && confirmed) await workspaceApi.action(
          `/orders/${encodeURIComponent(draft.uuid)}/revision`, "PATCH", { ...values, expected_version: draft.updated_time })
        else if (typeof draft?.uuid === "string") await workspaceApi.update("/orders", draft.uuid, values)
        else await workspaceApi.create("/orders", values)
      } catch (error) {
        setQuote(undefined)
        setQuoteAttempt(current => current + 1)
        throw error
      }
    })
  }

  return renderSheet(<form id={formId} onSubmit={submit}>
    <FieldGroup>
      <FieldGroup className="checkout-fields">
        <h3 className="checkout-field-heading"><BizlyIcon name="settings" />Order details</h3>
        <Field><FieldLabel htmlFor="checkout-order-type">Order type</FieldLabel>
          <WorkspaceSelect id="checkout-order-type" placeholder="Choose an order type" name="order_type" value={orderType} required
            onValueChange={value => { if (value) setOrderType(value) }}
            options={[{ value: "dine_in", label: "Dine-in" }, { value: "take_away", label: "Take-away" }]} />
        </Field>
        <Field>
          <FieldLabel htmlFor="order-location">Location</FieldLabel>
          <WorkspaceCombobox id="order-location" name="location" required disabled={confirmed} value={locationValue} onValueChange={setLocationChoice} placeholder="Choose a location"
            options={locations.map(location => ({ value: location.uuid, label: location.name }))} />
        </Field>
      <Field>
        <FieldLabel htmlFor="order-customer">Customer name</FieldLabel>
        <Input id="order-customer" placeholder="Enter customer name" name="customer_name" maxLength={150} defaultValue={String(draft?.customer_name ?? "")} />
      </Field>
      <FieldGroup className="checkout-discount">
        <WorkspaceRadioField name="discount_mode" label="Order discount" value={discountMode}
          onValueChange={value => setDiscountMode(value === "percent" ? "percent" : "fixed")}
          options={[{ value: "fixed", label: "Fixed amount" }, { value: "percent", label: "Percentage" }]} />
        <Field><FieldLabel htmlFor="order-discount">
          {discountMode === "percent" ? "Discount in basis points (100 = 1%)" : "Discount in minor units"}
        </FieldLabel>
          <Input id="order-discount" type="number" min={0} step={1} max={discountMode === "percent" ? 10000 : undefined}
            placeholder={discountMode === "percent" ? "e.g. 500 for 5%" : "e.g. 500"}
            value={discountValue} onChange={event => setDiscountValue(event.target.value)} />
        </Field>
      </FieldGroup>
      <Field>
        <FieldLabel htmlFor="order-menu">Menu</FieldLabel>
        <WorkspaceCombobox id="order-menu" placeholder="Choose a menu" value={menuChoice} onValueChange={value => setMenuChoice(value || "regular")}
          options={[{ value: "regular", label: "Regular catalog" }, ...menus.map(menu => ({ value: menu.uuid, label: menu.name })),
            ...(draftMenu && !menus.some(menu => menu.uuid === draftMenu.id)
              ? [{ value: draftMenu.id, label: `${draftMenu.name} (unavailable)`, disabled: true }] : [])]} />
      </Field>
      </FieldGroup>
      <div className="checkout-layout">
        <section aria-labelledby="checkout-catalog-heading" className="checkout-panel">
          <div className="checkout-panel-heading">
            <h3 id="checkout-catalog-heading" className="workspace-panel-title"><BizlyIcon name="box" />Product catalog</h3>
            <small>{visibleProducts.length} of {catalog.length} items</small>
            <ToggleGroup value={[catalogView]} aria-label="Catalog display" variant="outline" size="sm"
              onValueChange={([value]) => { if (value === "grid" || value === "list") setCatalogView(value) }}>
              <ToggleGroupItem value="grid" aria-label="Grid"><BizlyIcon name="grid" /></ToggleGroupItem>
              <ToggleGroupItem value="list" aria-label="List"><BizlyIcon name="list" /></ToggleGroupItem>
            </ToggleGroup>
          </div>
          <FieldGroup className="checkout-tools">
            <Field><FieldLabel htmlFor="checkout-search" className="sr-only">Search products</FieldLabel>
              <Input id="checkout-search" type="search" placeholder="Search products or SKU…" value={catalogSearch}
                onChange={event => setCatalogSearch(event.target.value)} />
            </Field>
          </FieldGroup>
          {categories.size > 0 && <ToggleGroup className="checkout-categories" aria-label="Product category" variant="outline" size="sm"
            value={[categoryChoice || "all"]} onValueChange={([value]) => { if (value) setCategory(value === "all" ? "" : value) }}>
            <ToggleGroupItem value="all">All</ToggleGroupItem>
            {Array.from(categories, ([value, label]) => <ToggleGroupItem key={value} value={value}>{label}</ToggleGroupItem>)}
          </ToggleGroup>}
          {visibleProducts.length ? <ul className="checkout-products" data-view={catalogView}>
            {visibleProducts.map(product => <li key={product.uuid}>
              <Button type="button" variant="outline" className="checkout-product" aria-label={"Add " + productLabel(product)}
                onClick={() => addProduct(product)}>
                {product.image_url ? <img src={product.image_url} alt="" loading="lazy" referrerPolicy="no-referrer" />
                  : <span className="checkout-product-photo"><BizlyIcon name="box" /></span>}
                <span className="checkout-product-label"><strong>{productLabel(product)}</strong>
                  <small>{product.sku || product.categories?.[0]?.name}</small>
                  <strong>{formatAmount(menuItem(product)?.price_minor ?? product.price_minor)}</strong></span>
                <BizlyIcon name="plus" />
              </Button>
            </li>)}
          </ul> : <Empty><EmptyHeader><EmptyDescription>No matching products.</EmptyDescription></EmptyHeader></Empty>}
        </section>
        <section aria-labelledby="draft-products" className="checkout-panel">
          <div className="checkout-panel-heading checkout-cart-heading">
            <h3 id="draft-products" className="workspace-panel-title"><BizlyIcon name="receipt" />Current order</h3>
            <small>{selected.reduce((qty, item) => qty + item.qty, 0)} items · {orderType === "dine_in" ? "Dine-in" : "Take-away"}</small>
          </div>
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
            <Input id={"qty-" + line.id} placeholder="Qty" name={"qty-" + line.id} className="w-14 text-center tabular-nums" type="number" min={1} step={1}
              value={line.quantity} onChange={event => updateLine(line.id, { quantity: event.target.value })} required />
            <Button type="button" variant="outline" size="icon-sm" aria-label={`Increase quantity for item ${index + 1}`}
              onClick={() => updateLine(line.id, { quantity: String(Number(line.quantity) + 1) })}><BizlyIcon name="plus" aria-hidden /></Button>
          </div>
        </Field>
        <Button type="button" variant="outline" size="icon-sm" aria-label={"Remove item " + (index + 1)}
          disabled={lines.length === 1} onClick={() => setLines(current => current.filter(item => item.id !== line.id))}><Trash2 aria-hidden /></Button>
      </div>)}
        <Button type="button" variant="outline" className="self-start" onClick={() => setLines(current => [...current, { id: crypto.randomUUID(), product: "", quantity: "1" }])}>
          <BizlyIcon name="plus" aria-hidden data-icon="inline-start" /> Add item
        </Button>
      {selected.length > 0 && <section aria-labelledby="draft-summary" className="checkout-totals">
        <h3 id="draft-summary" className="font-semibold">Current draft items</h3>
        <ul className="mt-2 divide-y text-sm">
          {selected.map(item => <li key={item.id} className="flex justify-between gap-3 py-2 tabular-nums">
            <span>{item.name} × {item.qty}</span><span>{formatAmount(item.unit_price_minor * item.qty)}</span>
          </li>)}
        </ul>
        {quoteBody && <OrderTotalsPreview key={quoteBody + quoteAttempt} body={quoteBody} format={formatAmount} onQuote={setQuote} />}
      </section>}
      </section>
      </div>
    </FieldGroup>
  </form>, <Button type="submit" form={formId} disabled={busy || !quoteBody || quote?.body !== quoteBody}>
    {busy && <Spinner data-icon="inline-start" />} {draft ? "Save changes" : "Save draft"}
  </Button>)
}
