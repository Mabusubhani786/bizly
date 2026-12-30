import { toast } from "@/components/ui/toast"
import { useEffect, useRef, useState } from "react"
import { Link } from "@tanstack/react-router"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Field, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { WorkspaceCombobox, WorkspaceSelect } from "@/components/workspace-combobox"
import { WorkspaceSheet, WorkspaceSheetRoot } from "@/components/workspace-sheet"
import { acknowledgeDeviceSnapshot, getDeviceGrant, getDeviceSnapshot, workspaceApi, registerCashDevice } from "@/lib/api"
import { flushDeviceQueue, openDeviceDatabase, type DeviceEvent } from "@/lib/device-db"
import { readSession } from "@/lib/session"
import { DeviceSales } from "./device-sales"
import { enableOfflineDevice } from "@/lib/offline-device"
import type { User } from "@/lib/types"

type Binding = { device: string; vendor?: string; deadline?: string; lifecycleGrant?: string }
type DrawerSession = { key: string; reference: string; name: string; closed: boolean }
type Panel = "register" | "open" | "move" | "close"
type DeviceDb = Awaited<ReturnType<typeof openDeviceDatabase>>

function readBinding(key: string): Binding | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "null") as Binding | null
    return typeof value?.device === "string" ? value : undefined
  } catch { return undefined }
}

export function CashDeviceWorkflow({ refresh, account }: { refresh: (update: (revision: number) => number) => void; account: User }) {
  const session = readSession()
  const storageKey = `bizly:cash-device:${session?.customer_code ?? ""}:${session?.user_uuid ?? ""}`
  const [binding, setBinding] = useState(() => readBinding(storageKey))
  const [panel, setPanel] = useState<Panel | null>(null)
  const [sites, setSites] = useState<{ uuid: string; name: string; is_active: boolean }[]>([])
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState("")
  const [outbox, setOutbox] = useState({ waiting: 0, held: 0 })
  const [drawers, setDrawers] = useState<DrawerSession[]>([])
  const [mode, setMode] = useState("Checking device")
  const [upload, setUpload] = useState<{ at?: string; error?: string }>({})
  const [syncing, setSyncing] = useState(false)
  const db = useRef<DeviceDb | undefined>(undefined)
  const [salesStore, setSalesStore] = useState<DeviceDb>()

  async function run(work: () => Promise<void>) {
    setBusy(true)
    setProblem("")
    try { await work() }
    catch (error) { toast.add({ title: error instanceof Error ? error.message : "The device request failed.", type: "error" }) }
    finally { setBusy(false) }
  }

  function remember(next: Binding) {
    localStorage.setItem(storageKey, JSON.stringify(next))
    setBinding(next)
  }

  useEffect(() => {
    if (panel !== "register") return
    const abort = new AbortController()
    void workspaceApi.all<{ uuid: string; name: string; is_active: boolean }>("/locations", abort.signal)
      .then(response => setSites(response.filter(site => site.is_active)))
      .catch(error => { if (!abort.signal.aborted) setProblem(String(error.message ?? error)) })
    return () => abort.abort()
  }, [panel])

  useEffect(() => {
    if (!binding?.vendor || !binding.deadline) return
    const { vendor, device, deadline } = binding
    let stopped = false
    let purged = false
    let syncing = false
    let store: DeviceDb | undefined
    let grant: string | undefined
    let acknowledgedSnapshot: string | undefined
    let previousCount: number | undefined
    async function sync() {
      if (stopped || purged || syncing) return
      syncing = true
      setSyncing(true)
      let uploadError: string | undefined
      try {
        store ??= await openDeviceDatabase(vendor, device)
        if (stopped) {
          store.close()
          return
        }
        db.current = store
        setSalesStore(store)
        if (navigator.onLine) {
          if (!grant) {
            try { grant = (await getDeviceGrant(device)).device_grant }
            catch (error) {
              if (!binding?.lifecycleGrant) throw error
              const state = await store.checkLifecycle(binding.lifecycleGrant)
              if (state !== "purged") throw error
            }
          }
          const state = grant ? await flushDeviceQueue(store, grant) : "purged"
          if (!stopped) setMode(state === "active" ? "Online" : state === "read_only" ? "Read-only" : "Device unavailable")
          if (state === "purged") {
            purged = true
            if (!stopped) {
              db.current = undefined
              setSalesStore(undefined)
              setUpload({})
              setOutbox({ waiting: 0, held: 0 })
              setDrawers([])
              localStorage.removeItem(storageKey)
            }
            store = undefined
            return
          }
          if (state === "active" && !stopped) {
            const snapshot = await getDeviceSnapshot(device)
            if (!stopped) {
              if (snapshot.uuid !== acknowledgedSnapshot) {
                await acknowledgeDeviceSnapshot(device, snapshot.uuid)
                acknowledgedSnapshot = snapshot.uuid
              }
              await store.storeSnapshot(snapshot)
            }
          }
        } else if (!stopped) setMode(Date.parse(deadline) > Date.now() ? "Offline" : "Approval expired")
      } catch (error) {
        grant = undefined
        if (!store) uploadError = "Could not open device storage."
        else if (navigator.onLine) uploadError = "Sync failed. Waiting records are saved on this device."
        if (!stopped) setMode(!store ? "Storage unavailable"
          : navigator.onLine && error instanceof Error && "status" in error ? "Needs attention" : "Offline")
      } finally {
        if (!stopped && store) {
          try {
            const [pending, sessions, at] = await Promise.all([
              store.waiting(2000), store.projections<DrawerSession>("cash:"), store.lastUpload(),
            ])
            if (!stopped) {
              const held = pending.filter(record => record.status === "needs_attention").length
              if (previousCount !== undefined && previousCount !== pending.length) refresh(current => current + 1)
              previousCount = pending.length
              setOutbox({ waiting: pending.length - held, held })
              setDrawers(sessions)
              setUpload({ at, error: uploadError })
            }
          } catch {
            if (!stopped) {
              setUpload({ error: "Could not read waiting records from this device." })
              setMode("Storage unavailable")
            }
          }
        }
        syncing = false
        if (!stopped) {
          if (!store && uploadError) setUpload({ error: uploadError })
          setSyncing(false)
        }
      }
    }
    void sync()
    window.addEventListener("online", sync)
    window.addEventListener("offline", sync)
    window.addEventListener("bizly-cash-saved", sync)
    const timer = window.setInterval(sync, 15000)
    return () => {
      stopped = true
      window.removeEventListener("online", sync)
      window.removeEventListener("offline", sync)
      window.removeEventListener("bizly-cash-saved", sync)
      window.clearInterval(timer)
      db.current = undefined
      store?.close()
    }
  }, [binding, refresh, storageKey])

  function prepare() {
    if (!binding) return
    void run(async () => {
      const snapshot = await getDeviceSnapshot(binding.device)
      await acknowledgeDeviceSnapshot(binding.device, snapshot.uuid)
      const grant = await getDeviceGrant(binding.device)
      const store = await openDeviceDatabase(grant.vendor_uuid, binding.device)
      try {
        await store.storeSnapshot(snapshot)
        remember({ device: binding.device, vendor: grant.vendor_uuid, deadline: snapshot.offline_until, lifecycleGrant: grant.lifecycle_grant })
        toast.add({ title: "Device prepared for offline use.", type: "success" })
      } finally { store.close() }
    })
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const values = new FormData(event.currentTarget)
    void run(async () => {
      if (panel === "register") {
        const device = await registerCashDevice(String(values.get("name") ?? ""), String(values.get("location") ?? ""))
        remember({ device: device.uuid })
        toast.add({ title: "Device registration submitted.", type: "success" })
      } else {
        if (!db.current || !binding?.deadline || Date.parse(binding.deadline) <= Date.now()) {
          throw new Error("Connect and prepare this approved device before recording cash.")
        }
        const amount = Number(values.get("amount"))
        if (!Number.isSafeInteger(amount) || amount < (panel === "move" ? 1 : 0)) throw new Error("Enter a valid amount in minor units.")
        const reference = crypto.randomUUID()
        const selected = drawers.find(drawer => drawer.reference === values.get("session") && !drawer.closed)
        const name = String(values.get("drawer") ?? "").trim()
        const active = panel === "open" ? { key: "cash:" + reference, reference, name, closed: false } : selected
        if (!active || (panel === "open" && (!name || drawers.some(drawer => !drawer.closed && drawer.name === name)))) {
          throw new Error("Choose a valid drawer without an open session.")
        }
        const note = String(values.get("note") ?? "").trim()
        let kind: DeviceEvent["kind"]
        let payload: DeviceEvent["payload"]
        if (panel === "open") {
          kind = "cash_open"
          payload = { drawer: active.name, openingMinor: amount }
        } else if (panel === "move") {
          kind = "cash_movement"
          payload = { session: active.reference, direction: values.get("direction"), amountMinor: amount, reason: note }
        } else {
          kind = "cash_close"
          payload = { session: active.reference, countedMinor: amount, ...(note ? { note } : {}) }
        }
        await db.current.save({ reference, kind, payload, occurredAt: new Date().toISOString() },
          [{ key: active.key, value: { ...active, closed: panel === "close" } }])
        const next = { ...active, closed: panel === "close" }
        setDrawers(current => [...current.filter(drawer => drawer.key !== active.key), next])
        setOutbox(current => ({ ...current, waiting: current.waiting + 1 }))
        window.dispatchEvent(new Event("bizly-cash-saved"))
        toast.add({ title: "Cash record saved to this device.", type: "success" })
      }
      setPanel(null)
    })
  }

  const ready = !!binding?.deadline && ["Online", "Offline"].includes(mode)
  const openDrawers = drawers.filter(drawer => !drawer.closed)
  const label = panel === "register" ? "Register this browser" : panel === "open" ? "Open cash drawer"
    : panel === "move" ? "Record cash movement" : "Close cash drawer"
  return <WorkspaceSheetRoot open={panel !== null} busy={busy} onClose={() => setPanel(null)}>
    <div className="report-even-grid">
      <Card className="workspace-analytics-card">
        <CardHeader><CardTitle>Current drawer</CardTitle></CardHeader>
        <CardContent className="flex flex-col gap-3">
          {openDrawers.length ? <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">Open</Badge>{openDrawers.map(drawer => <span key={drawer.reference}>{drawer.name}</span>)}
          </div> : <p className="text-sm text-muted-foreground">No open drawer at your assigned location.</p>}
          {ready && <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" disabled={busy} onClick={() => { setProblem(""); setPanel("open") }}>Open drawer</Button>
            <Button size="sm" variant="outline" disabled={busy || !openDrawers.length} onClick={() => { setProblem(""); setPanel("move") }}>Cash in or out</Button>
            <Button size="sm" variant="outline" disabled={busy || !openDrawers.length} onClick={() => { setProblem(""); setPanel("close") }}>Close drawer</Button>
          </div>}
        </CardContent>
      </Card>
      <Card className="workspace-analytics-card">
        <CardHeader><CardTitle>Browser preparation</CardTitle></CardHeader>
        <CardContent className="flex flex-col items-start gap-3">
          <Badge variant="outline">{binding?.deadline ? mode : binding ? "Approval required" : "Not prepared"}</Badge>
          <p className="text-sm text-muted-foreground">Prepare this browser, approve the device, and publish a workspace snapshot to trade offline.</p>
          {!!binding?.deadline && <span className="text-sm">{outbox.waiting} waiting · {outbox.held} need attention</span>}
          {!!binding?.deadline && (outbox.waiting > 0 || upload.error) && <Button size="sm" variant="outline" disabled={syncing}
            onClick={() => window.dispatchEvent(new Event("bizly-cash-saved"))}>Retry sync</Button>}
          {!binding && <Button size="sm" variant="outline" onClick={() => { setProblem(""); setPanel("register") }}>Register this browser</Button>}
          {binding && !ready && <Button size="sm" variant="outline" disabled={busy} onClick={prepare}>Prepare approved device</Button>}
          {ready && <Link to="/offline-device" className="text-sm text-primary underline">Open offline sales</Link>}
          {upload.at && <p className="text-xs text-muted-foreground">Last upload <time dateTime={upload.at}>{new Date(upload.at).toLocaleString()}</time></p>}
          {upload.error && <p className="text-sm text-destructive" role="status">{upload.error}</p>}
          {!panel && problem && <Alert variant="destructive"><AlertDescription>{problem}</AlertDescription></Alert>}
        </CardContent>
      </Card>
    </div>
    {ready && binding && salesStore && <DeviceSales store={salesStore} device={binding.device} account={account} />}
    {ready && binding?.vendor && binding.deadline && <Card><CardContent className="space-y-3">
      <h2 className="text-lg font-semibold">Offline access</h2>
      <p className="text-sm text-muted-foreground">Set a PIN to unlock sales after this browser reloads without a connection.</p>
      <form className="flex flex-wrap items-end gap-2" onSubmit={event => {
        event.preventDefault()
        const form = new FormData(event.currentTarget)
        const vendor = binding.vendor
        const until = binding.deadline
        if (!vendor || !until) return
        void run(async () => {
          await enableOfflineDevice({
            vendor, until, device: binding.device, ...(binding.lifecycleGrant ? { lifecycleGrant: binding.lifecycleGrant } : {}),
            operator: { uuid: account.uuid, role_code: account.role_code, permissions: account.permissions,
              discount_limit_bps: account.discount_limit_bps, discount_max_minor: account.discount_max_minor },
          }, String(form.get("pin") ?? ""))
          toast.add({ title: "Offline access is ready.", type: "success" })
        })
      }}>
        <Field className="max-w-48"><FieldLabel htmlFor="offline-device-pin">Eight-digit PIN</FieldLabel>
          <Input id="offline-device-pin" placeholder="Choose an 8-digit PIN" name="pin" type="password" inputMode="numeric" autoComplete="new-password" pattern="[0-9]{8}" required />
        </Field>
        <Button type="submit" disabled={busy}>Save offline access</Button>
        <Link to="/offline-device" className="self-center text-sm underline">Open offline sales</Link>
      </form>
    </CardContent></Card>}
    {panel && <WorkspaceSheet title={label} description="Use this device and assigned location." busy={busy}
      actions={<Button type="submit" form="cash-device-form" disabled={busy}>Save</Button>}>
      <form id="cash-device-form" onSubmit={submit} className="space-y-3">
        {problem && <Alert variant="destructive"><AlertDescription>{problem}</AlertDescription></Alert>}
        {panel === "register" ? <>
          <Field><FieldLabel htmlFor="cash-device-name">Device name</FieldLabel><Input id="cash-device-name" placeholder="e.g. Front counter tablet" name="name" required maxLength={200} /></Field>
          <Field><FieldLabel htmlFor="cash-device-site">Location</FieldLabel>
            <WorkspaceCombobox id="cash-device-site" placeholder="Choose a location" name="location" required defaultValue={sites[0]?.uuid}
              options={sites.map(site => ({ value: site.uuid, label: site.name }))} /></Field>
        </> : <>
          {panel === "open" ? <Field><FieldLabel htmlFor="cash-drawer-name">Drawer name</FieldLabel>
            <Input id="cash-drawer-name" placeholder="e.g. Front counter" name="drawer" required maxLength={64} /></Field>
            : <Field><FieldLabel htmlFor="cash-session-reference">Drawer</FieldLabel>
              <WorkspaceCombobox id="cash-session-reference" placeholder="Choose an open cash session" name="session" required defaultValue={openDrawers[0]?.reference}
                options={openDrawers.map(drawer => ({ value: drawer.reference, label: drawer.name }))} /></Field>}
          {panel === "move" && <Field><FieldLabel htmlFor="cash-direction">Direction</FieldLabel>
            <WorkspaceSelect id="cash-direction" placeholder="Choose cash in or cash out" name="direction" required defaultValue="in"
              options={[{ value: "in", label: "Cash in" }, { value: "out", label: "Cash out" }]} /></Field>}
          <Field><FieldLabel htmlFor="cash-device-amount">
            {panel === "open" ? "Opening float" : panel === "close" ? "Counted cash" : "Amount"} in minor units
          </FieldLabel><Input id="cash-device-amount" placeholder="e.g. 1500" name="amount" type="number" min={panel === "move" ? 1 : 0} step={1} required /></Field>
          {panel !== "open" && <Field><FieldLabel htmlFor="cash-device-note">{panel === "move" ? "Reason" : "Closing note"}</FieldLabel>
            <Input id="cash-device-note" placeholder="e.g. Cash collected for deposit" name="note" required={panel === "move"} maxLength={500} /></Field>}
        </>}
      </form>
    </WorkspaceSheet>}
  </WorkspaceSheetRoot>
}
