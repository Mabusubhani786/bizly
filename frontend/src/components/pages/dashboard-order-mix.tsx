import { DashboardChart } from "./dashboard-chart"

export function DashboardOrderMix({ dineIn, takeaway }: { dineIn: number; takeaway: number }) {
  const rows = [{ label: "Dine-in", value: dineIn }, { label: "Takeaway", value: takeaway }]
  return <>
    <DashboardChart kind="donut" label="Order mix" rows={rows} />
    <dl className="grid grid-cols-2 divide-x border-t pt-3">
      {rows.map(({ label, value }, index) => <div key={label} className={index === 0 ? "pr-3" : "pl-3"}>
        <dt className="flex items-center gap-2 text-sm text-muted-foreground">
          <span aria-hidden className={index === 0 ? "size-2 rounded-sm bg-primary" : "size-2 rounded-sm bg-chart-3"} />
          {label}
        </dt>
        <dd className="mt-1 text-lg font-semibold tabular-nums">{value.toLocaleString()}</dd>
      </div>)}
    </dl>
  </>
}
