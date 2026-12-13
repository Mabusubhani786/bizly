import { useEffect, useState } from "react"
import { Link } from "@tanstack/react-router"
import { Plus } from "lucide-react"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Checkbox } from "@/components/ui/checkbox"
import { Drawer } from "@/components/ui/drawer"
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Skeleton } from "@/components/ui/skeleton"
import { ShareQr } from "@/components/ui/share-qr"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { WorkspaceDrawer } from "@/components/pages/workspace-drawer"
import { VendorOrderForm } from "@/components/pages/vendor-order-form"
import { VendorRecordEditor } from "@/components/pages/vendor-record-editor"
import { CashDeviceWorkflow } from "@/components/pages/cash-device-workflow"
import { type WorkspacePage } from "@/config/menu"
import { analyticsPeriods, editorValues, recordLabel, vendorRecords, type RecordColumn, type RecordRow } from "@/config/vendor-records"
import { ApiError, listWorkspaceRecords, saveWorkspaceRecord } from "@/lib/api"
import type { User } from "@/lib/types"
import { useReceiptRealtime } from "@/hooks/use-receipt-realtime"

function errorText(error: unknown) {
  return error instanceof ApiError ? error.message : "The request could not be completed."
}

function showValue(row: RecordRow, column: RecordColumn, currency?: { code: string; exponent: number }) {
  const raw = row[column.key]
  if (raw == null || raw === "") return "—"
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
  if (column.format === "money") {
    const code = typeof row.currency_code === "string" ? row.currency_code : currency?.code
    const exponent = typeof row.currency_exponent === "number" ? row.currency_exponent : currency?.exponent
    if (code && exponent !== undefined && Number.isFinite(Number(raw))) {
      return new Intl.NumberFormat(undefined, { style: "currency", currency: code }).format(Number(raw) / 10 ** exponent)
    }
    return String(raw) + " minor units"
  }
  return typeof raw === "string" || typeof raw === "number" ? String(raw) : "—"
}

type RecordPanel = { mode: "create" } | { mode: "import" } | { mode: "view" | "edit" | "delete" | "payment" | "cancel" | "return" | "resolve"; row: RecordRow }
type OrderLine = { id: string; name: string; qty: number; returned_qty: number }

export function VendorWorkspacePage({ workspace, account }: { workspace: WorkspacePage; account: User }) {
  const config = vendorRecords[workspace.id]
  const owner = account.role_code === "VENDOR_OWNER"
  const orderPage = workspace.id === "orders"
  const analytics = workspace.id === "analytics"
  const importing = workspace.id === "imports"
  const [page, setPage] = useState(1)
  const [query, setQuery] = useState("")
  const [period, setPeriod] = useState("today")
  const [location, setLocation] = useState("")
  const [locations, setLocations] = useState<{ uuid: string; id: number; name: string }[]>([])
  const [currency, setCurrency] = useState<{ code: string; exponent: number }>()
  const [cashReview, setCashReview] = useState<{ id: string; result?: RecordRow; error?: string }>()
  const [revision, setRevision] = useState(0)
  const [result, setResult] = useState<{ key: string; rows: RecordRow[]; pages: number; details?: RecordRow; error?: string }>()
  const [panel, setPanel] = useState<RecordPanel | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState("")
  const [problem, setProblem] = useState("")
  const [menuLink, setMenuLink] = useState<{ menu: string; token: string }>()
  const canEdit = owner && !!config.fields?.length
  const cashReviewId = workspace.id === "cash" && panel?.mode === "view" ? String(panel.row.uuid) : ""
  useReceiptRealtime(orderPage || analytics || ["cash", "inventory", "reconciliation"].includes(workspace.id),
    account.uuid, analytics ? location : "", setRevision)

  const filters = new URLSearchParams(config.filters)
  if (!config.unpaginated) {
    filters.set("page", String(page))
    filters.set("limit", "25")
  }
  if (query && config.searchable) filters.set("q", query)
  if (analytics) {
    filters.set("period", period)
    if (location) filters.set("location", location)
  }
  const url = config.endpoint + (filters.size ? "?" + filters.toString() : "")
  const key = url + "#" + revision
  const loaded = result?.key.startsWith(url + "#") ? result : undefined

  useEffect(() => {
    const abort = new AbortController()
    void listWorkspaceRecords<RecordRow>(url, abort.signal).then(
      response => {
        if (!abort.signal.aborted) setResult({ key, rows: response.data, pages: response.pagination?.total_page_count ?? 1,
          details: response.key_value })
      },
      error => {
        if (!abort.signal.aborted) setResult({ key, rows: [], pages: 0, error: errorText(error) })
      },
    )
    return () => abort.abort()
  }, [key, url])

  useEffect(() => {
    const abort = new AbortController()
    if (analytics || importing) {
      void listWorkspaceRecords<{ uuid: string; id: number; name: string }>("/locations", abort.signal)
        .then(response => { if (!abort.signal.aborted) setLocations(response.data) }).catch(() => {})
    }
    if (workspace.id === "products" || workspace.id === "cash") {
      void listWorkspaceRecords<{ currency_code: string; currency_exponent: number }>("/business", abort.signal)
        .then(response => {
          const settings = response.data[0]
          if (settings && !abort.signal.aborted) setCurrency({ code: settings.currency_code, exponent: settings.currency_exponent })
        }).catch(() => {})
    }
    return () => abort.abort()
  }, [analytics, importing, workspace.id])

  useEffect(() => {
    if (!cashReviewId) return
    const abort = new AbortController()
    void listWorkspaceRecords<RecordRow>("/cash_sessions/" + encodeURIComponent(cashReviewId) + "/review", abort.signal)
      .then(response => {
        if (!abort.signal.aborted) setCashReview({ id: cashReviewId, result: response.data[0] ?? {} })
      }).catch(error => {
        if (!abort.signal.aborted) setCashReview({ id: cashReviewId, error: errorText(error) })
      })
    return () => abort.abort()
  }, [cashReviewId])

  function show(next: RecordPanel | null) {
    setProblem("")
    setNotice("")
    setPanel(next)
  }

  function run(work: () => Promise<void>, message: string) {
    setBusy(true)
    setProblem("")
    setNotice("")
    void work().then(() => {
      setPanel(null)
      setNotice(message)
      setRevision(current => current + 1)
    }, error => setProblem(errorText(error))).finally(() => setBusy(false))
  }

  function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!panel || !config.fields) return
    const fields = config.fields.filter(field => !(panel.mode === "edit" && field.createOnly))
    const values = editorValues(new FormData(event.currentTarget), fields, workspace.id === "staff")
    if (panel.mode === "create" && workspace.id === "staff") values.role_code = "VENDOR_STAFF"
    const editing = panel.mode === "edit"
    const path = editing ? config.endpoint + "/" + encodeURIComponent(String(panel.row.uuid)) : config.endpoint
    run(async () => { await saveWorkspaceRecord(path, editing ? "PATCH" : "POST", values) },
      recordLabel(config.singular) + " saved.")
  }

  function runRowAction(row: RecordRow, suffix: string, method: "POST" | "PATCH" | "DELETE", message: string, values?: RecordRow) {
    const path = config.endpoint + "/" + encodeURIComponent(String(row.uuid)) + suffix
    run(async () => { await saveWorkspaceRecord(path, method, values) }, message)
  }

  function importFile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const file = fields.get("file")
    if (!(file instanceof File) || !file.size || file.size > 512 * 1024) {
      setProblem("Choose a CSV or XLSX file up to 512 KB.")
      return
    }
    const site = fields.get("location_uuid")
    run(async () => {
      const bytes = new Uint8Array(await file.arrayBuffer())
      const content = btoa(Array.from(bytes, value => String.fromCharCode(value)).join(""))
      await saveWorkspaceRecord("/import_batches", "POST", {
        entity: fields.get("entity"), filename: file.name, content, ...(site ? { location_uuid: site } : {}),
      })
    }, "Import completed. Open the batch to download its row report.")
  }

  async function downloadImportReport(record: RecordRow) {
    setBusy(true)
    setProblem("")
    try {
      const response = await listWorkspaceRecords<RecordRow>("/import_batches/" + encodeURIComponent(String(record.uuid)) + "/rows")
      const columns = ["row_number", "natural_key", "target_id", "error"]
      const cell = (value: unknown) => {
        const text = String(value ?? "")
        return '"' + (/^[=+@\-\s]/.test(text) ? "'" : "") + text.replaceAll('"', '""') + '"'
      }
      const report = [columns.join(","), ...response.data.map(row => columns.map(key => cell(row[key])).join(","))].join("\r\n")
      const url = URL.createObjectURL(new Blob([report], { type: "text/csv;charset=utf-8" }))
      const link = document.createElement("a")
      link.download = "import-report.csv"
      link.href = url
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (error) { setProblem(errorText(error)) }
    finally { setBusy(false) }
  }

  async function publishMenu(record: RecordRow) {
    setBusy(true)
    setProblem("")
    try {
      const menu = String(record.uuid)
      const publication = await saveWorkspaceRecord("/menus/" + encodeURIComponent(menu) + "/publish", "POST")
      const token = String(publication.public_path).split("/").at(-1)
      if (!token) throw new Error("Missing publication token")
      setMenuLink({ menu, token })
      setPanel({ mode: "view", row: { ...record, is_published: true } })
      setRevision(current => current + 1)
    } catch (error) { setProblem(errorText(error)) }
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
  const title = panel?.mode === "import" ? "Import catalog or stock" : panel?.mode === "create" ? orderPage ? "Create order" : "Create " + config.singular
    : panel?.mode === "edit" ? "Edit " + config.singular : panel?.mode === "delete" ? "Delete " + config.singular
      : panel?.mode === "payment" ? "Record payment" : panel?.mode === "cancel" ? "Cancel order"
        : panel?.mode === "return" ? "Return items" : panel?.mode === "resolve" ? "Resolve exception"
          : recordLabel(config.singular) + " details"
  const dialogDescription = panel?.mode === "delete" ? "This record will be removed from the active workspace."
    : panel?.mode === "create" && orderPage ? "Add products and save an order draft."
      : panel?.mode === "payment" ? "Record the payment method used for this order."
        : panel?.mode === "cancel" ? "Enter a reason to cancel this order."
          : panel?.mode === "return" ? "Enter the quantities being returned and whether to restock them."
            : panel?.mode === "view" ? "Review this workspace record." : "Enter the details, then save."
  const canToggleAvailability = workspace.id === "products" && (owner ||
    account.permissions?.some(grant => grant === "catalog.edit" || grant === "tenant.catalog.edit"))
  const canCancel = owner || account.permissions?.some(grant => ["order.cancel", "tenant.order.cancel"].includes(grant))
  const canReturn = owner || account.permissions?.some(grant => ["order.return", "tenant.order.return"].includes(grant))

  return <Drawer swipeDirection="right" open={panel !== null} onOpenChange={open => { if (!open && !busy) show(null) }}>
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">{workspace.label}</h1>
        {importing && owner ? <Button onClick={() => show({ mode: "import" })}>Import file</Button>
          : canEdit || orderPage ? <Button onClick={() => show({ mode: "create" })}>
          <Plus /> Create {config.singular}
        </Button> : workspace.id === "notifications" ? <Button variant="outline" disabled={busy} onClick={() => run(async () => {
          await saveWorkspaceRecord("/notifications/read-all", "PATCH")
        }, "Notifications marked as read.")}>Mark all as read</Button> : null}
      </div>
      {!panel && problem && <Alert variant="destructive"><AlertDescription>{problem}</AlertDescription></Alert>}
      {notice && <p role="status" className="text-sm">{notice}</p>}
      {workspace.id === "cash" && <CashDeviceWorkflow key={account.uuid} refresh={setRevision} />}
      {config.searchable && <form className="flex max-w-md items-end gap-2" onSubmit={event => {
        event.preventDefault()
        setQuery(String(new FormData(event.currentTarget).get("q") ?? "").trim())
        setPage(1)
      }}>
        <Field><FieldLabel htmlFor="workspace-search">Search {workspace.label.toLowerCase()}</FieldLabel>
          <Input type="search" id="workspace-search" name="q" defaultValue={query} /></Field>
        <Button type="submit" variant="outline">Search</Button>
      </form>}
      {analytics && <div className="grid max-w-xl gap-2 sm:grid-cols-2">
        <Field><FieldLabel htmlFor="analytics-period">Period</FieldLabel>
          <NativeSelect id="analytics-period" className="w-full" value={period} onChange={event => setPeriod(event.target.value)}>
            {Object.entries(analyticsPeriods).map(([value, label]) => <NativeSelectOption key={value} value={value}>{label}</NativeSelectOption>)}
          </NativeSelect></Field>
        <Field><FieldLabel htmlFor="analytics-location">Location</FieldLabel>
          <NativeSelect id="analytics-location" className="w-full" value={location} onChange={event => setLocation(event.target.value)}>
            <NativeSelectOption value="">All available locations</NativeSelectOption>
            {locations.map(item => <NativeSelectOption key={item.uuid} value={item.uuid}>{item.name}</NativeSelectOption>)}
          </NativeSelect></Field>
      </div>}
      {analytics && typeof loaded?.details?.as_of === "string" && <p className="text-sm text-muted-foreground">
        As of {new Date(loaded.details.as_of).toLocaleString()} · {Number(loaded.details.waiting_devices ?? 0)} devices with records awaiting application
      </p>}
      {!loaded ? <div role="status" aria-label={`Loading ${workspace.label}`} className="space-y-3">
        {[0, 1, 2].map(index => <Skeleton key={index} className="h-10" />)}
      </div> : loaded.error ? <Alert variant="destructive">
        <AlertDescription>{loaded.error} <Button variant="link" onClick={() => setRevision(current => current + 1)}>Retry</Button></AlertDescription>
      </Alert> : loaded.rows.length ? <Card className="overflow-hidden">
        <CardContent>
          <Table>
            <TableHeader><TableRow>
              {config.columns.map(column => <TableHead key={column.key}>{column.label}</TableHead>)}
              {!analytics && <TableHead><span className="sr-only">Actions</span></TableHead>}
            </TableRow></TableHeader>
            <TableBody>{loaded.rows.map((record, index) => <TableRow key={String(record.uuid ?? record.currency_code ?? index)}>
              {config.columns.map(column => <TableCell key={column.key}>{showValue(record, column, currency)}</TableCell>)}
              {!analytics && <TableCell className="text-right">
                <Button variant="ghost" size="sm" onClick={() => show({ mode: "view", row: record })}>View</Button>
              </TableCell>}
            </TableRow>)}</TableBody>
          </Table>
        </CardContent>
      </Card> : <Empty><EmptyHeader><EmptyDescription>{page > 1 ? "No records on this page." : "No records found."}</EmptyDescription></EmptyHeader></Empty>}
      {!config.unpaginated && loaded && !loaded.error && (loaded.pages > 1 || page > 1) && <div className="flex items-center justify-end gap-2">
        <Button variant="outline" disabled={page === 1} onClick={() => setPage(current => current - 1)}>Previous</Button>
        <span className="text-sm text-muted-foreground">Page {page}</span>
        <Button variant="outline" disabled={page >= loaded.pages} onClick={() => setPage(current => current + 1)}>Next</Button>
      </div>}
    </div>
    {panel && <WorkspaceDrawer title={title} description={dialogDescription} busy={busy}
      actions={panel.mode === "view" ? undefined : <Button disabled={busy} type="submit" form="vendor-record-form"
        variant={panel.mode === "delete" ? "destructive" : "default"}>
        {{ import: "Import", create: orderPage ? "Save draft" : "Create", edit: "Save changes", delete: "Delete", payment: "Record payment",
          cancel: "Cancel order", return: "Return items", resolve: "Mark reviewed" }[panel.mode]}
      </Button>}>
      <div className="flex flex-col gap-3">
        {problem && <Alert variant="destructive"><AlertDescription>{problem}</AlertDescription></Alert>}
        {panel.mode === "import" ? <form id="vendor-record-form" onSubmit={importFile} className="space-y-3">
          <Field><FieldLabel htmlFor="import-entity">Data type</FieldLabel>
            <NativeSelect id="import-entity" name="entity" className="w-full" required>
              {["categories", "products", "menus", "inventory"].map(value =>
                <NativeSelectOption key={value} value={value}>{recordLabel(value)}</NativeSelectOption>)}
            </NativeSelect>
          </Field>
          <Field><FieldLabel htmlFor="import-location">Stock location</FieldLabel>
            <NativeSelect id="import-location" name="location_uuid" className="w-full">
              <NativeSelectOption value="">Default location</NativeSelectOption>
              {locations.map(site => <NativeSelectOption key={site.uuid} value={site.uuid}>{site.name}</NativeSelectOption>)}
            </NativeSelect>
          </Field>
          <Field><FieldLabel htmlFor="import-file">CSV or XLSX file</FieldLabel>
            <Input id="import-file" name="file" type="file" accept=".csv,.xlsx" required />
          </Field>
        </form> : panel.mode === "create" && orderPage ? <VendorOrderForm formId="vendor-record-form"
          onSave={work => run(work, "Order draft saved.")} />
          : panel.mode === "create" || panel.mode === "edit" ? <form id="vendor-record-form" onSubmit={save}>
            <VendorRecordEditor fields={config.fields ?? []} row={row} staff={workspace.id === "staff"} />
          </form>
            : panel.mode === "resolve" ? <form id="vendor-record-form" onSubmit={event => {
              event.preventDefault()
              runRowAction(panel.row, "/resolve", "POST", "Exception reviewed.",
                { note: new FormData(event.currentTarget).get("note") })
            }}>
              <Field><FieldLabel htmlFor="workspace-resolution-note">Resolution note</FieldLabel>
                <Input id="workspace-resolution-note" name="note" maxLength={500} required /></Field>
            </form>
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
                  <Input id="workspace-cancellation-reason" name="reason" maxLength={500} required /></Field>
              </form>
                : panel.mode === "return" ? <form id="vendor-record-form" onSubmit={event => {
                  event.preventDefault()
                  const fields = new FormData(event.currentTarget)
                  const items = returnable.map(item => ({ item_id: item.id, qty: Number(fields.get("qty-" + item.id)),
                    restock: fields.has("restock-" + item.id) })).filter(item => item.qty > 0)
                  if (!items.length) { setProblem("Enter a quantity for at least one item."); return }
                  runRowAction(panel.row, "/returns", "POST", "Return recorded.", { items, reason_note: fields.get("reason") })
                }} className="space-y-3">
                  {returnable.map(item => <div key={item.id} className="space-y-1">
                    <Field><FieldLabel htmlFor={"return-" + item.id}>{item.name}</FieldLabel>
                      <Input id={"return-" + item.id} name={"qty-" + item.id} type="number" min={0} max={item.qty - item.returned_qty} defaultValue={0} required /></Field>
                    <Field orientation="horizontal"><Checkbox id={"restock-" + item.id} name={"restock-" + item.id} />
                      <FieldLabel htmlFor={"restock-" + item.id}>Restock {item.name}</FieldLabel></Field>
                  </div>)}
                  <Field><FieldLabel htmlFor="workspace-return-reason">Return reason</FieldLabel>
                    <Input id="workspace-return-reason" name="reason" maxLength={500} /></Field>
                </form>
              : panel.mode === "payment" ? <form id="vendor-record-form" onSubmit={event => {
                event.preventDefault()
                runRowAction(panel.row, "/payments", "POST", "Payment recorded.", { method: new FormData(event.currentTarget).get("method") })
              }}>
                <Field><FieldLabel htmlFor="workspace-payment-method">Payment method</FieldLabel>
                  <NativeSelect id="workspace-payment-method" name="method" className="w-full" required>
                    {["Cash", "UPI", "Card"].map(method => <NativeSelectOption key={method} value={method}>{method}</NativeSelectOption>)}
                  </NativeSelect></Field>
              </form>
                : <div className="flex flex-col gap-4">
                  <dl className="grid grid-cols-2 gap-3 text-sm">
                    {config.columns.map(column => <div key={column.key}><dt className="text-muted-foreground">{column.label}</dt>
                      <dd className="wrap-break-word">{showValue(panel.row, column, currency)}</dd></div>)}
                  </dl>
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
                  {orderItems.length > 0 && <div className="space-y-2">
                    <h3 className="font-medium">Items</h3>
                    <Table><TableBody>{orderItems.map(item =>
                      <TableRow key={item.id}><TableCell>{item.name}</TableCell><TableCell>{item.qty}</TableCell></TableRow>)}</TableBody></Table>
                    {typeof panel.row.totals === "object" && panel.row.totals !== null &&
                      <p className="font-medium">Total {showValue({ ...panel.row, total: (panel.row.totals as RecordRow).grand_minor },
                        { key: "total", label: "Total", format: "money" })}</p>}
                  </div>}
                  <div className="flex flex-wrap gap-2">
                    {workspace.id === "devices" && owner && panel.row.status === "pending" &&
                      typeof panel.row.created_by === "string" && typeof panel.row.location_id === "string" &&
                      <Button disabled={busy} onClick={() => run(async () => {
                        await saveWorkspaceRecord("/devices/" + encodeURIComponent(String(panel.row.uuid)) + "/approve", "POST", {
                          user_uuids: [panel.row.created_by], offline_until: new Date(Date.now() + 7 * 86400000).toISOString(),
                        })
                        await saveWorkspaceRecord("/workspace/snapshots", "POST", { location_uuid: panel.row.location_id })
                      }, "Device approved. Prepare the browser from Cash sessions.")}>Approve for registrant</Button>}
                    {workspace.id === "devices" && owner && panel.row.status === "active" &&
                      <Button disabled={busy} variant="outline" onClick={() => run(async () => {
                        await saveWorkspaceRecord("/workspace/snapshots", "POST", { location_uuid: panel.row.location_id })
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
                    {canEdit && <Button variant="outline" onClick={() => show({ mode: "edit", row: panel.row })}>Edit</Button>}
                    {canEdit && config.deletable && <Button variant="destructive" onClick={() => show({ mode: "delete", row: panel.row })}>Delete</Button>}
                    {canToggleAvailability && !owner && <Button variant="outline" disabled={busy} onClick={() =>
                      runRowAction(panel.row, "", "PATCH", "Availability updated.", { is_available: !panel.row.is_available })}>
                      {panel.row.is_available ? "Mark unavailable" : "Mark available"}
                    </Button>}
                    {orderPage && panel.row.status === "draft" && <Button disabled={busy} onClick={() =>
                      runRowAction(panel.row, "/confirm", "POST", "Order confirmed.", { idempotency_key: String(panel.row.uuid) })}>Confirm order</Button>}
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
                    {workspace.id === "notifications" && !panel.row.read_at &&
                      <Button disabled={busy} onClick={() => runRowAction(panel.row, "/read", "PATCH", "Notification marked as read.")}>Mark as read</Button>}
                  </div>
                  {workspace.id === "menus" && menuLink && menuLink.menu === panel.row.uuid &&
                    <div className="space-y-2">
                      <Link to="/public-menu/$token" params={{ token: menuLink.token }} className="underline">Open public menu</Link>
                      <ShareQr value={window.location.origin + "/public-menu/" + encodeURIComponent(menuLink.token)} label="Public menu QR code" />
                    </div>}
                </div>}
      </div>
    </WorkspaceDrawer>}
  </Drawer>
}
