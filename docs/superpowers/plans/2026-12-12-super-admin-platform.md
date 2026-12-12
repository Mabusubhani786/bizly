# Super Admin Platform Implementation Plan

> **For agentic workers:** Use the approved Super Admin design and verify each workflow before completing the release.

**Goal:** Ship a working Super Admin workspace with tenant provisioning, plan enforcement, lifecycle operations, durable email and purge jobs, and aggregate health.

**Architecture:** Fastify platform routes use the parent database and a platform-only guard. A separate worker owns privileged operations and SMTP. React platform routes consume the shared API client. Tenant runtime routes enforce lifecycle and billing independently of the platform UI.

**Tech Stack:** Fastify, Drizzle, Postgres.js, PostgreSQL, Nodemailer, React, TanStack Router, and the existing UI primitives.

**Spec:** [Super Admin platform design](../specs/2026-12-12-super-admin-platform-design.md)

## Global constraints

- 72-hour single-use activation, seven-day expiry grace, and a 30-day deletion retention window with a day-25 warning.
- Platform responses contain account metadata and aggregate operational signals.
- Use disposable PostgreSQL and a capture SMTP service for mutating checks.
- Preserve existing vendor sign-in, platform sign-in URL, and separate JWT audiences.

## Review focus

- Concurrent duplicate vendor or payment requests must produce one reservation or ledger entry.
- A failed provision or SMTP retry must preserve the parent reservation without using an invalid activation link.
- Plan downgrade and expired-plan writes must check the live vendor state.
- Restore and purge must serialize at the deadline and recover after a worker restart.
- Platform and vendor tokens must fail each other's authorization checks.

## Tasks

### Platform data and authorization

- [x] Extend `backend/drizzle/parent/schema.ts` and generate the parent migration. Add platform sessions, platform jobs, platform audit, plan price and period, and payment state and currency. Existing tenants retain their existing expiry and old payment rows remain readable.
- [x] In `backend/src/controllers/platform-auth.controller.ts`, issue and verify platform sessions, wire `POST /platform/auth/sign-out`, and reuse the platform guard for all new routes. Assert a vendor token fails the admin API and a signed-out platform token can no longer load its account.

### Vendor and billing APIs

- [x] Add platform endpoints in `backend/src/controllers/platform.controller.ts` and operations in `backend/src/db/platform-operations.ts`. Expose `GET /platform/overview`, `GET/POST /platform/vendors`, `GET /platform/vendors/:id`, `POST /platform/vendors/:id/{retry,invite,lifecycle,plan,payments}`, and `GET/POST /platform/plans`, `PATCH /platform/plans/:id`. Use stable response fields shared with the frontend.
- [x] Reuse parent reservation and privileged provisioning routines from `tenant-provisioning.ts`. Reserve an activation intent along with the Pending vendor. Assert duplicate Owner email leaves only the first reservation.
- [x] Enforce plan usage and expiry via the existing vendor routing boundary. Lock conflicting plan and staff/location changes with a shared per-vendor lock. Record validated payment references idempotently and preserve paid expiry when adding unpaid records.

### Worker, activation, and lifecycle

- [x] Add `backend/src/db/platform-worker.ts` as a separate Node entry point. Claim durable jobs, dispatch provisioning, issue protected activation links, send SMTP, and record outcomes. Verify transient failure retries and replay handling.
- [x] Wire the public `POST /auth/activate-owner` action and the owner activation page. Reuse existing activation and lifecycle services. Verify one-time token consumption, expired tokens, and status changes at 30 days.
- [x] Schedule notices and purge steps through the worker. Recheck identity, deadline, and status under a shared lock before dropping managed data. Keep a content-free receipt and durable retry state. Add reconnect hold and terminal cleanup paths for the existing device store.
- [x] Publish only aggregate health, job state, and usage counters. Mark missing or stale telemetry unavailable.

### Super Admin frontend

- [x] Protect platform routes and add Overview, Vendors, and Plans navigation in `frontend/src/routes/__platformLayout`. Reuse the sign-in screen and existing components. Provide account sign-out, typed deletion confirmation, reason input, provisioning status, retry and resend, plan assignment, and manual payments.
- [x] Connect pages to the platform API through `frontend/src/lib/api.ts`. Cover empty, loading, conflict, and unavailable states.

### End-to-end verification

- [x] Add dedicated platform PostgreSQL checks in `backend/scripts/test-platform.sh` and `backend/src/db/platform.integration.ts`. Use local SMTP capture and an injected clock for deadline transitions.
- [x] Add a browser flow that signs in as platform admin, creates a plan and vendor, activates the Owner, validates role isolation, suspends, deletes, restores, and signs out. Verify error paths for invalid plans and duplicate Owner email.
- [x] Run both builds, touched-file lint, unit commands, database workflows, and the browser suite. Record which checks passed and any environment limits.

## Verification · 2026-12-12

- Backend and frontend builds, frontend lint for changed files, and backend order-totals tests passed.
- Full frontend lint still reports existing errors in `src/components/ui/carousel.tsx` and `src/hooks/use-mobile.ts`.
- The dedicated platform suite passed against disposable PostgreSQL and captured SMTP. It covered duplicate reservations, provisioning recovery, activation expiry and resend, role isolation, payment replay, expiry enforcement and renewal, held receipts, deletion, restore, monitoring, and recovery after a partial purge.
- The Chromium browser flow covered platform sign-in, navigation, plan creation, vendor onboarding, Owner activation and sign-in, subscription payment, suspension, resumption, deletion, restore, and platform sign-out.
- The existing database workflow and bearer-token checks passed using local PostgreSQL with a temporary SQL client shim for that suite's `psql` calls. Hosted migration and deployment verification remain pending.
