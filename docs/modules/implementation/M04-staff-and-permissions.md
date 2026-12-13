# M4 · Staff and permissions

**PRD coverage** — F-07. [Product requirements](../../../PRD/Bizly_Product_Requirements_Specification_v3.md) · [Delivery sequence and pending API register](../IMPLEMENTATION_PLAN.md)

## Current implementation

User endpoints and workspace screens support roles, status, permissions, and assigned locations.

- [Backend entry point](../../../backend/src/controllers/user.controller.ts)
- [Frontend entry point](../../../frontend/src/config/vendor-pages.json)
- [Core vendor schema](../../../backend/drizzle/schema.ts) · user, user_auth_token, location, device_user

## Target flow

Owner assigns role, grants and locations → staff receives invitation → staff sets password → menus reflect current access → Owner can revoke or deactivate.

## Implementation tasks

- [ ] Add staff invitation and activation endpoints backed by single-use tokens. Enforce staff limits and normalized username uniqueness at write time.
- [ ] Validate live location assignments, discount limits, and revenue visibility. Persist user and grant changes with audit events.
- [ ] Recheck access on the next request and renew Realtime tokens only for current memberships.

## Acceptance checks

Test duplicate invites, concurrent final staff slots, invalid locations, deactivated sessions, and direct requests for Owner-only pages and operations.
