export function DashboardOrderMix({ dineIn, takeaway }: { dineIn: number; takeaway: number }) {
  const total = dineIn + takeaway
  const dineInShare = total > 0 ? 100 * dineIn / total : 0
  const dineInPercent = Math.round(dineInShare)

  return <div className="mt-2 flex flex-col gap-1.5" role="img"
    aria-label={`Order mix. Dine-in: ${dineIn.toLocaleString()}. Takeaway: ${takeaway.toLocaleString()}.`}>
    <svg viewBox="0 0 100 10" preserveAspectRatio="none" className="h-2.5 w-full overflow-hidden rounded-full" aria-hidden="true">
      <rect width={100} height={10} fill="var(--chart-2)" />
      <rect width={dineInShare} height={10} fill="var(--chart-1)" />
    </svg>
    <p aria-hidden="true" className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground tabular-nums">
      <span>Dine-in {dineInPercent}% ({dineIn.toLocaleString()})</span>
      <span>Takeaway {100 - dineInPercent}% ({takeaway.toLocaleString()})</span>
    </p>
  </div>
}
