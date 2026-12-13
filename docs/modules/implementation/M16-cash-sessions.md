# M16 · Cash sessions

**PRD coverage** — F-27. [Product requirements](../../../PRD/Bizly_Product_Requirements_Specification_v3.md) · [Delivery sequence and pending API register](../IMPLEMENTATION_PLAN.md)

## Current implementation

Cash session and movement tables, sync helpers and history reads are present.

- [Backend entry point](../../../backend/src/db/sync-cash.ts)
- [Frontend entry point](../../../frontend/src/components/pages/vendor-workspace-page.tsx)
- [Vendor workflow schema](../../../backend/drizzle/workflow-schema.ts) · cash_session, cash_movement, payment_record, reconciliation_exception

## Target flow

Authorized user records opening float → counts cash in/out and sales → enters a blind closing count → Owner reviews the difference after sync.

## Implementation tasks

- [ ] Add cash session open, movement, and close operations plus Drawers for float, movement reason, closing count, and difference notes.
- [ ] Reuse M15 receipt identity for offline cash writes. Reconcile counts with authoritative payment and movement records at the assigned location.
- [ ] Check staff permissions for close and restrict expected amounts and revenue to authorized users.

## Acceptance checks

Close a session offline, replay uploads twice, check one closing event and the correct difference, and verify staff never receive the expected count where blind close applies.
