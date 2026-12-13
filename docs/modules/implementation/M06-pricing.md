# M6 · Pricing

**PRD coverage** — F-11. [Product requirements](../../../PRD/Bizly_Product_Requirements_Specification_v3.md) · [Delivery sequence and pending API register](../IMPLEMENTATION_PLAN.md)

## Current implementation

Pricing rule CRUD and the server order totals helper exist.

- [Backend entry point](../../../backend/src/helper/order-totals.ts)
- [Frontend entry point](../../../frontend/src/components/pages/vendor-order-form.tsx)
- [Core vendor schema](../../../backend/drizzle/schema.ts) · pricing_rule, order, business

## Target flow

Owner configures rules → checkout requests authoritative preview → confirmation recomputes totals → sale stores immutable line allocations.

## Implementation tasks

- [ ] Add `POST /orders/preview` using the same calculation as confirmation. Apply rules by order type and enforce staff discount limits.
- [ ] Validate money in integer minor units and persist per-line shares. Establish how to review older snapshots with missing allocations before using them for refunds.
- [ ] Match the checkout preview and confirmed total for unchanged inputs. Return an updated calculation when relevant rules have changed.

## Acceptance checks

Run the existing backend order totals tests and cover percentage, fixed, exclusive/inclusive selection as applicable, rounding remainders, and the staff discount ceiling.
