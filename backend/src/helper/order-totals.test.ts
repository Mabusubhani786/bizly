import assert from "node:assert/strict";
import { computeOrderTotals } from "./order-totals.ts";

const totals = computeOrderTotals(
  [{ unit_price_minor: 1250, qty: 2 }],
  [{ kind: "tax", value_type: "percent", value: 1000, is_inclusive: false }],
  { type: "percent", value: 1000 },
);
assert.equal(totals.subtotal_minor, 2500);
assert.equal(totals.discount_minor, 250);
assert.equal(totals.tax_minor, 225);
assert.equal(totals.grand_minor, 2475);
console.log("Order totals regression checks passed.");
