# M7 · Orders and payments

**PRD coverage** — F-12–F-14. [Product requirements](../../../PRD/Bizly_Product_Requirements_Specification_v3.md) · [Delivery sequence and pending API register](../IMPLEMENTATION_PLAN.md)

## Current implementation

Order CRUD, confirmation, payment recording, and completion are registered. Cash, UPI, and Card are recorded as received payments.

- [Backend entry point](../../../backend/src/controllers/order.controller.ts)
- [Frontend entry point](../../../frontend/src/components/pages/vendor-order-form.tsx)
- [Core vendor schema](../../../backend/drizzle/schema.ts) · order, payment_record, stock_ledger, counter, receipt_order

## Target flow

Draft → confirm and assign number → commit stock and price snapshots → record payment → complete → display bill.

## Implementation tasks

- [ ] Finish the checkout Drawer through confirmation, payment, completion, and the bill view. Apply M6 totals and M8 stock rules.
- [ ] Preserve draft-state guards and validate transitions. Make retries for confirmation, payment, and completion safe under concurrent requests.
- [ ] Commit stock and sale together. Deliver a live invalidation after successful commit and reuse M14 for receipt retrieval.

## Acceptance checks

Replay confirmation and payment, simulate connection loss after commit, and verify one sale number, one recorded payment, and one set of stock movements.
