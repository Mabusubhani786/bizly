# M12 · Audit and retention

**PRD coverage** — F-03, F-20. [Product requirements](../../../PRD/Bizly_Product_Requirements_Specification_v3.md) · [Delivery sequence and pending API register](../IMPLEMENTATION_PLAN.md)

## Current implementation

Tenant audit history, platform lifecycle events, and purge receipts are recorded through existing services.

- [Backend entry point](../../../backend/src/db/vendor-lifecycle.ts)
- [Frontend entry point](../../../frontend/src/components/pages/vendor-workspace-page.tsx)
- [Parent schema](../../../backend/drizzle/parent/schema.ts) · [Core vendor schema](../../../backend/drizzle/schema.ts) · [Vendor workflow schema](../../../backend/drizzle/workflow-schema.ts) · audit_event, platform_audit_event, vendor_lifecycle_event, vendor_deletion_request, purge_receipt

## Target flow

Action commits with actor and scope → authorized audit view shows the event → deletion warning and retention window → restore or verified purge.

## Implementation tasks

- [ ] Verify append-only audit coverage for access changes, payments, reversals, device approvals, and vendor actions. Redact secrets and restrict tenant/parent views.
- [ ] Verify the deletion request, suspension of access, warning, restore, and purge against a disposable tenant. Record a minimal purge receipt.
- [ ] Exercise cleanup of private media and recovery of interrupted jobs.

## Acceptance checks

Check that platform operators cannot read vendor trading audit data and that retries do not duplicate destructive jobs. Rehearse restore and purge on synthetic data.
