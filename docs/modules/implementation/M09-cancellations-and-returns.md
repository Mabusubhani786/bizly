# M9 · Cancellations and returns

**PRD coverage** — F-16–F-17. [Product requirements](../../../PRD/Bizly_Product_Requirements_Specification_v3.md) · [Delivery sequence and pending API register](../IMPLEMENTATION_PLAN.md)

## Current implementation

Order cancel and return routes exist. The workflow schema stores reversals.

- [Backend entry point](../../../backend/src/controllers/order.controller.ts)
- [Frontend entry point](../../../frontend/src/components/pages/vendor-workspace-page.tsx)
- [Vendor workflow schema](../../../backend/drizzle/workflow-schema.ts) · order, order_reversal, payment_record, stock_movement

## Target flow

Select eligible sale → choose reason and quantity → record restock or waste → settle manual refund if due → update reports and audit.

## Implementation tasks

- [ ] Validate lifecycle, return window, remaining quantity, amounts paid and previously refunded, and the actor's current authorization.
- [ ] Complete the review Drawer and add manual settlement tied to the recorded reversal. Keep provider payment processing outside the manual-recording flow.
- [ ] Route restock movements through inventory and record refund/audit effects once, including after offline retry.

## Acceptance checks

Cover unpaid cancellation, repeated partial returns, closed return windows, restock versus waste, and concurrent settlement attempts.
