# M3 · Vendor setup and settings

**PRD coverage** — F-06, F-28. [Product requirements](../../../PRD/Bizly_Product_Requirements_Specification_v3.md) · [Delivery sequence and pending API register](../IMPLEMENTATION_PLAN.md)

## Current implementation

Settings and profile Drawers support business fields, images, and deletion requests. Provisioning seeds a Main location.

- [Backend entry point](../../../backend/src/controllers/vendor-media.controller.ts)
- [Frontend entry point](../../../frontend/src/routes/__mainLayout/settings/index.tsx)
- [Parent schema](../../../backend/drizzle/parent/schema.ts) · [Core vendor schema](../../../backend/drizzle/schema.ts) · [Vendor workflow schema](../../../backend/drizzle/workflow-schema.ts) · business, location, vendor_site, vendor_template, images

## Target flow

Owner activates → reviews profile and default site → applies an optional template → verifies currency, settings and active location → completes setup.

## Implementation tasks

- [ ] Add location creation and update with a single active default location and stable UUIDs. Enforce plan limits and retain locations used by historical records.
- [ ] Expose vendor templates and a setup completion action. Validate readiness before first sale and show which prerequisite remains in the setup Drawer.
- [ ] Use the current image URL/upload paths and private Storage. Keep asset lookup tenant-scoped for both upload and signed URLs.

## Acceptance checks

Open the setup screen as Owner and Staff. Check role denial, preserve an existing location UUID, and prove a missing active location prevents setup completion.
