# M1 · Platform administration

**PRD coverage** — F-01–F-04. [Product requirements](../../../PRD/Bizly_Product_Requirements_Specification_v3.md) · [Delivery sequence and pending API register](../IMPLEMENTATION_PLAN.md)

## Current implementation

Overview, Vendors, and Plans are wired. The platform worker already provisions vendor databases, queues owner activation, and runs lifecycle jobs.

- [Backend entry point](../../../backend/src/controllers/platform.controller.ts)
- [Frontend entry point](../../../frontend/src/routes/__platformLayout/platform/vendors.tsx)
- [Parent schema](../../../backend/drizzle/parent/schema.ts) · vendor, vendor_site, vendor_owner, owner_activation, plan, subscription_payment, platform_job, vendor_lifecycle_event

## Target flow

Super Admin signs in → creates vendor → provisioning worker prepares database and sites → worker emails owner → owner activates → platform tracks status, plan, and lifecycle.

## Implementation tasks

- [ ] Extend the existing vendor create Drawer and `POST /platform/vendors` with selected initial sites. Validate the default site and plan limit, derive currency from country on the backend, and add `GET /platform/sites` for the allowed choices.
- [ ] Carry site UUIDs through retry and seed each selected location once. Make the parent vendor status and the worker's failure/retry state visible to Super Admin.
- [ ] Verify suspension, restore, subscription grace, and scheduled purge with the existing worker. Publish platform status invalidations after commit.

## Acceptance checks

Run `npm run test:platform` from `backend/` against a disposable PostgreSQL cluster. Retry the same creation, check one owner and the selected sites, and verify expired/resend activation, suspension, and restore. Ensure platform views show operational metadata only.
