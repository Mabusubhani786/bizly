# M8 · Inventory

**PRD coverage** — F-15. [Product requirements](../../../PRD/Bizly_Product_Requirements_Specification_v3.md) · [Delivery sequence and pending API register](../IMPLEMENTATION_PLAN.md)

## Current implementation

Stock ledger reads, workflow balance/movement tables, and sync stock helpers are present.

- [Backend entry point](../../../backend/src/db/sync-stock.ts)
- [Frontend entry point](../../../frontend/src/components/pages/vendor-workspace-page.tsx)
- [Vendor workflow schema](../../../backend/drizzle/workflow-schema.ts) · stock_balance, stock_movement, reconciliation_exception, stock_ledger

## Target flow

Set opening quantities → sell or adjust at a location → write movements and update balances → show alerts or exceptions.

## Implementation tasks

- [ ] Add `GET /stock_balances` and `POST /stock_adjustments`. Require location scope, adjustment permission, reason, and a retry reference.
- [ ] Reconcile historical stock and location balances before switching all online and offline writes to the same authoritative movement rules.
- [ ] Raise low-stock notifications on threshold crossings and review negative stock as a reconciliation exception where the vendor policy requires it.

## Acceptance checks

Apply movements from two devices in different arrival orders and verify identical balances, one ledger record per source movement, and correct threshold notifications.
