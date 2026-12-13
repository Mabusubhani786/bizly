# M15 · Offline and reconciliation

**PRD coverage** — F-24–F-26. [Product requirements](../../../PRD/Bizly_Product_Requirements_Specification_v3.md) · [Delivery sequence and pending API register](../IMPLEMENTATION_PLAN.md)

## Current implementation

Device/snapshot helpers, device-grant routes, a receipt intake pipeline, IndexedDB primitives, and the receipt Realtime outbox are present.

- [Backend entry point](../../../backend/src/db/sync-receipts.ts)
- [Frontend entry point](../../../frontend/src/lib/device-db.ts)
- [Vendor workflow schema](../../../backend/drizzle/workflow-schema.ts) · device, device_user, workspace_snapshot, sync_receipt, reconciliation_exception, realtime_outbox

## Target flow

Owner approves a device → permitted user receives scoped snapshot → local transaction and queue commit together → upload is acknowledged or held → Owner reviews exceptions.

## Implementation tasks

- [ ] Expose device registration, approval and status, snapshot download and acknowledgement, and receipt status. Reuse existing held retry and add review resolution.
- [ ] Wire approved offline unlock and local capture into workspace trading. Retain upload entries until authoritative acknowledgement and display sync state and counts.
- [ ] Publish committed receipt or conflict invalidation through the shared Supabase outbox worker. Reconnect by refetching current REST state, preserving unacknowledged local records.

## Acceptance checks

Run `npm run test:db:workflows` from `backend/` and verify restart before acknowledgement, same-reference replay, different-content conflicts, multi-device stock, and blocked access after account or device suspension.
