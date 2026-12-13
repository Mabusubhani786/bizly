# M10 · Analytics

**PRD coverage** — F-18. [Product requirements](../../../PRD/Bizly_Product_Requirements_Specification_v3.md) · [Delivery sequence and pending API register](../IMPLEMENTATION_PLAN.md)

## Current implementation

The workspace analytics endpoint supports the configured periods. A vendor analytics page is available.

- [Backend entry point](../../../backend/src/controllers/workspace.controller.ts)
- [Frontend entry point](../../../frontend/src/components/pages/vendor-workspace-page.tsx)
- [Vendor workflow schema](../../../backend/drizzle/workflow-schema.ts) · daily_sale, order, payment_record, order_reversal, sync_receipt

## Target flow

Select one of five periods and a location → server returns authorized aggregates → show data time and pending device uploads.

## Implementation tasks

- [ ] Reconcile analytic totals with sales, cancellations, returns, and recorded payments. Use the vendor timezone for period boundaries.
- [ ] Limit staff results by assigned location and revenue visibility. Keep staff-level sales metrics Owner-only.
- [ ] Refresh eligible dashboards from committed trading invalidations and keep the last known date visible during disconnect.

## Acceptance checks

Test all five periods at week/month rollover, staff visibility, refund math, and the PRD analytics target of at most 3 s p95 on its reference dataset.
