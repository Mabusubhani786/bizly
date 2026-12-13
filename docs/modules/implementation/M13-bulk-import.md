# M13 · Bulk import

**PRD coverage** — F-22. [Product requirements](../../../PRD/Bizly_Product_Requirements_Specification_v3.md) · [Delivery sequence and pending API register](../IMPLEMENTATION_PLAN.md)

## Current implementation

Import batch and row models exist. Import history has read endpoints and a workspace page.

- [Backend entry point](../../../backend/src/controllers/workspace.controller.ts)
- [Frontend entry point](../../../frontend/src/components/pages/vendor-workspace-page.tsx)
- [Vendor workflow schema](../../../backend/drizzle/workflow-schema.ts) · import_batch, import_row, category, product, menu, stock_movement

## Target flow

Owner selects file → preflight validates structure → rows upsert by natural key → results render → corrected rows can be retried.

## Implementation tasks

- [ ] Add CSV/XLSX import submission, row-result access, and retry. Reject unreadable or unsupported files, over-limit files, and missing required headers before writes.
- [ ] Upsert by the PRD natural keys. Keep absent records and exact money. Send imported inventory through the adjustment ledger.
- [ ] Track row results and commit identities so reuploads avoid duplicating stock effects.

## Acceptance checks

Test invalid whole-file input, mixed valid/invalid rows, corrected-file reupload, exact money amounts, and tenant isolation.
