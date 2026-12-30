import { BizlyIcon } from "@/components/bizly-icon"
import { toast } from "@/components/ui/toast"
import { useEffect, useState } from "react"
import { Link } from "@tanstack/react-router"
import { ArrowUpRight, Pencil, Trash2 } from "lucide-react"
import { cn } from "cn"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { buttonVariants } from "@/components/ui/buttonVariants"
import { Checkbox } from "@/components/ui/checkbox"
import { SheetTrigger } from "@/components/ui/sheet"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { WorkspaceSelect } from "@/components/workspace-combobox"
import { LoadingLayout, SkeletonCards, SkeletonRows } from "@/components/loading-layout"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { ShareQr } from "@/components/ui/share-qr"
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table"
import { WorkspaceSheet, WorkspaceSheetRoot } from "@/components/workspace-sheet"
import { VendorOrderForm } from "@/components/pages/vendor-order-form"
import { AnalyticsCharts, ReportChart, type AnalyticsChartData } from "@/components/pages/analytics-charts"
import { DashboardChart } from "@/components/pages/dashboard-chart"
import { DashboardOrderMix } from "@/components/pages/dashboard-order-mix"
import { StructuredRecordEditor, VendorRecordEditor, type StructuredEditorKind } from "@/components/pages/vendor-record-editor"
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
import { editorValues, productLabel, recordLabel, vendorRecords, type RecordColumn, type RecordRow } from "@/config/vendor-records"
import { ApiError, workspaceApi, type PageInfo } from "@/lib/api"
import { downloadImportCsv } from "@/lib/catalog-import"
import type { User } from "@/lib/types"
import { useReceiptRealtime } from "@/hooks/use-receipt-realtime"
import { useOrderActivity } from "@/hooks/use-order-activity"
import { ReportControls } from "@/components/pages/report-controls"
import { referenceDescriptions, referenceMetrics } from "@/config/reference-record-metrics"
import { WorkspaceMetrics } from "@/components/pages/workspace-metrics"
import { WorkspaceFormSection } from "@/components/pages/workspace-form-section"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"

function errorText(error: unknown) {
  return error instanceof ApiError ? error.message : "The request could not be completed."
}

type RecordCurrency = { code: string; exponent: number }

function activityLabel(active: boolean, availability: boolean) {
  if (availability) return active ? "Available" : "Paused"
  return active ? "Active" : "Inactive"
}

function ActivityBadge({ active, availability = false }: { active: boolean; availability?: boolean }) {
  return <Badge variant="status" data-status={active ? "active" : "inactive"}>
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

function RecordDetails({ columns, row, identityKey, activityField, pricing, currency }: {
  columns: readonly RecordColumn[]
  row: RecordRow
  identityKey?: string
  activityField?: "is_active" | "is_available"
  pricing: boolean
  currency?: RecordCurrency
}) {
  const fields = columns.filter(column => column.key !== identityKey && column.key !== activityField &&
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
      {!activityField && (typeof row.is_active === "boolean"
        ? <ActivityBadge active={row.is_active} /> : <Badge variant="outline">Unknown status</Badge>)}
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

function StaffMemberDetails({ row }: { row: RecordRow }) {
  const permissions = Array.isArray(row.permissions)
    ? [...new Set(row.permissions.filter((permission): permission is string => typeof permission === "string")
      .map(permission => permission.replace(/^tenant\./, "")))]
    : []
  const locations = Array.isArray(row.locations) ? row.locations : []
  const discount = typeof row.discount_limit_bps === "number"
    ? new Intl.NumberFormat(undefined, { style: "percent", maximumFractionDigits: 2 }).format(row.discount_limit_bps / 10_000)
    : "—"
  const sections = [
    { title: "Staff details", rows: [
      ["Username", showValue(row, { key: "user_name", label: "Username" })],
      ["Email", showValue(row, { key: "email", label: "Email" })],
      ["Status", typeof row.status === "string"
        ? <Badge variant="status" data-status={row.status}>{recordLabel(row.status)}</Badge> : "—"],
    ] },
    { title: "Account & access", rows: [
      ["Discount limit", discount],
      ["Revenue access", typeof row.revenue_visible === "boolean" ? row.revenue_visible ? "Allowed" : "Restricted" : "—"],
      ["Assigned locations", locations.length ? <ul className="grid gap-0.5">
        {locations.map((location, index) => <li key={index}>{showValue({ location }, { key: "location", label: "Location", format: "reference" })}</li>)}
      </ul> : "No locations assigned"],
    ] },
  ]
  return <div className="staff-record-details">
    {sections.map(({ title, rows }, index) => <WorkspaceFormSection key={title} title={title} muted={index === 1}>
      <dl className="divide-y rounded-lg border bg-card">
        {rows.map(([label, detail]) => <div key={String(label)}
          className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] items-start gap-2 px-2.5 py-1.5">
          <dt className="font-semibold text-muted-foreground">{label}</dt>
          <dd className="text-right font-semibold tabular-nums wrap-anywhere">{detail}</dd>
        </div>)}
      </dl>
    </WorkspaceFormSection>)}
    <WorkspaceFormSection title="Staff permissions">
      {permissions.length ? <ul className="divide-y rounded-lg border bg-card">
        {permissions.map(permission => <li key={permission} className="px-2.5 py-1.5 font-semibold">
          {recordLabel(permission.replace(".", " "))}
        </li>)}
      </ul> : <p className="text-muted-foreground">No additional permissions assigned.</p>}
    </WorkspaceFormSection>
  </div>
}

type RecordPanel = { mode: "create" } |
  { mode: "adjust"; row: RecordRow; reference: string } |
  { mode: "view" | "edit" | "delete" | "deactivate" | "payment" | "cancel" | "return" | "resolve"; row: RecordRow }
type OrderLine = { id: string; name: string; qty: number; returned_qty: number; unit_price_minor?: number }

type WorkspaceFilters = {
  page: number; q: string; status: string; view: "balances" | "ledger"; period: string; location: string
  from: string; through: string; actor: string; action: string; newOrder: boolean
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
  const [productView, setProductView] = useState<"list" | "gallery">("gallery")
  const productGallery = productView === "gallery"
  const analytics = workspace.id === "analytics"
  const importing = workspace.id === "imports"
  const [locations, setLocations] = useState<{ uuid: string; id: number; name: string }[]>([])
  const [currency, setCurrency] = useState<RecordCurrency>()
  const [reportMetric, setReportMetric] = useState("paid")
  const [compare, setCompare] = useState(true)
  const [ledgerSummary, setLedgerSummary] = useState<Record<string, number>>()
  const [cashReview, setCashReview] = useState<{ id: string; result?: RecordRow; error?: string }>()
  const [revision, setRevision] = useState(0)
  const [availabilityRevision, setAvailabilityRevision] = useState(0)
  const [result, setResult] = useState<{ key: string; rows: RecordRow[]; pagination?: PageInfo; details?: RecordRow; error?: string }>()
  const [panel, setPanel] = useState<RecordPanel | null>(orderPage && currentFilters.newOrder ? { mode: "create" } : null)
  const orderActivity = useOrderActivity(orderPage ? "today" : analytics ? period : "", analytics ? location : "", revision)
  const [busy, setBusy] = useState(false)
  const [exportingOrders, setExportingOrders] = useState(false)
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
  const metricSpec = referenceMetrics[workspace.id]
  if ((metricSpec && !showInventoryLedger) || workspace.id === "cash") filters.set("summary", "true")
  if (analytics) {
    filters.set("period", period)
    filters.set("charts", "true")
    if (location) filters.set("location", location)
    if (owner) filters.set("by_staff", "true")
  }
  const url = config.endpoint + (filters.size ? "?" + filters.toString() : "")
  const key = url + "#" + revision
  const loaded = result?.key.startsWith(url + "#") ? result : undefined
  const refreshing = Boolean(loaded && loaded.key !== key)
  const report = analytics && loaded?.rows.length === 1 ? loaded.rows[0] : undefined
  const recordSummary = inventory && showInventoryLedger ? ledgerSummary : loaded?.details?.summary as Record<string, number> | undefined
  const charts = analytics ? loaded?.details?.charts as AnalyticsChartData | undefined : undefined
  const emptyReport = loaded?.rows.length === 0 && charts?.timeline[0]
    ? { ...charts.timeline[0], paid_minor: 0, dine_in_minor: 0, takeaway_minor: 0, order_count: 0 }
    : undefined
  const metricReport = report ?? emptyReport
  const inventoryRows = inventory && view === "balances" ? loaded?.rows ?? [] : []
  const replenishment = new Map<string, number>()
  for (const row of inventoryRows) {
    if (Number(row.quantity) > Number(row.low_stock_threshold ?? 0)) continue
    const categories = Array.isArray(row.product_categories) ? row.product_categories as { name: string }[] : []
    for (const name of new Set(categories.length ? categories.map(category => category.name) : ["Uncategorized"])) {
      replenishment.set(name, (replenishment.get(name) ?? 0) + 1)
    }
  }
  const stockHealth = [
    { label: "Out of stock", value: inventoryRows.filter(row => Number(row.quantity) <= 0).length },
    { label: "Low stock", value: inventoryRows.filter(row => Number(row.quantity) > 0 && Number(row.quantity) <= Number(row.low_stock_threshold)).length },
    { label: "In stock", value: inventoryRows.filter(row => Number(row.quantity) > Math.max(0, Number(row.low_stock_threshold ?? 0))).length },
  ]

  useEffect(() => {
    if (!inventory || !showInventoryLedger) return
    const abort = new AbortController()
    void workspaceApi.list<RecordRow>("/stock_balances?summary=true&limit=1", abort.signal).then(response => {
      if (!abort.signal.aborted) setLedgerSummary(response.key_value?.summary as Record<string, number> | undefined)
    }, () => {
      if (!abort.signal.aborted) setLedgerSummary({})
    })
    return () => abort.abort()
  }, [inventory, showInventoryLedger, revision])

  useEffect(() => {
    const abort = new AbortController()
    void workspaceApi.list<RecordRow>(url, abort.signal).then(
      response => {
        if (!abort.signal.aborted) setResult({ key, rows: response.data, pagination: response.pagination,
          details: response.key_value })
      },
      error => {
        if (!abort.signal.aborted) setResult(current => current?.key === key
          ? current : { key, rows: [], error: errorText(error) })
      },
    )
    return () => abort.abort()
  }, [availabilityRevision, key, url])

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
    if (!next && currentFilters.newOrder) setFilters({ newOrder: false })
  }

  function run(work: () => Promise<void>, message: string) {
    setBusy(true)
    setProblem("")
    void work().then(() => {
      show(null)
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
    setBusy(true)
    setProblem("")
    try {
      const saved = await workspaceApi.update<RecordRow>(config.endpoint, id, { [field]: active })
      const updated = { ...record, ...saved }
      setPanel(current => current && (current.mode === "view" || current.mode === "deactivate") && current.row.uuid === record.uuid
        ? { mode: "view", row: updated } : current)
      setResult(current => current && {
        ...current,
        rows: current.rows.map(row => row.uuid === record.uuid ? { ...row, ...saved } : row),
      })
      if (field === "is_available") setAvailabilityRevision(current => current + 1)
      else setRevision(current => current + 1)
      toast.add({
        title: field === "is_available" ? "Availability updated." : `${recordLabel(config.singular)} ${active ? "activated" : "deactivated"}.`,
        type: "success",
      })
    } catch (error) {
      toast.add({ title: errorText(error), type: "error" })
    } finally {
      setBusy(false)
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
  const structuredKind: StructuredEditorKind | undefined = workspace.id === "products" || workspace.id === "categories" ||
    workspace.id === "menus" || workspace.id === "pricing" || workspace.id === "staff" ? workspace.id : undefined
  const structuredEditor = (panel?.mode === "create" || panel?.mode === "edit") ? structuredKind : undefined
  const staffDetails = workspace.id === "staff" && panel?.mode === "view"
  const editorNote = structuredEditor === "products" && currency
    ? `${(10 ** currency.exponent).toLocaleString()} minor units = 1 ${currency.code}`
    : structuredEditor === "categories" ? "Lower order appears first"
      : structuredEditor === "menus" ? "Empty schedule = all hours"
        : structuredEditor === "pricing" ? "10,000 bps = 100%" : undefined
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
  const activityField = canToggleAvailability && typeof row?.is_available === "boolean" ? "is_available"
    : canEdit && typeof row?.is_active === "boolean" && config.fields?.some(field => field.key === "is_active") ? "is_active" : undefined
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

  function recordActions(record: RecordRow) {
    return <div className="inline-flex items-center gap-1">
      <SheetTrigger render={<Button variant="outline" size="sm" />} onClick={() => show({ mode: "view", row: record })}>
        View<ArrowUpRight aria-hidden data-icon="inline-end" />
      </SheetTrigger>
      {canDelete && <SheetTrigger disabled={busy} render={<Button variant="outline" size="sm"
        className="text-destructive hover:text-destructive" aria-label={`Delete ${String(record.name ?? config.singular)}`} />}
        onClick={() => show({ mode: "delete", row: record })}>
        <Trash2 aria-hidden data-icon="inline-start" />Delete
      </SheetTrigger>}
    </div>
  }

  const tabs = vendorTabs(account, workspace)
  const searchInTabs = Boolean(tabs.pages?.length) && !metricSpec && !importing && workspace.id !== "cash"
  const actionInSearch = !orderPage && !metricSpec && !tabs.pages?.length && config.searchPlaceholder
  const searchInTable = orderPage || Boolean(metricSpec && !inventory && !productPage)
  const pageAction = canEdit || orderPage ? (
    <SheetTrigger render={<Button type="button" />} onClick={() => show({ mode: "create" })}>
      <BizlyIcon name="plus" aria-hidden data-icon="inline-start" /> {orderPage ? "New order" : `Create ${config.singular}`}
    </SheetTrigger>
  ) : workspace.id === "notifications" ? (
    <Button type="button" variant="outline" disabled={busy} onClick={() => run(async () => {
      await workspaceApi.action("/notifications/read-all", "PATCH")
    }, "Notifications marked as read.")}>{busy && <Spinner aria-hidden />}Mark all as read</Button>
  ) : null

  async function exportOrders() {
    setExportingOrders(true)
    try {
      const filters = new URLSearchParams({ q: query })
      if (status) filters.set("status", status)
      const rows = await workspaceApi.all<RecordRow>("/orders?" + filters)
      downloadImportCsv("orders.csv", ["Order", "Customer", "Location", "Type", "Total", "Payment", "Status", "Created"], rows.map(item => [
        item.order_number ?? "Draft", item.customer_name ?? "Walk-in", (item.location as { name?: string } | null)?.name,
        recordLabel(String(item.order_type)), showValue(item, { key: "totals", label: "Total", format: "order-total" }),
        recordLabel(String(item.payment_status)), recordLabel(String(item.status)), item.created_time,
      ]))
    } catch (error) {
      toast.add({ title: errorText(error), type: "error" })
    } finally {
      setExportingOrders(false)
    }
  }

  const productViewControl = <ToggleGroup aria-label="Product catalog view" className="view-switch" variant="outline" size="sm" spacing={1} value={[productGallery ? "gallery" : "list"]}
        onValueChange={values => { if (values[0] === "list" || values[0] === "gallery") setProductView(values[0]) }}>
        <ToggleGroupItem value="list" aria-label="List"><BizlyIcon name="list" aria-hidden data-icon="inline-start" /><span>List</span></ToggleGroupItem>
        <ToggleGroupItem value="gallery" aria-label="Gallery"><BizlyIcon name="grid" aria-hidden data-icon="inline-start" /><span>Gallery</span></ToggleGroupItem>
      </ToggleGroup>

  const search = config.searchPlaceholder && <WorkspaceSearch key={config.endpoint} live={!audit} label={`Search ${workspace.label.toLowerCase()}`}
    query={query} placeholder={config.searchPlaceholder}
    actions={orderPage && (owner || account.revenue_visible)
      ? <Button type="button" variant="outline" disabled={exportingOrders} onClick={() => void exportOrders()}>
        <BizlyIcon name="download" data-icon="inline-start" />Export
      </Button> : productPage ? productViewControl : actionInSearch ? pageAction : undefined} onSearch={(q, fields) => {
      if (!audit) return setFilters({ q, page: 1 })
      setFilters({ q, page: 1, ...Object.fromEntries(auditFields.map(({ name }) => [name, String(fields.get(name) ?? "").trim()])) })
    }}>
    {audit && auditFields.map(field => <Field key={field.name} className="min-w-0">
      <FieldLabel htmlFor={`audit-${field.name}`}>{field.label}</FieldLabel>
      <Input key={currentFilters[field.name]} id={`audit-${field.name}`} name={field.name} type={field.type}
        defaultValue={currentFilters[field.name]} maxLength={field.type === "text" ? 160 : undefined}
        placeholder={"placeholder" in field ? field.placeholder : undefined} />
    </Field>)}
    {orderPage && <Field className="min-w-0 sm:w-44">
      <FieldLabel htmlFor="workspace-order-status" className="sr-only">Status</FieldLabel>
      <WorkspaceSelect id="workspace-order-status" placeholder="All statuses" value={status}
        onValueChange={value => setFilters({ status: value, page: 1 })}
        options={[{ value: "", label: "All statuses" },
          ...["draft", "confirmed", "completed", "cancelled", "partially_returned", "fully_returned"]
            .map(value => ({ value, label: recordLabel(value) }))]} />
    </Field>}
  </WorkspaceSearch>

  const viewActions = panel?.mode === "view" ? <>
    {editLabel && <Button disabled={busy} type="button" onClick={() => show({ mode: "edit", row: panel.row })}>
      <Pencil aria-hidden data-icon="inline-start" />{editLabel}
    </Button>}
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
      <Link to="/bill/$code" params={{ code: panel.row.receipt_code }} className={buttonVariants({ variant: "outline", size: "sm" })}>View bill</Link>}
    {workspace.id === "menus" && owner && panel.row.is_active === true &&
      <Button disabled={busy} variant="outline" onClick={() => void publishMenu(panel.row)}>
        {panel.row.is_published ? "Replace menu link" : "Publish menu"}
      </Button>}
    {workspace.id === "menus" && owner && !!panel.row.is_published &&
      <Button disabled={busy} variant="outline" onClick={() => {
        setMenuLink(undefined)
        runRowAction(panel.row, "/publication", "DELETE", "Menu link revoked.")
      }}>Unpublish menu</Button>}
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
  </> : undefined

  return <WorkspaceSheetRoot open={panel !== null} busy={busy} onClose={() => show(null)}>
    <div className="workspace-stack flex flex-col">
      <WorkspaceTabs {...tabs} label={workspace.label} activePath={workspace.path}
        description={referenceDescriptions[workspace.id]}
        actions={actionInSearch ? undefined : pageAction} toolbar={searchInTabs ? search : undefined} />
      {orderPage && <WorkspaceMetrics label="Order activity" metrics={[
        { label: "Today’s orders", icon: "bag", value: orderActivity?.failed ? "—" : orderActivity?.summary?.today, detail: "Orders created today" },
        { label: "Awaiting completion", icon: "clock", value: orderActivity?.failed ? "—" : orderActivity?.summary?.open, detail: "Confirmed or draft" },
        { label: "Completed today", icon: "check", value: orderActivity?.failed ? "—" : orderActivity?.summary?.completed_today, detail: "Ready for reporting" },
        { label: "Cancelled today", icon: "receipt", value: orderActivity?.failed ? "—" : orderActivity?.summary?.cancelled_today, detail: "Cancelled orders" },
      ]} />}
      {metricSpec && <WorkspaceMetrics compact={!inventory} label={workspace.label + " summary"}
        metrics={metricSpec.map(([key, label, icon, detail]) => ({ label, icon, detail, value: recordSummary?.[key] ?? (loaded?.error || recordSummary ? "—" : undefined) }))} />}
      {importing && owner && <>
        <p className="text-sm text-muted-foreground">Use a file for each step or bring a complete catalog JSON. Preview each step before saving rows to your workspace.</p>
        <CatalogImport key={account.uuid} locations={locations} onImported={() => setRevision(current => current + 1)} />
        <h2 className="mt-2 text-xl font-semibold tracking-tight">Import history</h2>
      </>}
      {workspace.id === "cash" && <>
        <CashDeviceWorkflow key={account.uuid} refresh={setRevision} account={account} />
        {recordSummary && <ReportChart title="Session statuses">
          <DashboardChart kind="donut" label="Accessible cash sessions" rows={[
            { label: "Open", value: recordSummary.open }, { label: "Closed", value: recordSummary.closed },
          ]} />
        </ReportChart>}
        <h2 className="text-xl font-semibold tracking-tight">Session history</h2>
      </>}
      {!searchInTabs && !searchInTable && !inventory && search}
      {analytics && <ReportControls prefix="analytics" heading={<h2>Performance report</h2>} period={period} onPeriod={value => setFilters({ period: value, page: 1 })}
          location={location} onLocation={value => setFilters({ location: value, page: 1 })}
          locations={[{ value: "", label: owner ? "All locations" : "Assigned locations" },
            ...locations.map(item => ({ value: item.uuid, label: item.name }))]}
          metric={reportMetric} onMetric={setReportMetric} compare={compare} onCompare={setCompare}
          exportRows={charts?.timeline} />}
      {analytics && typeof loaded?.details?.as_of === "string" && <p className="text-sm text-muted-foreground">
        As of {new Date(loaded.details.as_of).toLocaleString()} · {Number(loaded.details.waiting_devices ?? 0)} devices with records awaiting application
      </p>}
      {analytics && <WorkspaceMetrics label="Trading metrics" metrics={[
        { label: "Paid sales", icon: "wallet", value: metricReport ? String(showValue(metricReport, { key: "paid_minor", label: "Paid sales", format: "money" }, currency)) : loaded ? "—" : undefined, detail: "Recorded payments" },
        { label: "Total orders", icon: "bag", value: orderActivity?.summary?.period_total ?? (orderActivity?.failed ? "—" : undefined), detail: "Orders created in this period" },
        { label: "Average order", icon: "chart", value: metricReport ? String(showValue({ ...metricReport,
          average: (Number(metricReport.dine_in_minor) + Number(metricReport.takeaway_minor)) / Math.max(1, Number(metricReport.order_count)),
        }, { key: "average", label: "Average order", format: "money" }, currency)) : loaded ? "—" : undefined, detail: "Confirmed sales" },
        { label: "Open orders", icon: "clock", value: orderActivity?.summary?.period_open ?? (orderActivity?.failed ? "—" : undefined), detail: "Awaiting completion" },
      ]} />}
      {charts && <AnalyticsCharts data={charts} hourly={period === "today"} detail metric={reportMetric} compare={compare}
        orderMix={report ? <DashboardOrderMix dineIn={Number(report.dine_in_count)} takeaway={Number(report.takeaway_count)} /> : undefined}
        currency={report ? { currency_code: String(report.currency_code), currency_exponent: Number(report.currency_exponent) } : undefined} />}
      {!!inventoryRows.length && <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        <ReportChart title="Stock health" detail="Stock balances on this results page.">
          <DashboardChart kind="donut" label="Stock health" rows={stockHealth} />
        </ReportChart>
        <ReportChart title="Replenishment by category" detail="Balances at or below their stock threshold on this page.">
          <DashboardChart label="Replenishment by category" rows={Array.from(replenishment, ([label, value]) => ({ label, value }))
            .sort((left, right) => right.value - left.value).slice(0, 8)} />
        </ReportChart>
      </div>}
      {inventory && <>
        <ToggleGroup aria-label="Inventory view" value={[view]} variant="outline" className="self-start" onValueChange={values => {
          if (values[0] === "balances" || values[0] === "ledger") setFilters({ view: values[0], q: "", page: 1 })
        }}>
          <ToggleGroupItem value="balances">Stock balances</ToggleGroupItem>
          <ToggleGroupItem value="ledger">Connected order ledger</ToggleGroupItem>
        </ToggleGroup>
        {search}
      </>}
      {workspace.id === "notifications" && !loaded ? (
        <LoadingLayout label="Loading notifications"><SkeletonRows count={3} /></LoadingLayout>
      ) : workspace.id === "notifications" && loaded && !loaded.error ? (
        loaded.rows.length ? <Accordion className="gap-2" aria-label="Notifications" aria-busy={refreshing}>
          {loaded.rows.map(record => <AccordionItem key={String(record.uuid)} value={String(record.uuid)} className="rounded-lg border bg-card">
            <AccordionTrigger className="items-center gap-3 px-4 py-3 hover:bg-muted/30 hover:no-underline">
              <span className="grid size-8 shrink-0 place-items-center rounded-md bg-secondary text-primary"><BizlyIcon name="bell" className="size-4" aria-hidden /></span>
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
      ) : productPage && productGallery && !loaded ? (
        <LoadingLayout label="Loading products"><SkeletonCards image columns="workspace-record-gallery" count={6} /></LoadingLayout>
      ) : productPage && productGallery && !!loaded?.rows.length && !loaded.error ? (
        <ul aria-label="Products" aria-busy={refreshing} className="workspace-record-gallery grid">
          {loaded.rows.map(record => <li key={String(record.uuid)} className="workspace-product-card grid overflow-hidden border bg-card">
            {typeof record.image_url === "string" && record.image_url && <img src={record.image_url} alt="" loading="lazy"
              referrerPolicy="no-referrer" className="workspace-product-image w-full object-cover" />}
            {!(typeof record.image_url === "string" && record.image_url) && <div className="workspace-product-image grid place-items-center bg-muted text-muted-foreground"><BizlyIcon name="box" /></div>}
            <div className="workspace-product-copy">
              <div className="min-w-0">
                {typeof record.sku === "string" && record.sku && <small>{record.sku}</small>}
                <p className="font-bold wrap-anywhere">{productLabel({ name: String(record.name), variant_name: typeof record.variant_name === "string" ? record.variant_name : null })}</p>
                <div className="flex flex-wrap items-baseline gap-x-2 text-xs text-muted-foreground tabular-nums">
                  <span>{showValue(record, { key: "price_minor", label: "Price", format: "money" }, currency)}</span>
                  <span>On hand {showValue(record, { key: "stock_on_hand", label: "On hand", format: "stock" })}</span>
                </div>
              </div>
              {typeof record.is_available === "boolean" && <ActivityBadge active={record.is_available} availability />}
            </div>
            <div className="workspace-product-actions [&>div]:flex-wrap">{recordActions(record)}</div>
          </li>)}
        </ul>
      ) : (
        <div className="min-w-0">
          {analytics && <h2 className="mb-3 text-lg font-semibold">Financial breakdown</h2>}
          <WorkspaceTable label={workspace.label} columns={columns} rows={loaded?.rows} refreshing={refreshing}
            toolbar={searchInTable ? search : undefined}
            rowKey={(record, index) => String(record.uuid ?? record.currency_code ?? index)}
            error={loaded?.error} onRetry={() => setRevision(current => current + 1)}
            emptyMessage={page > 1 ? "No records on this page." : query || status ? "No records match your search or filters." : "No records found."} />
        </div>
      )}
      <WorkspacePagination pagination={loaded?.pagination} onPageChange={page => setFilters({ page })} />
      {analytics && owner && Array.isArray(loaded?.details?.staff_sales) && (
        <section aria-labelledby="staff-sales-heading">
          <h2 id="staff-sales-heading" className="mb-3 text-lg font-semibold">Sales by staff</h2>
          {report && <DashboardChart label="Sales by staff" rows={(loaded.details.staff_sales as RecordRow[])
            .filter(row => row.currency_code === report.currency_code && row.currency_exponent === report.currency_exponent)
            .map(row => ({ label: String(row.staff_name ?? "Unknown"), value: Number(row.sales_minor) }))
            .sort((first, second) => second.value - first.value).slice(0, 8)}
            format={value => String(showValue({ ...report, value }, { key: "value", label: "Order value", format: "money" }, currency))} />}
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
    {orderPage && (panel?.mode === "create" || panel?.mode === "edit") ? <VendorOrderForm
      key={String(row?.uuid ?? "new")} formId="vendor-record-form" draft={panel.mode === "edit" ? panel.row : undefined}
      busy={busy}
      onSave={work => run(work, row?.status === "confirmed" ? "Order updated." : "Order draft saved.")}
      renderSheet={(body, actions) => <WorkspaceSheet title={title} description={dialogDescription} busy={busy}
        className="workspace-checkout-sheet" actions={actions} closeLabel="Cancel">
        <div className="flex flex-col gap-3">
          {problem && <Alert variant="destructive"><AlertDescription>{problem}</AlertDescription></Alert>}
          {body}
        </div>
      </WorkspaceSheet>} /> : panel && <WorkspaceSheet title={title} description={dialogDescription} busy={busy}
      className={structuredEditor || staffDetails ? "workspace-record-form-sheet" : undefined} footerNote={editorNote}
      closeLabel={panel.mode === "view" ? "Close" : undefined}
      onCancel={panel.mode === "deactivate" ? () => show({ mode: "view", row: panel.row }) : undefined}
      actions={panel.mode === "view" ? viewActions : <Button key="submit" disabled={busy} type="submit" form="vendor-record-form"
        variant={panel.mode === "delete" || panel.mode === "deactivate" ? "destructive" : "default"}>
        {busy && <Spinner aria-hidden data-icon="inline-start" />}
        {{ create: "Create", edit: "Update", delete: "Delete", payment: "Record payment",
          deactivate: "Deactivate", cancel: "Cancel order", return: "Return items", resolve: "Mark reviewed", adjust: "Record adjustment" }[panel.mode]}
      </Button>}>
      <div className="flex flex-col gap-3">
        {problem && <Alert variant="destructive"><AlertDescription>{problem}</AlertDescription></Alert>}
        {panel.mode === "create" || panel.mode === "edit" ? <form id="vendor-record-form" key={String(row?.uuid ?? "new")} onSubmit={save}>
            {structuredEditor ? <StructuredRecordEditor kind={structuredEditor} fields={config.fields ?? []} row={row} currency={currency} />
              : <VendorRecordEditor fields={config.fields ?? []} row={row} />}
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
                <Input id="stock-adjust-quantity" placeholder="Enter stock units" name="quantity" type="number" step={1} required /></Field>
              <Field><FieldLabel htmlFor="stock-adjust-reason">Reason</FieldLabel>
                <Input id="stock-adjust-reason" placeholder="e.g. Stocktake correction" name="reason" maxLength={200} required /></Field>
            </form>
            : panel.mode === "resolve" ? <form id="vendor-record-form" onSubmit={event => {
              event.preventDefault()
              runRowAction(panel.row, "/resolve", "POST", "Exception reviewed.",
                { note: new FormData(event.currentTarget).get("note") })
            }}>
              <Field><FieldLabel htmlFor="workspace-resolution-note">Resolution note</FieldLabel>
                <Input id="workspace-resolution-note" placeholder="Describe how it was resolved" name="note" maxLength={500} required /></Field>
            </form>
            : panel.mode === "deactivate" ? <form id="vendor-record-form" onSubmit={event => {
              event.preventDefault()
              void updateActivity(panel.row, "is_active", false)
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
                  <Textarea id="workspace-cancellation-reason" placeholder="Describe why the order was cancelled" name="reason" maxLength={500} required /></Field>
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
                      <Input className="w-24 tabular-nums" id={"return-" + item.id} placeholder="Enter return quantity" name={"qty-" + item.id} type="number" min={0} max={item.qty - item.returned_qty} defaultValue={0} required /></Field>
                    <Field orientation="horizontal" className="w-auto pb-1"><Checkbox id={"restock-" + item.id} name={"restock-" + item.id} />
                      <FieldLabel htmlFor={"restock-" + item.id}>Restock {item.name}</FieldLabel></Field>
                  </div>)}
                  <Field><FieldLabel htmlFor="workspace-return-reason">Return reason</FieldLabel>
                    <Textarea id="workspace-return-reason" placeholder="Describe why the items were returned" name="reason" maxLength={500} /></Field>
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
                : staffDetails ? <StaffMemberDetails row={panel.row} /> : <div className="flex flex-col gap-4">
                  {orderPage && <div className="order-detail-summary">
                    <strong>{showValue(panel.row, { key: "totals", label: "Total", format: "order-total" }, currency)}</strong>
                    <Badge variant="status" data-status={String(panel.row.status)}>{recordLabel(String(panel.row.status))}</Badge>
                  </div>}
                  {activityField && <Field orientation="horizontal" data-disabled={busy || undefined}
                    className={activityField === "is_available" ? undefined : "justify-between rounded-lg border px-3 py-2"}>
                    <FieldLabel htmlFor="workspace-record-status">{activityField === "is_available" ? "Available" : "Status"}</FieldLabel>
                    <span className="flex items-center gap-2">
                      {activityField === "is_active" && <span aria-hidden="true">{activityLabel(panel.row.is_active === true, false)}</span>}
                      <Switch id="workspace-record-status" disabled={busy} checked={panel.row[activityField] === true}
                        onCheckedChange={active => {
                          if (!active && workspace.id === "menus" && panel.row.is_published === true) {
                            show({ mode: "deactivate", row: panel.row })
                          } else void updateActivity(panel.row, activityField, active)
                        }} />
                    </span>
                  </Field>}
                  <RecordDetails columns={orderPage ? config.columns.filter(column => !["totals", "status"].includes(column.key)) : config.columns}
                    row={panel.row} identityKey={orderPage ? undefined : identityColumn?.key}
                    activityField={activityField}
                    pricing={workspace.id === "pricing"} currency={currency} />
                  {cashReviewId && (cashReview?.id !== cashReviewId
                    ? <LoadingLayout label="Loading cash review"><SkeletonRows count={2} /></LoadingLayout>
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
                  {cashReviewId && cashReview?.id === cashReviewId && Array.isArray(cashReview.result?.movements) && (
                    <ReportChart title="Cash movements">
                      <DashboardChart label="Cash movements by type"
                        rows={(cashReview.result.movements as { kind: string; delta: number }[])
                          .map(({ kind, delta }) => ({ label: recordLabel(kind), value: delta }))}
                        format={value => String(showValue({ value }, { key: "value", label: "Amount", format: "money" }, currency))} />
                    </ReportChart>
                  )}
                  {orderItems.length > 0 && <div className="overflow-hidden rounded-lg border bg-card">
                    <h3 className="border-b px-4 py-3 font-semibold">Order items</h3>
                    <Table><TableBody>{orderItems.map(item =>
                      <TableRow key={item.id}><TableCell className="whitespace-normal">{item.name} × {item.qty}</TableCell>
                        <TableCell className="text-right tabular-nums">{item.unit_price_minor === undefined ? "—" : showValue({
                          ...panel.row, line_total: item.unit_price_minor * item.qty,
                        }, { key: "line_total", label: "Item amount", format: "money" }, currency)}</TableCell></TableRow>)}</TableBody></Table>
                  </div>}
                  {orderPage && panel.row.totals !== null && typeof panel.row.totals === "object" && <dl className="checkout-totals grid gap-2">
                    {Object.entries({ subtotal_minor: "Subtotal", discount_minor: "Discount", tax_minor: "Tax", charge_minor: "Charges", grand_minor: "Total" }).map(([key, label]) =>
                      <div key={key} className="flex justify-between gap-3"><dt>{label}</dt><dd className="font-semibold">
                        {showValue({ ...panel.row, ...panel.row.totals as RecordRow }, { key, label, format: "money" }, currency)}
                      </dd></div>)}
                  </dl>}
                  {workspace.id === "menus" && panel.row.is_published === true && menuLink && menuLink.menu === panel.row.uuid &&
                    <div className="space-y-2">
                      <Link to="/public-menu/$token" params={{ token: menuLink.token }} className="underline">Open public menu</Link>
                      <ShareQr value={window.location.origin + "/public-menu/" + encodeURIComponent(menuLink.token)} label="Public menu QR code" />
                    </div>}
                </div>}
      </div>
    </WorkspaceSheet>}
  </WorkspaceSheetRoot>
}
