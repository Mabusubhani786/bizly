/** Device-local store for a future checkout/sync client. It never stores credentials. */
export interface DeviceEvent {
  reference: string
  kind: "sale" | "payment" | "complete" | "cancel" | "return" | "stock_movement" |
    "stock_count" | "cash_open" | "cash_movement" | "cash_close" | "settlement"
  occurredAt: string
  payload: Record<string, unknown>
}

interface WaitingEvent extends DeviceEvent {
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
  const request = indexedDB.open(`bizly:${vendorUuid.toLowerCase()}:${deviceUuid.toLowerCase()}`, 1)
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

    async save(event: DeviceEvent, projections: readonly LocalProjection[]) {
      if (!event.reference || event.reference.length > 128 || event.reference.startsWith("conflict:")) {
        throw new Error("Invalid device event reference")
      }
      const transaction = db.transaction(["events", "outbox", "projections", "meta"], "readwrite", { durability: "strict" })
      const complete = completion(transaction)
      const events = transaction.objectStore("events")
      const meta = transaction.objectStore("meta")
      try {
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

    async acknowledge(reference: string, status: "received" | "needs_attention" | "applied", reason?: string) {
      const transaction = db.transaction(["events", "outbox"], "readwrite", { durability: "strict" })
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
        await complete
      } catch (error) {
        try { transaction.abort() } catch { /* The browser may have already aborted. */ }
        await complete.catch(() => {})
        throw error
      }
    },
  }
}
