import { WorkspaceAvatar } from "@/components/workspace-shell"
import { Link, createFileRoute } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Alert, AlertAction, AlertDescription } from "@/components/ui/alert"
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card"
import { AnalyticsCharts, type AnalyticsChartData } from "@/components/pages/analytics-charts"
import { DashboardChart } from "@/components/pages/dashboard-chart"
import { HospitalityFeature } from "@/components/pages/hospitality-feature"
import { WorkspaceTable } from "@/components/workspace-table"
import { DashboardOrderMix } from "@/components/pages/dashboard-order-mix"
import { WorkspaceMetrics } from "@/components/pages/workspace-metrics"
import { ReportControls } from "@/components/pages/report-controls"
import { Field, FieldLabel } from "@/components/ui/field"
import { useOrderActivity } from "@/hooks/use-order-activity"
import { WorkspaceCombobox } from "@/components/workspace-combobox"
import { Skeleton } from "@/components/ui/skeleton"
import { canOpenPage, vendorPages, workspaceIcon } from "@/config/menu"
import { BizlyIcon } from "@/components/bizly-icon"
import { analyticsPeriods, recordLabel, vendorRecords } from "@/config/vendor-records"
import { useReceiptRealtime } from "@/hooks/use-receipt-realtime"
import { useIsMobile } from "@/hooks/use-mobile"
import { workspaceApi } from "@/lib/api"
import type { User } from "@/lib/types"
import type { VendorProfile } from "@/lib/platform-types"

export const Route = createFileRoute("/__mainLayout/dashboard")({
  staticData: { breadcrumb: "Dashboard" },
  component: DashboardRoute,
})

type Sales = {
  currency_code: string
  currency_exponent: number
  paid_minor: string
  refund_minor: string
  gross_minor: string
  discount_minor: string
  tax_minor: string
  charge_minor: string
  order_count: number
  dine_in_minor: string
  takeaway_minor: string
  dine_in_count: number
  takeaway_count: number
}

type Order = {
  uuid: string
  order_number: string | null
  confirmed_at: string | null
  created_time: string
  status: string
  location: { name: string } | null
}

type SalesLocation = { uuid: string; name: string }

const panel = "workspace-panel min-w-0 border bg-card"
const panelTitle = "workspace-panel-title"
const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" })

function useDashboardRecords<T>(path: string, revision: number) {
  type Response = Awaited<ReturnType<typeof workspaceApi.list<T>>>
  const [result, setResult] = useState<{ path: string; revision: number; response?: Response; failed?: true }>()
  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    const request = path === "/locations"
      ? workspaceApi.all<T>(path, controller.signal).then(data => ({ status: "success" as const, message: "", data }))
      : workspaceApi.list<T>(path, controller.signal)
    void request.then(response => {
      if (!controller.signal.aborted) setResult({ path, revision, response })
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ path, revision, failed: true })
    })
    return () => controller.abort()
  }, [path, revision])
  return result?.path === path ? result : undefined
}

function DashboardRoute() {
  const { account, profile } = Route.useRouteContext()
  return <Dashboard key={account.uuid} account={account} profile={profile} />
}

function Dashboard({ account, profile }: { account: User; profile: VendorProfile | null }) {
  const owner = account.role_code === "VENDOR_OWNER"
  const analyticsPage = vendorPages.find(page => page.id === "analytics")
  const showSales = Boolean(analyticsPage && canOpenPage(account, analyticsPage))
  const [revision, setRevision] = useState(0)
  const refresh = () => setRevision(value => value + 1)
  useReceiptRealtime(true, account.uuid, "", setRevision)
  const availableProducts = useDashboardRecords<unknown>("/products?is_available=true&limit=1", revision)
    ?.response?.pagination?.total_record_count
  const locationCount = useDashboardRecords<unknown>("/locations?limit=1", revision)?.response?.pagination?.total_record_count
  const businessName = profile?.name
  const now = new Date()

  return (
    <div className="workspace-stack flex w-full min-w-0 flex-col">
      <HospitalityFeature title={`Good day, ${(account.first_name || account.name || account.user_name).trim().split(/\s+/)[0]}.`} artwork="dashboard"
        description={[businessName, owner ? "Manage your business with confidence." : "See recent orders and open your shift tools."].filter(Boolean).join(" · ")}
        context={<div className="hospitality-hero-label"><BizlyIcon name="clock" />
          <time>{new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long" }).format(now)}</time>
        </div>}
        aside={businessName && <aside className="dashboard-business-card">
          <div><WorkspaceAvatar className="dashboard-business-mark" logo={profile?.logo_url} icon="coffee" />
            <span><strong>{businessName}</strong><small>{owner ? "Vendor Owner" : "Vendor Staff"}</small></span>
          </div>
          {locationCount !== undefined && <p><BizlyIcon name="pin" />{locationCount} {locationCount === 1 ? "location" : "locations"}</p>}
          {availableProducts !== undefined && <p><BizlyIcon name="box" />{availableProducts} available products</p>}
        </aside>}
        actions={<>
        <Button nativeButton={false} render={<Link to="/workspace/$section" params={{ section: "orders" }} search={{ newOrder: true }} />}>
          <BizlyIcon name="plus" data-icon="inline-start" /> New order
        </Button>
        <Button variant="outline" nativeButton={false} render={<Link to="/workspace/$section" params={{ section: showSales ? "analytics" : "cash" }} />}>
          {showSales ? "View analytics" : "Cash sessions"} <BizlyIcon name="arrow" data-icon="inline-end" />
        </Button>
      </>} />

      <SalesOverview account={account} financial={showSales} businessName={businessName} revision={revision} retry={refresh} />
      <RecentOrders revision={revision} retry={refresh} account={account} owner={owner} />
    </div>
  )
}

function SalesOverview({ account, financial, businessName, revision, retry }: {
  account: User; financial: boolean; businessName?: string; revision: number; retry: () => void
}) {
  const owner = account.role_code === "VENDOR_OWNER"
  const [period, setPeriod] = useState("last_7_days")
  const [location, setLocation] = useState("")
  const [currency, setCurrency] = useState("")
  const [metric, setMetric] = useState("paid")
  const [compare, setCompare] = useState(true)
  const locationResult = useDashboardRecords<SalesLocation>(owner ? vendorRecords.locations.endpoint : "", revision)
  const locations = owner
    ? locationResult?.response?.data.map(site => ({ id: site.uuid, name: site.name }))
    : account.locations
  const selectedLocation = locations && !locations.some(site => String(site.id) === location) ? "" : location
  const filters = new URLSearchParams({ period, charts: "true" })
  if (selectedLocation) filters.set("location", selectedLocation)
  const result = useDashboardRecords<Sales>(financial ? `${vendorRecords.analytics.endpoint}?${filters}` : "", revision)
  const activity = useOrderActivity(period, selectedLocation, revision)
  const visibleRows = result?.response?.data ?? []
  const currencyKey = (row: Pick<Sales, "currency_code" | "currency_exponent">) => `${row.currency_code}-${row.currency_exponent}`
  const selected = visibleRows.find(row => currencyKey(row) === currency) ?? visibleRows[0]
  const asOf = result?.response?.key_value?.as_of
  const charts = result?.response?.key_value?.charts as AnalyticsChartData | undefined
  const chartCurrency = selected ?? charts?.timeline[0]
  const pending = result?.revision !== revision

  const heading = financial ? "Trading overview" : "Shift performance"
  const formatter = chartCurrency && new Intl.NumberFormat(undefined, {
    style: "currency", currency: chartCurrency.currency_code,
    minimumFractionDigits: chartCurrency.currency_exponent, maximumFractionDigits: chartCurrency.currency_exponent,
  })
  const format = (value: number) => formatter?.format(value / 10 ** (chartCurrency?.currency_exponent ?? 0)) ?? "—"
  const data = activity?.summary
  const count = (value?: number) => value ?? (activity?.failed ? "—" : undefined)
  const totalOrders = data?.period_total
  const priorPaid = charts?.timeline.filter(row => chartCurrency && currencyKey(row) === currencyKey(chartCurrency))
    .reduce((sum, row) => sum + Number(row.prior_paid), 0)
  const paid = chartCurrency ? format(Number(selected?.paid_minor ?? 0)) : result ? "—" : undefined
  const average = selected ? format(selected.order_count
    ? (Number(selected.dine_in_minor) + Number(selected.takeaway_minor)) / selected.order_count : 0) : paid
  const locationLabel = locations?.find(site => String(site.id) === selectedLocation)?.name
    ?? (owner ? "All locations" : "Assigned locations")

  return <section className="workspace-stack flex min-w-0 flex-col" aria-labelledby="sales-title">
    <ReportControls prefix="dashboard" heading={<>
      <h2 id="sales-title">{heading}</h2>
      <p>{[businessName, analyticsPeriods[period as keyof typeof analyticsPeriods], locationLabel].filter(Boolean).join(" · ")}</p>
    </>} period={period} onPeriod={setPeriod} location={selectedLocation}
      locations={[{ value: "", label: owner ? "All locations" : "Assigned locations" },
        ...(locations ?? []).map(site => ({ value: String(site.id), label: site.name }))]}
      onLocation={setLocation} metric={metric} onMetric={financial ? setMetric : undefined} compare={compare} onCompare={setCompare}
      exportRows={charts?.timeline.filter(row => !selected || currencyKey(row) === currencyKey(selected))}>
      {visibleRows.length > 1 && <Field><FieldLabel htmlFor="dashboard-currency">Currency</FieldLabel>
        <WorkspaceCombobox id="dashboard-currency" value={selected ? currencyKey(selected) : ""} onValueChange={setCurrency}
          options={visibleRows.map(row => ({ value: currencyKey(row), label: row.currency_code }))} /></Field>}
    </ReportControls>
    {locationResult?.failed && <p role="status" className="text-sm text-muted-foreground">Location filters are unavailable.</p>}
    {financial && result?.failed ? <PanelError message="Sales data couldn’t be loaded." retry={retry} /> :
      <div aria-busy={financial && pending}>
        <WorkspaceMetrics label={financial ? "Trading metrics" : "Shift metrics"} metrics={[
          ...(financial ? [{ label: "Paid sales", icon: "wallet" as const, value: paid, detail: compare && priorPaid !== undefined && chartCurrency ? `Prior period: ${format(priorPaid)}` : "Recorded payments" }] : [
            { label: "Assigned location", icon: "pin" as const, value: locationLabel, detail: "Your assigned trading locations" },
          ]),
          { label: financial ? "Total orders" : "Orders in period", icon: "bag", value: count(totalOrders), detail: compare && data ? `Prior period: ${data.prior_total}` : "Orders created in this period" },
          ...(financial ? [{ label: "Average order", icon: "chart" as const, value: average, detail: "Confirmed sales" }] : []),
          { label: "Open orders", icon: "clock", value: count(data?.period_open), detail: "Awaiting completion" },
        ]} />
      </div>}
    {charts && <AnalyticsCharts data={charts} currency={selected} hourly={period === "today"} metric={metric} compare={compare}
      orderMix={selected ? <DashboardOrderMix dineIn={selected.dine_in_count} takeaway={selected.takeaway_count} /> : undefined} />}
    {typeof asOf === "string" && <p className="text-xs text-muted-foreground">As of <time dateTime={asOf}>{dateTime.format(new Date(asOf))}</time>
      {typeof result?.response?.key_value?.waiting_devices === "number" && ` · ${result.response.key_value.waiting_devices} devices with records waiting`}
    </p>}
  </section>
}

function RecentOrders({ revision, retry, account, owner }: {
  revision: number
  retry: () => void
  account: User
  owner: boolean
}) {
  const result = useDashboardRecords<Order>(`${vendorRecords.orders.endpoint}?page=1&limit=5`, revision)
  const rows = result?.response?.data ?? []
  const mobile = useIsMobile()
  const statuses = Array.from(new Set(rows.map(row => row.status))).map(status => ({
    label: recordLabel(status), value: rows.filter(row => row.status === status).length,
  }))
  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(17rem,1fr)]">
      <section className={panel} aria-labelledby="recent-orders-title">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="recent-orders-title" className={panelTitle}>Recent orders</h2>
          <Link to="/workspace/$section" params={{ section: "orders" }} className="text-sm font-medium text-primary hover:underline">View all orders</Link>
        </div>
        <div className="mt-4">
          {result && !result.failed && !rows.length ? <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">No orders in your workspace yet.</p>
          : mobile && rows.length ? <ul className="divide-y border-y" aria-busy={result?.revision !== revision}>
            {rows.map(row => {
              const at = row.confirmed_at ?? row.created_time
              return <li key={row.uuid} className="flex items-center justify-between gap-2 py-2.5 text-sm">
                <div className="min-w-0 wrap-anywhere">
                  <p className="font-semibold">{row.order_number ?? "Draft order"}</p>
                  <p className="text-xs text-muted-foreground"><time dateTime={at}>{dateTime.format(new Date(at))}</time>{row.location?.name && ` · ${row.location.name}`}</p>
                </div>
                <Badge variant="status" data-status={row.status}>{recordLabel(row.status)}</Badge>
              </li>
            })}
          </ul> : <WorkspaceTable label="Recent orders" rowKey={row => row.uuid} rows={result ? rows : undefined}
            refreshing={result?.revision !== revision} onRetry={retry}
            error={result?.failed ? "Recent orders couldn’t be loaded." : undefined}
            emptyMessage="No orders in your workspace yet."
            columns={[
              { key: "order", label: "Order", cell: row => <span className="font-semibold">{row.order_number ?? "Draft order"}</span> },
              { key: "location", label: "Location", className: "hidden sm:table-cell", cell: row => row.location?.name ?? "—" },
              { key: "created", label: "Time", cell: row => {
                const at = row.confirmed_at ?? row.created_time
                return <time dateTime={at} className="text-muted-foreground">{dateTime.format(new Date(at))}</time>
              } },
              { key: "status", label: "Status", cell: row => <Badge variant="status" data-status={row.status}>{recordLabel(row.status)}</Badge> },
            ]} />}
        </div>
      </section>
      <div className="grid gap-5">
        {!owner && <Card size="default" className="min-w-0">
          <CardHeader>
            <h2 className={panelTitle}>Order activity</h2>
            <CardDescription>Status of your five most recent orders</CardDescription>
          </CardHeader>
          <CardContent>
            {!result ? <PanelSkeleton label="Loading order activity" /> : result.failed
              ? <p className="text-sm text-muted-foreground">Order activity is unavailable.</p>
              : statuses.length ? <>
                <DashboardChart label="Recent order activity" rows={statuses} />
                <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 border-t pt-3 text-sm">
                  {statuses.map(({ label, value }) => <div key={label} className="flex gap-1.5">
                    <dt className="text-muted-foreground">{label}</dt><dd className="font-medium tabular-nums">{value}</dd>
                  </div>)}
                </dl>
              </> : <p className="text-sm text-muted-foreground">No recent orders to analyse.</p>}
          </CardContent>
        </Card>}
        <Shortcuts account={account} owner={owner} />
      </div>
    </div>
  )
}

const shortcuts = {
  products: { owner: "Manage items and availability", staff: "Check items and availability" },
  cash: { owner: "Review shifts and cash records", staff: "Review your shift records" },
  notifications: { owner: "Review updates and alerts", staff: "Review updates and alerts" },
}

function Shortcuts({ account, owner }: { account: User; owner: boolean }) {
  const links = Object.entries(shortcuts).flatMap(([id, descriptions]) => {
    const page = vendorPages.find(item => item.id === id)
    return page && canOpenPage(account, page) ? [{ page, description: owner ? descriptions.owner : descriptions.staff }] : []
  })
  return (
    <section className={panel} aria-labelledby="shortcuts-title">
      <h2 id="shortcuts-title" className={panelTitle}>{owner ? "Shortcuts" : "Shift tools"}</h2>
      <ul className="mt-3 divide-y border-y">
        {links.map(({ page, description }) => {
          return (
            <li key={page.id}>
              <Link to={page.path} className="flex min-h-14 items-center gap-3 rounded-control px-2 py-2.5 transition-colors hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-ring">
                <BizlyIcon name={workspaceIcon(page)} className="size-5 shrink-0 text-primary" />
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-semibold sm:text-sm">{page.label}</span>
                  <span className="block text-xs leading-relaxed text-muted-foreground">{description}</span>
                </span>
                <BizlyIcon name="chev" aria-hidden className="size-4 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function PanelSkeleton({ label }: { label: string }) {
  return <div className="grid gap-3" role="status">
    <span className="sr-only">{label}</span>
    <Skeleton className="h-14 w-full" />
    <Skeleton className="h-14 w-full" />
    <Skeleton className="h-14 w-full" />
  </div>
}

function PanelError({ message, retry }: { message: string; retry: () => void }) {
  return <Alert variant="destructive">
    <AlertDescription>{message}</AlertDescription>
    <AlertAction><Button variant="outline" onClick={retry}>Try again <BizlyIcon name="arrow" data-icon="inline-end" /></Button></AlertAction>
  </Alert>
}
