/** Device-local store. It never stores credentials. */
import { deviceLifecycleStatus, uploadDeviceReceipt } from "./api"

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

  return {
    close: () => db.close(),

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

    async save(event: DeviceEvent, projections: readonly LocalProjection[]) {
      if (!event.reference || event.reference.length > 128 || event.reference.startsWith("conflict:")) {
        throw new Error("Invalid device event reference")
      }
      const transaction = db.transaction(["events", "outbox", "projections", "meta"], "readwrite", { durability: "strict" })
      const complete = completion(transaction)
      const events = transaction.objectStore("events")
      const meta = transaction.objectStore("meta")
      try {
        const status = await result<string | undefined>(meta.get("platform-status"))
        if (status && status !== "active") throw new Error("This workspace is read-only or unavailable.")
        const existing = await result<WaitingEvent | undefined>(events.get(event.reference))
        if (existing) {
          if (exactContent(event) !== exactContent(existing)) throw new Error("Device reference already has different content")
          await complete
          return existing
        }
        const sequence = ((await result<number | undefined>(meta.get("sequence"))) ?? 0) + 1
        const queued: WaitingEvent = { ...event, sequence, version: 1, status: "waiting" }
        events.add(queued)
        transaction.objectStore("outbox").add(queued)
        const local = transaction.objectStore("projections")
        for (const projection of projections) local.put(projection)
        meta.put(sequence, "sequence")
        await complete
        return queued
      } catch (error) {
        try { transaction.abort() } catch { /* The browser may have already aborted. */ }
        await complete.catch(() => {})
        throw error
      }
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

    async storeSnapshot(snapshot: { uuid: string; version: number; payload: Record<string, unknown> }) {
      const transaction = db.transaction("meta", "readwrite", { durability: "strict" })
      const complete = completion(transaction)
      const meta = transaction.objectStore("meta")
      const current = await result<{ version: number } | undefined>(meta.get("workspace-snapshot"))
      if (!current || current.version < snapshot.version) meta.put(snapshot, "workspace-snapshot")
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
  if (status !== "active") return status
  // A held record remains visible locally. It must not prevent later receipts uploading.
  for (const record of await db.waiting(2000)) {
    if (record.status === "needs_attention") continue
    const acknowledgement = await uploadDeviceReceipt(grant, record)
    await db.acknowledge(record.reference, acknowledgement.status)
  }
  return status
}
