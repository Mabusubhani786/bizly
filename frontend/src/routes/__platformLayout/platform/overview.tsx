import { Link, createFileRoute, useRouter, useRouterState } from "@tanstack/react-router"
import { ArrowRight, Building2, Gauge, Layers, RotateCw, Server, Timer, Workflow } from "lucide-react"
import { PlatformPageError, PlatformPageSkeleton } from "@/components/pages/platform-page-state"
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
    { title: "Vendor status", icon: Building2, to: "/platform/vendors",
      rows: data.vendors?.map(row => ({ label: readableStatus(row.status), status: row.status, count: row.count })) },
    { title: "Plan distribution", icon: Layers, to: "/platform/plans",
      rows: data.plans?.map(row => ({ label: row.name, status: null, count: row.count })) },
    { title: "Background jobs", icon: Workflow,
      rows: data.jobs?.map(row => ({ label: readableStatus(row.kind) + " · " + readableStatus(row.status), status: null, count: row.count })) },
  ] as const

  return (
    <div className="mx-auto flex w-full max-w-[92rem] flex-col gap-5 sm:gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Overview</h1>
          <p className="mt-1.5 text-sm text-muted-foreground">Platform health, vendor accounts, and background jobs.</p>
        </div>
        <Button variant="outline" className="min-h-11" disabled={refreshing} onClick={() => void router.invalidate()}>
          {refreshing ? <Spinner aria-hidden /> : <RotateCw aria-hidden />} Refresh
        </Button>
      </header>

      <dl aria-label="Service health" className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-4">
        {metrics.map(({ title, value, icon: Icon }) => (
          <div key={title} className="min-w-0 rounded-xl border bg-card p-4 sm:p-5">
            <dt className="flex items-center gap-2 text-sm text-muted-foreground">
              <Icon aria-hidden className="size-4 shrink-0 text-primary" />{title}
            </dt>
            <dd className="mt-2 text-2xl font-semibold tracking-tight tabular-nums wrap-anywhere">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="grid items-start gap-5 lg:grid-cols-2 2xl:grid-cols-3 sm:gap-6">
        {groups.map(({ title, rows, icon: Icon, ...action }) => (
          <section key={title} aria-label={title} className="min-w-0 rounded-xl border bg-card p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
                <Icon aria-hidden className="size-4 text-primary" />{title}
              </h2>
              {"to" in action && action.to && <Link to={action.to} className="flex min-h-11 items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring">
                {action.to === "/platform/vendors" ? "View vendors" : "View plans"} <ArrowRight aria-hidden className="size-4" />
              </Link>}
            </div>
            {rows?.length ? (
              <dl className="mt-3 divide-y border-y">
                {rows.map(row => (
                  <div key={row.label} className="flex items-start justify-between gap-3 py-3 text-sm">
                    <dt className="min-w-0 wrap-anywhere">{row.status ? <Badge variant="status" data-status={row.status}>{row.label}</Badge> : row.label}</dt>
                    <dd className="shrink-0 font-semibold tabular-nums">{row.count.toLocaleString()}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="mt-4 rounded-lg border border-dashed p-4 text-sm text-muted-foreground">{rows ? "No records yet." : "Unavailable"}</p>
            )}
          </section>
        ))}
      </div>

      <section className="rounded-xl border bg-card p-4 sm:p-6" aria-labelledby="platform-sync">
        <h2 id="platform-sync" className="text-lg font-semibold tracking-tight">Trading operations</h2>
        <dl className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border bg-background/50 p-3">
            <dt className="text-sm text-muted-foreground">Orders across active vendors</dt>
            <dd className="mt-1 text-xl font-semibold tabular-nums">{data.trading?.orderCount.toLocaleString() ?? "Unavailable"}</dd>
          </div>
          <div className="rounded-lg border bg-background/50 p-3">
            <dt className="text-sm text-muted-foreground">Sync records needing review</dt>
            <dd className="mt-1 text-xl font-semibold tabular-nums">{data.trading?.heldReceipts.toLocaleString() ?? "Unavailable"}</dd>
          </div>
        </dl>
      </section>
    </div>
  )
}
