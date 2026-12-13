# M5 · Catalog and menus

**PRD coverage** — F-08–F-10. [Product requirements](../../../PRD/Bizly_Product_Requirements_Specification_v3.md) · [Delivery sequence and pending API register](../IMPLEMENTATION_PLAN.md)

## Current implementation

Category, product and menu collections have CRUD routes and workspace editors. Vendor image infrastructure includes product targets.

- [Backend entry point](../../../backend/src/router/index.ts)
- [Frontend entry point](../../../frontend/src/components/pages/vendor-record-editor.tsx)
- [Core vendor schema](../../../backend/drizzle/schema.ts) · category, product, menu

## Target flow

Owner maintains categories and products → configures menu items, hours and prices → Staff sees available products and eligible menus during checkout.

## Implementation tasks

- [ ] Add atomic category reorder, scheduled menu applicability by local time and order type, and explicit product availability permissions.
- [ ] Validate related products and categories in the tenant and keep historical order snapshots readable after catalog deletion.
- [ ] Use the existing product image target infrastructure for category-scoped media and invalidate catalog pages only after commits.

## Acceptance checks

Check cross-category reorder, schedules at midnight, invalid and retired references, staff write limits, and two clients observing updated availability.
