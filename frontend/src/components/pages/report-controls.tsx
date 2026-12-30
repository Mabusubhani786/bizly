import type { ReactNode } from "react"
import { BizlyIcon } from "@/components/bizly-icon"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { WorkspaceCombobox, WorkspaceSelect } from "@/components/workspace-combobox"
import { analyticsPeriods } from "@/config/vendor-records"
import { downloadImportCsv } from "@/lib/catalog-import"
import type { AnalyticsChartData } from "@/components/pages/analytics-charts"

export function ReportControls({
  prefix, heading, period, onPeriod, location, locations, onLocation, children, metric, onMetric,
  compare, onCompare, exportRows,
}: {
  prefix: string
  heading: ReactNode
  period: string
  onPeriod: (value: string) => void
  location: string
  locations: { value: string; label: string }[]
  onLocation: (value: string) => void
  children?: ReactNode
  metric?: string
  onMetric?: (metric: string) => void
  compare: boolean
  onCompare: (value: boolean) => void
  exportRows?: AnalyticsChartData["timeline"]
}) {
  const periods = Object.entries(analyticsPeriods).filter(([value]) =>
    value === period || ["today", "last_7_days", "last_30_days"].includes(value))
  return <div className="report-band">
    <div className="report-row">{heading}</div>
    <div className="report-control-card vendor-report-controls">
      <FieldGroup className="report-controls">
        <Field><FieldLabel htmlFor={prefix + "-period"}>Period</FieldLabel>
          <WorkspaceSelect id={prefix + "-period"} placeholder="Choose a report period" value={period} onValueChange={value => { if (value) onPeriod(value) }}
            options={periods.map(([value, label]) => ({ value, label }))} />
        </Field>
        <Field><FieldLabel htmlFor={prefix + "-location"}>Location</FieldLabel>
          <WorkspaceCombobox id={prefix + "-location"} placeholder="Choose a location" value={location} onValueChange={onLocation} options={locations} />
        </Field>
        {onMetric && <Field><FieldLabel htmlFor={prefix + "-metric"}>Chart metric</FieldLabel>
          <WorkspaceSelect id={prefix + "-metric"} placeholder="Choose a metric" value={metric} onValueChange={value => { if (value) onMetric(value) }}
            options={[{ value: "paid", label: "Paid sales" }, { value: "volume", label: "Order volume" }]} />
        </Field>}
        {children}
      </FieldGroup>
      <div className="report-options" role="group" aria-label="Report options">
        <Field orientation="horizontal" className="compare-toggle">
          <Checkbox id={prefix + "-compare"} checked={compare} onCheckedChange={onCompare} />
          <FieldLabel htmlFor={prefix + "-compare"}>Compare prior period</FieldLabel>
        </Field>
        {onMetric && <Button type="button" variant="outline" disabled={!exportRows?.length} onClick={() => exportTradingReport(exportRows ?? [], compare)}>
          <BizlyIcon name="download" data-icon="inline-start" />Export CSV
        </Button>}
      </div>
    </div>
  </div>
}

function exportTradingReport(rows: AnalyticsChartData["timeline"], compare: boolean) {
  const columns = ["Period", "Currency", "Order count", "Paid amount (minor units)"]
  if (compare) columns.push("Prior order count", "Prior paid amount (minor units)")
  downloadImportCsv("trading-report.csv", columns, rows.map(row => [
    row.bucket, row.currency_code, row.orders, row.paid,
    ...(compare ? [row.prior_orders, row.prior_paid] : []),
  ]))
}
