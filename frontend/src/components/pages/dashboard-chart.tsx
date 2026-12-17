import { useEffect, useRef } from "react"
import { BarChart, PieChart, type BarSeriesOption, type PieSeriesOption } from "echarts/charts"
import { GridComponent, TooltipComponent, type GridComponentOption, type TooltipComponentOption } from "echarts/components"
import { init, use as registerCharts, type ComposeOption, type EChartsType } from "echarts/core"
import { SVGRenderer } from "echarts/renderers"

registerCharts([BarChart, PieChart, GridComponent, TooltipComponent, SVGRenderer])

type Option = ComposeOption<BarSeriesOption | PieSeriesOption | GridComponentOption | TooltipComponentOption>

export function DashboardChart({ label, rows, kind = "bar", format = value => value.toLocaleString() }: {
  label: string
  rows: { label: string; value: number }[]
  kind?: "bar" | "donut"
  format?: (value: number) => string
}) {
  const element = useRef<HTMLDivElement>(null)
  const chart = useRef<EChartsType | undefined>(undefined)

  useEffect(() => {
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
  }, [])

  useEffect(() => {
    const node = element.current
    if (!node) return
    const draw = () => {
      const instance = chart.current
      if (!instance) return
      const styles = getComputedStyle(node)
      const color = (token: string) => styles.getPropertyValue(token).trim()
      const palette = ["--primary", "--chart-3", "--chart-2", "--chart-4", "--chart-5"].map(color)
      const muted = color("--muted-foreground")
      const tooltip: TooltipComponentOption = {
        trigger: "item", renderMode: "richText", confine: true,
        backgroundColor: color("--popover"), borderColor: color("--border"),
        textStyle: { color: color("--popover-foreground") },
        valueFormatter: value => typeof value === "number" ? format(value) : "",
      }
      const option: Option = kind === "donut" ? {
        series: [{
          type: "pie", radius: ["57%", "83%"], label: { show: false },
          itemStyle: { borderColor: color("--card"), borderWidth: 2 },
          data: rows.map(row => ({ name: row.label, value: row.value })),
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
      instance.setOption({ ...option, tooltip, color: palette, animation: false }, { notMerge: true })
    }

    draw()
    node.addEventListener("chartready", draw)
    const theme = new MutationObserver(draw)
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] })
    return () => {
      node.removeEventListener("chartready", draw)
      theme.disconnect()
    }
  }, [kind, rows, format])

  return <div ref={element} role="img"
    aria-label={label + ". " + rows.map(row => row.label + ": " + format(row.value)).join(". ") + "."}
    className="min-w-0 w-full" style={{ height: kind === "donut" ? 164 : Math.max(104, rows.length * 34) }} />
}
