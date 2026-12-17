/** Device-local store. It never stores credentials. */
import { deviceLifecycleStatus, deviceReceiptStatus, uploadDeviceReceipt } from "./api"

export interface DeviceEvent {
  reference: string
  kind: "sale" | "payment" | "complete" | "cancel" | "return" | "stock_movement" |
    "stock_count" | "cash_open" | "cash_movement" | "cash_close" | "settlement"
  occurredAt: string
  payload: Record<string, unknown>
}

export interface WaitingEvent extends DeviceEvent {
  sequence: number
  version: number
  status: "waiting" | "received" | "needs_attention" | "applied"
  reason?: string
}

export type LocalProjection = {
  key: string
  // Use namespaced keys for sale, inventory and cash-session projections.
  value: unknown
}

type DeviceSnapshot = Awaited<ReturnType<typeof import("./api").getDeviceSnapshot>>
type LocalStockChange = { delta: number } | { counted: number }
type LocalStockLine = { productId: string } & LocalStockChange
type PreparedEvent = (sequence: number, snapshot: DeviceSnapshot) => {
  event: Omit<DeviceEvent, "reference">
  projections: LocalProjection[]
  stock?: LocalStockLine[]
}

function result<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function completion(transaction: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error ?? new Error("Device database transaction aborted"))
  })
}

function exactContent(event: DeviceEvent) {
  return JSON.stringify([event.kind, event.occurredAt, event.payload])
}

export async function openDeviceDatabase(vendorUuid: string, deviceUuid: string) {
  const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
  if (!uuid.test(vendorUuid) || !uuid.test(deviceUuid)) throw new Error("Invalid vendor or device UUID")
  const databaseName = `bizly:${vendorUuid.toLowerCase()}:${deviceUuid.toLowerCase()}`
  const request = indexedDB.open(databaseName, 1)
  request.onupgradeneeded = () => {
    const db = request.result
    db.createObjectStore("events", { keyPath: "reference" })
    const outbox = db.createObjectStore("outbox", { keyPath: "reference" })
    outbox.createIndex("sequence", "sequence", { unique: true })
    db.createObjectStore("projections", { keyPath: "key" })
    db.createObjectStore("meta")
  }
  const db = await result(request)
  db.onversionchange = () => db.close()

  async function save(reference: string, prepare: (sequence: number, meta: IDBObjectStore) => Promise<{
    event: DeviceEvent; projections: readonly LocalProjection[]; stock?: LocalStockLine[]
  }>, expected?: DeviceEvent) {
    if (!reference || reference.length > 128 || reference.startsWith("conflict:")) throw new Error("Invalid device event reference")
    const transaction = db.transaction(["events", "outbox", "projections", "meta"], "readwrite", { durability: "strict" })
    const complete = completion(transaction)
    const events = transaction.objectStore("events")
    const meta = transaction.objectStore("meta")
    try {
      const status = await result<string | undefined>(meta.get("platform-status"))
      if (status && status !== "active") throw new Error("This workspace is read-only or unavailable.")
      const existing = await result<WaitingEvent | undefined>(events.get(reference))
      if (existing) {
        if (expected && exactContent(expected) !== exactContent(existing)) throw new Error("Device reference already has different content")
        await complete
        return existing
      }
      const sequence = ((await result<number | undefined>(meta.get("sequence"))) ?? 0) + 1
      const { event, projections, stock } = await prepare(sequence, meta)
      const queued: WaitingEvent = { ...event, sequence, version: 1, status: "waiting" }
      const local = transaction.objectStore("projections")
      for (const adjustment of stock ?? []) {
        const key = "stock:" + adjustment.productId
        const prior = await result<LocalProjection | undefined>(local.get(key))
        const snapshot = await result<DeviceSnapshot>(meta.get("workspace-snapshot"))
        const baseline = (snapshot.payload.stock as { product_id: string; quantity: number }[] | undefined)
          ?.find(row => row.product_id === adjustment.productId)?.quantity ?? 0
        const outstanding = Array.isArray(prior?.value)
          ? (prior.value as ({ sequence: number } & LocalStockChange)[]).filter(move =>
            move.sequence > (snapshot.stock_watermark ?? 0) || snapshot.held_stock_sequences?.includes(move.sequence))
          : []
        const change: LocalStockChange = "counted" in adjustment ? { counted: adjustment.counted } : { delta: adjustment.delta }
        const quantity = [...outstanding, change].reduce<number>((balance, move) => "counted" in move ? move.counted : balance + move.delta, baseline)
        if ((!Number.isInteger(quantity) || quantity > 2147483647 || quantity < -2147483647) ||
            (quantity < 0 && (snapshot.payload.settings as { negative_stock_policy?: string }).negative_stock_policy !== "allow")) {
          throw new Error("This stock change exceeds the available quantity or supported range.")
        }
        local.put({ key, value: [...outstanding, { sequence, ...change }] })
      }
      events.add(queued)
      transaction.objectStore("outbox").add(queued)
      for (const projection of projections) local.put(projection)
      meta.put(sequence, "sequence")
      await complete
      return queued
    } catch (error) {
      try { transaction.abort() } catch { /* The browser may have already aborted. */ }
      await complete.catch(() => {})
      throw error
    }
  }

  return {
    close: () => db.close(),

    async allowsLocalWork() {
      const status = await result<string | undefined>(db.transaction("meta").objectStore("meta").get("platform-status"))
      return status === undefined || status === "active"
    },

    async checkLifecycle(grant: string) {
      const lifecycle = await deviceLifecycleStatus(grant)
      if (lifecycle.vendor_uuid !== vendorUuid.toLowerCase() || lifecycle.device_uuid !== deviceUuid.toLowerCase()) {
        throw new Error("Device grant belongs to a different workspace")
      }
      if (lifecycle.status === "purged") {
        db.close()
        await result(indexedDB.deleteDatabase(databaseName))
      } else {
        const transaction = db.transaction("meta", "readwrite", { durability: "strict" })
        const complete = completion(transaction)
        transaction.objectStore("meta").put(lifecycle.status, "platform-status")
        await complete
      }
      return lifecycle.status
    },

    save(event: DeviceEvent, projections: readonly LocalProjection[]) {
      return save(event.reference, async () => ({ event, projections }), event)
    },

    savePrepared(reference: string, prepare: PreparedEvent, expectedProjection?: { key: string; revision: number }) {
      return save(reference, async (sequence, meta) => {
        const snapshot = await result<DeviceSnapshot | undefined>(meta.get("workspace-snapshot"))
        if (!snapshot || !(Date.parse(snapshot.offline_until) > Date.now()) || !snapshot.payload.settings) {
          throw new Error("Refresh the approved device snapshot before recording a sale.")
        }
        if (expectedProjection) {
          const projections = meta.transaction.objectStore("projections")
          const previous = await result<LocalProjection | undefined>(projections.get(expectedProjection.key))
          const version = (previous?.value as { revision?: number } | undefined)?.revision ?? 0
          if (!previous || version !== expectedProjection.revision) throw new Error("The saved sale changed. Reopen it and try again.")
        }
        const prepared = prepare(sequence, snapshot)
        return { ...prepared, event: { ...prepared.event, reference } }
      })
    },

    snapshot() {
      return result<DeviceSnapshot | undefined>(db.transaction("meta").objectStore("meta").get("workspace-snapshot"))
    },

    async waiting(limit = 100) {
      if (!Number.isInteger(limit) || limit < 1) throw new Error("Invalid waiting records limit")
      const transaction = db.transaction("outbox")
      return await result<WaitingEvent[]>(transaction.objectStore("outbox").index("sequence").getAll(undefined, limit))
    },

    async lastUpload() {
      return result<string | undefined>(db.transaction("meta").objectStore("meta").get("last-upload"))
    },

    async projections<T>(prefix: string) {
      const transaction = db.transaction("projections")
      const values = await result<LocalProjection[]>(transaction.objectStore("projections")
        .getAll(IDBKeyRange.bound(prefix, prefix + "\uffff")))
      return values.map(value => value.value as T)
    },

    async storeSnapshot(snapshot: DeviceSnapshot) {
      const transaction = db.transaction("meta", "readwrite", { durability: "strict" })
      const complete = completion(transaction)
      const meta = transaction.objectStore("meta")
      const current = await result<{ version: number } | undefined>(meta.get("workspace-snapshot"))
      if (!current || current.version <= snapshot.version) meta.put(snapshot, "workspace-snapshot")
      await complete
    },

    async acknowledge(reference: string, status: "received" | "needs_attention" | "applied", reason?: string) {
      const transaction = db.transaction(["events", "outbox", "meta"], "readwrite", { durability: "strict" })
      const complete = completion(transaction)
      const events = transaction.objectStore("events")
      try {
        const previous = await result<WaitingEvent | undefined>(events.get(reference))
        if (!previous || previous.status === "applied") {
          await complete
          return
        }
        if (previous.status === "needs_attention" && status === "received") {
          await complete
          return
        }
        const current: WaitingEvent = { ...previous, status, ...(reason ? { reason } : {}) }
        events.put(current)
        if (status === "applied") transaction.objectStore("outbox").delete(reference)
        else transaction.objectStore("outbox").put(current)
        transaction.objectStore("meta").put(new Date().toISOString(), "last-upload")
        await complete
      } catch (error) {
        try { transaction.abort() } catch { /* The browser may have already aborted. */ }
        await complete.catch(() => {})
        throw error
      }
    },
  }
}

export async function flushDeviceQueue(db: Awaited<ReturnType<typeof openDeviceDatabase>>, grant: string) {
  const status = await db.checkLifecycle(grant)
  if (status === "purged" || status === "pending") return status
  // Check held records after new uploads so an unavailable review lookup cannot delay later receipts.
  for (const record of await db.waiting(2000)) {
    if (record.status === "needs_attention") continue
    const acknowledgement = await uploadDeviceReceipt(grant, record)
    await db.acknowledge(record.reference, acknowledgement.status)
  }
  if (status !== "active" && status !== "read_only") return status
  for (const record of await db.waiting(2000)) {
    if (record.status !== "needs_attention") continue
    const outcome = await deviceReceiptStatus(grant, record.reference)
    if (outcome.status === "applied") await db.acknowledge(record.reference, outcome.status)
  }
  return status
}
