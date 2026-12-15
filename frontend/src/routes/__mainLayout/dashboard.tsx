import { Link, createFileRoute } from "@tanstack/react-router"
import { ArrowRight, ChevronRight, RotateCw, ShoppingBag } from "lucide-react"
import { lazy, Suspense, useEffect, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select"
import { Skeleton } from "@/components/ui/skeleton"
import { Spinner } from "@/components/ui/spinner"
import { canOpenPage, vendorPages, workspaceIcon } from "@/config/menu"
import { analyticsPeriods, recordLabel, vendorRecords } from "@/config/vendor-records"
import { useReceiptRealtime } from "@/hooks/use-receipt-realtime"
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

const DashboardOrderMix = lazy(() => import("@/components/pages/dashboard-order-mix").then(module => ({ default: module.DashboardOrderMix })))

const panel = "min-w-0 rounded-xl border bg-card p-4 sm:p-6"
const panelTitle = "text-lg font-semibold tracking-tight sm:text-xl"
const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" })

function useDashboardRecords<T>(path: string, revision: number) {
  type Response = Awaited<ReturnType<typeof workspaceApi.list<T>>>
  const [result, setResult] = useState<{ path: string; revision: number; response?: Response; failed?: true }>()
  useEffect(() => {
    if (!path) return
    const controller = new AbortController()
    void workspaceApi.list<T>(path, controller.signal).then(response => {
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

  const orders = <RecentOrders revision={revision} retry={refresh} />
  const sales = showSales && <SalesOverview account={account} revision={revision} retry={refresh} />

  return (
    <div className="mx-auto flex w-full max-w-[92rem] flex-col gap-5 sm:gap-6">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Dashboard</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {owner ? "Store performance and daily operations." : "Orders and shift tools for your assigned locations."}
          </p>
        </div>
        <Button className="min-h-11" nativeButton={false} render={<Link to="/workspace/$section" params={{ section: "orders" }} />}>
          <ShoppingBag aria-hidden data-icon="inline-start" /> Open orders
        </Button>
      </header>

      {owner ? (
        <>
          <div className="grid items-stretch gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] sm:gap-6">
            {sales}
            {orders}
          </div>
          <Shortcuts account={account} owner />
        </>
      ) : (
        <>
          <div className="grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] sm:gap-6">
            {orders}
            <Shortcuts account={account} owner={false} />
          </div>
          {sales}
        </>
      )}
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
        <h2 id="sales-title" className={panelTitle}>Sales overview</h2>
        <div className="flex max-w-full flex-wrap items-center gap-2">
          <NativeSelect aria-label="Sales period" className="[&_select]:min-h-11" value={period} onChange={event => setPeriod(event.target.value)}>
            {Object.entries(analyticsPeriods).map(([value, label]) => <NativeSelectOption key={value} value={value}>{label}</NativeSelectOption>)}
          </NativeSelect>
          {!!locations?.length && <NativeSelect aria-label="Sales location" className="max-w-44 [&_select]:min-h-11" value={selectedLocation} onChange={event => setLocation(event.target.value)}>
            <NativeSelectOption value="">{owner ? "All locations" : "Assigned locations"}</NativeSelectOption>
            {locations.map(site => <NativeSelectOption key={site.id} value={site.id}>{site.name}</NativeSelectOption>)}
          </NativeSelect>}
          {visibleRows.length > 1 && <NativeSelect aria-label="Sales currency" className="[&_select]:min-h-11" value={selected ? currencyKey(selected) : ""} onChange={event => setCurrency(event.target.value)}>
            {visibleRows.map(row => <NativeSelectOption key={currencyKey(row)} value={currencyKey(row)}>{row.currency_code}{visibleRows.some(other => other !== row && other.currency_code === row.currency_code) ? ` (scale ${row.currency_exponent})` : ""}</NativeSelectOption>)}
          </NativeSelect>}
          <Button aria-label="Refresh sales and orders" variant="outline" className="size-11" size="icon" disabled={pending} onClick={retry}>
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
  const format = (minor: string) => money.format(Number(minor) / 10 ** row.currency_exponent)
  const metrics = [
    { label: "Paid sales", value: format(row.paid_minor) },
    { label: "Confirmed orders", value: row.order_count.toLocaleString() },
    { label: "Return amounts", value: format(row.refund_minor) },
  ]

  return (
    <>
      <dl className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {metrics.map(metric => (
          <div key={metric.label} className="min-w-0 rounded-lg border bg-background/50 px-3 py-3 first:col-span-2 sm:px-4 sm:first:col-span-1">
            <dt className="text-sm text-muted-foreground">{metric.label}</dt>
            <dd className="mt-1 text-xl font-semibold tracking-tight tabular-nums wrap-anywhere sm:text-2xl">{metric.value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-5 border-t pt-4">
        <div className="flex justify-between gap-2">
          <h3 className="font-semibold">Order mix</h3>
          {showCurrency && <span className="text-sm text-muted-foreground">{row.currency_code}</span>}
        </div>
        {row.dine_in_count || row.takeaway_count
          ? <Suspense fallback={<Skeleton className="h-36 w-full" />}><DashboardOrderMix dineIn={row.dine_in_count} takeaway={row.takeaway_count} /></Suspense>
          : <p className="py-6 text-sm text-muted-foreground">No dine-in or takeaway orders in this period.</p>}
      </div>
    </>
  )
}

function RecentOrders({ revision, retry }: { revision: number; retry: () => void }) {
  const result = useDashboardRecords<Order>(`${vendorRecords.orders.endpoint}?page=1&limit=5`, revision)
  const rows = result?.response?.data ?? []
  return (
    <section className={panel} aria-labelledby="recent-orders-title">
      <h2 id="recent-orders-title" className={panelTitle}>Recent orders</h2>
      <div className="mt-4" aria-busy={result?.revision !== revision}>
        {!result ? <PanelSkeleton label="Loading orders" /> : result.failed ? (
          <PanelError message="Recent orders couldn’t be loaded." retry={retry} />
        ) : !rows.length ? (
          <div className="grid min-h-40 place-content-center gap-2 rounded-lg border border-dashed px-4 text-center text-sm text-muted-foreground">
            <ShoppingBag className="mx-auto size-5" aria-hidden />
            <p>No orders in your workspace yet.</p>
          </div>
        ) : (
          <ul className="divide-y border-y">
            {rows.map(row => {
              const at = row.confirmed_at ?? row.created_time
              return (
                <li key={row.uuid} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2.5 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium wrap-anywhere">{row.order_number ?? "Draft order"}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground wrap-anywhere">
                      <time dateTime={at}>{dateTime.format(new Date(at))}</time>{row.location?.name && ` · ${row.location.name}`}
                    </p>
                  </div>
                  <Badge variant="status" data-status={row.status}>{recordLabel(row.status)}</Badge>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </section>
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
      <ul className={`mt-4 grid gap-2.5 ${owner ? "md:grid-cols-3" : ""}`}>
        {links.map(({ page, description }) => {
          const Icon = workspaceIcon(page)
          return (
            <li key={page.id}>
              <Link to={page.path} className="flex min-h-16 items-center gap-3 rounded-lg border p-3 transition-colors hover:bg-muted/60 focus-visible:outline-2 focus-visible:outline-ring">
                <Icon aria-hidden className="size-5 shrink-0 text-primary" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{page.label}</span>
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
    <Button variant="outline" className="min-h-11" onClick={retry}>Try again <ArrowRight aria-hidden /></Button>
  </div>
}
