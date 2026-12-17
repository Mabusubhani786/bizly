import { Link, createFileRoute } from "@tanstack/react-router"
import { ArrowRight, ChevronRight, RotateCw, ShoppingBag } from "lucide-react"
import { useEffect, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card"
import { DashboardChart } from "@/components/pages/dashboard-chart"
import { WorkspaceTabs } from "@/components/workspace-tabs"
import { WorkspaceTable } from "@/components/workspace-table"
import { DashboardOrderMix } from "@/components/pages/dashboard-order-mix"
import { WorkspaceCombobox } from "@/components/workspace-combobox"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { canOpenPage, vendorPages, workspaceIcon } from "@/config/menu"
import { analyticsPeriods, recordLabel, vendorRecords } from "@/config/vendor-records"
import { useReceiptRealtime } from "@/hooks/use-receipt-realtime"
import { useIsMobile } from "@/hooks/use-mobile"
import { workspaceApi } from "@/lib/api"
import type { User } from "@/lib/types"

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

const panel = "min-w-0 rounded-lg border bg-card p-4 sm:p-5"
const panelTitle = "text-lg font-semibold tracking-[-0.025em] sm:text-xl"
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
  const { account } = Route.useRouteContext()
  return <Dashboard key={account.uuid} account={account} />
}

function Dashboard({ account }: { account: User }) {
  const owner = account.role_code === "VENDOR_OWNER"
  const analyticsPage = vendorPages.find(page => page.id === "analytics")
  const showSales = Boolean(analyticsPage && canOpenPage(account, analyticsPage))
  const [revision, setRevision] = useState(0)
  const refresh = () => setRevision(value => value + 1)
  useReceiptRealtime(true, account.uuid, "", setRevision)

  return (
    <div className="mx-auto flex w-full max-w-[92rem] flex-col gap-5">
      <WorkspaceTabs label="Dashboard" actions={
        <Button nativeButton={false} render={<Link to="/workspace/$section" params={{ section: "orders" }} />}>
          <ShoppingBag aria-hidden data-icon="inline-start" /> Open orders
        </Button>
      } />

      {showSales && <SalesOverview account={account} revision={revision} retry={refresh} />}
      <RecentOrders revision={revision} retry={refresh} account={account} owner={owner} />
    </div>
  )
}

function SalesOverview({ account, revision, retry }: { account: User; revision: number; retry: () => void }) {
  const owner = account.role_code === "VENDOR_OWNER"
  const [period, setPeriod] = useState("last_7_days")
  const [location, setLocation] = useState("")
  const [currency, setCurrency] = useState("")
  const locationResult = useDashboardRecords<SalesLocation>(owner ? vendorRecords.locations.endpoint : "", revision)
  const locations = owner
    ? locationResult?.response?.data.map(site => ({ id: site.uuid, name: site.name }))
    : account.locations
  const selectedLocation = locations && !locations.some(site => String(site.id) === location) ? "" : location
  const filters = new URLSearchParams({ period })
  if (selectedLocation) filters.set("location", selectedLocation)
  const result = useDashboardRecords<Sales>(`${vendorRecords.analytics.endpoint}?${filters}`, revision)
  const visibleRows = result?.response?.data ?? []
  const currencyKey = (row: Sales) => `${row.currency_code}-${row.currency_exponent}`
  const selected = visibleRows.find(row => currencyKey(row) === currency) ?? visibleRows[0]
  const asOf = result?.response?.key_value?.as_of
  const pending = result?.revision !== revision

  return (
    <section className={panel} aria-labelledby="sales-title">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div>
          <h2 id="sales-title" className={panelTitle}>Sales overview</h2>
          <Link to="/workspace/$section" params={{ section: "analytics" }} className="inline-flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline">
            View analytics <ArrowRight aria-hidden className="size-3.5" />
          </Link>
        </div>
        <div className="flex max-w-full flex-wrap items-center gap-2">
          <WorkspaceCombobox id="dashboard-period" ariaLabel="Sales period" className="w-36" value={period} onValueChange={setPeriod}
            options={Object.entries(analyticsPeriods).map(([value, label]) => ({ value, label }))} />
          {!!locations?.length && <WorkspaceCombobox id="dashboard-location" ariaLabel="Sales location" className="w-44" value={selectedLocation} onValueChange={setLocation}
            options={[{ value: "", label: owner ? "All locations" : "Assigned locations" },
              ...locations.map(site => ({ value: String(site.id), label: site.name }))]} />}
          {visibleRows.length > 1 && <WorkspaceCombobox id="dashboard-currency" ariaLabel="Sales currency" className="w-36"
            value={selected ? currencyKey(selected) : ""} onValueChange={setCurrency}
            options={visibleRows.map(row => ({
              value: currencyKey(row),
              label: visibleRows.some(other => other !== row && other.currency_code === row.currency_code)
                ? `${row.currency_code} (scale ${row.currency_exponent})` : row.currency_code,
            }))} />}
          <Button aria-label="Refresh sales and orders" variant="outline" size="icon-sm" disabled={pending} onClick={retry}>
            {pending ? <Spinner aria-hidden /> : <RotateCw aria-hidden />}
          </Button>
        </div>
      </div>

      {locationResult?.failed && <p role="status" className="mt-3 text-sm text-muted-foreground">Location filters are unavailable.</p>}
      <div className="mt-5" aria-busy={pending}>
        {!result ? <PanelSkeleton label="Loading sales" /> : result.failed ? (
          <PanelError message="Sales data couldn’t be loaded." retry={retry} />
        ) : selected ? (
          <SalesFigures row={selected} showCurrency={visibleRows.length === 1} />
        ) : (
          <div className="grid min-h-48 place-items-center rounded-lg border border-dashed px-4 text-center text-sm text-muted-foreground">
            No sales or returns recorded for this period and location.
          </div>
        )}
      </div>
      {typeof asOf === "string" && (
        <p className="mt-3 border-t pt-3 text-xs leading-relaxed text-muted-foreground">
          As of <time dateTime={asOf}>{dateTime.format(new Date(asOf))}</time>
          {typeof result?.response?.key_value?.waiting_devices === "number"
            && ` · ${result.response.key_value.waiting_devices} devices with records waiting`}
        </p>
      )}
    </section>
  )
}

function SalesFigures({ row, showCurrency }: { row: Sales; showCurrency: boolean }) {
  const money = new Intl.NumberFormat(undefined, {
    style: "currency", currency: row.currency_code,
    minimumFractionDigits: row.currency_exponent, maximumFractionDigits: row.currency_exponent,
  })
  const format = (minor: string | number) => money.format(Number(minor) / 10 ** row.currency_exponent)
  const metrics = [
    { label: "Paid sales", value: format(row.paid_minor) },
    { label: "Confirmed orders", value: row.order_count.toLocaleString() },
    { label: "Return amounts", value: format(row.refund_minor) },
  ]

  const salesBreakdown = [
    { label: "Gross sales", value: Number(row.gross_minor) },
    { label: "Discounts", value: Number(row.discount_minor) },
    { label: "Taxes", value: Number(row.tax_minor) },
    { label: "Charges", value: Number(row.charge_minor) },
  ]

  return (
    <>
      <dl className="grid gap-px overflow-hidden rounded-control border bg-border sm:grid-cols-3">
        {metrics.map(metric => (
          <div key={metric.label} className="min-w-0 bg-secondary px-4 py-3.5 sm:px-5">
            <dt className="text-sm font-medium text-secondary-foreground">{metric.label}</dt>
            <dd className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums wrap-anywhere sm:text-3xl">{metric.value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="min-w-0">
          <h3 className="font-semibold">Sales breakdown</h3>
          <p className="mt-0.5 text-sm text-muted-foreground">Order totals before settlement</p>
          {salesBreakdown.some(item => item.value > 0) && <DashboardChart label="Sales breakdown" rows={salesBreakdown} format={format} />}
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t pt-3 sm:grid-cols-4">
            {salesBreakdown.map(item => <div key={item.label}>
              <dt className="text-xs text-muted-foreground">{item.label}</dt>
              <dd className="mt-0.5 text-sm font-medium tabular-nums wrap-anywhere">{format(item.value)}</dd>
            </div>)}
          </dl>
        </div>
        <div className="min-w-0 border-t pt-4 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-5">
          <div className="flex justify-between gap-2">
            <h3 className="font-semibold">Order mix</h3>
            {showCurrency && <span className="text-sm text-muted-foreground">{row.currency_code}</span>}
          </div>
          {row.dine_in_count || row.takeaway_count
            ? <DashboardOrderMix dineIn={row.dine_in_count} takeaway={row.takeaway_count} />
            : <p className="py-6 text-sm text-muted-foreground">No dine-in or takeaway orders in this period.</p>}
        </div>
      </div>
    </>
  )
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
          const Icon = workspaceIcon(page)
          return (
            <li key={page.id}>
              <Link to={page.path} className="flex min-h-14 items-center gap-3 rounded-control px-2 py-2.5 transition-colors hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-ring">
                <Icon aria-hidden className="size-5 shrink-0 text-primary" />
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-semibold sm:text-sm">{page.label}</span>
                  <span className="block text-xs leading-relaxed text-muted-foreground">{description}</span>
                </span>
                <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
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
  return <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4 text-sm">
    <p>{message}</p>
    <Button variant="outline" onClick={retry}>Try again <ArrowRight aria-hidden /></Button>
  </div>
}
