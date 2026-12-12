import { useState } from "react"
import { createFileRoute, useNavigate, useRouter } from "@tanstack/react-router"
import { PlatformPageError, PlatformPageSkeleton } from "@/components/pages/platform-page-state"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ApiError, platformRequest } from "@/lib/api"
import { platformDate, readableStatus, type PlatformPlan, type PlatformVendor, type VendorDetail } from "@/lib/platform-types"

const statuses = ["pending", "active", "suspended", "pending_deletion", "purged"] as const
const selectClass = "h-9 w-full rounded-md border bg-background px-2 text-sm"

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
    offset: typeof values.offset === "number" && values.offset >= 0 ? values.offset : 0,
  }),
  loaderDeps: ({ search }) => search,
  loader: async ({ deps, abortController }) => {
    const query = new URLSearchParams({ q: deps.q, offset: String(deps.offset) })
    if (deps.status) query.set("status", deps.status)
    if (deps.plan) query.set("plan_id", deps.plan)
    const [directory, { plans }] = await Promise.all([
      platformRequest<{ vendors: PlatformVendor[]; more: boolean }>("/vendors?" + query, { signal: abortController.signal }),
      platformRequest<{ plans: PlatformPlan[] }>("/plans", { signal: abortController.signal }),
    ])
    return { ...directory, plans }
  },
  component: Vendors,
})

function FormField({ name, label, type = "text", initial, min }: { name: string; label: string; type?: string; initial?: string; min?: number }) {
  return <div className="grid gap-2"><Label htmlFor={name}>{label}</Label><Input id={name} name={name} type={type} min={min} defaultValue={initial} required /></div>
}

function PlansSelect({ plans, initial }: { plans: PlatformPlan[]; initial?: number }) {
  return <select id="vendor-plan" name="plan_id" className={selectClass} required defaultValue={initial ?? ""}>
    <option value="">Choose a plan</option>
    {plans.filter(plan => plan.is_active || plan.id === initial).map(plan =>
      <option key={plan.id} value={plan.id} disabled={!plan.is_active}>{plan.name}{!plan.is_active ? " (retired)" : ""}</option>)}
  </select>
}

function Vendors() {
  const { vendors, more, plans } = Route.useLoaderData()
  const search = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const router = useRouter()
  const [createKey, setCreateKey] = useState("")
  const [detail, setDetail] = useState<VendorDetail | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const [status, setStatus] = useState("")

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
    setDetail(await platformRequest<VendorDetail>(detailPath(id)))
  }

  async function refresh() {
    await router.invalidate()
    if (detail) await loadVendor(detail.uuid)
  }

  const action = (path: string, fields?: Record<string, unknown>, message = "Vendor updated.") => {
    if (!detail) return
    const id = detail.uuid
    void run(async () => {
      await platformRequest(detailPath(id) + path, { method: "POST", ...(fields ? { body: fields } : {}) })
      await router.invalidate()
      await loadVendor(id)
    }, message)
  }

  function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    void run(async () => {
      const vendor = await platformRequest<VendorDetail>("/vendors", { method: "POST", body: { ...values, request_id: createKey } })
      setCreateKey("")
      setDetail(vendor)
      await router.invalidate()
    }, "Vendor reserved. Database setup is queued.")
  }

  function filter(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    void navigate({ search: { q: String(values.get("q") ?? "").trim(), status: String(values.get("status") ?? ""), plan: String(values.get("plan") ?? ""), offset: 0 } })
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Vendors</h1>
        <div className="flex gap-2">
          <Button variant="outline" disabled={busy} onClick={() => void run(refresh)}>Refresh</Button>
          <Button disabled={busy || !plans.some(plan => plan.is_active)} onClick={() => { setError(""); setCreateKey(crypto.randomUUID()) }}>Create vendor</Button>
        </div>
      </div>
      {!plans.some(plan => plan.is_active) && <p className="text-sm text-muted-foreground">Create an active plan before adding a vendor.</p>}
      {error && <p role="alert" className="rounded-md border border-destructive p-3 text-sm text-destructive">{error}</p>}
      {status && <p role="status" className="text-sm">{status}</p>}
      {createKey && (
        <section className="rounded-lg border bg-card p-5">
          <h2 className="mb-4 font-semibold">New vendor</h2>
          <form className="grid gap-4 sm:grid-cols-2" onSubmit={create}>
            <FormField name="business_name" label="Business name" />
            <FormField name="owner_name" label="Owner name" />
            <FormField name="owner_email" label="Owner email" type="email" />
            <FormField name="owner_phone" label="Owner phone" type="tel" />
            <FormField name="country" label="Country code" initial="IN" />
            <FormField name="timezone" label="Time zone" initial={Intl.DateTimeFormat().resolvedOptions().timeZone} />
            <FormField name="currency_code" label="Currency code" initial="INR" />
            <div className="grid gap-2"><Label htmlFor="vendor-plan">Plan</Label><PlansSelect plans={plans} /></div>
            <div className="flex gap-2 sm:col-span-2"><Button type="submit" disabled={busy}>Create vendor</Button>
              <Button type="button" variant="outline" onClick={() => setCreateKey("")}>Cancel</Button></div>
          </form>
        </section>
      )}
      <form className="grid items-end gap-3 rounded-lg border p-4 sm:grid-cols-4" onSubmit={filter}>
        <div className="grid gap-2"><Label htmlFor="vendor-search">Search</Label><Input id="vendor-search" name="q" defaultValue={search.q} /></div>
        <div className="grid gap-2"><Label htmlFor="status-filter">Status</Label>
          <select id="status-filter" name="status" className={selectClass} defaultValue={search.status}><option value="">All statuses</option>
            {statuses.map(value => <option key={value} value={value}>{readableStatus(value)}</option>)}</select></div>
        <div className="grid gap-2"><Label htmlFor="plan-filter">Plan</Label>
          <select id="plan-filter" name="plan" className={selectClass} defaultValue={search.plan}><option value="">All plans</option>
            {plans.map(plan => <option key={plan.id} value={String(plan.id)}>{plan.name}</option>)}</select></div>
        <Button variant="outline" type="submit">Filter</Button>
      </form>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-left text-sm">
          <thead className="bg-muted/50"><tr>{["Vendor", "Customer code", "Status", "Plan"].map(label => <th key={label} className="px-4 py-3">{label}</th>)}</tr></thead>
          <tbody>{vendors.map(vendor => <tr key={vendor.uuid} className="border-t">
            <td className="p-2"><Button variant="ghost" disabled={busy} onClick={() => void run(() => loadVendor(vendor.uuid))}>{vendor.business_name}</Button></td>
            <td className="px-4 font-mono">{vendor.customer_code}</td><td className="px-4"><span className="status-label" data-status={vendor.status}>{readableStatus(vendor.status)}</span></td><td className="px-4">{vendor.plan_name}</td>
          </tr>)}</tbody>
        </table>
        {!vendors.length && <p className="p-4 text-sm text-muted-foreground">No vendors match these filters.</p>}
      </div>
      {(search.offset > 0 || more) && <div className="flex justify-end gap-2">
        <Button variant="outline" disabled={search.offset === 0} onClick={() => void navigate({ search: { ...search, offset: Math.max(0, search.offset - 25) } })}>Previous</Button>
        <Button variant="outline" disabled={!more} onClick={() => void navigate({ search: { ...search, offset: search.offset + 25 } })}>Next</Button>
      </div>}
      {detail && <VendorPanel key={detail.uuid} vendor={detail} plans={plans} busy={busy} action={action}
        close={() => setDetail(null)} />}
    </>
  )
}

type VendorAction = (path: string, fields?: Record<string, unknown>, message?: string) => void

function VendorPanel({ vendor, plans, busy, action, close }: { vendor: VendorDetail; plans: PlatformPlan[]; busy: boolean; action: VendorAction; close: () => void }) {
  const [mode, setMode] = useState<"plan" | "payment" | "suspend" | "resume" | "delete" | "restore" | null>(null)
  const [openedAt] = useState(Date.now)
  const zone = vendor.organization_details.timezone
  const actions = vendor.status === "active" ? ["suspend", "delete"] as const
    : vendor.status === "suspended" ? ["resume", "delete"] as const
      : vendor.status === "pending" ? ["delete"] as const
        : vendor.status === "pending_deletion" && vendor.purge_after && Date.parse(vendor.purge_after) > openedAt ? ["restore"] as const : []

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = Object.fromEntries(new FormData(event.currentTarget))
    if (mode === "plan") action("/plan", { plan_id: data.plan_id })
    else if (mode === "payment") action("/payments", {
      ...data, recorded_at: new Date(String(data.recorded_at)).toISOString(), expires_at: new Date(String(data.expires_at)).toISOString(),
    }, "Subscription payment recorded.")
    else if (mode) action("/lifecycle", { ...data, action: mode })
  }

  return (
    <section className="space-y-5 rounded-lg border bg-card p-5" aria-label="Vendor details">
      <div className="flex items-start justify-between gap-3">
        <div><h2 className="text-xl font-semibold">{vendor.business_name}</h2><p className="text-sm capitalize text-muted-foreground">{readableStatus(vendor.status)} · Database {vendor.database_status}</p></div>
        <Button variant="ghost" onClick={close}>Close</Button>
      </div>
      <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Customer code", vendor.customer_code], ["Owner", vendor.owner_name ?? "—"], ["Owner email", vendor.owner_email ?? "—"],
          ["Owner phone", vendor.owner_phone ?? "—"], ["Plan", vendor.plan_name], ["Plan expiry", platformDate(vendor.plan_expires_at, zone)],
          ["Activation expiry", platformDate(vendor.activation?.expires_at ?? null, zone)], ["Purge due", platformDate(vendor.purge_after, zone)],
        ].map(([label, value]) => <div key={label}><dt className="text-muted-foreground">{label}</dt><dd className="break-words">{value}</dd></div>)}
      </dl>
      {vendor.deletion_request && <p className="rounded border p-3 text-sm">Owner requested deletion: {vendor.deletion_request.reason}</p>}
      {vendor.status !== "purged" && (
        <div className="flex flex-wrap gap-2">
          {vendor.status === "pending" && vendor.jobs.some(job => job.kind === "provision" && job.status === "failed") && <Button variant="outline" disabled={busy} onClick={() => action("/retry", undefined, "Provisioning retry queued.")}>Retry provisioning</Button>}
          {vendor.status === "pending" && vendor.database_status === "ready" && <Button variant="outline" disabled={busy} onClick={() => action("/invite", undefined, "Activation email queued.")}>Resend activation</Button>}
          <Button variant="outline" disabled={busy} onClick={() => setMode("plan")}>Change plan</Button>
          <Button variant="outline" disabled={busy} onClick={() => setMode("payment")}>Record payment</Button>
          {actions.map(value => <Button key={value} variant={value === "delete" ? "destructive" : "outline"} className="capitalize"
            disabled={busy} onClick={() => setMode(value)}>{value === "delete" ? "Schedule deletion" : value}</Button>)}
        </div>
      )}
      {mode && <form key={mode} className="grid max-w-md gap-3 rounded-lg border p-4" onSubmit={submit}>
        <h3 className="font-medium capitalize">{mode === "payment" ? "Record subscription payment" : mode === "plan" ? "Change plan" : mode + " vendor"}</h3>
        {mode === "plan" ? <><Label htmlFor="vendor-plan">Plan</Label><PlansSelect plans={plans} initial={vendor.plan_id} /></>
          : mode === "payment" ? <>
            <FormField name="reference" label="Payment reference" />
            <FormField name="amount_minor" label={`Amount in ${vendor.organization_details.currency_code} minor units`} type="number" min={0} />
            <Label htmlFor="payment-status">Payment status</Label>
            <select name="payment_status" id="payment-status" className={selectClass}><option value="paid">Paid</option><option value="unpaid">Unpaid</option></select>
            <FormField name="recorded_at" label="Payment date and time (your time zone)" type="datetime-local" />
            <FormField name="expires_at" label="Expiry date and time (your time zone)" type="datetime-local" />
          </> : <>
            <FormField name="reason" label="Reason" />
            {mode === "delete" && <FormField name="confirmation" label={`Type ${vendor.business_name} to confirm`} />}
          </>}
        <div className="flex gap-2"><Button type="submit" disabled={busy}>Confirm</Button>
          <Button type="button" variant="outline" onClick={() => setMode(null)}>Cancel</Button></div>
      </form>}
      <div className="grid gap-4 text-sm lg:grid-cols-3">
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
