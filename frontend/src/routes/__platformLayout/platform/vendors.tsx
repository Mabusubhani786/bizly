import { BizlyIcon } from "@/components/bizly-icon"
import { WorkspaceMetrics } from "@/components/pages/workspace-metrics"
import { toast } from "@/components/ui/toast"
import { useCallback, useState } from "react"
import { createFileRoute, stripSearchParams, useNavigate, useRouter, type SearchSchemaInput } from "@tanstack/react-router"
import { PlatformPageError, PlatformPageSkeleton, PlatformTabs } from "@/components/pages/platform-page-state"
import { WorkspaceSheet, WorkspaceSheetRoot } from "@/components/workspace-sheet"
import { VendorProfileFields } from "@/components/pages/vendor-profile-fields"
import { VendorImages } from "@/components/pages/vendor-images"
import { SheetTrigger } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Badge } from "@/components/ui/badge"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { WorkspaceSearch } from "@/components/workspace-search"
import { WorkspaceTable, type WorkspaceColumn } from "@/components/workspace-table"
import { ApiError, platformOptions, platformRequest, type PageInfo } from "@/lib/api"
import { WorkspacePagination } from "@/components/workspace-pagination"
import { WorkspaceCombobox } from "@/components/workspace-combobox"
import { WorkspaceDateTime } from "@/components/workspace-date-time"
import { WorkspaceRadioField } from "@/components/workspace-radio-field"
import { businessTypeLabel, businessTypeOptions, platformDate, readableStatus, type PlatformPlan, type PlatformVendor, type VendorDetail, type VendorImage } from "@/lib/platform-types"
import { vendorProfilePayload } from "@/lib/vendor-media"

const statuses = ["pending", "active", "suspended", "pending_deletion", "purged"] as const

export const Route = createFileRoute("/__platformLayout/platform/vendors")({
  staticData: { breadcrumb: "Vendors" },
  pendingMs: 0,
  pendingMinMs: 0,
  pendingComponent: () => <PlatformPageSkeleton page="Vendors" />,
  errorComponent: PlatformPageError,
  search: { middlewares: [stripSearchParams({ q: "", status: "", plan: "", businessType: "", page: 1 })] },
  validateSearch: (values: Record<string, unknown> & SearchSchemaInput) => ({
    q: typeof values.q === "string" ? values.q : "",
    status: typeof values.status === "string" ? values.status : "",
    plan: typeof values.plan === "string" ? values.plan : "",
    businessType: typeof values.businessType === "string" ? values.businessType : "",
    page: typeof values.page === "number" && Number.isSafeInteger(values.page) && values.page > 0 ? values.page : 1,
  }),
  loaderDeps: ({ search }) => search,
  loader: async ({ deps, abortController }) => {
    const query = new URLSearchParams({ q: deps.q, page: String(deps.page), limit: "25" })
    if (deps.status) query.set("status", deps.status)
    if (deps.plan) query.set("plan_id", deps.plan)
    if (deps.businessType) query.set("business_type", deps.businessType)
    const [directory, plans, countries] = await Promise.all([
      platformRequest<{ vendors: PlatformVendor[]; pagination: PageInfo; summary?: { active: number; provisioning: number } }>("/vendors?" + query, { signal: abortController.signal }),
      platformOptions<"plans", PlatformPlan>("/plans", "plans", abortController.signal),
      platformOptions<"countries", { code: string; currency: string; name: string }>("/countries", "countries", abortController.signal),
    ])
    return { ...directory, plans, countries }
  },
  component: Vendors,
})

function FormField({ name, label, type = "text", initial, min }: { name: string; label: string; type?: string; initial?: string; min?: number }) {
  return <Field><FieldLabel htmlFor={name}>{label}</FieldLabel><Input id={name} name={name} type={type} min={min} defaultValue={initial} required /></Field>
}

function PlansSelect({ id, plans, initial }: { id: string; plans: PlatformPlan[]; initial?: number }) {
  return <WorkspaceCombobox id={id} name="plan_id" required defaultValue={initial === undefined ? undefined : String(initial)}
    placeholder="Choose a plan" options={plans.filter(plan => plan.is_active || plan.id === initial)
      .map(plan => ({ value: String(plan.id), label: plan.name + (plan.is_active ? "" : " (retired)"), disabled: !plan.is_active }))} />
}

function Vendors() {
  const { vendors, pagination, summary, plans, countries } = Route.useLoaderData()
  const search = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const router = useRouter()
  const [view, setView] = useState("list")
  const [createKey, setCreateKey] = useState("")
  const [country, setCountry] = useState("IN")
  const [viewId, setViewId] = useState("")
  const [detail, setDetail] = useState<VendorDetail | null>(null)
  const [mode, setMode] = useState<VendorMode>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  const sheetOpen = Boolean(createKey || viewId)
  const editing = Boolean(mode && mode !== "images")

  function closeSheet() {
    setCreateKey("")
    setViewId("")
    setDetail(null)
    setMode(null)
    setError("")
  }

  const detailPath = (id: string) => "/vendors/" + encodeURIComponent(id)
  async function run(work: () => Promise<void>, success = "") {
    setBusy(true)
    setError("")
    try {
      await work()
      if (success) toast.add({ title: success, type: "success" })
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "The platform request failed. Try again."
      if (success) toast.add({ title: message, type: "error" })
      else setError(message)
    } finally { setBusy(false) }
  }

  async function loadVendor(id: string) {
    setDetail(await platformRequest<VendorDetail>(detailPath(id), { signal: AbortSignal.timeout(15000) }))
  }

  async function refresh() {
    await router.invalidate()
    if (detail) await loadVendor(detail.uuid)
  }

  const action = (path: string, fields?: Record<string, unknown> | FormData, message = "Vendor updated.", method: "POST" | "PATCH" = "POST") => {
    if (!detail) return
    const id = detail.uuid
    void run(async () => {
      const body = fields instanceof FormData ? await vendorProfilePayload(fields) : fields
      await platformRequest(detailPath(id) + path, { method, ...(body ? { body } : {}) })
      await router.invalidate()
      await loadVendor(id)
      setMode(null)
    }, message)
  }

  function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const initialSites = String(form.get("initial_sites") ?? "").split(/\r?\n/).map(site => site.trim()).filter(Boolean)
    form.delete("initial_sites")
    void run(async () => {
      const values = await vendorProfilePayload(form)
      const vendor = await platformRequest<VendorDetail>("/vendors", { method: "POST", body: {
        ...values, request_id: createKey, ...(initialSites.length ? { initial_sites: initialSites } : {}),
      } })
      setCreateKey("")
      setViewId(vendor.uuid)
      setDetail(vendor)
      await router.invalidate()
    }, "Vendor reserved. Database setup is queued.")
  }

  function filter(query: string, values: FormData) {
    void navigate({ search: { q: query, status: String(values.get("status") ?? ""),
      plan: String(values.get("plan") ?? ""), businessType: String(values.get("businessType") ?? ""), page: 1 } })
  }

  function openVendor(vendor: PlatformVendor) {
    setDetail(null)
    setViewId(vendor.uuid)
    void run(() => loadVendor(vendor.uuid))
  }

  const columns: WorkspaceColumn<PlatformVendor>[] = [
    { key: "vendor", label: "Vendor", cell: vendor => (
      <SheetTrigger render={<Button variant="ghost" size="sm" disabled={busy} />} onClick={() => openVendor(vendor)}>
        {vendor.business_name}
      </SheetTrigger>
    ) },
    { key: "businessType", label: "Business type", cell: vendor =>
      businessTypeLabel(vendor.organization_details.business_type, vendor.organization_details.business_type_label) },
    { key: "code", label: "Customer code", cell: vendor => <span className="font-mono">{vendor.customer_code}</span> },
    { key: "status", label: "Status", cell: vendor => <Badge variant="status" data-status={vendor.status}>{readableStatus(vendor.status)}</Badge> },
    { key: "plan", label: "Plan", cell: vendor => vendor.plan_name },
    { key: "database", label: "Provisioning", className: "hidden lg:table-cell", cell: vendor => <Badge variant="outline">{readableStatus(vendor.database_status)}</Badge> },
  ]

  return (
    <WorkspaceSheetRoot open={sheetOpen} busy={busy} onClose={closeSheet}>
      <PlatformTabs page="Vendors" actions={
        <SheetTrigger render={<Button disabled={busy || !plans.some(plan => plan.is_active)} />}
          onClick={() => { closeSheet(); setCountry("IN"); setCreateKey(crypto.randomUUID()) }}>
          <BizlyIcon name="plus" aria-hidden data-icon="inline-start" /> Create vendor
        </SheetTrigger>
      } />
      {!plans.some(plan => plan.is_active) && <p className="text-sm text-muted-foreground">Create an active plan before adding a vendor.</p>}
      {!sheetOpen && error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      {sheetOpen && (
        <WorkspaceSheet
          title={createKey ? "Create vendor" : detail?.business_name ?? "Vendor details"}
          description={createKey ? "Set up a vendor and its owner account." : "Review and manage this vendor’s workspace."}
          closeLabel={createKey || editing ? "Cancel" : "Close"}
          onCancel={editing ? () => setMode(null) : undefined}
          className={createKey ? undefined : "data-[side=right]:sm:max-w-2xl"}
          busy={busy}
          actions={createKey ? <Button type="submit" form="platform-vendor-form" disabled={busy}>
            {busy && <Spinner aria-hidden data-icon="inline-start" />}Create vendor
          </Button> : editing ? <Button type="submit" form="platform-vendor-detail-form" disabled={busy}
            variant={mode === "delete" ? "destructive" : "default"}>
            {busy && <Spinner aria-hidden data-icon="inline-start" />}{mode === "profile" || mode === "plan" ? "Update" : "Confirm"}
          </Button> : detail && detail.status !== "purged"
            ? <VendorActions vendor={detail} busy={busy} action={action} setMode={setMode} />
            : undefined}
        >
          <div className="flex flex-col gap-4">
            {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
            {createKey ? (
              <form id="platform-vendor-form" onSubmit={create}>
                <FieldGroup className="grid gap-4 sm:grid-cols-2">
                  <FormField name="business_name" label="Business name" />
                  <VendorProfileFields />
                  <FormField name="owner_name" label="Owner name" />
                  <FormField name="owner_email" label="Owner email" type="email" />
                  <FormField name="owner_phone" label="Owner phone" type="tel" />
                  <Field>
                    <FieldLabel htmlFor="country">Country code</FieldLabel>
                    <WorkspaceCombobox id="country" name="country" value={country} onValueChange={setCountry} required
                      options={countries.map(item => ({ value: item.code, label: `${item.name} (${item.code})` }))} />
                  </Field>
                  <FormField name="timezone" label="Time zone" initial={Intl.DateTimeFormat().resolvedOptions().timeZone} />
                  <Field>
                    <FieldLabel htmlFor="currency_code">Currency code</FieldLabel>
                    <Input id="currency_code" name="currency_code" value={countries.find(item => item.code === country)?.currency ?? ""} readOnly />
                  </Field>
                  <Field><FieldLabel htmlFor="initial-sites">Initial sites</FieldLabel>
                    <Textarea id="initial-sites" name="initial_sites" placeholder="One per line. The first becomes the default." />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="vendor-plan">Plan</FieldLabel>
                    <PlansSelect id="vendor-plan" plans={plans} />
                  </Field>
                </FieldGroup>
              </form>
            ) : detail ? (
              <VendorPanel key={detail.uuid} vendor={detail} plans={plans} action={action} mode={mode}
                reload={() => void run(refresh)} />
            ) : error ? (
              <Button className="self-start" variant="outline" onClick={() => void run(() => loadVendor(viewId))}>Retry</Button>
            ) : (
              <div role="status" className="flex flex-col gap-3">
                <span className="sr-only">Loading vendor details…</span>
                <Skeleton className="h-8 w-1/2" aria-hidden="true" />
                <Skeleton className="h-28 w-full" aria-hidden="true" />
              </div>
            )}
          </div>
        </WorkspaceSheet>
      )}
      <div className="mt-4 flex flex-col gap-3">
        <WorkspaceMetrics compact label="Vendor summary" metrics={[
          { label: "Organizations", icon: "users", value: pagination.total_record_count },
          { label: "Active", icon: "check", value: summary?.active ?? "—" },
          { label: "Provisioning", icon: "clock", value: summary?.provisioning ?? "—" },
        ]} />
        <WorkspaceSearch live label="Search vendors" query={search.q} placeholder="Name, code, or email" onSearch={filter}
          actions={<Button aria-label="Refresh" variant="outline" type="button" disabled={busy}
            onClick={() => void run(refresh)}>
            <BizlyIcon name="refresh" aria-hidden data-icon="inline-start" /><span className="hidden sm:inline">Refresh</span>
          </Button>}>
          <Field className="min-w-0 sm:w-36">
            <FieldLabel htmlFor="business-type-filter">Business type</FieldLabel>
            <WorkspaceCombobox key={search.businessType} id="business-type-filter" name="businessType" defaultValue={search.businessType}
              placeholder="All types" options={[{ value: "", label: "All types" }, ...businessTypeOptions]} />
          </Field>
          <Field className="min-w-0 sm:w-36">
            <FieldLabel htmlFor="status-filter">Status</FieldLabel>
            <WorkspaceCombobox key={search.status} id="status-filter" name="status" defaultValue={search.status}
              placeholder="All statuses" options={[{ value: "", label: "All statuses" }, ...statuses.map(value => ({ value, label: readableStatus(value) }))]} />
          </Field>
          <Field className="min-w-0 sm:w-36">
            <FieldLabel htmlFor="plan-filter">Plan</FieldLabel>
            <WorkspaceCombobox key={search.plan} id="plan-filter" name="plan" defaultValue={search.plan}
              placeholder="All plans" options={[{ value: "", label: "All plans" }, ...plans.map(plan => ({ value: String(plan.id), label: plan.name }))]} />
          </Field>
        </WorkspaceSearch>
      </div>
      <section className="mt-5 flex flex-col gap-3" aria-labelledby="vendor-directory-title">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="vendor-directory-title" className="text-lg font-semibold tracking-tight">Vendor directory</h2>
          <ToggleGroup aria-label="Vendor directory view" className="view-switch" variant="outline" size="sm" spacing={1} value={[view]}
            onValueChange={selection => setView(selection[0] ?? view)}>
            <ToggleGroupItem value="list" aria-label="List"><BizlyIcon name="list" aria-hidden data-icon="inline-start" /><span>List</span></ToggleGroupItem>
            <ToggleGroupItem value="gallery" aria-label="Gallery"><BizlyIcon name="grid" aria-hidden data-icon="inline-start" /><span>Gallery</span></ToggleGroupItem>
          </ToggleGroup>
        </div>
        {view === "gallery" && vendors.length > 0 ? <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {vendors.map(vendor => <li key={vendor.uuid} className="min-w-0">
            <Card className="h-full overflow-hidden rounded-xl">
              <div className="grid aspect-[3/1] place-items-center bg-secondary text-primary">
                {vendor.organization_details.background_image_url
                  ? <img src={vendor.organization_details.background_image_url} alt="" loading="lazy" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                  : <BizlyIcon name="users" aria-hidden className="size-8" />}
              </div>
              <CardHeader><CardTitle className="wrap-anywhere">{vendor.business_name}</CardTitle></CardHeader>
              <CardContent className="flex flex-wrap items-center gap-2 text-sm">
                <Badge variant="status" data-status={vendor.status}>{readableStatus(vendor.status)}</Badge>
                <span>{vendor.plan_name}</span>
              </CardContent>
              <CardFooter className="mt-auto">
                <SheetTrigger render={<Button variant="outline" disabled={busy} />} onClick={() => openVendor(vendor)}>
                  View <span className="sr-only">{vendor.business_name}</span>
                </SheetTrigger>
              </CardFooter>
            </Card>
          </li>)}
        </ul> : <WorkspaceTable label="Vendors" columns={columns} rows={vendors} rowKey={vendor => vendor.uuid}
          emptyMessage="No vendors match these filters." />}
      </section>
      <WorkspacePagination pagination={pagination} onPageChange={page => void navigate({ search: { ...search, page } })} />
    </WorkspaceSheetRoot>
  )
}

type VendorAction = (path: string, fields?: Record<string, unknown> | FormData, message?: string, method?: "POST" | "PATCH") => void
type VendorMode = "profile" | "images" | "plan" | "payment" | "suspend" | "resume" | "delete" | "restore" | null

function VendorActions({ vendor, busy, action, setMode }: {
  vendor: VendorDetail; busy: boolean; action: VendorAction; setMode: (mode: VendorMode) => void
}) {
  const [openedAt] = useState(Date.now)
  const canEdit = vendor.database_status === "ready" && (vendor.status === "pending" || vendor.status === "active")
  const actions = vendor.status === "active" ? ["suspend", "delete"] as const
    : vendor.status === "suspended" ? ["resume", "delete"] as const
      : vendor.status === "pending" ? ["delete"] as const
        : vendor.status === "pending_deletion" && vendor.purge_after && Date.parse(vendor.purge_after) > openedAt ? ["restore"] as const : []
  return <>
    {canEdit && <Button variant="outline" disabled={busy} onClick={() => setMode("profile")}>Edit business profile</Button>}
    {canEdit && <Button variant="outline" disabled={busy} onClick={() => setMode("images")}>Manage images</Button>}
    {vendor.status === "pending" && vendor.jobs.some(job => job.kind === "provision" && job.status === "failed") && <Button variant="outline" disabled={busy} onClick={() => action("/retry", undefined, "Provisioning retry queued.")}>Retry provisioning</Button>}
    {vendor.status === "pending" && vendor.database_status === "ready" && <Button variant="outline" disabled={busy} onClick={() => action("/invite", undefined, "Activation email queued.")}>Resend activation</Button>}
    <Button variant="outline" disabled={busy} onClick={() => setMode("plan")}>Change plan</Button>
    <Button variant="outline" disabled={busy} onClick={() => setMode("payment")}>Record payment</Button>
    {actions.map(value => <Button key={value} variant={value === "delete" ? "destructive" : "outline"} className="capitalize"
      disabled={busy} onClick={() => setMode(value)}>{value === "delete" ? "Schedule deletion" : value}</Button>)}
  </>
}

function VendorPanel({ vendor, plans, action, reload, mode }: {
  vendor: VendorDetail; plans: PlatformPlan[]; action: VendorAction; reload: () => void
  mode: VendorMode
}) {
  const imagePath = "/vendors/" + encodeURIComponent(vendor.uuid) + "/images"
  const loadImages = useCallback((page: number) =>
    platformRequest<{ images: VendorImage[]; pagination: PageInfo }>(`${imagePath}?page=${page}&limit=25`), [imagePath])
  const canEdit = vendor.database_status === "ready" && (vendor.status === "pending" || vendor.status === "active")
  const zone = vendor.organization_details.timezone

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    if (mode === "profile") {
      action("/profile", form, "Business profile updated.", "PATCH")
      return
    }
    const data = Object.fromEntries(form)
    if (mode === "plan") action("/plan", { plan_id: data.plan_id })
    else if (mode === "payment") action("/payments", {
      ...data, recorded_at: new Date(String(data.recorded_at)).toISOString(), expires_at: new Date(String(data.expires_at)).toISOString(),
    }, "Subscription payment recorded.")
    else if (mode) action("/lifecycle", { ...data, action: mode })
  }

  return (
    <section aria-label="Vendor details" className="flex flex-col gap-5">
      <p className="capitalize text-muted-foreground">{readableStatus(vendor.status)} · Database {vendor.database_status}</p>
      <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Customer code", vendor.customer_code], ["Owner", vendor.owner_name ?? "—"], ["Owner email", vendor.owner_email ?? "—"],
          ["Owner phone", vendor.owner_phone ?? "—"], ["Plan", vendor.plan_name], ["Plan expiry", platformDate(vendor.plan_expires_at, zone)],
          ["Activation expiry", platformDate(vendor.activation?.expires_at ?? null, zone)], ["Purge due", platformDate(vendor.purge_after, zone)],
        ].map(([label, value]) => <div key={label}><dt className="text-muted-foreground">{label}</dt><dd className="break-words">{value}</dd></div>)}
      </dl>
      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div><dt className="text-muted-foreground">Business type</dt>
          <dd>{businessTypeLabel(vendor.organization_details.business_type, vendor.organization_details.business_type_label)}</dd></div>
        <div><dt className="text-muted-foreground">Business description</dt>
          <dd className="wrap-break-word whitespace-pre-wrap">{vendor.organization_details.business_description || "—"}</dd></div>
        <div className="sm:col-span-2"><dt className="text-muted-foreground">Vendor logo URL</dt>
          <dd className="wrap-break-word">{vendor.organization_details.logo_url || "—"}</dd></div>
      </dl>
      {vendor.deletion_request && <Alert role="status"><AlertDescription>Owner requested deletion: {vendor.deletion_request.reason}</AlertDescription></Alert>}
      {mode === "images" && canEdit && <VendorImages load={loadImages}
        upload={body => platformRequest<VendorImage>(imagePath, { method: "POST", body })}
        sign={uuid => platformRequest<{ url: string }>(imagePath + "/" + encodeURIComponent(uuid) + "/url")}
        onUploaded={reload} />}
      {mode === "profile" && canEdit && <form id="platform-vendor-detail-form" className="max-w-md" onSubmit={submit}>
        <FieldGroup className="gap-3">
          <VendorProfileFields key={vendor.organization_details.logo_url ?? ""} profile={vendor.organization_details} />
        </FieldGroup>
      </form>}
      {mode && mode !== "profile" && mode !== "images" && <form key={mode} id="platform-vendor-detail-form" className="max-w-md" onSubmit={submit}>
        <FieldGroup className="gap-3">
          <h3 className="font-medium capitalize">{mode === "payment" ? "Record subscription payment" : mode === "plan" ? "Change plan" : mode + " vendor"}</h3>
          {mode === "plan" ? <Field><FieldLabel htmlFor="assigned-plan">Plan</FieldLabel><PlansSelect id="assigned-plan" plans={plans} initial={vendor.plan_id} /></Field>
            : mode === "payment" ? <>
              <FormField name="reference" label="Payment reference" />
              <FormField name="amount_minor" label={`Amount in ${vendor.organization_details.currency_code} minor units`} type="number" min={0} />
              <WorkspaceRadioField name="payment_status" label="Payment status" defaultValue="paid"
                options={[{ value: "paid", label: "Paid" }, { value: "unpaid", label: "Unpaid" }]} />
              <WorkspaceDateTime name="recorded_at" label="Payment date and time (your time zone)" calendarLabel="Open payment calendar" />
              <WorkspaceDateTime name="expires_at" label="Expiry date and time (your time zone)" calendarLabel="Open expiry calendar" />
            </> : <>
              <FormField name="reason" label="Reason" />
              {mode === "delete" && <FormField name="confirmation" label={`Type ${vendor.business_name} to confirm`} />}
            </>}
        </FieldGroup>
      </form>}
      <div className="grid gap-4 text-sm sm:grid-cols-2">
        <section><h3 className="font-semibold">Provisioning and delivery</h3>
          {vendor.jobs.length ? <ul className="mt-2 space-y-1">{vendor.jobs.map((job, index) => <li key={index} className="capitalize">{job.kind} · {job.status}{job.failure ? " · delivery or processing failed" : ""}</li>)}</ul>
            : <p className="mt-2 text-muted-foreground">No jobs recorded.</p>}</section>
        <section><h3 className="font-semibold">Subscription history</h3>
          {vendor.payments.length ? <ul className="mt-2 space-y-1">{vendor.payments.map(payment => <li key={payment.id}>
            {payment.reference} · {payment.payment_status} · {payment.currency_code
              ? new Intl.NumberFormat(undefined, { style: "currency", currency: payment.currency_code }).format(payment.amount_minor / 10 ** (payment.currency_exponent ?? 0))
              : String(payment.amount_minor)} · expires {platformDate(payment.expires_at, zone)}</li>)}</ul>
            : <p className="mt-2 text-muted-foreground">No payments recorded.</p>}</section>
        <section><h3 className="font-semibold">Activity</h3>
          {vendor.history.length ? <ul className="mt-2 space-y-1">{vendor.history.map((event, index) => <li key={index}>{readableStatus(event.action.replace("vendor.", ""))} · {platformDate(event.created_time, zone)}{event.detail.reason ? ` · ${event.detail.reason}` : ""}</li>)}</ul>
            : <p className="mt-2 text-muted-foreground">No activity recorded.</p>}</section>
      </div>
    </section>
  )
}
