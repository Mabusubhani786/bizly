import { BizlyIcon } from "@/components/bizly-icon"
import { WorkspaceMetrics } from "@/components/pages/workspace-metrics"
import { toast } from "@/components/ui/toast"
import { useCallback, useState } from "react"
import { Building2, ImageIcon, Pencil, Trash2 } from "lucide-react"
import { createFileRoute, stripSearchParams, useNavigate, useRouter, type SearchSchemaInput } from "@tanstack/react-router"
import { PlatformPageError, PlatformPageSkeleton, PlatformTabs } from "@/components/pages/platform-page-state"
import { WorkspaceFormSection } from "@/components/pages/workspace-form-section"
import { WorkspaceSheet, WorkspaceSheetRoot } from "@/components/workspace-sheet"
import { VendorBusinessFields, VendorLogoFields, VendorProfileFields } from "@/components/pages/vendor-profile-fields"
import { VendorImages } from "@/components/pages/vendor-images"
import { VendorDirectoryOverview, VendorDirectorySheet } from "@/components/pages/vendor-directory-sheet"
import { SheetTrigger } from "@/components/ui/sheet"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Alert, AlertDescription } from "@/components/ui/alert"
import {
  AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Badge } from "@/components/ui/badge"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { WorkspaceSearch } from "@/components/workspace-search"
import { WorkspaceTable, type WorkspaceColumn } from "@/components/workspace-table"
import { ApiError, platformOptions, platformRequest, type PageInfo } from "@/lib/api"
import { WorkspacePagination } from "@/components/workspace-pagination"
import { WorkspaceCombobox, WorkspaceSelect } from "@/components/workspace-combobox"
import { WorkspaceDateTime } from "@/components/workspace-date-time"
import { WorkspaceRadioField } from "@/components/workspace-radio-field"
import { businessTypeLabel, businessTypeOptions, readableStatus, type PlatformPlan, type PlatformVendor, type VendorDetail, type VendorImage } from "@/lib/platform-types"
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

function FormField({ name, label, placeholder, type = "text", min }: { name: string; label: string; placeholder: string; type?: string; min?: number }) {
  return <Field><FieldLabel htmlFor={name}>{label}</FieldLabel><Input id={name} name={name} type={type} min={min} placeholder={placeholder} required /></Field>
}

function PlansSelect({ id, plans, initial }: { id: string; plans: PlatformPlan[]; initial?: number }) {
  return <WorkspaceCombobox id={id} name="plan_id" required defaultValue={initial === undefined ? undefined : String(initial)}
    placeholder="Choose a plan" options={plans.filter(plan => plan.is_active || plan.id === initial)
      .map(plan => ({ value: String(plan.id), label: plan.name + (plan.is_active ? "" : " (retired)"), disabled: !plan.is_active }))} />
}

const parseInitialSites = (value: string) => value.split(/\r?\n/).map(site => site.trim()).filter(Boolean)

function CreateVendorForm({ countries, plans, submit }: {
  countries: { code: string; name: string; currency: string }[]
  plans: PlatformPlan[]
  submit: (event: React.FormEvent<HTMLFormElement>) => void
}) {
  const [country, setCountry] = useState("IN")
  const [timezone, setTimezone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone)
  const [sites, setSites] = useState("")
  const currency = countries.find(item => item.code === country)?.currency ?? ""
  const siteNames = parseInitialSites(sites)

  return <form id="platform-vendor-form" onSubmit={submit}>
    <WorkspaceFormSection title="Business identity">
      <FieldGroup className="grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2 [&>[data-slot=field]:last-child]:col-span-full">
        <FormField name="business_name" label="Business name" placeholder="e.g. Main Street Market" />
        <VendorBusinessFields />
      </FieldGroup>
    </WorkspaceFormSection>
    <WorkspaceFormSection title="Branding & Vendor Logo" muted>
      <VendorLogoFields preview />
    </WorkspaceFormSection>
    <WorkspaceFormSection title="Owner account & contact">
      <FieldGroup className="grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2">
        <FormField name="owner_name" label="Owner name" placeholder="Enter full name" />
        <FormField name="owner_email" label="Owner email" type="email" placeholder="owner@example.com" />
        <FormField name="owner_phone" label="Owner phone" type="tel" placeholder="Include country calling code" />
        <Field>
          <FieldLabel htmlFor="country">Country code</FieldLabel>
          <WorkspaceCombobox id="country" placeholder="Choose a country" name="country" value={country} onValueChange={setCountry} required
            options={countries.map(item => ({ value: item.code, label: `${item.name} (${item.code})` }))} />
        </Field>
      </FieldGroup>
    </WorkspaceFormSection>
    <WorkspaceFormSection title="Regional & provisioning settings" muted>
      <FieldGroup className="grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2">
        <Field><FieldLabel htmlFor="timezone">Time zone</FieldLabel>
          <Input id="timezone" placeholder="e.g. Asia/Kolkata" name="timezone" required value={timezone} onChange={event => setTimezone(event.target.value)} />
        </Field>
        <Field><FieldLabel htmlFor="currency_code">Currency code</FieldLabel>
          <Input id="currency_code" placeholder="Set by country" name="currency_code" value={currency} readOnly />
        </Field>
        <Field><FieldLabel htmlFor="initial-sites">Initial sites</FieldLabel>
          <Textarea id="initial-sites" name="initial_sites" value={sites} onChange={event => setSites(event.target.value)}
            placeholder="One per line. The first becomes the default." />
          <p className="text-xs text-muted-foreground">{siteNames.length} {siteNames.length === 1 ? "site" : "sites"} entered</p>
        </Field>
        <Field><FieldLabel htmlFor="vendor-plan">Plan</FieldLabel><PlansSelect id="vendor-plan" plans={plans} /></Field>
      </FieldGroup>
    </WorkspaceFormSection>
    <WorkspaceFormSection title="Provisioning preview">
      <dl className="grid grid-cols-3 gap-1.5">
        {[
          ["Workspace code", "Assigned on creation"],
          ["Default site", siteNames[0] ?? "Main"],
          ["Locale", [currency, timezone].filter(Boolean).join(" · ") || "—"],
        ].map(([label, value]) => <div key={label} className="min-w-0 rounded-control border bg-card p-2">
          <dt className="text-2xs font-medium text-muted-foreground">{label}</dt>
          <dd className="mt-0.5 text-xs font-semibold wrap-anywhere">{value}</dd>
        </div>)}
      </dl>
      <p className="text-xs text-muted-foreground">The vendor’s sign-in URL and database details appear after provisioning.</p>
    </WorkspaceFormSection>
  </form>
}

function Vendors() {
  const { vendors, pagination, summary, plans, countries } = Route.useLoaderData()
  const search = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const router = useRouter()
  const [view, setView] = useState("list")
  const [createKey, setCreateKey] = useState("")
  const [viewId, setViewId] = useState("")
  const [detail, setDetail] = useState<VendorDetail | null>(null)
  const [mode, setMode] = useState<VendorMode>(null)
  const [activationTarget, setActivationTarget] = useState<PlatformVendor | null>(null)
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
    const initialSites = parseInitialSites(String(form.get("initial_sites") ?? ""))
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

  function activateVendor(vendor: PlatformVendor) {
    void run(async () => {
      await platformRequest(detailPath(vendor.uuid) + "/lifecycle", {
        method: "POST", body: { action: "activate", reason: "Activated by a platform administrator" },
      })
      setActivationTarget(null)
      await router.invalidate()
    }, "Vendor activated.")
  }

  function activateTrigger(vendor: PlatformVendor) {
    if (vendor.status !== "pending" || vendor.database_status !== "ready") return null
    return <AlertDialogTrigger render={<Button size="sm" variant="outline" disabled={busy}
      aria-label={`Activate ${vendor.business_name}`} />} onClick={() => setActivationTarget(vendor)}>
      Activate
    </AlertDialogTrigger>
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
    { key: "actions", label: "Actions", cell: vendor => <div className="flex items-center justify-end gap-1">
      {activateTrigger(vendor)}
      <SheetTrigger render={<Button variant="outline" size="icon-sm" disabled={busy}
        aria-label={`View ${vendor.business_name}`} title={`View ${vendor.business_name}`} />} onClick={() => openVendor(vendor)}>
        <BizlyIcon name="eye" aria-hidden />
      </SheetTrigger>
    </div> },
  ]

  return (
    <WorkspaceSheetRoot open={sheetOpen} busy={busy} onClose={closeSheet}>
      <PlatformTabs page="Vendors" actions={
        <SheetTrigger render={<Button disabled={busy || !plans.some(plan => plan.is_active)} />}
          onClick={() => { closeSheet(); setCreateKey(crypto.randomUUID()) }}>
          <BizlyIcon name="plus" aria-hidden data-icon="inline-start" /> Create vendor
        </SheetTrigger>
      } />
      {!plans.some(plan => plan.is_active) && <p className="text-sm text-muted-foreground">Create an active plan before adding a vendor.</p>}
      {!sheetOpen && error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      {createKey ? (
        <WorkspaceSheet title="Create vendor" description="Set up a vendor and its owner account." className="workspace-create-sheet"
          icon={<Building2 />} footerNote="Workspace access is provisioned after creation."
          closeLabel="Cancel" busy={busy} actions={<Button type="submit" form="platform-vendor-form" disabled={busy}>
            {busy && <Spinner aria-hidden data-icon="inline-start" />}Create vendor
          </Button>}>
          {error && <Alert variant="destructive" className="mb-4"><AlertDescription>{error}</AlertDescription></Alert>}
          <CreateVendorForm countries={countries} plans={plans} submit={create} />
        </WorkspaceSheet>
      ) : viewId && (
        <VendorDirectorySheet vendor={detail} preview={vendors.find(vendor => vendor.uuid === viewId)} busy={busy}
          loading={!detail && !error}
          actions={editing ? <>
            <Button variant="outline" disabled={busy} onClick={() => setMode(null)}>Cancel</Button>
            <Button type="submit" form="platform-vendor-detail-form" disabled={busy}
              variant={mode === "delete" ? "destructive" : "default"}>
              {busy && <Spinner aria-hidden data-icon="inline-start" />}{mode === "profile" || mode === "plan" ? "Update" : "Confirm"}
            </Button>
          </> : detail && detail.status !== "purged" ? <>
            {mode === "images" && <Button variant="outline" disabled={busy} onClick={() => setMode(null)}>Back to details</Button>}
            <VendorActions vendor={detail} busy={busy} action={action} setMode={setMode} />
          </> : undefined}>
          {error && <Alert variant="destructive" className="m-4"><AlertDescription>{error}</AlertDescription></Alert>}
          {detail ? (
            <VendorPanel key={detail.uuid} vendor={detail} plans={plans} action={action} mode={mode}
              reload={() => void run(refresh)} />
          ) : error ? (
            <Button className="mx-4" variant="outline" onClick={() => void run(() => loadVendor(viewId))}>Retry</Button>
          ) : null}
        </VendorDirectorySheet>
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
            <WorkspaceSelect key={search.status} id="status-filter" name="status" defaultValue={search.status}
              placeholder="All statuses" options={[{ value: "", label: "All statuses" }, ...statuses.map(value => ({ value, label: readableStatus(value) }))]} />
          </Field>
          <Field className="min-w-0 sm:w-36">
            <FieldLabel htmlFor="plan-filter">Plan</FieldLabel>
            <WorkspaceCombobox key={search.plan} id="plan-filter" name="plan" defaultValue={search.plan}
              placeholder="All plans" options={[{ value: "", label: "All plans" }, ...plans.map(plan => ({ value: String(plan.id), label: plan.name }))]} />
          </Field>
        </WorkspaceSearch>
      </div>
      <AlertDialog open={Boolean(activationTarget)} onOpenChange={open => { if (!open && !busy) setActivationTarget(null) }}>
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
            <Card className="h-full overflow-hidden">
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
              <CardFooter className="mt-auto gap-2">
                {activateTrigger(vendor)}
                <SheetTrigger render={<Button variant="outline" disabled={busy} />} onClick={() => openVendor(vendor)}>
                  <BizlyIcon name="eye" data-icon="inline-start" aria-hidden />
                  View <span className="sr-only">{vendor.business_name}</span>
                </SheetTrigger>
              </CardFooter>
            </Card>
          </li>)}
        </ul> : <WorkspaceTable label="Vendors" columns={columns} rows={vendors} rowKey={vendor => vendor.uuid}
          emptyMessage="No vendors match these filters." />}
      </section>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Activate vendor?</AlertDialogTitle>
          <AlertDialogDescription>
            Change {activationTarget?.business_name} from Pending to Active. The owner still needs to set their password if they haven’t accepted their invitation.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <Button disabled={busy || !activationTarget} onClick={() => { if (activationTarget) activateVendor(activationTarget) }}>
            {busy && <Spinner aria-hidden data-icon="inline-start" />}
            {busy ? "Activating…" : "Activate vendor"}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
      </AlertDialog>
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
    {canEdit && <Button disabled={busy} onClick={() => setMode("profile")}><Pencil data-icon="inline-start" aria-hidden />Edit business profile</Button>}
    {canEdit && <Button variant="outline" disabled={busy} onClick={() => setMode("images")}><ImageIcon data-icon="inline-start" aria-hidden />Manage images</Button>}
    {vendor.status === "pending" && vendor.jobs.some(job => job.kind === "provision" && job.status === "failed") && <Button variant="outline" disabled={busy} onClick={() => action("/retry", undefined, "Provisioning retry queued.")}>Retry provisioning</Button>}
    {canEdit && !vendor.activation?.consumed_at && <Button variant="outline" disabled={busy} onClick={() => action("/invite", undefined, "Activation email queued.")}>Resend activation</Button>}
    <Button variant="outline" disabled={busy} onClick={() => setMode("plan")}>Change plan</Button>
    <Button variant="outline" disabled={busy} onClick={() => setMode("payment")}>Record payment</Button>
    {!!actions.length && <div className="ml-auto flex flex-wrap items-center gap-1.5">
      {actions.map(value => <Button key={value} variant={value === "delete" ? "destructive" : "outline"} className="capitalize"
        disabled={busy} onClick={() => setMode(value)}>
        {value === "delete" ? <><Trash2 data-icon="inline-start" aria-hidden />Schedule deletion</> : value}
      </Button>)}
    </div>}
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
    <>
      {vendor.deletion_request && <Alert role="status" className="m-4"><AlertDescription>Owner requested deletion: {vendor.deletion_request.reason}</AlertDescription></Alert>}
      {!mode && <VendorDirectoryOverview vendor={vendor} />}
      {mode && <div className="p-4">
        {mode === "images" && canEdit && <VendorImages load={loadImages}
          upload={body => platformRequest<VendorImage>(imagePath, { method: "POST", body })}
          sign={uuid => platformRequest<{ url: string }>(imagePath + "/" + encodeURIComponent(uuid) + "/url")}
          onUploaded={reload} />}
        {mode === "profile" && canEdit && <form id="platform-vendor-detail-form" className="max-w-md" onSubmit={submit}>
          <FieldGroup className="gap-3">
            <VendorProfileFields key={vendor.organization_details.logo_url ?? ""} profile={vendor.organization_details} />
          </FieldGroup>
        </form>}
        {mode !== "profile" && mode !== "images" && <form key={mode} id="platform-vendor-detail-form" className="max-w-md" onSubmit={submit}>
          <FieldGroup className="gap-3">
            <h3 className="font-medium capitalize">{mode === "payment" ? "Record subscription payment" : mode === "plan" ? "Change plan" : mode + " vendor"}</h3>
            {mode === "plan" ? <Field><FieldLabel htmlFor="assigned-plan">Plan</FieldLabel><PlansSelect id="assigned-plan" plans={plans} initial={vendor.plan_id} /></Field>
              : mode === "payment" ? <>
                <FormField name="reference" label="Payment reference" placeholder="Enter transaction or invoice reference" />
                <FormField name="amount_minor" label={`Amount in ${vendor.organization_details.currency_code} minor units`} type="number" min={0} placeholder="e.g. 1500" />
                <WorkspaceRadioField name="payment_status" label="Payment status" defaultValue="paid"
                  options={[{ value: "paid", label: "Paid" }, { value: "unpaid", label: "Unpaid" }]} />
                <WorkspaceDateTime name="recorded_at" label="Payment date and time (your time zone)" calendarLabel="Open payment calendar" />
                <WorkspaceDateTime name="expires_at" label="Expiry date and time (your time zone)" calendarLabel="Open expiry calendar" />
              </> : <>
                <FormField name="reason" label="Reason" placeholder={`Describe why you’re choosing to ${mode} this vendor`} />
                {mode === "delete" && <FormField name="confirmation" label={`Type ${vendor.business_name} to confirm`} placeholder={vendor.business_name} />}
              </>}
          </FieldGroup>
        </form>}
      </div>}
    </>
  )
}
