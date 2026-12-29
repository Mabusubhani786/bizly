import { BizlyIcon, type BizlyGlyph } from "@/components/bizly-icon"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"

type Metric = { label: string; icon: BizlyGlyph; value: string | number | undefined; detail?: string }

export function WorkspaceMetrics({ label, metrics, compact = false }: {
  label: string
  metrics: readonly Metric[]
  compact?: boolean
}) {
  return <section aria-label={label} className={compact ? "record-metrics" : "workspace-metrics"}>
    {metrics.map(metric => <Card key={metric.label} className="workspace-metric">
      <span className="metric-icon"><BizlyIcon name={metric.icon} /></span>
      <CardHeader><CardTitle>{metric.label}</CardTitle></CardHeader>
      <CardContent>
        {metric.value === undefined ? <Skeleton aria-label="Loading" className="h-6 w-16" /> : <strong>{metric.value}</strong>}
        {metric.detail && <CardDescription>{metric.detail}</CardDescription>}
      </CardContent>
    </Card>)}
  </section>
}
