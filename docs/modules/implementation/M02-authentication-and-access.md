# M2 · Authentication and access

**PRD coverage** — F-05. [Product requirements](../../../PRD/Bizly_Product_Requirements_Specification_v3.md) · [Delivery sequence and pending API register](../IMPLEMENTATION_PLAN.md)

## Current implementation

Platform and vendor sign-in are separate. Vendor login supports code verification, username or email, refresh and revoke. Protected routes resolve a live tenant account.

- [Backend entry point](../../../backend/src/router/organization-routing.ts)
- [Frontend entry point](../../../frontend/src/lib/session.ts)
- [Parent schema](../../../backend/drizzle/parent/schema.ts) · [Core vendor schema](../../../backend/drizzle/schema.ts) · [Vendor workflow schema](../../../backend/drizzle/workflow-schema.ts) · parent user and platform_session, vendor user and user_auth_token

## Target flow

Platform sign-in → platform session. Vendor verifies customer code → signs in → Fastify resolves tenant and active user → role and location checks → refresh or revoke.

## Implementation tasks

- [ ] Add platform session refresh. Keep platform sign-in public and independent of customer code. Keep customer code bound to vendor login and renewal.
- [ ] Add password reset request and confirmation with uniform acknowledgement and a single-use 60-minute token. Enforce the PRD five-failure, 15-minute lockout and first-use password rules.
- [ ] Check frontend route access and menus against backend permissions. Reevaluate role, status, and location before protected reads, writes, and Realtime token renewal.

## Acceptance checks

Run `npm run verify:auth` from `backend/`. Add platform/vendor token separation, account lockout, reset expiry and reuse, username and email, revocation, and location denial cases.
