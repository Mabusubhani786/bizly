# M11 · Notifications

**PRD coverage** — F-19. [Product requirements](../../../PRD/Bizly_Product_Requirements_Specification_v3.md) · [Delivery sequence and pending API register](../IMPLEMENTATION_PLAN.md)

## Current implementation

Inbox reads and mark-read actions are registered. Platform email jobs and workflow notification outbox exist.

When an Owner creates a product or menu through its create form or API, the catalog record and a private inbox notification commit together. The notification records the action type, catalog record UUID and Owner UUID. Edits, rejected requests and bulk import rows do not produce these individual notices.

Connected order cancellations by staff queue a private Owner notice. Cancelling or returning a paid order queues a refund-due notice when money must be refunded manually. The worker sends one inbox reminder per unsettled order and Owner on each subsequent vendor-local day. Settlement stops future reminders. Both connected orders and device reversals are covered.

The platform worker schedules an Owner email and inbox notice seven days and one day before subscription expiry. It schedules the purge warning email five days before the retention deadline. [Platform scheduler](../../../backend/src/db/platform-worker.ts) · [Trading notification delivery](../../../backend/src/db/workflow-delivery.ts)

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

Verify one notification per threshold crossing, recipient isolation, read-all behavior in two tabs, and email retry with a local SMTP capture service. The platform integration test covers the connected sale, staff cancellation, reminder deduplication, settlement, and expiry and purge timing. Hosted worker and delivery verification remain pending.
