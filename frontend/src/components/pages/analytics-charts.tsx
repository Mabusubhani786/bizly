import { useState, type ReactNode } from "react"
import { WorkspaceCombobox } from "@/components/workspace-combobox"
import { DashboardChart } from "@/components/pages/dashboard-chart"
import { DashboardOrderMix } from "@/components/pages/dashboard-order-mix"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ChartContainer } from "@/components/ui/chart"
import { Button } from "@/components/ui/button"
import { recordLabel } from "@/config/vendor-records"

type Ranking = { label: string; value: number }
type Currency = { currency_code: string; currency_exponent: number }

export type AnalyticsChartData = {
  timeline: (Currency & { bucket: string; orders: number; prior_orders: number; paid: string; prior_paid: string })[]
  heat: { day: number; hour: number; count: number }[]
  statuses: Ranking[]
  products: Ranking[]
  payments: Ranking[]
  sites: (Currency & { label: string; value: string })[]
}

const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
const hours = [0, 4, 8, 12, 16, 20]
const hourLabel = (hour: number) => String(hour).padStart(2, "0") + ":00"
const dateLabel = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" })

function ActivityHeatmap({ rows }: { rows: AnalyticsChartData["heat"] }) {
  const [selected, setSelected] = useState<{ day: number; hour: number }>()
  const counts = new Map(rows.map(row => [row.day + ":" + row.hour, row.count]))
  const max = Math.max(1, ...counts.values())
  const pick = selected ? counts.get(selected.day + ":" + selected.hour) ?? 0 : undefined
  return <div className="activity-heatmap">
    <p className="mb-2 text-sm text-muted-foreground" aria-live="polite">
      {selected ? `${weekdays[selected.day - 1]} from ${hourLabel(selected.hour)}: ${pick} orders` : "Confirmed orders by weekday and four-hour interval."}
    </p>
    <ChartContainer responsive={false} config={{}} className="heat-grid aspect-auto justify-stretch">
      <span />
      {hours.map(hour => <span key={hour} className="text-center text-muted-foreground">{hourLabel(hour)}</span>)}
      {weekdays.flatMap((day, index) => [
        <span key={day} className="self-center font-medium">{day}</span>,
        ...hours.map(hour => {
          const count = counts.get(index + 1 + ":" + hour) ?? 0
          return <Button key={day + hour} type="button" variant="outline" size="sm" className="heat-cell"
            style={{ "--heat": `${Math.round(count / max * 45)}%` } as React.CSSProperties}
            aria-label={`${day} from ${hourLabel(hour)}: ${count} orders`} aria-pressed={selected?.day === index + 1 && selected.hour === hour}
            onClick={() => setSelected({ day: index + 1, hour })}>{count}</Button>
        }),
      ])}
    </ChartContainer>
  </div>
}

export function ReportChart({ title, detail, children }: { title: string; detail?: string; children: ReactNode }) {
  return <Card role="region" aria-label={title} className="workspace-analytics-card min-w-0">
    <CardHeader><CardTitle><h2>{title}</h2></CardTitle>
      {detail && <CardDescription>{detail}</CardDescription>}
    </CardHeader>
    <CardContent>{children}</CardContent>
  </Card>
}

export function AnalyticsCharts({ data, currency, hourly, detail = false, metric = "paid", compare = true, orderMix }: {
  data: AnalyticsChartData
  currency: Currency | undefined
  hourly: boolean
  detail?: boolean
  metric?: string
  compare?: boolean
  orderMix?: ReactNode
}) {
  const [selectedKey, setSelectedKey] = useState("")
  const currencyKey = (item: Currency) => item.currency_code + ":" + item.currency_exponent
  const currencies = new Map(data.timeline.map(item => [currencyKey(item), item]))
  const selected = currency ?? currencies.get(selectedKey) ?? data.timeline[0]
  const currencyMatches = (row: Currency) => row.currency_code === selected?.currency_code && row.currency_exponent === selected?.currency_exponent
  const formatter = selected && new Intl.NumberFormat(undefined, {
    style: "currency", currency: selected.currency_code,
    minimumFractionDigits: selected.currency_exponent, maximumFractionDigits: selected.currency_exponent,
  })
  const money = (value: number) => formatter?.format(value / 10 ** (selected?.currency_exponent ?? 0)) ?? value.toLocaleString()
  const usePaid = metric === "paid"
  const samples = data.timeline.filter(currencyMatches).map(row => ({
    label: hourly ? row.bucket.slice(11, 16) : dateLabel.format(new Date(row.bucket + "Z")),
    value: usePaid ? Number(row.paid) : row.orders,
    prior: compare ? usePaid ? Number(row.prior_paid) : row.prior_orders : undefined,
  }))
  const trend = usePaid ? "Paid sales" : "Order volume"
  const statuses = data.statuses.map(row => ({ ...row, label: recordLabel(row.label) }))
  const sites = data.sites.filter(currencyMatches).map(row => ({ label: row.label, value: Number(row.value) }))
    .sort((first, second) => second.value - first.value).slice(0, 8)
  return <div className="flex min-w-0 flex-col gap-4">
    <div className="workspace-analytics-grid grid min-w-0 gap-4">
      <ReportChart title={usePaid ? "Sales performance" : "Order volume"} detail={usePaid ? "Recorded external payments" : "Order counts · selected period"}>
        {!currency && currencies.size > 1 && <WorkspaceCombobox id="chart-currency" placeholder="Choose a currency" ariaLabel="Chart currency"
          value={selected ? currencyKey(selected) : ""} onValueChange={setSelectedKey}
          options={Array.from(currencies, ([value, item]) => ({ value, label: item.currency_code + " (" + item.currency_exponent + ")" }))} />}
        <DashboardChart kind="trend" key={trend} label={trend} rows={samples} format={usePaid ? money : undefined} />
      </ReportChart>
      <ReportChart title="Order mix" detail="Dine-in and takeaway">
        {orderMix ?? <DashboardOrderMix dineIn={0} takeaway={0} />}
      </ReportChart>
    </div>
    <div className="report-even-grid">
      <ReportChart title="Order activity heatmap" detail="Recorded activity · selected period"><ActivityHeatmap rows={data.heat} /></ReportChart>
      <ReportChart title="Order status" detail="Selected period · all order states">
        <DashboardChart kind="donut" label="Order status" rows={statuses} />
      </ReportChart>
      <ReportChart title="Payment methods" detail="Recorded payments by method">
        <DashboardChart label="Payment methods" rows={data.payments} />
      </ReportChart>
      <ReportChart title="Sales by location" detail="Paid sales · selected period">
        <DashboardChart label="Sales by location" rows={sites} format={money} />
      </ReportChart>
      {detail && <ReportChart title="Top products" detail="Units sold, less returns">
        <DashboardChart label="Top products" rows={data.products} />
      </ReportChart>}
    </div>
  </div>
}
