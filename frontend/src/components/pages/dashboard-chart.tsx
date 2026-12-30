import { useEffect, useRef, useState } from "react"
import { BarChart, LineChart, PieChart, type BarSeriesOption, type LineSeriesOption, type PieSeriesOption } from "echarts/charts"
import { GridComponent, TooltipComponent, type GridComponentOption, type TooltipComponentOption } from "echarts/components"
import { init, use as registerCharts, type ComposeOption, type EChartsType } from "echarts/core"
import { SVGRenderer } from "echarts/renderers"
import { downloadImportCsv } from "@/lib/catalog-import"
import { Button } from "@/components/ui/button"
import { ChartContainer } from "@/components/ui/chart"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Empty, EmptyDescription, EmptyHeader } from "@/components/ui/empty"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { BizlyIcon } from "@/components/bizly-icon"

const chartConfig = {
  current: { label: "Current period", color: "var(--chart-1)" },
  prior: { label: "Prior period", color: "var(--chart-2)" },
}

registerCharts([BarChart, LineChart, PieChart, GridComponent, TooltipComponent, SVGRenderer])

type Option = ComposeOption<BarSeriesOption | LineSeriesOption | PieSeriesOption | GridComponentOption | TooltipComponentOption>

const formatCount = (value: number) => value.toLocaleString()

export function DashboardChart({ label, rows, kind = "bar", format = formatCount }: {
  label: string
  rows: { label: string; value: number; prior?: number }[]
  kind?: "bar" | "donut" | "trend"
  format?: (value: number) => string
}) {
  const element = useRef<HTMLDivElement>(null)
  const chart = useRef<EChartsType | undefined>(undefined)
  const [view, setView] = useState<"line" | "bar">("line")
  const [visibleSeries, setVisibleSeries] = useState(["current", "prior"])
  const [selected, setSelected] = useState<string>()
  const [hovered, setHovered] = useState<string>()
  const hasRows = rows.length > 0
  const hasPrior = kind === "trend" && rows.some(row => row.prior !== undefined)
  const currentVisible = !hasPrior || visibleSeries.includes("current")
  const priorVisible = hasPrior && visibleSeries.includes("prior")
  const focused = rows.find(row => row.label === (hovered ?? selected))
  const total = rows.reduce((sum, row) => sum + row.value, 0)
  const priorTotal = rows.reduce((sum, row) => sum + (row.prior ?? 0), 0)

  useEffect(() => {
    if (!hasRows) return
    const node = element.current
    if (!node) return
    const resize = new ResizeObserver(() => {
      if (!node.clientWidth || !node.clientHeight) return
      if (chart.current) {
        chart.current.resize()
        return
      }
      chart.current = init(node, undefined, { renderer: "svg" })
      node.dispatchEvent(new Event("chartready"))
    })
    resize.observe(node)
    return () => {
      resize.disconnect()
      chart.current?.dispose()
      chart.current = undefined
    }
  }, [hasRows])

  useEffect(() => {
    const node = element.current
    if (!node) return
    const draw = () => {
      const instance = chart.current
      if (!instance) return
      const styles = getComputedStyle(node)
      const color = (token: string) => styles.getPropertyValue(token).trim()
      const palette = ["--color-current", "--color-prior", "--chart-3", "--chart-4", "--chart-5"].map(color)
      const muted = color("--muted-foreground")
      const smallFont = Number.parseFloat(styles.getPropertyValue("--app-font-small"))
      const bodyFont = Number.parseFloat(styles.getPropertyValue("--app-font-body"))
      const tooltip: TooltipComponentOption = {
        trigger: "item", renderMode: "richText", confine: true,
        backgroundColor: color("--popover"), borderColor: color("--border"),
        textStyle: { color: color("--popover-foreground"), fontFamily: styles.fontFamily, fontSize: bodyFont },
        valueFormatter: value => typeof value === "number" ? format(value) : "",
      }
      const series = (data: number[], name: string, colorValue: string | undefined): LineSeriesOption | BarSeriesOption =>
        view === "line" ? { name, type: "line", data, symbol: "circle", symbolSize: 7, itemStyle: { color: colorValue },
          lineStyle: { type: name === "Prior period" ? "dashed" : "solid" },
          areaStyle: name === "Current period" ? { opacity: .14, color: colorValue } : undefined }
          : { name, type: "bar", data, barMaxWidth: 22, itemStyle: { borderRadius: 4, color: colorValue } }
      const option: Option = kind === "trend" ? {
        grid: { left: 8, right: 14, top: 14, bottom: 8, outerBoundsMode: "same", outerBoundsContain: "axisLabel" },
        xAxis: { type: "category", data: rows.map(row => row.label), axisLabel: { color: muted, hideOverlap: true, fontSize: smallFont } },
        yAxis: { type: "value", min: 0, axisLabel: { color: muted, hideOverlap: true, fontSize: smallFont, formatter: (value: number) => format(value) },
          splitLine: { lineStyle: { color: color("--border") } } },
        series: [
          ...(currentVisible ? [series(rows.map(row => row.value), "Current period", palette[0])] : []),
          ...(priorVisible ? [series(rows.map(row => row.prior ?? 0), "Prior period", palette[1])] : []),
        ],
      } : kind === "donut" ? {
        series: [{
          type: "pie", radius: ["76%", "98%"], label: { show: false },
          itemStyle: { borderColor: color("--card"), borderWidth: 2 },
          emptyCircleStyle: { color: color("--border") },
          data: total ? rows.map(row => ({ name: row.label, value: row.value })) : [],
        }],
      } : {
        grid: { left: 8, right: 14, top: 5, bottom: 4, outerBoundsMode: "same", outerBoundsContain: "axisLabel" },
        xAxis: { type: "value", show: false },
        yAxis: {
          type: "category", inverse: true, data: rows.map(row => row.label),
          axisLine: { show: false }, axisTick: { show: false },
          axisLabel: { color: muted, width: 88, overflow: "truncate", interval: 0 },
        },
        series: [{
          type: "bar", barMaxWidth: 18, itemStyle: { borderRadius: 4, color: palette[0] },
          data: rows.map(row => ({ name: row.label, value: row.value })),
        }],
      }
      instance.setOption({ ...option, tooltip, textStyle: { fontFamily: styles.fontFamily, fontSize: bodyFont }, color: palette, animation: false }, { notMerge: true })
      instance.off("click")
      instance.off("mouseover")
      instance.off("mouseout")
      instance.on("click", ({ dataIndex }) => {
        const label = rows[dataIndex]?.label
        setSelected(current => current === label ? undefined : label)
      })
      instance.on("mouseover", ({ dataIndex }) => setHovered(rows[dataIndex]?.label))
      instance.on("mouseout", () => setHovered(undefined))
    }

    draw()
    node.addEventListener("chartready", draw)
    const theme = new MutationObserver(draw)
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "style"] })
    return () => {
      node.removeEventListener("chartready", draw)
      theme.disconnect()
    }
  }, [kind, rows, format, view, currentVisible, priorVisible, total])

  if (!hasRows) return <Empty className="gap-0 border-none px-0 py-5 text-left">
    <EmptyHeader className="items-start">
      <EmptyDescription>No records in this selection.</EmptyDescription>
    </EmptyHeader>
  </Empty>

  return <div className="min-w-0">
    {kind === "trend" && <div className="chart-summary">
      <div className="chart-main-value" aria-live="polite">
        <span className="text-xs font-bold text-muted-foreground">{focused?.label ?? (kind === "trend" && !currentVisible ? "Prior period" : label)}</span>
        <strong>{format(kind === "trend" && !currentVisible ? focused?.prior ?? priorTotal : focused?.value ?? total)}</strong>
        {hasPrior && currentVisible && priorVisible && <span className="text-xs text-muted-foreground">Prior period {format(focused?.prior ?? priorTotal)}</span>}
      </div>
      {kind === "trend" && <ToggleGroup value={[view]} aria-label="Chart view" size="sm" className="chart-switch" onValueChange={values => {
        if (values[0] === "line" || values[0] === "bar") setView(values[0])
      }}>
        <ToggleGroupItem value="line"><BizlyIcon name="trend" />Line</ToggleGroupItem><ToggleGroupItem value="bar"><BizlyIcon name="columns" />Columns</ToggleGroupItem>
      </ToggleGroup>}
      {selected && <Button variant="link" onClick={() => setSelected(undefined)}>Clear selection</Button>}
      {kind === "trend" && <Button variant="outline" size="sm" onClick={() =>
        downloadImportCsv("chart-data.csv", hasPrior ? ["Period", "Current", "Prior"] : ["Period", "Current"],
          rows.map(row => hasPrior ? [row.label, format(row.value), format(row.prior ?? 0)] : [row.label, format(row.value)]))}>
        Export CSV
      </Button>}
    </div>}
    {hasPrior && <ToggleGroup multiple value={visibleSeries} aria-label="Visible periods" size="sm" variant="outline" className="mt-2 flex-wrap"
      onValueChange={values => { if (values.length) setVisibleSeries(values) }}>
      <ToggleGroupItem value="current">Current period</ToggleGroupItem><ToggleGroupItem value="prior">Prior period</ToggleGroupItem>
    </ToggleGroup>}
    <div className={kind === "donut" ? "chart-ring" : undefined}>
      <ChartContainer responsive={false} config={chartConfig} className="chart-plot block aspect-auto">
        <div ref={element} role="img"
          aria-label={label + ". " + (rows.length <= 8 ? rows.map(row => row.label + ": " + format(row.value)).join(". ") + "." : "Exact values are in the chart data table.")}
          className="min-w-0 w-full" style={{ height: kind === "donut" ? 124 : kind === "trend" ? "var(--atelier-chart-height)" : Math.max(104, rows.length * 26) }} />
        {kind === "donut" && <div className="chart-ring-center" aria-hidden="true">
          <span>{focused?.label ?? (label === "Order mix" ? "Orders" : "Total")}</span>
          <strong>{format(focused?.value ?? total)}</strong>
          {!focused && <span>Across selection</span>}
        </div>}
      </ChartContainer>
      {kind === "donut" && <ToggleGroup aria-label={label + " categories"} value={selected ? [selected] : []}
        className="chart-ring-legend" onValueChange={values => setSelected(values[0])}>
        {rows.map(({ label, value }, index) => <ToggleGroupItem key={label} value={label} aria-label={label}>
          <i aria-hidden="true" style={{ background: `var(--chart-${index % 5 + 1})` }} />
          <span>{label}</span><strong>{format(value)}</strong>
          <small>{total ? Math.round(100 * value / total) : 0}%</small>
        </ToggleGroupItem>)}
      </ToggleGroup>}
    </div>
    <Collapsible className="chart-data">
      <CollapsibleTrigger render={<Button variant="link" size="sm" className="group" />}>
        <BizlyIcon name="chev" data-icon="inline-start" className="group-data-[panel-open]:rotate-90" />View chart data
      </CollapsibleTrigger>
      <CollapsibleContent>
        <Table aria-label={label + " data"}>
          <TableHeader><TableRow><TableHead>Label</TableHead><TableHead className="text-right">Value</TableHead>
            {hasPrior && <TableHead className="text-right">Prior period</TableHead>}
          </TableRow></TableHeader>
          <TableBody>{rows.map(row => <TableRow key={row.label}>
            <TableCell>{kind === "trend"
              ? <Button variant="link" size="sm" aria-pressed={selected === row.label}
                onClick={() => setSelected(value => value === row.label ? undefined : row.label)}>{row.label}</Button>
              : row.label}</TableCell>
            <TableCell className="text-right tabular-nums">{format(row.value)}</TableCell>
            {hasPrior && <TableCell className="text-right tabular-nums">{format(row.prior ?? 0)}</TableCell>}
          </TableRow>)}</TableBody>
        </Table>
      </CollapsibleContent>
    </Collapsible>
  </div>
}
