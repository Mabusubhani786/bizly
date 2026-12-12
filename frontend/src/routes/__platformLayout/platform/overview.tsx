import { createFileRoute, useRouter } from "@tanstack/react-router"
import { PlatformPageError, PlatformPageSkeleton } from "@/components/pages/platform-page-state"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty"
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
  return (
    <Card size="sm">
      <CardContent>
        <dl>
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="text-lg font-semibold">{value}</dd>
        </dl>
      </CardContent>
    </Card>
  )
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
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Metric label="API uptime" value={`${Math.floor(data.uptime_seconds / 60)} min`} />
        <Metric label="Platform worker" value={data.worker_available ? "Available" : "Unavailable"} />
        <Metric label="API errors" value={data.api_health ? `${(data.api_health.error_rate * 100).toFixed(1)}%` : "Unavailable"} />
        <Metric label="API latency (p95)" value={data.api_health ? `${data.api_health.latency_p95_ms} ms` : "Unavailable"} />
        <Metric label="Orders across active vendors" value={data.trading?.orderCount ?? "Unavailable"} />
        <Metric label="Sync records needing review" value={data.trading?.heldReceipts ?? "Unavailable"} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        {[
          { title: "Vendor status", rows: data.vendors?.map(row => ({ label: readableStatus(row.status), status: row.status, count: row.count })) },
          { title: "Plan distribution", rows: data.plans?.map(row => ({ label: row.name, status: null, count: row.count })) },
          { title: "Background jobs", rows: data.jobs?.map(row => ({ label: readableStatus(row.kind) + " · " + readableStatus(row.status), status: row.status, count: row.count })) },
        ].map(group => (
          <Card key={group.title}>
            <CardHeader><CardTitle><h2>{group.title}</h2></CardTitle></CardHeader>
            <CardContent>
              {group.rows?.length ? (
                <dl className="divide-y">
                  {group.rows.map(row => (
                    <div key={row.label} className="flex justify-between gap-3 py-2">
                      <dt>{row.status ? <Badge variant="status" data-status={row.status}>{row.label}</Badge> : row.label}</dt>
                      <dd>{row.count}</dd>
                    </div>
                  ))}
                </dl>
              ) : (
                <Empty><EmptyHeader><EmptyDescription>{group.rows ? "No records yet." : "Unavailable"}</EmptyDescription></EmptyHeader></Empty>
              )}
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  )
}
