import { DashboardChart } from "./dashboard-chart"

export function DashboardOrderMix({ dineIn, takeaway }: { dineIn: number; takeaway: number }) {
  const rows = [{ label: "Dine-in", value: dineIn }, { label: "Takeaway", value: takeaway }]
  return <DashboardChart kind="donut" label="Order mix" rows={rows} />
}
