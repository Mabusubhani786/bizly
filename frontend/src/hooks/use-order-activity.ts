import { useEffect, useState } from "react"
import { workspaceApi } from "@/lib/api"

type OrderActivity = {
  today: number
  open: number
  completed_today: number
  cancelled_today: number
  period_total: number
  period_open: number
  prior_total: number
}

export function useOrderActivity(period: string, location: string, revision: number) {
  const params = new URLSearchParams({ period })
  if (location) params.set("location", location)
  const path = "/orders/activity?" + params
  const [result, setResult] = useState<{ path: string; summary?: OrderActivity; failed?: boolean }>()

  useEffect(() => {
    if (!period) return
    const abort = new AbortController()
    void workspaceApi.get<OrderActivity>(path, abort.signal).then(summary => {
      if (!abort.signal.aborted) setResult({ path, summary })
    }, () => {
      if (!abort.signal.aborted) setResult({ path, failed: true })
    })
    return () => abort.abort()
  }, [path, period, revision])

  return result?.path === path ? result : undefined
}
