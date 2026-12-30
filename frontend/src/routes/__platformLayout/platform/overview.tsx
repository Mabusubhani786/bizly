import { BizlyIcon } from "@/components/bizly-icon"
import { Link, createFileRoute, useRouter, useRouterState } from "@tanstack/react-router"
import { useState } from "react"
import { PlatformPageError, PlatformPageSkeleton, PlatformTabs } from "@/components/pages/platform-page-state"
import { HospitalityFeature } from "@/components/pages/hospitality-feature"
import { DashboardChart } from "@/components/pages/dashboard-chart"
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { WorkspaceSelect } from "@/components/workspace-combobox"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldLabel } from "@/components/ui/field"
import { WorkspaceMetrics } from "@/components/pages/workspace-metrics"
import { Spinner } from "@/components/ui/spinner"
import { platformRequest } from "@/lib/api"
import { businessTypeLabel, readableStatus, type PlatformOverview } from "@/lib/platform-types"

export const Route = createFileRoute("/__platformLayout/platform/overview")({
  staticData: { breadcrumb: "Overview" },
  pendingMs: 0,
  pendingMinMs: 0,
  pendingComponent: () => <PlatformPageSkeleton page="Overview" />,
  errorComponent: PlatformPageError,
  loader: ({ abortController }) => platformRequest<PlatformOverview>("/overview", { signal: abortController.signal }),
  component: Overview,
})

function Overview() {
  const data = Route.useLoaderData()
  const [period, setPeriod] = useState("7")
  const [compare, setCompare] = useState(true)
  const days = Number(period)
  const activity = data.order_activity ?? []
  const current = activity.slice(-days)
  const prior = activity.slice(-days * 2, -days)
  const date = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" })
  const router = useRouter()
  const refreshing = useRouterState({ select: state => state.isLoading })
  const metrics = [
    { title: "API uptime", value: `${Math.floor(data.uptime_seconds / 60).toLocaleString()} min`, icon: "clock" as const },
    { title: "API error rate", value: data.api_health ? `${(data.api_health.error_rate * 100).toFixed(1)}%` : "Unavailable", icon: "chart" as const },
    { title: "API latency (p95)", value: data.api_health ? `${data.api_health.latency_p95_ms} ms` : "Unavailable", icon: "shield" as const },
    { title: "Platform worker", value: data.worker_available ? "Available" : "Unavailable", icon: "refresh" as const },
  ]
  const groups = [
    { title: "Vendor status", icon: "users" as const, description: "Vendors by lifecycle state", to: "/platform/vendors",
      rows: data.vendors?.map(row => ({ label: readableStatus(row.status), status: row.status, count: row.count })) },
    { title: "Plan distribution", icon: "layers" as const, description: "Vendor count by subscription plan", to: "/platform/plans",
      rows: data.plans?.map(row => ({ label: row.name, status: null, count: row.count })) },
    { title: "Background jobs", icon: "refresh" as const, description: "Jobs grouped by task and state",
      rows: data.jobs?.map(row => ({ label: readableStatus(row.kind) + " · " + readableStatus(row.status), status: null, count: row.count })) },
  ] as const

  return (
    <div className="workspace-stack flex w-full min-w-0 flex-col">
      <PlatformTabs page="Overview" tabsOnly />
      <HospitalityFeature artwork="platform" title="Platform overview" description="Review platform health, vendor activity, and background jobs." actions={<>
        <Button nativeButton={false} render={<Link to="/platform/vendors" />}>Manage vendors <BizlyIcon name="arrow" data-icon="inline-end" /></Button>
        <Button variant="outline" disabled={refreshing} onClick={() => void router.invalidate()}>
          {refreshing ? <Spinner aria-hidden /> : <BizlyIcon name="refresh" aria-hidden />} Refresh
        </Button>
      </>} />

      <section aria-labelledby="network-performance" className="report-band">
        <div className="report-row">
          <h2 id="network-performance">Network performance</h2>
          <p>Order activity across active vendors</p>
        </div>
        <div className="report-control-card vendor-report-controls">
          <div className="report-controls">
            <Field>
              <FieldLabel htmlFor="platform-order-period">Period</FieldLabel>
              <WorkspaceSelect id="platform-order-period" placeholder="Choose a date range" ariaLabel="Platform order period" value={period} onValueChange={setPeriod}
                options={[{ value: "1", label: "Today" }, { value: "7", label: "Last 7 days" }, { value: "30", label: "Last 30 days" }]} />
            </Field>
          </div>
          <div className="report-options">
            <Field orientation="horizontal" className="compare-toggle">
              <Checkbox id="platform-compare" checked={compare} onCheckedChange={setCompare} />
              <FieldLabel htmlFor="platform-compare">Compare prior period</FieldLabel>
            </Field>
          </div>
        </div>
      </section>
      <WorkspaceMetrics label="Network metrics" metrics={[
        { label: "Orders", icon: "bag", value: current.length ? current.reduce((sum, day) => sum + day.count, 0) : "—", detail: "Selected period" },
        { label: "Active vendors", icon: "users", value: data.vendors?.find(row => row.status === "active")?.count ?? (data.vendors ? 0 : "—") },
        { label: "Pending vendors", icon: "clock", value: data.vendors?.find(row => row.status === "pending")?.count ?? (data.vendors ? 0 : "—") },
        { label: "Sync records needing review", icon: "shield", value: data.trading?.heldReceipts ?? "—" },
      ]} />

      <div className="workspace-analytics-grid grid min-w-0">
        <Card className="workspace-analytics-card min-w-0">
          <CardHeader><h2 className="workspace-panel-title">Network order activity</h2>
            <CardDescription>Aggregate order counts across active vendors by UTC date.</CardDescription></CardHeader>
          <CardContent>{current.length
            ? <DashboardChart kind="trend" label="Network order activity" rows={current.map((row, index) => ({
              label: date.format(new Date(row.day)), value: row.count, prior: compare ? prior[index]?.count : undefined,
            }))} />
            : <p className="text-sm text-muted-foreground">Waiting for the next platform worker snapshot.</p>}</CardContent>
        </Card>
        <Card className="workspace-analytics-card min-w-0">
          <CardHeader><h2 className="text-lg font-semibold">Vendors by business type</h2></CardHeader>
          <CardContent><DashboardChart label="Vendors by business type" rows={(data.vendor_types ?? [])
            .map(row => ({ label: row.type ? businessTypeLabel(row.type) : "Unspecified", value: row.count }))} /></CardContent>
        </Card>
      </div>

      <section aria-labelledby="platform-service-health" className="workspace-panel border bg-card">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h2 id="platform-service-health" className="workspace-panel-title">Service health</h2>
          {data.api_health && <p className="text-sm text-muted-foreground">{data.api_health.sampled_requests.toLocaleString()} requests sampled</p>}
        </div>
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-control border bg-border lg:grid-cols-4">
        {metrics.map(({ title, value, icon }) => (
          <div key={title} className="min-w-0 bg-secondary p-3 sm:p-4">
            <dt className="flex items-center justify-between gap-2 text-sm font-medium text-secondary-foreground">
              <span>{title}</span><span className="grid size-7 shrink-0 place-items-center rounded-control bg-background text-primary"><BizlyIcon name={icon} className="size-4" /></span>
            </dt>
            <dd className="mt-2 text-2xl font-semibold tracking-tight tabular-nums wrap-anywhere">{value}</dd>
          </div>
        ))}
        </dl>
      </section>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        {groups.map(({ title, description, rows, icon, ...action }) => {
          const chartRows = rows?.filter(row => row.count > 0)
            .sort((a, b) => b.count - a.count).slice(0, 6)
            .map(row => ({ label: row.label, value: row.count })) ?? []
          return <section key={title} aria-label={title} className={title === "Background jobs" ? "lg:col-span-2" : undefined}>
            <Card size="default" className="min-w-0 [--card-spacing:--spacing(5)]">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <h2 className="flex items-center gap-2 text-lg font-semibold tracking-[-0.025em]">
                    <BizlyIcon name={icon} className="size-4 text-primary" />{title}
                  </h2>
                  {"to" in action && action.to && <Link to={action.to} className="flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring">
                    {action.to === "/platform/vendors" ? "View vendors" : "View plans"} <BizlyIcon name="arrow" aria-hidden className="size-3.5" />
                  </Link>}
                </div>
                <CardDescription>{description}</CardDescription>
              </CardHeader>
              <CardContent className={title === "Vendor status" ? "grid items-center gap-4 sm:grid-cols-2" : undefined}>
                {title !== "Background jobs" && chartRows.length > 0 &&
                  <DashboardChart label={title === "Plan distribution" && (rows?.length ?? 0) > 6 ? "Top plans by vendor count" : title}
                    rows={chartRows} kind={title === "Vendor status" ? "donut" : "bar"} />}
                {rows?.length ? (
                  <dl className="divide-y border-y">
                    {rows.map(row => (
                      <div key={row.label} className="flex items-start justify-between gap-3 py-2.5 text-sm">
                        <dt className="min-w-0 wrap-anywhere">{row.status ? <Badge variant="status" data-status={row.status}>{row.label}</Badge> : row.label}</dt>
                        <dd className="shrink-0 font-semibold tabular-nums">{row.count.toLocaleString()}</dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <p className="rounded-control border border-dashed p-4 text-sm text-muted-foreground">{rows ? "No records yet." : "Unavailable"}</p>
                )}
              </CardContent>
            </Card>
          </section>
        })}
      </div>

      <section className="rounded-lg border bg-card p-4 sm:p-5" aria-labelledby="platform-sync">
        <h2 id="platform-sync" className="text-lg font-semibold tracking-tight">Trading operations</h2>
        <dl className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-control border bg-background/50 p-3">
            <dt className="text-sm text-muted-foreground">Orders across active vendors</dt>
            <dd className="mt-1 text-xl font-semibold tabular-nums">{data.trading?.orderCount.toLocaleString() ?? "Unavailable"}</dd>
          </div>
          <div className="rounded-control border bg-background/50 p-3">
            <dt className="text-sm text-muted-foreground">Sync records needing review</dt>
            <dd className="mt-1 text-xl font-semibold tabular-nums">{data.trading?.heldReceipts.toLocaleString() ?? "Unavailable"}</dd>
          </div>
        </dl>
      </section>
    </div>
  )
}
