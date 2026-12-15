import { useEffect, useRef } from "react"
import { init, use as registerCharts, type EChartsType } from "echarts/core"
import { BarChart } from "echarts/charts"
import { GridComponent, TooltipComponent } from "echarts/components"
import { SVGRenderer } from "echarts/renderers"

registerCharts([BarChart, GridComponent, TooltipComponent, SVGRenderer])

export function DashboardOrderMix({ dineIn, takeaway }: { dineIn: number; takeaway: number }) {
  const container = useRef<HTMLDivElement>(null)
  const chart = useRef<EChartsType>(null)

  useEffect(() => {
    const node = container.current
    if (!node) return
    const instance = init(node, undefined, { renderer: "svg" })
    chart.current = instance
    const observer = new ResizeObserver(() => instance.resize())
    observer.observe(node)
    return () => {
      observer.disconnect()
      instance.dispose()
      chart.current = null
    }
  }, [])

  useEffect(() => {
    const node = container.current
    if (!node) return
    const styles = getComputedStyle(node)
    const token = (name: string) => styles.getPropertyValue(name).trim()
    chart.current?.setOption({
      animation: false,
      textStyle: { fontFamily: styles.fontFamily, color: token("--foreground") },
      grid: { left: 76, right: 44, top: 3, bottom: 30 },
      tooltip: { trigger: "axis", renderMode: "richText", confine: true },
      xAxis: {
        type: "value", minInterval: 1, splitNumber: 4, max: ({ max }: { max: number }) => Math.ceil(max * 1.1),
        axisLabel: { color: token("--muted-foreground"), hideOverlap: true },
        splitLine: { lineStyle: { color: token("--border") } },
      },
      yAxis: {
        type: "category", inverse: true, data: ["Dine-in", "Takeaway"],
        axisTick: { show: false }, axisLine: { show: false },
        axisLabel: { color: token("--foreground") },
      },
      series: [{
        type: "bar", name: "Orders", data: [dineIn, takeaway], barMaxWidth: 24,
        itemStyle: { color: token("--primary") },
        label: { show: true, position: "right", color: token("--foreground"), fontWeight: 600 },
      }],
    })
  }, [dineIn, takeaway])

  return <div ref={container} className="h-36 w-full" role="img"
    aria-label={`Order mix. Dine-in: ${dineIn.toLocaleString()}. Takeaway: ${takeaway.toLocaleString()}.`} />
}
