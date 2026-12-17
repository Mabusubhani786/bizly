# M2 · Authentication and access

**PRD coverage** — F-05. [Product requirements](../../../PRD/Bizly_Product_Requirements_Specification_v3.md) · [Delivery sequence and pending API register](../IMPLEMENTATION_PLAN.md)

## Current implementation

Platform and vendor sign-in are separate. Vendor login supports code verification, username or email, refresh and revoke. Protected routes resolve a live tenant account.

### Platform passkey enrollment and recovery

Parent migration 0015 adds platform passkeys. Set `PLATFORM_WEBAUTHN_ORIGIN` to the exact HTTPS origin of the platform web app. An enabled origin requires a password and a verified passkey before the API issues a platform session. Unverified access and refresh tokens stop working when the origin is enabled.

For initial enrollment or recovery, an operator verifies the administrator through the organization's existing identity procedure. The operator generates a fresh random setup code of 32–72 ASCII characters, configures its bcrypt hash and the administrator's email in `PLATFORM_PASSKEY_BOOTSTRAP_HASH` and `PLATFORM_PASSKEY_BOOTSTRAP_EMAIL`, and delivers the code through a private channel. The administrator enters it under **Set up or recover a passkey** with their password. The API consumes a successful setup code, revokes existing sessions, and records enrollment or recovery in platform audit history. Remove the setup email and hash after enrollment. A later recovery requires a new code.

SimpleWebAuthn verifies the origin, relying party, short-lived challenge, and user verification. Test enrollment and recovery with a trusted administrator before enabling the production origin. [SimpleWebAuthn server documentation](https://simplewebauthn.dev/docs/packages/server)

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
