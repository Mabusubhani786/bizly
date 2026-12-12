import { createFileRoute, useRouter } from "@tanstack/react-router"
import { PlatformPageError, PlatformPageSkeleton } from "@/components/pages/platform-page-state"
import { Button } from "@/components/ui/button"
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

function Metric({ label, value }: { label: string; value: string | number }) {
  return <div className="rounded-lg border bg-card p-4"><dt className="text-sm text-muted-foreground">{label}</dt><dd className="mt-1 text-lg font-semibold">{value}</dd></div>
}

function Overview() {
  const data = Route.useLoaderData()
  const router = useRouter()
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Overview</h1>
        <Button variant="outline" onClick={() => void router.invalidate()}>Refresh</Button>
      </div>
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Metric label="API uptime" value={`${Math.floor(data.uptime_seconds / 60)} min`} />
        <Metric label="Platform worker" value={data.worker_available ? "Available" : "Unavailable"} />
        <Metric label="API errors" value={data.api_health ? `${(data.api_health.error_rate * 100).toFixed(1)}%` : "Unavailable"} />
        <Metric label="API latency (p95)" value={data.api_health ? `${data.api_health.latency_p95_ms} ms` : "Unavailable"} />
        <Metric label="Orders across active vendors" value={data.trading?.orderCount ?? "Unavailable"} />
        <Metric label="Sync records needing review" value={data.trading?.heldReceipts ?? "Unavailable"} />
      </dl>
      <div className="grid gap-4 lg:grid-cols-3">
        {[
          { title: "Vendor status", rows: data.vendors?.map(row => ({ label: readableStatus(row.status), status: row.status, count: row.count })) },
          { title: "Plan distribution", rows: data.plans?.map(row => ({ label: row.name, status: null, count: row.count })) },
          { title: "Background jobs", rows: data.jobs?.map(row => ({ label: readableStatus(row.kind) + " · " + readableStatus(row.status), status: row.status, count: row.count })) },
        ].map(group => (
          <section key={group.title} className="rounded-lg border bg-card p-4">
            <h2 className="font-semibold">{group.title}</h2>
            {!group.rows ? <p className="mt-3 text-sm text-muted-foreground">Unavailable</p> : group.rows.length ? (
              <dl className="mt-3 divide-y text-sm">
                {group.rows.map(row => <div key={row.label} className="flex justify-between gap-3 py-2"><dt>{row.status ? <span className="status-label" data-status={row.status}>{row.label}</span> : row.label}</dt><dd>{row.count}</dd></div>)}
              </dl>
            ) : <p className="mt-3 text-sm text-muted-foreground">No records yet.</p>}
          </section>
        ))}
      </div>
    </>
  )
}
