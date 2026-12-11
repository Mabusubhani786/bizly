# Bizly

*Run your business, the easy way.*

Bizly is a mobile-first, multi-tenant web app that lets independent vendors — from a
single street stall to a multi-location enterprise — take dine-in and take-away
orders, manage inventory, and track sales analytics.

**Payments are recorded, not processed.** There is no payment gateway, no online
checkout, and no card/UPI/wallet handling. Staff record how an order was settled
(e.g. cash) after the customer pays outside the platform.

Full product scope: [`proj_prd/Bizly_Product_Requirements_Specification.md`](proj_prd/Bizly_Product_Requirements_Specification.md)
Implementation plan and current scope: [`proj_prd/Bizly_Implementation_Plan.md`](proj_prd/Bizly_Implementation_Plan.md)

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

Two terminals.

**Backend** (port 4000):
```bash
cd backend
npm ci
cp .env.example .env   # for a new checkout; fill in Postgres, JWT and bootstrap settings
npm run db:setup
npm run dev
```

The [backend database setup](backend/drizzle/README.md) describes the Supabase connection strings.

**Frontend**:
```bash
cd frontend
npm install
npm run dev
```

## Layout

```
backend/    Fastify API (auth, users, roles)
frontend/   Vite + React web app
proj_prd/   Product Requirements Specification, tech stack, implementation plan
```

> **Node version.** Requires Node 20.19+ (Fastify 5 / Vite 8). Run `nvm use`
> before `npm install` in both apps.

> **Working name.** "Bizly" has not been cleared for trademark, domain, or app-store
> availability. See OQ-01 in the PRD.
