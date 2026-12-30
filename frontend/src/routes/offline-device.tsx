import { createFileRoute, Link } from "@tanstack/react-router"
import { useEffect, useState } from "react"
import { DeviceSales } from "@/components/pages/device-sales"
import { Button } from "@/components/ui/button"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { forgetOfflineDevice, hasOfflineDevice, unlockOfflineDevice } from "@/lib/offline-device"
import { flushDeviceQueue } from "@/lib/device-db"
import { getDeviceGrant } from "@/lib/api"
import { readSession } from "@/lib/session"
import { BizlyIcon } from "@/components/bizly-icon"

export const Route = createFileRoute("/offline-device")({ component: OfflineDevicePage })

function OfflineDevicePage() {
  const [access, setAccess] = useState<Awaited<ReturnType<typeof unlockOfflineDevice>>>()
  const [error, setError] = useState("")
  const [pending, setPending] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [queue, setQueue] = useState({ online: false, waiting: 0, held: 0, lastUpload: "" })
  const [syncMessage, setSyncMessage] = useState("")

  useEffect(() => {
    if (!access) return
    const { expiresAt } = access
    let idleTimer: number
    let stopped = false
    let syncing = false
    function touch() {
      window.clearTimeout(idleTimer)
      idleTimer = window.setTimeout(() => setAccess(undefined), Math.min(30 * 60_000, expiresAt - Date.now()))
    }
    async function sync(workspace: NonNullable<typeof access>) {
      if (stopped || syncing) return
      syncing = true
      try {
        if (!navigator.onLine) return
        setUploading(true)
        if (workspace.lifecycleGrant) {
          const state = await workspace.db.checkLifecycle(workspace.lifecycleGrant)
          if (state === "purged") forgetOfflineDevice()
          if (state !== "active") {
            if (!stopped) setAccess(undefined)
            return
          }
        }
        if (readSession()?.user_uuid !== workspace.operator.uuid) throw new Error("Sign in with the device's assigned account.")
        const grant = await getDeviceGrant(workspace.device)
        if (grant.vendor_uuid !== workspace.vendor) throw new Error("Sign in to the vendor that approved this device.")
        const status = await flushDeviceQueue(workspace.db, grant.device_grant)
        if (stopped) return
        if (status !== "active") setAccess(undefined)
        else setSyncMessage("")
      } catch {
        if (!stopped) setSyncMessage("Pending receipts stay on this device. Sign in to the vendor workspace to sync.")
      } finally {
        if (!stopped) {
          const counts = await Promise.all([workspace.db.waiting(2000), workspace.db.lastUpload()]).catch(() => undefined)
          if (counts && !stopped) {
            const [records, lastUpload] = counts
            const held = records.filter(record => record.status === "needs_attention").length
            setQueue({ online: navigator.onLine, waiting: records.length - held, held, lastUpload: lastUpload ?? "" })
          }
          if (!stopped) setUploading(false)
        }
        syncing = false
      }
    }
    const reconnect = () => void sync(access)
    touch()
    reconnect()
    window.addEventListener("pointerdown", touch)
    window.addEventListener("keydown", touch)
    window.addEventListener("online", reconnect)
    window.addEventListener("offline", reconnect)
    window.addEventListener("bizly-cash-saved", reconnect)
    const timer = window.setInterval(reconnect, 15_000)
    return () => {
      stopped = true
      window.clearTimeout(idleTimer)
      window.clearInterval(timer)
      window.removeEventListener("pointerdown", touch)
      window.removeEventListener("keydown", touch)
      window.removeEventListener("online", reconnect)
      window.removeEventListener("offline", reconnect)
      window.removeEventListener("bizly-cash-saved", reconnect)
      access.db.close()
    }
  }, [access])

  return <main className="hospitality-page min-h-svh">
    <div className="offline-layout mx-auto flex w-full flex-col gap-4 py-6">
    <div className="flex items-center justify-between gap-3">
      <h1 className="hospitality-heading">Offline sales</h1>
      {access && <Button variant="outline" onClick={() => setAccess(undefined)}>Lock device</Button>}
    </div>
    {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
    {access ? <>
      <div className="offline-status flex flex-wrap items-center text-sm">
        <span className="font-medium">{queue.online ? "Online" : "Offline"}</span>
        <span>{queue.waiting} waiting</span>
        {queue.held > 0 && <span>{queue.held} need review</span>}
        {queue.lastUpload && <span>Last upload <time dateTime={queue.lastUpload}>{new Date(queue.lastUpload).toLocaleString()}</time></span>}
        <Button type="button" variant="outline" disabled={!queue.online || uploading} onClick={() =>
          window.dispatchEvent(new Event("bizly-cash-saved"))}>{uploading ? "Syncing…" : "Sync now"}</Button>
      </div>
      {syncMessage && <p role="status" className="text-sm text-muted-foreground">{syncMessage}</p>}
      <DeviceSales store={access.db} device={access.device} account={access.operator} />
    </> : hasOfflineDevice() ? <form className="offline-unlock grid gap-3" onSubmit={event => {
      event.preventDefault()
      const pin = String(new FormData(event.currentTarget).get("pin") ?? "")
      setPending(true)
      setError("")
      void unlockOfflineDevice(pin).then(setAccess, problem => setError(problem instanceof Error ? problem.message : "The device could not be unlocked."))
        .finally(() => setPending(false))
    }}>
      <BizlyIcon name="shield" className="offline-unlock-icon" />
      <Field><FieldLabel htmlFor="offline-unlock-pin">Offline PIN</FieldLabel>
        <Input id="offline-unlock-pin" placeholder="8-digit device PIN" name="pin" type="password" inputMode="numeric" autoComplete="off" pattern="[0-9]{8}" required />
      </Field>
      <Button type="submit" disabled={pending}>Unlock</Button>
    </form> : <p>Open the Cash workspace online to prepare this browser for offline sales.</p>}
    <Link to="/workspace/$section" params={{ section: "cash" }} className="text-sm underline">Open Cash workspace</Link>
    </div>
  </main>
}
