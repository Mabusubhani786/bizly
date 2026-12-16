# Bizly

*Run your business, the easy way.*

Bizly is a mobile-first, multi-tenant web app that lets independent vendors — from a
single street stall to a multi-location enterprise — take dine-in and take-away
orders, manage inventory, and track sales analytics.

Staff record Cash, UPI, or Card after customers pay outside Bizly.

See the [project overview](docs/PROJECT_OVERVIEW.md), [page inventory](docs/PAGES.md), [end-to-end guide and verification](docs/E2E_REVIEW.md), [product requirements](PRD/Bizly_Product_Requirements_Specification_v3.md), and [module worklists](docs/modules/README.md).

## Roles

| Role | What they do |
|---|---|
| **Super Admin** | Onboards vendors, manages plans, monitors platform health. Never sees vendor business data. |
| **Vendor Owner** | Full control of their tenant: settings, staff, catalog, pricing, orders, inventory, analytics. |
| **Vendor Staff** | Takes orders within owner-set permissions (discount cap, revenue visibility). |

Tenant data is strictly isolated. Accounts are soft-deleted with 30-day retention.

## Stack

**Backend** — Node + TypeScript, Fastify, Supabase Postgres (Drizzle), JWT auth (hand-rolled
HS256, refresh-token rotation), bcryptjs.

**Frontend** — Vite, React 19, TypeScript, Tailwind CSS 4, shadcn/ui, TanStack Router.

## Getting started

Use Node 24 and install dependencies in each package with `npm ci`. The [E2E guide](docs/E2E_REVIEW.md#run-the-project) covers environment setup, the API, platform worker, frontend and verification.

## Layout

```
backend/    Fastify API, workers and database migrations
frontend/   Vite and React web app
PRD/        Product requirements, architecture and security design
docs/       E2E guide, implementation plans and module worklists
```

> **Working name.** "Bizly" has not been cleared for trademark, domain, or app-store
> availability. See OQ-01 in the PRD.
