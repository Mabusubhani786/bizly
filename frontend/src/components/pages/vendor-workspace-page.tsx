import { toast } from "@/components/ui/toast"
import { useEffect, useState } from "react"
import { Link } from "@tanstack/react-router"
import { ArrowUpRight, Bell, Bookmark, Pencil, Plus, Trash2 } from "lucide-react"
import { cn } from "cn"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { SheetTrigger } from "@/components/ui/sheet"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { WorkspaceCombobox } from "@/components/workspace-combobox"
import { Skeleton } from "@/components/ui/skeleton"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Spinner } from "@/components/ui/spinner"
import { Toggle } from "@/components/ui/toggle"
import { ShareQr } from "@/components/ui/share-qr"
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table"
import { WorkspaceSheet, WorkspaceSheetRoot } from "@/components/workspace-sheet"
import { VendorOrderForm } from "@/components/pages/vendor-order-form"
import { DashboardOrderMix } from "@/components/pages/dashboard-order-mix"
import { VendorRecordEditor } from "@/components/pages/vendor-record-editor"
import { CashDeviceWorkflow } from "@/components/pages/cash-device-workflow"
import { CatalogImport } from "@/components/pages/catalog-import"
import { WorkspaceTabs } from "@/components/workspace-tabs"
import { WorkspaceSearch } from "@/components/workspace-search"
import { WorkspacePagination } from "@/components/workspace-pagination"
import { WorkspaceRadioField } from "@/components/workspace-radio-field"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty"
import { WorkspaceTable, type WorkspaceColumn } from "@/components/workspace-table"
import { TruncatedText } from "@/components/truncated-text"
import { vendorTabs, type WorkspacePage } from "@/config/menu"
import { analyticsPeriods, editorValues, productLabel, recordLabel, vendorRecords, type RecordColumn, type RecordRow } from "@/config/vendor-records"
import { ApiError, workspaceApi, type PageInfo } from "@/lib/api"
import { downloadImportCsv } from "@/lib/catalog-import"
import type { User } from "@/lib/types"
import { useReceiptRealtime } from "@/hooks/use-receipt-realtime"
import { useIsMobile } from "@/hooks/use-mobile"

function errorText(error: unknown) {
  return error instanceof ApiError ? error.message : "The request could not be completed."
}

type RecordCurrency = { code: string; exponent: number }

function activityLabel(active: boolean, availability: boolean) {
  if (availability) return active ? "Available" : "Paused"
  return active ? "Active" : "Inactive"
}

function ActivityBadge({ active, availability = false }: { active: boolean; availability?: boolean }) {
  return <Badge variant={active ? "secondary" : "destructive"}>
    {activityLabel(active, availability)}
  </Badge>
}

function showValue(row: RecordRow, column: RecordColumn, currency?: RecordCurrency) {
  if (column.format === "stock" && row.track_inventory === false) return "Not tracked"
  const raw = column.format === "order-total"
    ? (row[column.key] as { grand_minor?: number } | null | undefined)?.grand_minor
    : row[column.key]
  if (raw == null || raw === "") return "—"
  if ((column.key === "is_active" || column.key === "is_available") && typeof raw === "boolean") {
    return <ActivityBadge active={raw} availability={column.key === "is_available"} />
  }
  if (column.format === "pricing-method") return raw === "percent" ? "Percentage" : raw === "fixed" ? "Fixed amount" : String(raw)
  if (column.format === "pricing-value" && typeof raw === "number" && Number.isFinite(raw)) {
    if (row.value_type === "percent") return new Intl.NumberFormat(undefined, {
      style: "percent", maximumFractionDigits: 2,
    }).format(raw / 10_000)
    if (row.value_type === "fixed") return showValue(row, { ...column, format: "money" }, currency)
  }
  if (column.format === "sellable-product" && typeof raw === "string") {
    return productLabel({ name: raw, variant_name: typeof row.variant_name === "string" ? row.variant_name : null })
  }
  if (column.format === "stock" && typeof raw === "number") {
    const unit = row.stock_unit
    const suffix = unit === "gram" ? " g" : unit === "millilitre" ? " ml"
      : unit === "piece" || unit === "portion" ? ` ${unit}${raw === 1 ? "" : "s"}` : ""
    const unitsPerSale = Number(row.units_per_sale)
    return <>
      <span>{raw}{suffix}</span>
      {unitsPerSale > 1 && <span className="block text-xs text-muted-foreground">{Math.max(0, Math.floor(raw / unitsPerSale))} sellable</span>}
    </>
  }
  if (column.format === "order-type") return raw === "dine_in" ? "Dine-in" : raw === "take_away" ? "Take-away" : recordLabel(String(raw))
  if (column.format === "badge") return <Badge variant="outline">{typeof raw === "boolean" ? raw ? "Yes" : "No" : recordLabel(String(raw))}</Badge>
  if (column.format === "date") {
    const time = new Date(String(raw))
    return Number.isNaN(time.getTime()) ? "—" : time.toLocaleString()
  }
  if (column.format === "count") return Array.isArray(raw) ? String(raw.length) : "—"
  if (column.format === "reference") {
    if (typeof raw !== "object") return String(raw)
    const reference = raw as { name?: string; id?: string; type?: string }
    return reference.name ?? reference.type ?? reference.id ?? "—"
  }
  if (column.format === "money" || column.format === "order-total") {
    const code = typeof row.currency_code === "string" ? row.currency_code : currency?.code
    const exponent = typeof row.currency_exponent === "number" ? row.currency_exponent : currency?.exponent
    if (code && exponent !== undefined && Number.isFinite(Number(raw))) {
      return new Intl.NumberFormat(undefined, { style: "currency", currency: code }).format(Number(raw) / 10 ** exponent)
    }
    return String(raw) + " minor units"
  }
  return typeof raw === "string" || typeof raw === "number" ? String(raw) : "—"
}

function RecordDetails({ columns, row, identityKey, pricing, currency }: {
  columns: readonly RecordColumn[]
  row: RecordRow
  identityKey?: string
  pricing: boolean
  currency?: RecordCurrency
}) {
  const fields = columns.filter(column => column.key !== identityKey &&
    !(pricing && (column.key === "value" || column.key === "is_active")))
  if (pricing) {
    if (typeof row.is_auto_apply === "boolean") fields.push({ key: "is_auto_apply", label: "Apply automatically", format: "badge" })
    if (row.kind === "tax" && typeof row.is_inclusive === "boolean") {
      fields.push({ key: "is_inclusive", label: "Tax included in price", format: "badge" })
    }
    if (row.kind === "charge" && typeof row.is_taxable === "boolean") {
      fields.push({ key: "is_taxable", label: "Taxable", format: "badge" })
    }
  }
  return <div className="border-y text-sm">
    {pricing && <div className="flex flex-wrap items-start justify-between gap-2 bg-secondary/45 px-3 py-4 sm:px-4">
      <dl className="min-w-0 space-y-1">
        <dt className="text-muted-foreground">Rule value</dt>
        <dd className="text-3xl leading-tight font-semibold tracking-tight tabular-nums wrap-anywhere">
          {showValue(row, { key: "value", label: "Value", format: "pricing-value" }, currency)}
        </dd>
      </dl>
      {typeof row.is_active === "boolean" ? <ActivityBadge active={row.is_active} /> : <Badge variant="outline">Unknown status</Badge>}
    </div>}
    <dl className="divide-y">
      {fields.map(column => <div key={column.key}
        className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-start gap-3 px-3 py-2.5 sm:px-4">
        <dt className="text-muted-foreground wrap-anywhere">{column.label}</dt>
        <dd className="min-w-0 font-medium tabular-nums wrap-anywhere">{showValue(row, column, currency)}</dd>
      </div>)}
    </dl>
  </div>
}

type RecordPanel = { mode: "create" } |
  { mode: "adjust"; row: RecordRow; reference: string } |
  { mode: "view" | "edit" | "delete" | "deactivate" | "payment" | "cancel" | "return" | "resolve"; row: RecordRow }
type OrderLine = { id: string; name: string; qty: number; returned_qty: number }

type WorkspaceFilters = {
  page: number; q: string; status: string; view: "balances" | "ledger"; period: string; location: string
  from: string; through: string; actor: string; action: string
}

const auditFields = [
  { name: "from", label: "From (UTC)", type: "date" },
  { name: "through", label: "Through (UTC)", type: "date" },
  { name: "actor", label: "Actor", type: "text", placeholder: "Name or user ID" },
  { name: "action", label: "Event type", type: "text", placeholder: "e.g. order.confirmed" },
] as const

export function VendorWorkspacePage({ workspace, account, filters: currentFilters, setFilters }: {
  workspace: WorkspacePage; account: User; filters: WorkspaceFilters; setFilters: (patch: Partial<WorkspaceFilters>) => void
}) {
  const inventory = workspace.id === "inventory"
  const audit = workspace.id === "audit"
  const { page, q: query, status, view, period, location } = currentFilters
  const showInventoryLedger = view === "ledger"
  const config = vendorRecords[inventory && showInventoryLedger ? "inventoryLedger" : workspace.id]
  const owner = account.role_code === "VENDOR_OWNER"
  const orderPage = workspace.id === "orders"
  const productPage = workspace.id === "products"
  const mobile = useIsMobile()
  const analytics = workspace.id === "analytics"
  const importing = workspace.id === "imports"
  const [locations, setLocations] = useState<{ uuid: string; id: number; name: string }[]>([])
  const [currency, setCurrency] = useState<RecordCurrency>()
  const [cashReview, setCashReview] = useState<{ id: string; result?: RecordRow; error?: string }>()
  const [revision, setRevision] = useState(0)
  const [result, setResult] = useState<{ key: string; rows: RecordRow[]; pagination?: PageInfo; details?: RecordRow; error?: string }>()
  const [panel, setPanel] = useState<RecordPanel | null>(null)
  const [busy, setBusy] = useState(false)
  const [pendingActivity, setPendingActivity] = useState<ReadonlySet<string>>(new Set())
  const [problem, setProblem] = useState("")
  const [menuLink, setMenuLink] = useState<{ menu: string; token: string }>()
  const canEdit = owner && !!config.fields?.length
  const cashReviewId = workspace.id === "cash" && panel?.mode === "view" ? String(panel.row.uuid) : ""
  useReceiptRealtime(orderPage || analytics || ["cash", "inventory", "reconciliation"].includes(workspace.id),
    account.uuid, analytics ? location : "", setRevision)

  const filters = new URLSearchParams(config.filters)
  filters.set("page", String(page))
  filters.set("limit", "25")
  if (query && config.searchPlaceholder) filters.set("q", query)
  if (orderPage && status) filters.set("status", status)
  if (audit) for (const { name } of auditFields) {
    if (currentFilters[name]) filters.set(name, currentFilters[name])
  }
  if (analytics) {
    filters.set("period", period)
    if (location) filters.set("location", location)
    if (owner) filters.set("by_staff", "true")
  }
  const url = config.endpoint + (filters.size ? "?" + filters.toString() : "")
  const key = url + "#" + revision
  const loaded = result?.key.startsWith(url + "#") ? result : undefined
  const refreshing = Boolean(loaded && loaded.key !== key)
  const report = analytics && loaded?.rows.length === 1 ? loaded.rows[0] : undefined

  useEffect(() => {
    const abort = new AbortController()
    void workspaceApi.list<RecordRow>(url, abort.signal).then(
      response => {
        if (!abort.signal.aborted) setResult({ key, rows: response.data, pagination: response.pagination,
          details: response.key_value })
      },
      error => {
        if (!abort.signal.aborted) setResult({ key, rows: [], error: errorText(error) })
      },
    )
    return () => abort.abort()
  }, [key, url])

  useEffect(() => {
    const abort = new AbortController()
    if (analytics || importing) {
      void workspaceApi.all<{ uuid: string; id: number; name: string; is_active: boolean }>("/locations", abort.signal)
        .then(rows => { if (!abort.signal.aborted) setLocations(importing ? rows.filter(site => site.is_active) : rows) }).catch(() => {})
    }
    if (productPage || workspace.id === "cash" || workspace.id === "pricing") {
      void workspaceApi.get<{ currency_code: string; currency_exponent: number }>("/business", abort.signal)
        .then(settings => {
          if (!abort.signal.aborted) setCurrency({ code: settings.currency_code, exponent: settings.currency_exponent })
        }).catch(() => {})
    }
    return () => abort.abort()
  }, [analytics, importing, productPage, workspace.id])

  useEffect(() => {
    if (!cashReviewId) return
    const abort = new AbortController()
    void workspaceApi.get<RecordRow>("/cash_sessions/" + encodeURIComponent(cashReviewId) + "/review", abort.signal)
      .then(result => {
        if (!abort.signal.aborted) setCashReview({ id: cashReviewId, result })
      }).catch(error => {
        if (!abort.signal.aborted) setCashReview({ id: cashReviewId, error: errorText(error) })
      })
    return () => abort.abort()
  }, [cashReviewId])

  function show(next: RecordPanel | null) {
    setProblem("")
    setPanel(next)
  }

  function run(work: () => Promise<void>, message: string) {
    setBusy(true)
    setProblem("")
    void work().then(() => {
      setPanel(null)
      toast.add({ title: message, type: "success" })
      setRevision(current => current + 1)
    }, error => { toast.add({ title: errorText(error), type: "error" }) }).finally(() => setBusy(false))
  }

  function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!panel || !config.fields) return
    const fields = config.fields.filter(field => !(panel.mode === "edit" && field.createOnly))
    const values = editorValues(new FormData(event.currentTarget), fields, workspace.id === "staff")
    if (panel.mode === "create" && workspace.id === "staff") values.role_code = "VENDOR_STAFF"
    const editing = panel.mode === "edit"
    run(async () => {
      if (editing) await workspaceApi.update(config.endpoint, String(panel.row.uuid), values)
      else await workspaceApi.create(config.endpoint, values)
    },
      recordLabel(config.singular) + " saved.")
  }

  function runRowAction(row: RecordRow, suffix: string, method: "POST" | "PATCH" | "DELETE", message: string, values?: RecordRow) {
    const path = config.endpoint + "/" + encodeURIComponent(String(row.uuid)) + suffix
    run(async () => {
      if (method === "DELETE" && !suffix) await workspaceApi.remove(config.endpoint, String(row.uuid))
      else await workspaceApi.action(path, method, values)
    }, message)
  }

  async function updateActivity(record: RecordRow, field: "is_active" | "is_available", active: boolean) {
    const id = String(record.uuid)
    setPendingActivity(current => new Set(current).add(id))
    try {
      await workspaceApi.update(config.endpoint, id, { [field]: active })
      setResult(current => current && {
        ...current,
        rows: current.rows.map(row => row.uuid === record.uuid ? { ...row, [field]: active } : row),
      })
      setRevision(current => current + 1)
      toast.add({
        title: field === "is_available" ? "Availability updated." : `${recordLabel(config.singular)} ${active ? "activated" : "deactivated"}.`,
        type: "success",
      })
    } catch (error) {
      toast.add({ title: errorText(error), type: "error" })
    } finally {
      setPendingActivity(current => {
        const next = new Set(current)
        next.delete(id)
        return next
      })
    }
  }

  async function downloadImportReport(record: RecordRow) {
    setBusy(true)
    setProblem("")
    try {
      const rows = await workspaceApi.all<RecordRow>("/import_batches/" + encodeURIComponent(String(record.uuid)) + "/rows")
      const columns = ["row_number", "natural_key", "target_id", "error"]
      downloadImportCsv("import-report.csv", columns, rows.map(row => columns.map(key => row[key])))
    } catch (error) { toast.add({ title: errorText(error), type: "error" }) }
    finally { setBusy(false) }
  }

  async function publishMenu(record: RecordRow) {
    setBusy(true)
    setProblem("")
    try {
      const menu = String(record.uuid)
      const publication = await workspaceApi.action("/menus/" + encodeURIComponent(menu) + "/publish", "POST")
      const token = String(publication.public_path).split("/").at(-1)
      if (!token) throw new Error("Missing publication token")
      setMenuLink({ menu, token })
      setPanel({ mode: "view", row: { ...record, is_published: true } })
      setRevision(current => current + 1)
    } catch (error) { toast.add({ title: errorText(error), type: "error" }) }
    finally { setBusy(false) }
  }

  const row = panel && "row" in panel ? panel.row : undefined
  const orderItems = orderPage && Array.isArray(row?.items) ? row.items as OrderLine[] : []
  const returnable = orderItems.filter(item => item.qty > item.returned_qty)
  const pendingRefunds = orderPage && owner && row ? [
    ...(Array.isArray(row.returns) ? (row.returns as { id: string; refund_minor: number; refund_settled_at?: string }[])
      .filter(item => item.refund_minor > 0 && !item.refund_settled_at) : []),
    ...(row.cancellation && typeof row.cancellation === "object" &&
      Number((row.cancellation as RecordRow).refund_due_minor) > 0 && !(row.cancellation as RecordRow).refund_settled_at
      ? [{ id: "cancellation", refund_minor: Number((row.cancellation as RecordRow).refund_due_minor) }] : []),
  ] : []
  const title = panel?.mode === "create" ? orderPage ? "New order" : "Create " + config.singular
    : panel?.mode === "edit" ? "Edit " + config.singular : panel?.mode === "delete" ? "Delete " + config.singular
      : panel?.mode === "deactivate" ? "Deactivate menu"
      : panel?.mode === "payment" ? "Record payment" : panel?.mode === "cancel" ? "Cancel order"
        : panel?.mode === "return" ? "Return items" : panel?.mode === "resolve" ? "Resolve exception"
          : panel?.mode === "adjust" ? "Adjust stock"
          : recordLabel(config.singular) + " details"
  const identityColumn = panel?.mode === "view"
    ? config.columns.find(column => (column.key === "name" || column.key === "order_number") &&
      typeof panel.row[column.key] === "string" && String(panel.row[column.key]).trim())
    : undefined
  const dialogDescription = panel?.mode === "delete" ? `Remove ${String(panel.row.name ?? `this ${config.singular}`)} from the active workspace.`
    : panel?.mode === "deactivate" ? `Deactivating ${String(panel.row.name ?? "this menu")} revokes its public link. Publish the menu again to share a new link.`
    : panel?.mode === "create" && orderPage ? "Add products and save an order draft."
      : panel?.mode === "payment" ? "Record the payment method used for this order."
        : panel?.mode === "cancel" ? "Enter a reason to cancel this order."
          : panel?.mode === "return" ? "Enter the quantities being returned and whether to restock them."
            : panel?.mode === "view" ? identityColumn &&
              <span className="block pt-1 text-2xl leading-tight font-semibold tracking-tight text-foreground wrap-anywhere">
                {showValue(panel.row, identityColumn)}
              </span>
              : "Enter the details, then save."
  const canToggleAvailability = productPage && (owner ||
    account.permissions?.some(grant => grant === "catalog.edit" || grant === "tenant.catalog.edit"))
  const canCancel = owner || account.permissions?.some(grant => ["order.cancel", "tenant.order.cancel"].includes(grant))
  const canEditOrder = owner || account.permissions?.some(grant => ["order.edit", "tenant.order.edit"].includes(grant))
  const canReturn = owner || account.permissions?.some(grant => ["order.return", "tenant.order.return"].includes(grant))
  const canDelete = canEdit && config.deletable
  const editLabel = panel?.mode === "view" && (canEdit ? "Edit"
    : orderPage && canEditOrder && panel.row.status === "draft" ? "Edit draft"
    : orderPage && canEditOrder && panel.row.status === "confirmed" && panel.row.payment_status === "unpaid" ? "Edit order" : undefined)

  const columns: WorkspaceColumn<RecordRow>[] = config.columns.map(column => ({
    key: column.key,
    label: column.label,
    className: cn(column.className, orderPage && !["order_number", "status", "totals"].includes(column.key) && "hidden sm:table-cell"),
    cell: record => column.key === "description" && typeof record.description === "string" && record.description.trim()
      ? <TruncatedText text={record.description} className="max-w-[min(32ch,55vw)]" />
      : column.key === "is_active" || column.key === "is_available" ? recordActivity(record, column.key)
      : orderPage && column.key === "order_number" ? <>
      <Button variant="link" className="h-auto min-h-9 w-full max-sm:h-auto justify-start whitespace-normal px-0 text-left underline underline-offset-4 [overflow-wrap:anywhere] sm:hidden"
        aria-label={`View order ${record.order_number ?? "draft"}`} onClick={() => show({ mode: "view", row: record })}>
        {String(record.order_number ?? "Draft order")}
      </Button>
      <span className="hidden font-medium sm:inline">{String(record.order_number ?? "Draft order")}</span>
    </> : showValue(record, column, currency),
  }))
  if (!analytics) columns.push({
    key: "actions",
    label: "Actions",
    className: cn("w-px text-right", orderPage && "hidden sm:table-cell"),
    cell: recordActions,
  })

  function recordActions(record: RecordRow, size: "xs" | "sm" = "xs") {
    const updating = pendingActivity.has(String(record.uuid))
    return <div className="inline-flex items-center gap-1">
      <SheetTrigger disabled={updating} render={<Button variant="outline" size={size} />} onClick={() => show({ mode: "view", row: record })}>
        View<ArrowUpRight aria-hidden data-icon="inline-end" />
      </SheetTrigger>
      {canDelete && <SheetTrigger disabled={busy || updating} render={<Button variant="outline" size={size}
        className="text-destructive hover:text-destructive" aria-label={`Delete ${String(record.name ?? config.singular)}`} />}
        onClick={() => show({ mode: "delete", row: record })}>
        <Trash2 aria-hidden data-icon="inline-start" />Delete
      </SheetTrigger>}
    </div>
  }

  function recordActivity(record: RecordRow, key: "is_active" | "is_available") {
    const active = record[key]
    if (typeof active !== "boolean") return "—"
    const availability = key === "is_available"
    const canToggle = availability ? canToggleAvailability : canEdit && config.fields?.some(field => field.key === key)
    if (!canToggle) return <ActivityBadge active={active} availability={availability} />
    return <Toggle size="sm" variant="outline" pressed={active} disabled={pendingActivity.has(String(record.uuid))}
      className="aria-pressed:bg-primary aria-pressed:text-primary-foreground"
      aria-label={`${availability ? "Availability" : "Active status"} for ${String(record.name)}`}
      onPressedChange={pressed => {
        if (!pressed && workspace.id === "menus" && record.is_published === true) {
          show({ mode: "deactivate", row: record })
          return
        }
        void updateActivity(record, key, pressed)
      }}>
      <Bookmark aria-hidden data-icon="inline-start" className="size-3" fill={active ? "currentColor" : "none"} />
      {activityLabel(active, availability)}
    </Toggle>
  }

  const tabs = vendorTabs(account, workspace)
  const searchInTabs = Boolean(tabs.pages?.length) && !importing && workspace.id !== "cash"
  const actionInSearch = !tabs.pages?.length && config.searchPlaceholder
  const pageAction = canEdit || orderPage ? (
    <SheetTrigger render={<Button type="button" />} onClick={() => show({ mode: "create" })}>
      <Plus aria-hidden data-icon="inline-start" /> {orderPage ? "New order" : `Create ${config.singular}`}
    </SheetTrigger>
  ) : workspace.id === "notifications" ? (
    <Button type="button" variant="outline" disabled={busy} onClick={() => run(async () => {
      await workspaceApi.action("/notifications/read-all", "PATCH")
    }, "Notifications marked as read.")}>{busy && <Spinner aria-hidden />}Mark all as read</Button>
  ) : null

  const search = config.searchPlaceholder && <WorkspaceSearch key={config.endpoint} label={`Search ${workspace.label.toLowerCase()}`}
    query={query} placeholder={config.searchPlaceholder}
    actions={actionInSearch ? pageAction : undefined} onSearch={(q, fields) => {
      if (!audit) return setFilters({ q, page: 1 })
      setFilters({ q, page: 1, ...Object.fromEntries(auditFields.map(({ name }) => [name, String(fields.get(name) ?? "").trim()])) })
    }}>
    {audit && auditFields.map(({ name, label, type, ...props }) => <Field key={name} className="min-w-0">
      <FieldLabel htmlFor={`audit-${name}`}>{label}</FieldLabel>
      <Input key={currentFilters[name]} id={`audit-${name}`} name={name} type={type}
        defaultValue={currentFilters[name]} maxLength={type === "text" ? 160 : undefined} {...props} />
    </Field>)}
    {orderPage && <Field className="min-w-0 sm:w-44">
      <FieldLabel htmlFor="workspace-order-status">Status</FieldLabel>
      <WorkspaceCombobox id="workspace-order-status" value={status}
        onValueChange={value => setFilters({ status: value, page: 1 })}
        options={[{ value: "", label: "All statuses" },
          ...["draft", "confirmed", "completed", "cancelled", "partially_returned", "fully_returned"]
            .map(value => ({ value, label: recordLabel(value) }))]} />
    </Field>}
    {inventory && <Field className="min-w-0">
      <Select value={view} onValueChange={value => {
        if (value === "balances" || value === "ledger") setFilters({ view: value, q: "", page: 1 })
      }} items={{ balances: "Balances", ledger: "Order ledger" }}>
        <SelectTrigger aria-label="Inventory view" className="w-full"><SelectValue /></SelectTrigger>
        <SelectContent align="start" alignItemWithTrigger={false} className="min-w-0">
          <SelectGroup>
            <SelectItem value="balances">Balances</SelectItem>
            <SelectItem value="ledger">Order ledger</SelectItem>
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>}
  </WorkspaceSearch>

  return <WorkspaceSheetRoot open={panel !== null} busy={busy} onClose={() => show(null)}>
    <div className="flex flex-col gap-4">
      <WorkspaceTabs {...tabs} label={workspace.label} activePath={workspace.path}
        actions={actionInSearch ? undefined : pageAction} toolbar={searchInTabs ? search : undefined} />
      {importing && owner && <>
        <p className="text-sm text-muted-foreground">Use a file for each step or bring a complete catalog JSON. Preview each step before saving rows to your workspace.</p>
        <CatalogImport key={account.uuid} locations={locations} onImported={() => setRevision(current => current + 1)} />
        <h2 className="mt-2 text-xl font-semibold tracking-tight">Import history</h2>
      </>}
      {workspace.id === "cash" && <>
        <CashDeviceWorkflow key={account.uuid} refresh={setRevision} account={account} />
        <h2 className="text-xl font-semibold tracking-tight">Session history</h2>
      </>}
      {!searchInTabs && search}
      {analytics && <div className="grid max-w-xl gap-2 sm:grid-cols-2">
        <Field><FieldLabel htmlFor="analytics-period">Period</FieldLabel>
          <WorkspaceCombobox id="analytics-period" value={period} onValueChange={value => setFilters({ period: value, page: 1 })}
            options={Object.entries(analyticsPeriods).map(([value, label]) => ({ value, label }))} /></Field>
        <Field><FieldLabel htmlFor="analytics-location">Location</FieldLabel>
          <WorkspaceCombobox id="analytics-location" value={location} onValueChange={value => setFilters({ location: value, page: 1 })}
            options={[{ value: "", label: owner ? "All locations" : "Assigned locations" }, ...locations.map(item => ({ value: item.uuid, label: item.name }))]} /></Field>
      </div>}
      {analytics && typeof loaded?.details?.as_of === "string" && <p className="text-sm text-muted-foreground">
        As of {new Date(loaded.details.as_of).toLocaleString()} · {Number(loaded.details.waiting_devices ?? 0)} devices with records awaiting application
      </p>}
      {report && <dl className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {config.columns.filter(column => ["paid_minor", "order_count", "gross_minor", "refund_minor"].includes(column.key)).map(column => (
          <div className="min-w-0 rounded-xl border bg-card p-4" key={column.key}>
            <dt className="text-sm text-muted-foreground">{column.label}</dt>
            <dd className="mt-1 text-2xl font-semibold tracking-tight tabular-nums wrap-anywhere">{showValue(report, column, currency)}</dd>
          </div>
        ))}
      </dl>}
      {workspace.id === "notifications" && !loaded ? (
        <div className="divide-y rounded-lg border bg-card" role="status" aria-label="Loading notifications">
          {[0, 1, 2].map(row => <div className="p-4" key={row}><Skeleton className="h-4 w-2/3" /></div>)}
        </div>
      ) : workspace.id === "notifications" && loaded && !loaded.error ? (
        loaded.rows.length ? <Accordion className="gap-2" aria-label="Notifications" aria-busy={refreshing}>
          {loaded.rows.map(record => <AccordionItem key={String(record.uuid)} value={String(record.uuid)} className="rounded-lg border bg-card">
            <AccordionTrigger className="items-center gap-3 px-4 py-3 hover:bg-muted/30 hover:no-underline">
              <span className="grid size-8 shrink-0 place-items-center rounded-md bg-secondary text-primary"><Bell className="size-4" aria-hidden /></span>
              <span className="min-w-0 flex-1 truncate group-aria-expanded/accordion-trigger:wrap-anywhere group-aria-expanded/accordion-trigger:whitespace-pre-wrap">{String(record.text ?? "")}</span>
              {!record.read_at && <Badge variant="secondary">Unread</Badge>}
            </AccordionTrigger>
            <AccordionContent className="px-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-xs text-muted-foreground">{showValue(record, { key: "created_time", label: "Received", format: "date" })}</span>
                {record.read_at ? <Badge variant="outline">Read</Badge> : <Button size="sm" variant="outline" disabled={busy}
                  onClick={() => runRowAction(record, "/read", "PATCH", "Notification marked as read.")}>Mark as read</Button>}
              </div>
            </AccordionContent>
          </AccordionItem>)}
        </Accordion> : <Empty className="border bg-card"><EmptyHeader><EmptyDescription>
          {query ? "No notifications match your search." : "No notifications on this page."}
        </EmptyDescription></EmptyHeader></Empty>
      ) : productPage && mobile && !loaded ? (
        <div className="flex flex-col gap-2" role="status" aria-label="Loading products">
          {[0, 1, 2].map(row => <div key={row} aria-hidden="true" className="space-y-2 rounded-lg border bg-card p-3">
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="h-3 w-1/4" />
          </div>)}
        </div>
      ) : productPage && mobile && !!loaded?.rows.length && !loaded.error ? (
        <ul aria-label="Products" aria-busy={refreshing} className="flex flex-col gap-2">
          {loaded.rows.map(record => <li key={String(record.uuid)} className="grid gap-2 rounded-lg border bg-card p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold wrap-anywhere">{productLabel({ name: String(record.name), variant_name: typeof record.variant_name === "string" ? record.variant_name : null })}</p>
                <div className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground tabular-nums">
                  <span>{showValue(record, { key: "price_minor", label: "Price", format: "money" }, currency)}</span>
                  <span>On hand {showValue(record, { key: "stock_on_hand", label: "On hand", format: "stock" })}</span>
                </div>
              </div>
              {recordActivity(record, "is_available")}
            </div>
            <div className="justify-self-end">{recordActions(record, "sm")}</div>
          </li>)}
        </ul>
      ) : (
        <div className={cn(report && "grid items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(16rem,1fr)]")}>
          <div className="min-w-0">
          {analytics && <h2 className="mb-3 text-lg font-semibold">Sales breakdown</h2>}
          <WorkspaceTable label={workspace.label} columns={columns} rows={loaded?.rows} refreshing={refreshing}
            rowKey={(record, index) => String(record.uuid ?? record.currency_code ?? index)}
            error={loaded?.error} onRetry={() => setRevision(current => current + 1)}
            emptyMessage={page > 1 ? "No records on this page." : query || status ? "No records match your search or filters." : "No records found."} />
          </div>
          {report && <section className="rounded-xl border bg-card p-4" aria-label="Order mix">
            <h2 className="text-lg font-semibold">Order mix</h2>
            {Number(report.dine_in_count) > 0 || Number(report.takeaway_count) > 0
              ? <DashboardOrderMix dineIn={Number(report.dine_in_count) || 0} takeaway={Number(report.takeaway_count) || 0} />
              : <p className="mt-2 text-sm text-muted-foreground">No dine-in or takeaway orders in this period.</p>}
          </section>}
        </div>
      )}
      <WorkspacePagination pagination={loaded?.pagination} onPageChange={page => setFilters({ page })} />
      {analytics && owner && Array.isArray(loaded?.details?.staff_sales) && (
        <section aria-labelledby="staff-sales-heading">
          <h2 id="staff-sales-heading" className="mb-3 text-lg font-semibold">Sales by staff</h2>
          <WorkspaceTable label="Sales by staff" rows={loaded.details.staff_sales as RecordRow[]}
            refreshing={refreshing}
            rowKey={row => `${row.creator_id}:${row.currency_code}:${row.currency_exponent}`}
            columns={[
              { key: "staff_name", label: "Staff member", cell: row => String(row.staff_name ?? "—") },
              { key: "order_count", label: "Orders", className: "text-right", cell: row => Number(row.order_count) },
              { key: "sales_minor", label: "Order value", className: "text-right",
                cell: row => showValue(row, { key: "sales_minor", label: "Order value", format: "money" }, currency) },
            ]}
            emptyMessage="No staff or Owner sales in this period." />
        </section>
      )}
    </div>
    {panel && <WorkspaceSheet title={title} description={dialogDescription} busy={busy}
      closeLabel={panel.mode === "view" ? "Close" : undefined}
      actions={panel.mode === "view" ? editLabel && <Button key="edit" disabled={busy} type="button"
        onClick={() => show({ mode: "edit", row: panel.row })}>
        <Pencil aria-hidden data-icon="inline-start" />{editLabel}
      </Button> : <Button key="submit" disabled={busy} type="submit" form="vendor-record-form"
        variant={panel.mode === "delete" || panel.mode === "deactivate" ? "destructive" : "default"}>
        {busy && <Spinner aria-hidden data-icon="inline-start" />}
        {{ create: orderPage ? "Save draft" : "Create", edit: orderPage ? "Save changes" : "Update", delete: "Delete", payment: "Record payment",
          deactivate: "Deactivate", cancel: "Cancel order", return: "Return items", resolve: "Mark reviewed", adjust: "Record adjustment" }[panel.mode]}
      </Button>}>
      <div className="flex flex-col gap-3">
        {problem && <Alert variant="destructive"><AlertDescription>{problem}</AlertDescription></Alert>}
        {orderPage && (panel.mode === "create" || panel.mode === "edit") ? <VendorOrderForm
          key={String(row?.uuid ?? "new")} formId="vendor-record-form" draft={panel.mode === "edit" ? panel.row : undefined}
          onSave={work => run(work, row?.status === "confirmed" ? "Order updated." : "Order draft saved.")} />
          : panel.mode === "create" || panel.mode === "edit" ? <form id="vendor-record-form" onSubmit={save}>
            <VendorRecordEditor fields={config.fields ?? []} row={row} staff={workspace.id === "staff"} />
          </form>
            : panel.mode === "adjust" ? <form id="vendor-record-form" className="space-y-4" onSubmit={event => {
              event.preventDefault()
              const fields = new FormData(event.currentTarget)
              run(async () => {
                await workspaceApi.action("/stock_balances/adjust", "POST", {
                  location: panel.row.location_id, product: panel.row.product_id, reference: panel.reference,
                  kind: fields.get("kind"), quantity: Number(fields.get("quantity")), reason: fields.get("reason"),
                })
              }, "Stock adjustment recorded.")
            }}>
              <WorkspaceRadioField name="kind" label="Adjustment type" defaultValue="count"
                options={[{ value: "count", label: "Physical count" }, { value: "movement", label: "Increase or decrease" }]} />
              <Field><FieldLabel htmlFor="stock-adjust-quantity">Quantity in stock units</FieldLabel>
                <Input id="stock-adjust-quantity" name="quantity" type="number" step={1} required /></Field>
              <Field><FieldLabel htmlFor="stock-adjust-reason">Reason</FieldLabel>
                <Input id="stock-adjust-reason" name="reason" maxLength={200} required /></Field>
            </form>
            : panel.mode === "resolve" ? <form id="vendor-record-form" onSubmit={event => {
              event.preventDefault()
              runRowAction(panel.row, "/resolve", "POST", "Exception reviewed.",
                { note: new FormData(event.currentTarget).get("note") })
            }}>
              <Field><FieldLabel htmlFor="workspace-resolution-note">Resolution note</FieldLabel>
                <Input id="workspace-resolution-note" name="note" maxLength={500} required /></Field>
            </form>
            : panel.mode === "deactivate" ? <form id="vendor-record-form" onSubmit={event => {
              event.preventDefault()
              runRowAction(panel.row, "", "PATCH", "Menu deactivated.", { is_active: false })
            }} />
            : panel.mode === "delete" ? <form id="vendor-record-form" onSubmit={event => {
              event.preventDefault()
              runRowAction(panel.row, "", "DELETE", recordLabel(config.singular) + " deleted.")
            }} />
              : panel.mode === "cancel" ? <form id="vendor-record-form" onSubmit={event => {
                event.preventDefault()
                const reason = String(new FormData(event.currentTarget).get("reason") ?? "").trim()
                runRowAction(panel.row, "/cancel", "POST", "Order cancelled.", { reason_code: "other", reason_note: reason })
              }}>
                <Field><FieldLabel htmlFor="workspace-cancellation-reason">Cancellation reason</FieldLabel>
                  <Textarea id="workspace-cancellation-reason" name="reason" maxLength={500} required /></Field>
              </form>
                : panel.mode === "return" ? <form id="vendor-record-form" onSubmit={event => {
                  event.preventDefault()
                  const fields = new FormData(event.currentTarget)
                  const items = returnable.map(item => ({ item_id: item.id, qty: Number(fields.get("qty-" + item.id)),
                    restock: fields.has("restock-" + item.id) })).filter(item => item.qty > 0)
                  if (!items.length) { setProblem("Enter a quantity for at least one item."); return }
                  const refund = fields.get("refund_minor")
                  runRowAction(panel.row, "/returns", "POST", "Return recorded.", {
                    items, reason_note: fields.get("reason"), ...(refund ? { refund_minor: Number(refund) } : {}),
                  })
                }} className="flex flex-col gap-4">
                  {returnable.map(item => <div key={item.id} className="grid items-end gap-x-3 gap-y-2 rounded-lg border bg-card p-3 sm:grid-cols-[1fr_auto]">
                    <Field><FieldLabel htmlFor={"return-" + item.id}>{item.name}</FieldLabel>
                      <Input className="w-24 tabular-nums" id={"return-" + item.id} name={"qty-" + item.id} type="number" min={0} max={item.qty - item.returned_qty} defaultValue={0} required /></Field>
                    <Field orientation="horizontal" className="w-auto pb-1"><Checkbox id={"restock-" + item.id} name={"restock-" + item.id} />
                      <FieldLabel htmlFor={"restock-" + item.id}>Restock {item.name}</FieldLabel></Field>
                  </div>)}
                  <Field><FieldLabel htmlFor="workspace-return-reason">Return reason</FieldLabel>
                    <Textarea id="workspace-return-reason" name="reason" maxLength={500} /></Field>
                  {owner && <Field><FieldLabel htmlFor="workspace-refund-override">Adjusted refund in minor units</FieldLabel>
                    <Input id="workspace-refund-override" name="refund_minor" type="number" min={0} step={1}
                      placeholder="Use the proportional refund" />
                  </Field>}
                </form>
              : panel.mode === "payment" ? <form id="vendor-record-form" onSubmit={event => {
                event.preventDefault()
                runRowAction(panel.row, "/payments", "POST", "Payment recorded.", { method: new FormData(event.currentTarget).get("method") })
              }} className="flex flex-col gap-4">
                <dl className="flex items-center justify-between gap-3 rounded-lg border bg-background p-4">
                  <dt className="text-sm text-muted-foreground">Order total</dt>
                  <dd className="text-xl font-semibold tabular-nums">{showValue(panel.row, { key: "totals", label: "Total", format: "order-total" }, currency)}</dd>
                </dl>
                <WorkspaceRadioField name="method" label="Payment method" defaultValue="Cash"
                  options={["Cash", "UPI", "Card"].map(method => ({ value: method, label: method }))} />
                <p className="text-sm text-muted-foreground">Record a payment already made to your business.</p>
              </form>
                : <div className="flex flex-col gap-4">
                  <RecordDetails columns={config.columns} row={panel.row} identityKey={identityColumn?.key}
                    pricing={workspace.id === "pricing"} currency={currency} />
                  {cashReviewId && (cashReview?.id !== cashReviewId
                    ? <Skeleton className="h-10" />
                    : cashReview.error
                      ? <Alert variant="destructive"><AlertDescription>{cashReview.error}</AlertDescription></Alert>
                      : <dl className="grid grid-cols-2 gap-3 text-sm">
                        {[{ key: "countedMinor", label: "Counted cash", format: "money" },
                          { key: "expectedMinor", label: "Expected cash", format: "money" },
                          { key: "differenceMinor", label: "Difference", format: "money" },
                          { key: "note", label: "Closing note" }].filter(column => Object.hasOwn(cashReview.result ?? {}, column.key))
                          .map(column => <div key={column.key}><dt className="text-muted-foreground">{column.label}</dt>
                            <dd>{showValue(cashReview.result ?? {}, column as RecordColumn, currency)}</dd></div>)}
                      </dl>)}
                  {orderItems.length > 0 && <div className="overflow-hidden rounded-lg border bg-card">
                    <h3 className="border-b px-4 py-3 font-semibold">Order items</h3>
                    <Table><TableBody>{orderItems.map(item =>
                      <TableRow key={item.id}><TableCell className="whitespace-normal">{item.name}</TableCell><TableCell className="text-right tabular-nums">× {item.qty}</TableCell></TableRow>)}</TableBody></Table>
                  </div>}
                  <div className="flex flex-wrap gap-2">
                    {workspace.id === "devices" && owner && panel.row.status === "pending" &&
                      typeof panel.row.created_by === "string" && typeof panel.row.location_id === "string" &&
                      <Button disabled={busy} onClick={() => run(async () => {
                        await workspaceApi.action("/devices/" + encodeURIComponent(String(panel.row.uuid)) + "/approve", "POST", {
                          user_uuids: [panel.row.created_by], offline_until: new Date(Date.now() + 7 * 86400000).toISOString(),
                        })
                        await workspaceApi.action("/workspace/snapshots", "POST", { location_uuid: panel.row.location_id })
                      }, "Device approved. Prepare the browser from Cash sessions.")}>Approve for registrant</Button>}
                    {workspace.id === "devices" && owner && panel.row.status === "active" &&
                      <Button disabled={busy} variant="outline" onClick={() => run(async () => {
                        await workspaceApi.action("/workspace/snapshots", "POST", { location_uuid: panel.row.location_id })
                      }, "Workspace snapshot published.")}>Publish snapshot</Button>}
                    {workspace.id === "devices" && owner && panel.row.status === "active" &&
                      <Button disabled={busy} variant="outline" onClick={() =>
                        runRowAction(panel.row, "/status", "PATCH", "Device suspended.", { status: "suspended" })}>Suspend device</Button>}
                    {workspace.id === "devices" && owner && panel.row.status !== "retired" &&
                      <Button disabled={busy} variant="outline" onClick={() =>
                        runRowAction(panel.row, "/status", "PATCH", "Device retired.", { status: "retired" })}>Retire device</Button>}
                    {workspace.id === "staff" && owner && panel.row.status === "invited" &&
                      <Button disabled={busy} onClick={() => runRowAction(panel.row, "/invite", "POST", "Invitation queued.")}>Send invitation</Button>}
                    {importing && <Button disabled={busy} variant="outline" onClick={() => void downloadImportReport(panel.row)}>Download row report</Button>}
                    {orderPage && panel.row.status !== "draft" && typeof panel.row.receipt_code === "string" &&
                      <Link to="/bill/$code" params={{ code: panel.row.receipt_code }} className="inline-flex items-center px-2 underline">View bill</Link>}
                    {workspace.id === "menus" && owner && panel.row.is_active === true &&
                      <Button disabled={busy} variant="outline" onClick={() => void publishMenu(panel.row)}>
                        {panel.row.is_published ? "Replace menu link" : "Publish menu"}
                      </Button>}
                    {workspace.id === "menus" && owner && !!panel.row.is_published &&
                      <Button disabled={busy} variant="outline" onClick={() => {
                        setMenuLink(undefined)
                        runRowAction(panel.row, "/publication", "DELETE", "Menu link revoked.")
                      }}>Unpublish menu</Button>}
                    {canToggleAvailability && !owner && <Button variant="outline" disabled={busy} onClick={() =>
                      runRowAction(panel.row, "", "PATCH", "Availability updated.", { is_available: !panel.row.is_available })}>
                      {panel.row.is_available ? "Mark unavailable" : "Mark available"}
                    </Button>}
                    {config.endpoint === "/stock_balances" && (owner || account.permissions?.some(grant =>
                      ["inventory.adjust", "tenant.inventory.adjust"].includes(grant))) &&
                      <Button variant="outline" onClick={() => show({ mode: "adjust", row: panel.row, reference: crypto.randomUUID() })}>Adjust stock</Button>}
                    {orderPage && panel.row.status === "draft" && <Button disabled={busy} onClick={() =>
                      runRowAction(panel.row, "/confirm", "POST", "Order confirmed.", {
                        idempotency_key: String(panel.row.uuid), expected_version: panel.row.updated_time,
                      })}>Confirm order</Button>}
                    {orderPage && ["confirmed", "completed"].includes(String(panel.row.status)) && panel.row.payment_status !== "paid" &&
                      <Button onClick={() => show({ mode: "payment", row: panel.row })}>Record payment</Button>}
                    {orderPage && panel.row.status === "confirmed" && <Button variant="outline" disabled={busy} onClick={() =>
                      runRowAction(panel.row, "/complete", "POST", "Order completed.")}>Complete order</Button>}
                    {orderPage && canCancel && panel.row.status === "confirmed" &&
                      <Button variant="outline" onClick={() => show({ mode: "cancel", row: panel.row })}>Cancel order</Button>}
                    {orderPage && canReturn && returnable.length > 0 && ["completed", "partially_returned"].includes(String(panel.row.status)) &&
                      <Button variant="outline" onClick={() => show({ mode: "return", row: panel.row })}>Return items</Button>}
                    {pendingRefunds.map(refund => <Button key={refund.id} disabled={busy} variant="outline" onClick={() =>
                      runRowAction(panel.row, "/refunds/" + encodeURIComponent(refund.id) + "/settle", "POST", "Refund settlement recorded.")}>
                      Record refund settlement {showValue({ ...panel.row, amount: refund.refund_minor }, { key: "amount", label: "Refund", format: "money" })}
                    </Button>)}
                    {owner && workspace.id === "reconciliation" && !panel.row.resolved_at &&
                      !["negative_stock", "vendor_unavailable", "plan_expired"].includes(String(panel.row.kind)) &&
                      <Button variant="outline" onClick={() => show({ mode: "resolve", row: panel.row })}>Resolve exception</Button>}
                  </div>
                  {workspace.id === "menus" && menuLink && menuLink.menu === panel.row.uuid &&
                    <div className="space-y-2">
                      <Link to="/public-menu/$token" params={{ token: menuLink.token }} className="underline">Open public menu</Link>
                      <ShareQr value={window.location.origin + "/public-menu/" + encodeURIComponent(menuLink.token)} label="Public menu QR code" />
                    </div>}
                </div>}
      </div>
    </WorkspaceSheet>}
  </WorkspaceSheetRoot>
}
