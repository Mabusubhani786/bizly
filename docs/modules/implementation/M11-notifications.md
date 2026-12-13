# M11 · Notifications

**PRD coverage** — F-19. [Product requirements](../../../PRD/Bizly_Product_Requirements_Specification_v3.md) · [Delivery sequence and pending API register](../IMPLEMENTATION_PLAN.md)

## Current implementation

Inbox reads and mark-read actions are registered. Platform email jobs and workflow notification outbox exist.

- [Backend entry point](../../../backend/src/controllers/notification.controller.ts)
- [Frontend entry point](../../../frontend/src/components/pages/vendor-workspace-page.tsx)
- [Vendor workflow schema](../../../backend/drizzle/workflow-schema.ts) · notification, notification_outbox, platform_job

## Target flow

Triggered action commits → selects recipients → inbox or email delivery runs → user opens and marks the event read.

## Implementation tasks

- [ ] Map PRD notification events to recipients and dedupe identity. Keep email retries separate from inbox read state.
- [ ] Publish user-scoped inbox invalidation after commit. Use existing REST reads and mark-read operations to maintain authoritative unread counts.
- [ ] Expose failed deliveries and retry outcomes in appropriate operator views.

## Acceptance checks

Verify one notification per threshold crossing, recipient isolation, read-all behavior in two tabs, and email retry with a local SMTP capture service.
