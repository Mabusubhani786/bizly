import { useCallback, useState } from "react"
import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router"
import { PlatformPageError, PlatformPageSkeleton } from "@/components/pages/platform-page-state"
import { WorkspaceDrawer } from "@/components/pages/workspace-drawer"
import { BusinessTypeOptions, VendorProfileFields } from "@/components/pages/vendor-profile-fields"
import { VendorImages } from "@/components/pages/vendor-images"
import { Drawer, DrawerTrigger } from "@/components/ui/drawer"
import { Skeleton } from "@/components/ui/skeleton"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { Input } from "@/components/ui/input"
import { Textarea } from "@/components/ui/textarea"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent } from "@/components/ui/card"
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { ApiError, platformRequest } from "@/lib/api"
import { businessTypeLabel, platformDate, readableStatus, type PlatformPlan, type PlatformVendor, type VendorDetail, type VendorImage } from "@/lib/platform-types"
import { vendorProfilePayload } from "@/lib/vendor-media"

const statuses = ["pending", "active", "suspended", "pending_deletion", "purged"] as const

export const Route = createFileRoute("/__platformLayout/platform/vendors")({
  staticData: { breadcrumb: "Vendors" },
  pendingMs: 0,
  pendingMinMs: 0,
  pendingComponent: () => <PlatformPageSkeleton page="Vendors" />,
  errorComponent: PlatformPageError,
  validateSearch: (values: Record<string, unknown>) => ({
    q: typeof values.q === "string" ? values.q : "",
    status: typeof values.status === "string" ? values.status : "",
    plan: typeof values.plan === "string" ? values.plan : "",
    businessType: typeof values.businessType === "string" ? values.businessType : "",
    offset: typeof values.offset === "number" && values.offset >= 0 ? values.offset : 0,
  }),
  loaderDeps: ({ search }) => search,
  loader: async ({ deps, abortController }) => {
    const query = new URLSearchParams({ q: deps.q, offset: String(deps.offset) })
    if (deps.status) query.set("status", deps.status)
    if (deps.plan) query.set("plan_id", deps.plan)
    if (deps.businessType) query.set("business_type", deps.businessType)
    const [directory, { plans }, { countries }] = await Promise.all([
      platformRequest<{ vendors: PlatformVendor[]; more: boolean }>("/vendors?" + query, { signal: abortController.signal }),
      platformRequest<{ plans: PlatformPlan[] }>("/plans", { signal: abortController.signal }),
      platformRequest<{ countries: { code: string; currency: string; name: string }[] }>("/countries", { signal: abortController.signal }),
    ])
    return { ...directory, plans, countries }
  },
  component: Vendors,
})

function FormField({ name, label, type = "text", initial, min }: { name: string; label: string; type?: string; initial?: string; min?: number }) {
  return <Field><FieldLabel htmlFor={name}>{label}</FieldLabel><Input id={name} name={name} type={type} min={min} defaultValue={initial} required /></Field>
}

function PlansSelect({ id, plans, initial }: { id: string; plans: PlatformPlan[]; initial?: number }) {
  return <NativeSelect id={id} name="plan_id" className="w-full" required defaultValue={initial ?? ""}>
    <NativeSelectOption value="">Choose a plan</NativeSelectOption>
    {plans.filter(plan => plan.is_active || plan.id === initial).map(plan =>
      <NativeSelectOption key={plan.id} value={plan.id} disabled={!plan.is_active}>{plan.name}{!plan.is_active ? " (retired)" : ""}</NativeSelectOption>)}
  </NativeSelect>
}

function Vendors() {
  const { vendors, more, plans, countries } = Route.useLoaderData()
  const search = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const router = useRouter()
  const [createKey, setCreateKey] = useState("")
  const [country, setCountry] = useState("IN")
  const [viewId, setViewId] = useState("")
  const [detail, setDetail] = useState<VendorDetail | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [status, setStatus] = useState("")

  const drawerOpen = Boolean(createKey || viewId)

  function closeDrawer() {
    setCreateKey("")
    setViewId("")
    setDetail(null)
    setError("")
  }

  const detailPath = (id: string) => "/vendors/" + encodeURIComponent(id)
  async function run(work: () => Promise<void>, success = "") {
    setBusy(true)
    setError("")
    setStatus("")
    try {
      await work()
      setStatus(success)
    } catch (error) {
      setError(error instanceof ApiError ? error.message : "The platform request failed. Try again.")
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

  function filter(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    void navigate({ search: { q: String(values.get("q") ?? "").trim(), status: String(values.get("status") ?? ""),
      plan: String(values.get("plan") ?? ""), businessType: String(values.get("businessType") ?? ""), offset: 0 } })
  }

  return (
    <Drawer swipeDirection="right" open={drawerOpen} onOpenChange={open => {
      if (!open && !busy) closeDrawer()
    }}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Vendors</h1>
        <div className="flex gap-2">
          <Button variant="outline" disabled={busy} onClick={() => void run(refresh)}>Refresh</Button>
          <DrawerTrigger render={<Button disabled={busy || !plans.some(plan => plan.is_active)} />}
            onClick={() => { closeDrawer(); setCountry("IN"); setCreateKey(crypto.randomUUID()); setStatus("") }}>
            Create vendor
          </DrawerTrigger>
        </div>
      </div>
      {!plans.some(plan => plan.is_active) && <p className="text-sm text-muted-foreground">Create an active plan before adding a vendor.</p>}
      {!drawerOpen && error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      {!drawerOpen && status && <p role="status">{status}</p>}
      {drawerOpen && (
        <WorkspaceDrawer
          title={createKey ? "Create vendor" : detail?.business_name ?? "Vendor details"}
          description={createKey ? "Set up a vendor and its owner account." : "Review and manage this vendor’s workspace."}
          closeLabel={createKey ? "Cancel" : "Close"}
          className={createKey ? undefined : "sm:max-w-2xl"}
          busy={busy}
          actions={createKey && <Button type="submit" form="platform-vendor-form" disabled={busy}>
            {busy && <Spinner aria-hidden data-icon="inline-start" />}Create vendor
          </Button>}
        >
          <div className="flex flex-col gap-4">
            {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
            {status && <p role="status">{status}</p>}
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
                    <NativeSelect className="w-full" id="country" name="country" value={country} onChange={event => setCountry(event.target.value)} required>
                      {countries.map(item => <NativeSelectOption key={item.code} value={item.code}>{item.name} ({item.code})</NativeSelectOption>)}
                    </NativeSelect>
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
              <VendorPanel key={detail.uuid} vendor={detail} plans={plans} busy={busy} action={action}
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
        </WorkspaceDrawer>
      )}
      <Card>
        <CardContent>
          <form onSubmit={filter}>
            <FieldGroup className="grid items-end gap-3 sm:grid-cols-3 lg:grid-cols-5">
              <Field>
                <FieldLabel htmlFor="business-type-filter">Business type</FieldLabel>
                <NativeSelect id="business-type-filter" name="businessType" className="w-full" defaultValue={search.businessType}>
                  <NativeSelectOption value="">All business types</NativeSelectOption>
                  <BusinessTypeOptions />
                </NativeSelect>
              </Field>
              <Field>
                <FieldLabel htmlFor="vendor-search">Search</FieldLabel>
                <Input id="vendor-search" name="q" defaultValue={search.q} />
              </Field>
              <Field>
                <FieldLabel htmlFor="status-filter">Status</FieldLabel>
                <NativeSelect id="status-filter" name="status" className="w-full" defaultValue={search.status}>
                  <NativeSelectOption value="">All statuses</NativeSelectOption>
                  {statuses.map(value => <NativeSelectOption key={value} value={value}>{readableStatus(value)}</NativeSelectOption>)}
                </NativeSelect>
              </Field>
              <Field>
                <FieldLabel htmlFor="plan-filter">Plan</FieldLabel>
                <NativeSelect id="plan-filter" name="plan" className="w-full" defaultValue={search.plan}>
                  <NativeSelectOption value="">All plans</NativeSelectOption>
                  {plans.map(plan => <NativeSelectOption key={plan.id} value={String(plan.id)}>{plan.name}</NativeSelectOption>)}
                </NativeSelect>
              </Field>
              <Button variant="outline" type="submit">Filter</Button>
            </FieldGroup>
          </form>
        </CardContent>
      </Card>
      <Card className="gap-0 py-0">
        <Table>
          <TableHeader>
            <TableRow>
              {["Vendor", "Business type", "Customer code", "Status", "Plan"].map(label => <TableHead scope="col" key={label}>{label}</TableHead>)}
            </TableRow>
          </TableHeader>
          <TableBody>
            {vendors.map(vendor => (
              <TableRow key={vendor.uuid}>
                <TableCell>
                  <DrawerTrigger render={<Button variant="ghost" disabled={busy} />} onClick={() => {
                    setDetail(null)
                    setViewId(vendor.uuid)
                    void run(() => loadVendor(vendor.uuid))
                  }}>
                    {vendor.business_name}
                  </DrawerTrigger>
                </TableCell>
                <TableCell>{businessTypeLabel(vendor.organization_details.business_type, vendor.organization_details.business_type_label)}</TableCell>
                <TableCell className="font-mono">{vendor.customer_code}</TableCell>
                <TableCell><Badge variant="status" data-status={vendor.status}>{readableStatus(vendor.status)}</Badge></TableCell>
                <TableCell>{vendor.plan_name}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {!vendors.length && <Empty><EmptyHeader><EmptyDescription>No vendors match these filters.</EmptyDescription></EmptyHeader></Empty>}
      </Card>
      {(search.offset > 0 || more) && <div className="flex justify-end gap-2">
        <Button variant="outline" disabled={search.offset === 0} onClick={() => void navigate({ search: { ...search, offset: Math.max(0, search.offset - 25) } })}>Previous</Button>
        <Button variant="outline" disabled={!more} onClick={() => void navigate({ search: { ...search, offset: search.offset + 25 } })}>Next</Button>
      </div>}
    </Drawer>
  )
}

type VendorAction = (path: string, fields?: Record<string, unknown> | FormData, message?: string, method?: "POST" | "PATCH") => void

function VendorPanel({ vendor, plans, busy, action, reload }: {
  vendor: VendorDetail; plans: PlatformPlan[]; busy: boolean; action: VendorAction; reload: () => void
}) {
  const [mode, setMode] = useState<"profile" | "images" | "plan" | "payment" | "suspend" | "resume" | "delete" | "restore" | null>(null)
  const [openedAt] = useState(Date.now)
  const imagePath = "/vendors/" + encodeURIComponent(vendor.uuid) + "/images"
  const loadImages = useCallback(() => platformRequest<{ images: VendorImage[] }>(imagePath), [imagePath])
  const canEdit = vendor.database_status === "ready" && (vendor.status === "pending" || vendor.status === "active")
  const zone = vendor.organization_details.timezone
  const actions = vendor.status === "active" ? ["suspend", "delete"] as const
    : vendor.status === "suspended" ? ["resume", "delete"] as const
      : vendor.status === "pending" ? ["delete"] as const
        : vendor.status === "pending_deletion" && vendor.purge_after && Date.parse(vendor.purge_after) > openedAt ? ["restore"] as const : []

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
      {vendor.status !== "purged" && (
        <div className="flex flex-wrap gap-2">
          {canEdit && <Button variant="outline" disabled={busy} onClick={() => setMode("profile")}>Edit business profile</Button>}
          {canEdit && <Button variant="outline" disabled={busy} onClick={() => setMode("images")}>Manage images</Button>}
          {vendor.status === "pending" && vendor.jobs.some(job => job.kind === "provision" && job.status === "failed") && <Button variant="outline" disabled={busy} onClick={() => action("/retry", undefined, "Provisioning retry queued.")}>Retry provisioning</Button>}
          {vendor.status === "pending" && vendor.database_status === "ready" && <Button variant="outline" disabled={busy} onClick={() => action("/invite", undefined, "Activation email queued.")}>Resend activation</Button>}
          <Button variant="outline" disabled={busy} onClick={() => setMode("plan")}>Change plan</Button>
          <Button variant="outline" disabled={busy} onClick={() => setMode("payment")}>Record payment</Button>
          {actions.map(value => <Button key={value} variant={value === "delete" ? "destructive" : "outline"} className="capitalize"
            disabled={busy} onClick={() => setMode(value)}>{value === "delete" ? "Schedule deletion" : value}</Button>)}
        </div>
      )}
      {mode === "images" && canEdit && <VendorImages load={loadImages}
        upload={body => platformRequest<VendorImage>(imagePath, { method: "POST", body })}
        sign={uuid => platformRequest<{ url: string }>(imagePath + "/" + encodeURIComponent(uuid) + "/url")}
        onUploaded={reload} />}
      {mode === "profile" && canEdit && <form className="max-w-md" onSubmit={submit}>
        <FieldGroup className="gap-3">
          <VendorProfileFields key={vendor.organization_details.logo_url ?? ""} profile={vendor.organization_details} />
          <Button type="submit" disabled={busy}>Save business profile</Button>
        </FieldGroup>
      </form>}
      {mode && mode !== "profile" && mode !== "images" && <form key={mode} className="max-w-md" onSubmit={submit}>
        <FieldGroup className="gap-3">
          <h3 className="font-medium capitalize">{mode === "payment" ? "Record subscription payment" : mode === "plan" ? "Change plan" : mode + " vendor"}</h3>
          {mode === "plan" ? <Field><FieldLabel htmlFor="assigned-plan">Plan</FieldLabel><PlansSelect id="assigned-plan" plans={plans} initial={vendor.plan_id} /></Field>
            : mode === "payment" ? <>
              <FormField name="reference" label="Payment reference" />
              <FormField name="amount_minor" label={`Amount in ${vendor.organization_details.currency_code} minor units`} type="number" min={0} />
              <Field>
                <FieldLabel htmlFor="payment-status">Payment status</FieldLabel>
                <NativeSelect name="payment_status" id="payment-status" className="w-full">
                  <NativeSelectOption value="paid">Paid</NativeSelectOption>
                  <NativeSelectOption value="unpaid">Unpaid</NativeSelectOption>
                </NativeSelect>
              </Field>
              <FormField name="recorded_at" label="Payment date and time (your time zone)" type="datetime-local" />
              <FormField name="expires_at" label="Expiry date and time (your time zone)" type="datetime-local" />
            </> : <>
              <FormField name="reason" label="Reason" />
              {mode === "delete" && <FormField name="confirmation" label={`Type ${vendor.business_name} to confirm`} />}
            </>}
          <div className="flex gap-2"><Button type="submit" disabled={busy}>Confirm</Button>
            <Button type="button" variant="outline" onClick={() => setMode(null)}>Cancel</Button></div>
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
