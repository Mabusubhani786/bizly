import { type ReactNode } from "react"
import { Building2, ClipboardCopy, Database, ImageIcon, Mail, Phone, X } from "lucide-react"
import { BizlyIcon } from "@/components/bizly-icon"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Skeleton } from "@/components/ui/skeleton"
import { toast } from "@/components/ui/toast"
import { businessTypeLabel, platformDate, readableStatus, type PlatformVendor, type VendorDetail } from "@/lib/platform-types"

const sectionTitle = "text-xs font-semibold uppercase tracking-wide text-muted-foreground"
const panel = "min-w-0 rounded-card border bg-card p-3"
const item = "min-w-0 rounded-control border bg-muted/40 px-2.5 py-1.5"
const contactGrid = "grid gap-2 min-[420px]:grid-cols-2 md:grid-cols-4"
const brandingGrid = "grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,290px)]"
const connectionGrid = "grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]"
const activityGrid = "grid md:grid-cols-3 md:divide-x"
const activitySections = ["Provisioning & Delivery", "Subscription History", "Activity & Audit"]

function VendorLogo({ url, large = false }: { url?: string | null; large?: boolean }) {
  return <Avatar className={large ? "vendor-logo-stage h-40 w-full rounded-control border after:hidden" : "size-10 rounded-control border bg-muted/40 after:hidden"}>
    <AvatarImage src={url || undefined} alt={large ? "Vendor logo" : ""} referrerPolicy="no-referrer"
      className="rounded-none object-contain p-1" />
    <AvatarFallback className="flex-col gap-1 rounded-control border-dashed bg-muted/75">
      <ImageIcon className={large ? "size-7" : "size-4"} aria-hidden />
      {large && <span>No logo uploaded</span>}
    </AvatarFallback>
  </Avatar>
}

export function VendorDirectorySheet({ vendor, preview, busy, loading, actions, children }: {
  vendor: VendorDetail | null
  preview: PlatformVendor | undefined
  busy: boolean
  loading: boolean
  actions?: ReactNode
  children: ReactNode
}) {
  const summary = vendor ?? preview
  const zone = vendor?.organization_details.timezone
  return <SheetContent side="right" showCloseButton={false}
    className="gap-0 overflow-hidden data-[side=right]:w-full data-[side=right]:sm:max-w-4xl">
    <section aria-label="Vendor details" className="flex min-h-0 flex-1 flex-col">
      <SheetHeader className="flex shrink-0 flex-row flex-wrap items-center justify-between gap-2.5 border-b px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <VendorLogo url={summary?.organization_details.logo_url ?? null} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <SheetTitle className="text-base leading-tight font-semibold wrap-anywhere">{summary?.business_name ?? "Vendor details"}</SheetTitle>
              {summary && <span className="rounded-control border bg-muted/40 px-1.5 font-mono text-xs text-muted-foreground">{summary.customer_code}</span>}
            </div>
            <SheetDescription className="mt-0.5 text-xs">Review and manage this vendor’s workspace.</SheetDescription>
          </div>
        </div>
        <div className="ml-auto flex flex-wrap items-center justify-end gap-1.5">
          {summary && <>
            <Badge variant="status" data-status={summary.status} className="capitalize">{readableStatus(summary.status)}</Badge>
            <Badge variant="outline" className="capitalize">Database {readableStatus(summary.database_status)}</Badge>
          </>}
          <SheetClose render={<Button size="sm" variant="outline" disabled={busy} />}>
            <X data-icon="inline-start" aria-hidden /> Close
          </SheetClose>
        </div>
      </SheetHeader>
      {loading && <span role="status" className="sr-only">Loading vendor details…</span>}
      {(vendor || loading) && <dl aria-label="Subscription and lifecycle" className="grid shrink-0 grid-cols-2 gap-x-3 gap-y-2 border-b bg-muted/40 px-4 py-2.5 sm:grid-cols-4">
        {[
          ["Plan", summary?.plan_name],
          ["Activation expiry", platformDate(vendor?.activation?.expires_at ?? null, zone)],
          ["Plan expiry", platformDate(vendor?.plan_expires_at ?? null, zone)],
          ["Purge due", platformDate(vendor?.purge_after ?? null, zone)],
        ].map(([label, value]) => <div key={label} className="min-w-0">
          <dt className={sectionTitle}>{loading ? <Skeleton aria-hidden className="my-0.5 h-2.5 w-16 rounded-control" /> : label}</dt>
          <dd className="mt-0.5 text-xs font-semibold wrap-anywhere">
            {loading ? <Skeleton aria-hidden className="my-0.5 h-3 w-20 max-w-full rounded-control" /> : value}
          </dd>
        </div>)}
      </dl>}
      <div aria-busy={busy || loading} className="vendor-directory-sheet-body min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {loading ? <VendorDirectorySkeleton /> : children}
      </div>
      {(actions || loading) && <SheetFooter className="max-h-[35dvh] shrink-0 flex-row flex-wrap items-center gap-1.5 overflow-y-auto border-t bg-muted/40 px-4 py-2.5">
        {loading ? [112, 86, 76, 90, 56, 112].map((width, index) =>
          <Skeleton key={index} aria-hidden className="h-7 rounded-control" style={{ width }} />) : actions}
      </SheetFooter>}
    </section>
  </SheetContent>
}

function CopyValue({ label, value }: { label: string; value: string }) {
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      toast.add({ title: label + " copied.", type: "success" })
    } catch {
      toast.add({ title: "Unable to copy " + label.toLowerCase() + ".", type: "error" })
    }
  }

  return <div className="flex min-w-0 flex-col gap-1">
    <span className="text-xs font-medium text-muted-foreground">{label}</span>
    <div className="flex min-w-0 items-center gap-1.5 rounded-control border bg-muted/40 py-0.5 pr-0.5 pl-2">
      <span className="min-w-0 flex-1 truncate font-mono text-xs" title={value}>{value}</span>
      <Button type="button" size="icon-sm" variant="outline" aria-label={`Copy ${label.toLowerCase()}`} onClick={() => void copy()}>
        <ClipboardCopy aria-hidden />
      </Button>
    </div>
  </div>
}

function DetailSection({ title, count, className = "", loading = false, children }: {
  title: string; count?: string; className?: string; loading?: boolean; children: ReactNode
}) {
  return <section aria-label={title} className={"flex flex-col gap-2 border-b px-4 py-3 " + className}>
    <div className="flex flex-wrap items-center justify-between gap-1.5">
      {loading ? <Skeleton className="my-0.5 h-3 w-36 rounded-control" /> : <h3 className={sectionTitle}>{title}</h3>}
      {count && <Badge variant="outline">{count}</Badge>}
    </div>
    {children}
  </section>
}

function VendorDirectorySkeleton() {
  return <div aria-hidden="true">
    <DetailSection title="Ownership & Contact" loading>
      <div className={contactGrid}>
        {Array.from({ length: 4 }, (_, index) => <div key={index} className={item + " flex h-11 items-center gap-2"}>
          <Skeleton className="size-7 shrink-0 rounded-control" />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <Skeleton className="h-2.5 w-1/2 rounded-control" />
            <Skeleton className="h-3 w-4/5 rounded-control" />
          </div>
        </div>)}
      </div>
    </DetailSection>
    <DetailSection title="Business Profile & Branding" className="bg-muted/30" loading>
      <div className={brandingGrid}>
        <div className={panel + " flex flex-col gap-2"}>
          <Skeleton className="h-3.5 w-28 rounded-control" />
          <div className={item + " flex items-center gap-3"}>
            <Skeleton className="h-2.5 w-20 rounded-control" />
            <Skeleton className="h-3 w-24 rounded-control" />
          </div>
          <div className={item + " flex grow flex-col gap-2 pt-2"}>
            <Skeleton className="h-2.5 w-28 rounded-control" />
            <Skeleton className="h-3 w-4/5 rounded-control" />
            <Skeleton className="h-3 w-3/5 rounded-control" />
          </div>
        </div>
        <div className={panel + " flex flex-col gap-2"}>
          <Skeleton className="h-3.5 w-24 rounded-control" />
          <div className="grid h-40 place-items-center rounded-control border bg-muted/40">
            <Skeleton className="size-14 rounded-control" />
          </div>
          <div className={item + " flex items-center justify-between gap-2"}>
            <Skeleton className="h-3 w-3/4 rounded-control" />
            <Skeleton className="size-5 shrink-0 rounded-control" />
          </div>
        </div>
      </div>
    </DetailSection>
    <DetailSection title="Application & Database Connection" loading>
      <div className={connectionGrid}>
        <div className={panel + " flex flex-col gap-2"}>
          <Skeleton className="h-3.5 w-28 rounded-control" />
          <Skeleton className="h-2.5 w-28 rounded-control" />
          <div className={item + " flex items-center justify-between gap-2"}>
            <Skeleton className="h-3 w-2/3 rounded-control" />
            <Skeleton className="size-5 shrink-0 rounded-control" />
          </div>
        </div>
        <div className={panel + " flex flex-col gap-2"}>
          <Skeleton className="h-3.5 w-32 rounded-control" />
          <div className="grid grid-cols-2 gap-1.5">
            {Array.from({ length: 4 }, (_, index) => <div key={index} className={item + " flex flex-col gap-1"}>
              <Skeleton className="h-2 w-10 rounded-control" />
              <Skeleton className="h-3 w-3/4 rounded-control" />
            </div>)}
          </div>
        </div>
      </div>
    </DetailSection>
    <div className={activityGrid}>
      {activitySections.map(title => <DetailSection key={title} title={title} loading>
        <div className={item + " flex flex-col gap-1.5"}>
          <div className="flex items-center justify-between gap-2">
            <Skeleton className="h-3 w-1/2 rounded-control" />
            <Skeleton className="h-3 w-10 rounded-control" />
          </div>
          <Skeleton className="h-2.5 w-2/3 rounded-control" />
        </div>
      </DetailSection>)}
    </div>
  </div>
}

export function VendorDirectoryOverview({ vendor }: { vendor: VendorDetail }) {
  const profile = vendor.organization_details
  const zone = profile.timezone
  const signInUrl = new URL(`/${encodeURIComponent(vendor.customer_code)}/sign-in`, window.location.origin).href
  const connection = vendor.database_connection
  const contacts = [
    { label: "Customer code", value: vendor.customer_code, Icon: Building2 },
    { label: "Owner", value: vendor.owner_name, Icon: null },
    { label: "Owner email", value: vendor.owner_email, Icon: Mail },
    { label: "Owner phone", value: vendor.owner_phone, Icon: Phone },
  ]

  return <>
    <DetailSection title="Ownership & Contact">
      <dl className={contactGrid}>
        {contacts.map(({ label, value, Icon }) => <div key={label} className={item + " flex items-center gap-2"}>
          <span className="grid size-7 shrink-0 place-items-center rounded-control border bg-card text-primary">
            {Icon ? <Icon className="size-3.5" aria-hidden /> : <BizlyIcon name="users" className="size-3.5" />}
          </span>
          <div className="min-w-0">
            <dt className={sectionTitle}>{label}</dt>
            <dd className="truncate text-xs font-semibold" title={value ?? undefined}>{value ?? "—"}</dd>
          </div>
        </div>)}
      </dl>
    </DetailSection>

    <DetailSection title="Business Profile & Branding" className="bg-muted/30">
      <div className={brandingGrid}>
        <div className={panel + " flex flex-col gap-2"}>
          <h4 className="flex items-center gap-1.5 text-xs font-semibold"><Building2 className="size-3.5" aria-hidden /> Storefront details</h4>
          <dl className="flex grow flex-col gap-2">
            <div className={item + " grid items-center gap-x-2 sm:grid-cols-[115px_minmax(0,1fr)]"}>
              <dt className={sectionTitle}>Business type</dt>
              <dd className="text-xs font-semibold wrap-anywhere">{businessTypeLabel(profile.business_type, profile.business_type_label)}</dd>
            </div>
            <div className={item + " grow"}>
              <dt className={sectionTitle}>Business description</dt>
              <dd className="mt-1 text-xs leading-relaxed wrap-anywhere whitespace-pre-wrap">{profile.business_description || "—"}</dd>
            </div>
          </dl>
        </div>
        <div className={panel + " flex flex-col gap-2"}>
          <h4 className="flex items-center gap-1.5 text-xs font-semibold"><ImageIcon className="size-3.5" aria-hidden /> Vendor logo</h4>
          <VendorLogo url={profile.logo_url ?? null} large />
          {profile.logo_url && <CopyValue label="Vendor logo URL" value={profile.logo_url} />}
        </div>
      </div>
    </DetailSection>

    <DetailSection title="Application & Database Connection">
      <div className={connectionGrid}>
        <section className={panel + " flex flex-col gap-2 bg-muted/40"}>
          <h4 className="flex items-center gap-1.5 text-xs font-semibold"><BizlyIcon name="globe" className="size-3.5" /> Application access</h4>
          <CopyValue label="Workspace sign-in URL" value={signInUrl} />
        </section>
        <section className={panel + " flex flex-col gap-2 bg-muted/40"}>
          <h4 className="flex items-center gap-1.5 text-xs font-semibold"><Database className="size-3.5" aria-hidden /> PostgreSQL database</h4>
          {connection ? <dl className="grid grid-cols-2 gap-1.5">
            {[
              ["Host", connection.host], ["Port", connection.port],
              ["Database", connection.database], ["Runtime role", connection.role],
            ].map(([label, value]) => <div key={label} className={item + " bg-card"}>
              <dt className={sectionTitle}>{label}</dt>
              <dd className="truncate font-mono text-xs" title={value == null ? undefined : String(value)}>{value ?? "—"}</dd>
            </div>)}
          </dl> : <p className="text-xs text-muted-foreground">Connection details are unavailable.</p>}
        </section>
      </div>
    </DetailSection>

    <div className={activityGrid}>
      <DetailSection title="Provisioning & Delivery" count={vendor.jobs.length + (vendor.jobs.length === 1 ? " job" : " jobs")}>
        {vendor.jobs.length ? <ul className="grid gap-1.5">{vendor.jobs.map((job, index) => <li key={index} className={item}>
          <div className="flex flex-wrap items-center justify-between gap-1 text-xs font-semibold capitalize">
            {readableStatus(job.kind)}
            <Badge variant="status" data-status={job.status}>{readableStatus(job.status)}</Badge>
          </div>
          <p className="text-xs text-muted-foreground">{job.attempts} {job.attempts === 1 ? "attempt" : "attempts"}{job.updated_time && <> · {platformDate(job.updated_time, zone)}</>}</p>
          {job.failure && <p className="text-xs text-destructive">Delivery or processing failed.</p>}
        </li>)}</ul> : <p className="text-xs text-muted-foreground">No jobs recorded.</p>}
      </DetailSection>
      <DetailSection title="Subscription History" count={vendor.payments.length + (vendor.payments.length === 1 ? " record" : " records")}>
        {vendor.payments.length ? <ul className="grid gap-1.5">{vendor.payments.map(payment => <li key={payment.id} className={item}>
          <div className="flex flex-wrap items-center justify-between gap-1 text-xs font-semibold wrap-anywhere">
            {payment.reference}
            <Badge variant="status" data-status={payment.payment_status} className="capitalize">{payment.payment_status}</Badge>
          </div>
          <p className="text-xs text-muted-foreground">{payment.currency_code
            ? new Intl.NumberFormat(undefined, { style: "currency", currency: payment.currency_code }).format(payment.amount_minor / 10 ** (payment.currency_exponent ?? 0))
            : payment.amount_minor} · Expires {platformDate(payment.expires_at, zone)}</p>
        </li>)}</ul> : <p className="text-xs text-muted-foreground">No payments recorded.</p>}
      </DetailSection>
      <DetailSection title="Activity & Audit" count={vendor.history.length + (vendor.history.length === 1 ? " event" : " events")}>
        {vendor.history.length ? <ol className="grid gap-1.5">{vendor.history.map((event, index) => <li key={index} className={item + " flex items-start gap-2"}>
          <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" aria-hidden />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              <Badge variant="outline" className="capitalize">{readableStatus(event.action.replace("vendor.", ""))}</Badge>
              {platformDate(event.created_time, zone)}
            </div>
            {event.detail.reason && <p className="mt-0.5 text-xs wrap-anywhere">{event.detail.reason}</p>}
          </div>
        </li>)}</ol> : <p className="text-xs text-muted-foreground">No activity recorded.</p>}
      </DetailSection>
    </div>
  </>
}
