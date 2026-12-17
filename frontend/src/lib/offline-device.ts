import { openDeviceDatabase } from "./device-db"
import type { User } from "./types"

export type DeviceOperator = Pick<User, "uuid" | "role_code" | "permissions" | "discount_limit_bps" | "discount_max_minor">
type Access = { vendor: string; device: string; lifecycleGrant?: string; until: string; operator: DeviceOperator }
type Envelope = { salt: string; iv: string; ciphertext: string; failures: number; lockedUntil: number }

const key = "bizly:offline-access"
const encoder = new TextEncoder()
const decoder = new TextDecoder()
const encode = (data: Uint8Array) => btoa(String.fromCharCode(...data))
const decode = (data: string) => Uint8Array.from(atob(data), character => character.charCodeAt(0))

async function secret(pin: string, salt: Uint8Array<ArrayBuffer>) {
  const material = await crypto.subtle.importKey("raw", encoder.encode(pin), "PBKDF2", false, ["deriveKey"])
  return crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: 600_000, hash: "SHA-256" },
    material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"])
}

function readEnvelope(): Envelope | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "null") as Envelope | null
    if (value && typeof value.ciphertext === "string" && typeof value.salt === "string" && typeof value.iv === "string") return value
  } catch { /* An unreadable setup must be prepared again from the workspace. */ }
}

export function hasOfflineDevice() {
  return !!readEnvelope()
}

export function forgetOfflineDevice() {
  localStorage.removeItem(key)
}

export async function enableOfflineDevice(access: Access, pin: string) {
  if (!/^\d{8}$/.test(pin)) throw new Error("Choose an eight-digit offline PIN.")
  if (!navigator.serviceWorker) throw new Error("This browser cannot save the offline workspace.")
  if (import.meta.env.PROD) {
    await navigator.serviceWorker.register("/offline-worker.js", { scope: "/" })
    await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((_, reject) => window.setTimeout(() => reject(new Error("The offline workspace could not be cached. Try again online.")), 30_000)),
    ])
  }
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await secret(pin, salt), encoder.encode(JSON.stringify(access)))
  const record: Envelope = { salt: encode(salt), iv: encode(iv), ciphertext: encode(new Uint8Array(ciphertext)), failures: 0, lockedUntil: 0 }
  localStorage.setItem(key, JSON.stringify(record))
}

export async function unlockOfflineDevice(pin: string) {
  const record = readEnvelope()
  if (!record) throw new Error("Prepare offline sales from the Cash workspace while signed in.")
  if (record.lockedUntil > Date.now()) throw new Error("Too many incorrect PINs. Try again after 15 minutes.")
  let access: Access
  try {
    const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv: decode(record.iv) },
      await secret(pin, decode(record.salt)), decode(record.ciphertext))
    access = JSON.parse(decoder.decode(plaintext)) as Access
  } catch {
    const failures = (record.lockedUntil ? 0 : record.failures) + 1
    localStorage.setItem(key, JSON.stringify({ ...record, failures, lockedUntil: failures >= 5 ? Date.now() + 900_000 : 0 }))
    throw new Error("The offline PIN was incorrect.")
  }
  const db = await openDeviceDatabase(access.vendor, access.device)
  try {
    if (navigator.onLine && access.lifecycleGrant) {
      const status = await db.checkLifecycle(access.lifecycleGrant).catch(error => {
        if (error instanceof TypeError) return undefined
        throw error
      })
      if (status === "purged") forgetOfflineDevice()
      if (status && status !== "active") throw new Error("This device can no longer start offline work.")
    }
    const snapshot = await db.snapshot()
    const expiresAt = Math.min(Date.parse(access.until), Date.parse(snapshot?.offline_until ?? ""))
    if (!snapshot?.payload.settings || !Array.isArray(snapshot.payload.products) || !Array.isArray(snapshot.payload.rules) ||
        !(expiresAt > Date.now()) ||
        !await db.allowsLocalWork()) throw new Error("Connect and prepare this device again before starting new work.")
    localStorage.setItem(key, JSON.stringify({ ...record, failures: 0, lockedUntil: 0 }))
    return { ...access, db, expiresAt }
  } catch (error) {
    db.close()
    throw error
  }
}
