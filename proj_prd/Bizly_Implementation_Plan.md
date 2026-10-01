# Bizly — Implementation Plan

| Item | Value |
|---|---|
| Document status | Draft v1.0 |
| Scope | Backend spine end-to-end, plus two added features |
| Source of truth | [`Bizly_Product_Requirements_Specification.md`](./Bizly_Product_Requirements_Specification.md) §27 |
| Architecture | [`Bizly_Technology_Stack_Final.md`](./Bizly_Technology_Stack_Final.md) §37 |

Tags: `[E]` Explicit · `[R]` Recommended · `[A]` Assumption · `[Q]` Open question.

---

## 1. Scope of this pass

The PRD §27 flow covers the entire product. This plan builds the **spine** — the
vertical path that proves the architecture — plus two features added after the
first plan was agreed (bulk import, QR).

### In scope

- Full backend: tenant, authz, catalog, menus, pricing engine, orders, payment,
  stock, cancel, return, analytics, audit.
- Bulk import (F-22) for category, product, menu, inventory.
- QR (F-23): public read-only menu, bill QR.
- Frontend: sign-in wired, import screen, order entry, receipt.
- Runnable checks on money, stock, import, and QR isolation.

### Out of scope this pass

| Deferred | Why | Revisit when |
|---|---|---|
| Email transport | No provider credentials available | DP-01 signed off |
| Cron purge job | No unattended scheduler yet | 30-day retention goes live |
| Menu schedule / order-type applicability | `[A]` assumption in F-10 | F-10 confirmed |
| CSV **export** | PRD line 647 marks it `[R]` | OQ-15 |
| Full UI for all ~10 screens | Backend spine proves risk first | After P6 |
| Playwright E2E | Playwright not installed | After spine is green |
| Multi-currency | §25 A-10 places it in Phase 2 | OQ-02 |
| Online payments | Client directive | Never |

---

## 2. Blocking issue

```
active node   v14.17.4
fastify 5.12  requires node >= 20
vite 8        requires node >= 20.19
```

Neither app currently starts. **P0** resolves this via `.nvmrc` + `nvm use 24`.

---

## 3. Decisions taken

| # | Decision | Choice | Rationale |
|---|---|---|---|
| D-1 | Mongo driver | **Mongoose** (deviates PRD §9) | Already installed, 3 schemas exist, transactions work |
| D-2 | Validation | **Fastify JSON Schema** (deviates PRD §37) | Native, zero deps, feeds OpenAPI (PRD §18) |
| D-3 | `rest.controller.ts` | **Keep**, retrofit tenant scope | Agreed; one hook, not a rewrite |
| D-4 | Password hash | **bcryptjs** (deviates PRD §7.3) | Already installed; no new native dep |
| D-5 | Import scope | **Synchronous, capped** | Satisfies PRD line 304 per-row report exactly |
| D-6 | Spreadsheet lib | **exceljs**, drop `.xls` | `xlsx` on npm carries CVE-2023-30533 |
| D-7 | QR menu scope | **Read-only** (deviates PRD line 86) | No cart, no ordering, no customer account |
| D-8 | Layering | Collapse to 3 layers | PRD §19 prescribes 4; ceremony not needed yet |
| D-9 | Token shape | `sub` only | FR-020 / EC-03 require fresh permissions per request |
| D-10 | Roles | **Code constants, not a DB collection** | See §12 |

### D-3 detail

`rest.controller.ts` is retained and gains one protected hook:

```
scopeFilter(request) → Record<string, unknown> | null
```

Applied in all five read/write paths. Returns `null` for platform-scoped
collections, `{ tenantId }` for tenant-scoped. This makes isolation
**structural** rather than a convention each developer must remember — PRD §24
rates tenant isolation (RK-01) as Critical.

Explicit handlers are written instead of `RestController` subclasses only where
business logic exists: orders, pricing, stock, analytics, import, public menu.

### D-7 detail — scope change requiring client sign-off

PRD line 86 lists "Customer-facing ordering app/QR ordering and customer
accounts" as **out of scope**. F-23 introduces a public, unauthenticated,
**read-only** menu page. This is a deliberate, narrow exception:

| Permitted | Not permitted |
|---|---|
| Public read-only menu display | Cart or basket |
| No authentication | Customer accounts |
| Published menus only | Placing or paying for an order |
| Name / description / price / image | SKU, stock, cost, tenant id |

This is the single highest-risk line in the feature set. Tracked as **OQ-16**.

---

## 4. Dependencies

Three, all backend. Frontend adds none.

| Package | Purpose | Why not already present |
|---|---|---|
| `exceljs` | Read `.csv` + `.xlsx` | Node stdlib has no spreadsheet parser. One lib covers both formats via its built-in CSV reader — no hand-rolled parser |
| `@fastify/multipart` | File upload + size cap | Fastify has no multipart support built in; standard plugin |
| `bwip-js` | QR + Code 128 | PRD line 734 already mandates it. One lib serves both QR surfaces |

`.xls` (legacy BIFF) is unsupported. Users re-save as `.xlsx` — one Excel click.
Tracked as **OQ-17**.

---

## 5. Phase plan

### P0 · Unblock

- `.nvmrc` → 24
- Reinstall under node 24
- Add the three dependencies

Exit: `npm run dev` starts on both apps.

### P1 · Foundation

Everything else hangs off this phase.

- `scopeFilter` hook on `RestController`, applied in all 5 paths
- `shared/money.ts` — pricing engine, pure functions, no DB
- `verifyToken` — only the signer exists today
- Auth plugin — loads user **fresh per request** (D-9)
- Models: `tenant`, `plan`, rewrite `user` (+`tenantId`, `role`,
  `discountLimitBps`, `revenueVisible`)
- `/api/v1` prefix (PRD §18); existing flat routes move under it

Money is integer minor units throughout. Rates are basis points
(`10000` = 100%). Inclusive tax extracted via
`round(price × bps / (10000 + bps))`.

### P2 · Catalog

`category`, `product`, `location`, `menu`, `menu_items`, `pricingRule` as
`RestController` subclasses. `menu_items` is embedded (PRD §9 — embed what reads
together).

### P3 · Bulk import (F-22)

`POST /api/v1/import/:entity` — multipart. `:entity` ∈
`category | product | menu | inventory`.

Parse → validate **every** row → insert valid rows → per-row report. This is
PRD line 304 verbatim.

### P4 · Orders

- `POST /orders/preview` — totals
- `POST /orders/confirm` — one `withTransaction`: order number from counter
  doc, price/rules snapshot, conditional stock decrement (`$gte` guard), ledger
  entry, audit entry

Idempotency is a unique index on `(tenantId, idempotencyKey)`; a duplicate key
returns the existing order. No separate idempotency table.

### P5 · QR (F-23)

- `menus` gains `publicToken` (24 random bytes, base64url) + `published`
- `GET /api/v1/public/menu/:token` — no auth
- `GET /api/v1/public/menu/:token/qr.png` — server-rendered
- `GET /api/v1/orders/:id/bill-qr.png`
- Receipt renders as HTML; download is browser print (one `@media print` rule)

### P6 · Reversals + read

Cancel (stock restored, `refundDue` flag), Return (partial qty, proportional
refund, restock flag), Analytics (5 periods, `Intl`-based tz boundaries — no
date library), Audit read, low-stock notification on threshold crossing.

### P7 · Frontend thin slice

Sign-in wired, API client, import screen, order entry, receipt, public menu
page.

### P8 · Seed script

Super admin + plan + tenant + catalog + staff, so the flow runs without
hand-clicking through onboarding.

Import lands at **P3**, before orders, so the catalog can be loaded by file
instead of hand-clicked.

---

## 6. Bulk import detail

### Column contracts

First row is the header. `*` = required. Money columns parse as decimal and
convert to integer minor units via P1's `money` module — never floats.

```
category    name*, description, display_order, active

product     name*, category(ref by name), price*, sku, description,
            track_inventory, opening_stock, low_stock_threshold, active

menu        name*, products(ref by sku, pipe-separated), active

inventory   sku(ref)*, stock*, low_stock_threshold
```

### Response

```json
{
  "total": 412,
  "imported": 409,
  "failed": 3,
  "rows": [
    { "rowNumber": 17, "status": "failed", "error": "price 'abc' is not a number" }
  ]
}
```

### Cap

5 MB / 5000 rows, one transaction.

> `ponytail:` whole-file import, single transaction. Ceiling: 5000 rows held in
> memory, HTTP request occupies a worker for the duration. Upgrade to a chunked
> background job with progress polling when a vendor's catalog exceeds the cap.

### Upsert

Re-import matches on the natural key — `sku` for products and inventory, `name`
for categories and menus — and overwrites. Re-uploading a corrected sheet does
not duplicate the catalog. Rows absent from the file are untouched; import never
deletes.

> `ponytail:` no diff/merge preview, whole-row overwrite on match. Ceiling: two
> people editing the same rows in different places silently lose edits. Add a
> preview step when that starts happening.

### Stock granularity

Stock lives as fields on `product` — one pool per tenant, not per location.
OQ-07 (`[A]`) is unresolved.

> `ponytail:` single stock pool per tenant. Ceiling: multi-location vendors share
> one inventory count. Upgrade to per-location stock (and a composite unique
> index) when OQ-07 resolves to per-location.

---

## 7. QR detail

### Surfaces

| Surface | Endpoint | Auth |
|---|---|---|
| Public menu | `GET /api/v1/public/menu/:token` | None |
| Public menu QR | `GET /api/v1/public/menu/:token/qr.png` | None |
| Bill QR | `GET /api/v1/orders/:id/bill-qr.png` | Session |

### Payload rule

QR carries only the compact code, e.g. `BIZLY-20260930-LOC01-000123`. Never
prices, names, or totals — tech stack §16 requires this twice.

### Isolation

Every other endpoint takes tenant scope from the session (stack §8). This one is
unauthenticated, so scope comes from the token lookup itself. It is the single
highest-risk line in the feature set and gets a dedicated check.

Unpublish or regenerate revokes the link immediately.

---

## 8. Checks

`node --test`, zero dependencies. Non-trivial logic leaves one runnable check.

| Area | Check |
|---|---|
| Money | RULE-03 canonical case (AC-18) |
| Money | Discount cap rejection (AC-19) |
| Money | Inclusive vs exclusive tax |
| Money | Proportional return refund (AC-25) |
| Stock | AC-23 concurrent race — two parallel confirms, one succeeds |
| Stock | Over-return rejected (AC-26) |
| Import | Money-column parse |
| Import | Per-row failure isolation |
| Import | Upsert does not duplicate |
| Import | Row cap enforced |
| QR | Public response leaks no `sku`, stock, cost, or tenant id |
| QR | Revoked token returns 404 |
| Auth | Cross-tenant identifier returns 404 (NFR-SEC-1) |

---

## 9. Deviations from the PRD

| PRD | Implemented | Reason |
|---|---|---|
| §9 native `mongodb` driver | Mongoose | Already installed; D-1 |
| §37 Zod validation | Fastify JSON Schema | Native; D-2 |
| §7.3 Argon2id | bcryptjs | Already installed; D-4 |
| §19 four-layer module | Three layers | D-8 |
| line 86 QR ordering out of scope | Read-only QR menu | D-7, **needs client sign-off** |
| `.xls` supported | `.xlsx` + csv | exceljs; D-6 |
| §6 Excel import `[R]` | Built as specified | Client request |

---

## 10. Open questions raised

| ID | Question | Blocks |
|---|---|---|
| **OQ-16** | Does the client accept a public read-only menu QR, given line 86 excludes QR ordering? | F-23 |
| **OQ-17** | Is legacy `.xls` support required? | F-22 |

---

## 11. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Tenant isolation flaw | Critical | `scopeFilter` structural; cross-tenant check |
| Public menu leaks tenant data | Critical | Dedicated no-leak assertion; minimal payload shape |
| Pricing drift frontend vs backend | High | Server authoritative (stack §15); one shared `money` module |
| Import corrupts catalog | High | Validate-then-insert; per-row report; upsert on natural key |
| Order confirm not atomic | High | Single `withTransaction` |
| Client cannot start the app | High | P0 first |
---

## 12. Roles — implemented (D-10)

The PRD fixes exactly three roles (PRD §8) and never describes creating or
editing one. They are therefore code constants in
`backend/src/modules/role.definitions.ts`, not a `roles` Mongo collection.

**Why not a collection.** The previous code had `role.model.ts` plus a full
CRUD controller mounted at `/roles`. With no auth guard in place that allowed:

- `POST /roles` to mint a fourth role with arbitrary permissions.
- `PATCH /roles/:id` to widen `VENDOR_OWNER`'s permissions at runtime.
- `DELETE /roles/:id` to remove a role, orphaning every user holding it.

None of those are product requirements. Deleting the collection and the write
routes closes the escalation path; roles now change only through a reviewed edit
to one file.

**Endpoints.**

| Route | Behaviour |
|---|---|
| `GET /api/v1/roles` | All three role definitions |
| `GET /api/v1/roles/:role_code` | One role; unknown code returns 404 |

**Permission semantics.** `permissions` means different things per role:

- `SUPER_ADMIN`, `VENDOR_OWNER` — held outright.
- `VENDOR_STAFF` — the **ceiling** an Owner may grant. The live grant lives on
  the user document, defaulting to nothing (FR-019).

**Enforced by check, not comment.** `backend/test/role.definitions.test.ts`
asserts the PRD §8 matrix directly:

- Super Admin holds no `tenant.*` permission (BR-002, RULE-14).
- Vendor Owner holds no `platform.*` permission.
- Staff can never manage staff, pricing, plans or the audit log.
- The Staff ceiling is a subset of the Owner's permissions.
- `role.routes.test.ts` asserts no write method is registered on the routes.

15 checks, `node --test`, no framework.
