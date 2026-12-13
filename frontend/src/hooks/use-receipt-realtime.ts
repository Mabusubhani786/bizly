import { useEffect } from "react"
import type { SupabaseClient } from "@supabase/supabase-js"
import { ApiError, getReceiptRealtimeAccess } from "@/lib/api"

export function useReceiptRealtime(
  enabled: boolean,
  accountId: string,
  location: string,
  refresh: (update: (revision: number) => number) => void,
) {
  useEffect(() => {
    if (!enabled || import.meta.env.VITE_RECEIPT_REALTIME !== "1") return

    const abort = new AbortController()
    let client: SupabaseClient | undefined
    let renewal: number | undefined
    let invalidation: number | undefined
    let connecting = false

    function invalidate() {
      if (abort.signal.aborted || invalidation !== undefined) return
      invalidation = window.setTimeout(() => {
        invalidation = undefined
        refresh(current => current + 1)
      }, 250)
    }

    async function connect() {
      if (abort.signal.aborted || connecting) return
      connecting = true
      window.clearTimeout(renewal)
      try {
        // Close the old scopes before a replacement grant can change them.
        await client?.removeAllChannels()
        client?.realtime.disconnect()
        client = undefined
        const grant = await getReceiptRealtimeAccess(location, abort.signal)
        const { createClient } = await import("@supabase/supabase-js")
        if (abort.signal.aborted) return
        client = createClient(grant.project_url, grant.publishable_key, {
          accessToken: async () => grant.token,
        })
        await client.realtime.setAuth(grant.token)
        if (abort.signal.aborted) return
        for (const topic of grant.topics) {
          client.channel(topic, { config: { private: true } })
            .on("broadcast", { event: "invalidate" }, invalidate)
            .subscribe(status => { if (status === "SUBSCRIBED") invalidate() })
        }
        renewal = window.setTimeout(connect, Math.max(1000, Date.parse(grant.expires_at) - Date.now() - 45000))
      } catch (error) {
        if (!abort.signal.aborted && (!(error instanceof ApiError) || error.status >= 500)) {
          renewal = window.setTimeout(connect, 30000)
        }
      } finally {
        connecting = false
      }
    }

    function reconnect() {
      invalidate()
      void connect()
    }
    void connect()
    window.addEventListener("online", reconnect)
    return () => {
      abort.abort()
      window.removeEventListener("online", reconnect)
      window.clearTimeout(renewal)
      window.clearTimeout(invalidation)
      void client?.removeAllChannels()
      client?.realtime.disconnect()
    }
  }, [enabled, accountId, location, refresh])
}
