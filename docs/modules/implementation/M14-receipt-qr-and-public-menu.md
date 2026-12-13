# M14 · Receipt QR and public menu

**PRD coverage** — F-23. [Product requirements](../../../PRD/Bizly_Product_Requirements_Specification_v3.md) · [Delivery sequence and pending API register](../IMPLEMENTATION_PLAN.md)

## Current implementation

Bill codes, an internal vendor receipt lookup helper, and a menu publication table are present.

- [Backend entry point](../../../backend/src/db/receipt-lookup.ts)
- [Frontend entry point](../../../frontend/src/components/pages/vendor-order-form.tsx)
- [Vendor workflow schema](../../../backend/drizzle/workflow-schema.ts) · order, receipt_order, menu, menu_publication

## Target flow

Confirm sale → encode bill code → permitted vendor user scans and views or downloads after sync. Owner publishes a menu → visitor opens a read-only link.

## Implementation tasks

- [ ] Add authenticated bill lookup and PDF endpoints backed by the existing lookup path. Render a QR containing only the bill code and show pending sync when applicable.
- [ ] Add owner publication and revocation endpoints. Use unguessable tokens and invalidate previous links on replacement or unpublish.
- [ ] Build a public read-only page whose response exposes item name, description, price, and image only.

## Acceptance checks

Verify wrong-tenant bill requests, receipt availability after sync, revoked links, and a public response with no private item or tenant fields.
