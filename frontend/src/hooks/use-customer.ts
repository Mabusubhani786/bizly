import { useEffect, useState } from "react"
import {
  ApiError,
  getCustomer,
  isValidCustomerCode,
  validateCustomerCode,
} from "@/lib/api"
import type { Customer } from "@/lib/types"

export type Gate =
  | { phase: "loading" }
  | { phase: "invalid"; message: string }
  | { phase: "ready"; customer: Customer }

const MALFORMED =
  "That customer code is not valid. It needs 8–20 characters with a lowercase, uppercase, number and one of ! @ % & _."
const MISSING = "No customer code in the URL."

/** Result tagged with the code it belongs to, so a URL change shows loading again. */
type Resolved = { code: string; gate: Gate }

/**
 * In-flight requests, keyed by code.
 *
 * `useEffect` here is not called once. React 19 StrictMode (main.tsx) mounts,
 * unmounts, and remounts every component in development, so the effect fires
 * twice and issued two identical requests — the cleanup only stops the first
 * *result* from being applied, it does not abort the request already on the wire.
 * Keying an in-flight promise collapses both callers onto one request.
 *
 * Deleted as soon as it settles, so this dedupes only genuinely concurrent
 * calls. A later navigation refetches and can pick up an edited customer
 * instead of serving a stale record for the life of the tab.
 */
const inFlight = new Map<string, Promise<Customer>>()

/**
 * Validate, then fetch — strictly one after the other.
 *
 * `validate` is the gate: it answers "is this a live tenant?" and it runs first
 * on mount, carrying `customer_code` in the POST body. `get` only fires once
 * validate has passed, because a dead code should not cost a second round trip
 * for a record that is never rendered. Sequential rather than `Promise.all`, so
 * an unknown code stops at the cheap existence check.
 *
 * The whole chain is the dedupe unit, not just `get`: StrictMode's double mount
 * must not fire validate twice either.
 */
const fetchCustomer = (code: string): Promise<Customer> => {
  const existing = inFlight.get(code)
  if (existing) return existing

  const pending = validateCustomerCode(code)
    .then(() => getCustomer(code))
    .finally(() => inFlight.delete(code))

  inFlight.set(code, pending)
  return pending
}

/**
 * Resolves the `customer_code` in the URL into the tenant it names.
 *
 * Two calls, one at a time: `POST /customers/validate` with the code as the
 * payload, then `GET /customers/:code` once the tenant is known to be live.
 * A malformed code is rejected locally by `isValidCustomerCode` below and never
 * costs a request.
 */
export function useCustomer(code: string | undefined): Gate {
  const [resolved, setResolved] = useState<Resolved | null>(null)
  const trimmed = code?.trim() ?? ""

  // Derived during render rather than stored, so there is no setState in the
  // effect body and no cascading render. The pattern is the same one the backend
  // enforces, so a malformed code never costs a round trip.
  const missing = !code
  const malformed = !missing && !isValidCustomerCode(trimmed)

  useEffect(() => {
    if (missing || malformed) return

    let cancelled = false

    fetchCustomer(trimmed)
      .then((customer) => {
        if (!cancelled) setResolved({ code: trimmed, gate: { phase: "ready", customer } })
      })
      .catch((error: unknown) => {
        if (cancelled) return
        setResolved({
          code: trimmed,
          gate: {
            phase: "invalid",
            message:
              error instanceof ApiError && error.status === 404
                ? "We could not find that customer code. Check it and try again."
                : "We could not reach the server. Check your connection and try again.",
          },
        })
      })

    return () => {
      cancelled = true
    }
  }, [trimmed, missing, malformed])

  if (missing) return { phase: "invalid", message: MISSING }
  if (malformed) return { phase: "invalid", message: MALFORMED }

  // A code change must not render the previous code's customer.
  if (!resolved || resolved.code !== trimmed) return { phase: "loading" }

  return resolved.gate
}
