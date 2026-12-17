import { Link, createFileRoute, useRouter, useRouterState } from "@tanstack/react-router"
import { ArrowRight, Building2, Gauge, Layers, RotateCw, Server, Timer, Workflow } from "lucide-react"
import { PlatformPageError, PlatformPageSkeleton, PlatformTabs } from "@/components/pages/platform-page-state"
import { DashboardChart } from "@/components/pages/dashboard-chart"
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { platformRequest } from "@/lib/api"
import { readableStatus, type PlatformOverview } from "@/lib/platform-types"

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
  const router = useRouter()
  const refreshing = useRouterState({ select: state => state.isLoading })
  const metrics = [
    { title: "API uptime", value: `${Math.floor(data.uptime_seconds / 60).toLocaleString()} min`, icon: Timer },
    { title: "API error rate", value: data.api_health ? `${(data.api_health.error_rate * 100).toFixed(1)}%` : "Unavailable", icon: Gauge },
    { title: "API latency (p95)", value: data.api_health ? `${data.api_health.latency_p95_ms} ms` : "Unavailable", icon: Server },
    { title: "Platform worker", value: data.worker_available ? "Available" : "Unavailable", icon: Workflow },
  ]
  const groups = [
    { title: "Vendor status", icon: Building2, description: "Vendors by lifecycle state", to: "/platform/vendors",
      rows: data.vendors?.map(row => ({ label: readableStatus(row.status), status: row.status, count: row.count })) },
    { title: "Plan distribution", icon: Layers, description: "Vendor count by subscription plan", to: "/platform/plans",
      rows: data.plans?.map(row => ({ label: row.name, status: null, count: row.count })) },
    { title: "Background jobs", icon: Workflow, description: "Jobs grouped by task and state",
      rows: data.jobs?.map(row => ({ label: readableStatus(row.kind) + " · " + readableStatus(row.status), status: null, count: row.count })) },
  ] as const

  return (
    <div className="mx-auto flex w-full max-w-[92rem] flex-col gap-5">
      <PlatformTabs page="Overview" actions={
        <Button variant="outline" disabled={refreshing} onClick={() => void router.invalidate()}>
          {refreshing ? <Spinner aria-hidden /> : <RotateCw aria-hidden />} Refresh
        </Button>
      } />

      <section aria-labelledby="platform-service-health" className="rounded-lg border bg-card p-4 sm:p-5">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
          <h2 id="platform-service-health" className="text-xl font-semibold tracking-[-0.025em]">Service health</h2>
          {data.api_health && <p className="text-sm text-muted-foreground">{data.api_health.sampled_requests.toLocaleString()} requests sampled</p>}
        </div>
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-control border bg-border lg:grid-cols-4">
        {metrics.map(({ title, value, icon: Icon }) => (
          <div key={title} className="min-w-0 bg-secondary p-3 sm:p-4">
            <dt className="flex items-center justify-between gap-2 text-sm font-medium text-secondary-foreground">
              <span>{title}</span><span className="grid size-7 shrink-0 place-items-center rounded-control bg-background text-primary"><Icon aria-hidden className="size-4" /></span>
            </dt>
            <dd className="mt-2 text-2xl font-semibold tracking-tight tabular-nums wrap-anywhere">{value}</dd>
          </div>
        ))}
        </dl>
      </section>

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        {groups.map(({ title, description, rows, icon: Icon, ...action }) => {
          const chartRows = rows?.filter(row => row.count > 0)
            .sort((a, b) => b.count - a.count).slice(0, 6)
            .map(row => ({ label: row.label, value: row.count })) ?? []
          return <section key={title} aria-label={title} className={title === "Background jobs" ? "lg:col-span-2" : undefined}>
            <Card size="default" className="min-w-0 [--card-spacing:--spacing(5)]">
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <h2 className="flex items-center gap-2 text-lg font-semibold tracking-[-0.025em]">
                    <Icon aria-hidden className="size-4 text-primary" />{title}
                  </h2>
                  {"to" in action && action.to && <Link to={action.to} className="flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring">
                    {action.to === "/platform/vendors" ? "View vendors" : "View plans"} <ArrowRight aria-hidden className="size-3.5" />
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
