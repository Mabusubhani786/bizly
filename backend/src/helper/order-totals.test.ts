import assert from "node:assert/strict";
import { menuAvailableAt } from "./menu-schedule.ts";
import { allocateSaleTotal, computeOrderTotals, reconcileSaleTotals } from "./order-totals.ts";

const totals = computeOrderTotals(
  [{ unit_price_minor: 1250, qty: 2 }],
  [{ kind: "tax", value_type: "percent", value: 1000, is_inclusive: false }],
  { type: "percent", value: 1000 },
);
assert.equal(totals.subtotal_minor, 2500);
assert.equal(totals.discount_minor, 250);
assert.equal(totals.tax_minor, 225);
assert.equal(totals.grand_minor, 2475);

const splitLines = [{ unit_price_minor: 101, qty: 1 }, { unit_price_minor: 101, qty: 2 }];
const splitTotals = computeOrderTotals(splitLines, [
  { kind: "charge", value_type: "fixed", value: 8, is_inclusive: false, is_taxable: true },
  { kind: "tax", value_type: "percent", value: 500, is_inclusive: false },
], { type: "percent", value: 1000 });
assert.equal(splitTotals.taxable_base_minor, 281);
assert.equal(splitTotals.tax_minor, 14);
assert.equal(splitTotals.grand_minor, 295);
assert.deepEqual(allocateSaleTotal(splitLines, splitTotals), [98, 197]);

// --- Receipt reconciliation ------------------------------------------------
const line = { unit_price_minor: 100, qty: 2, discount_minor: 20, tax_minor: 9, total_minor: 189 };
const exclusive = { kind: "tax" as const, value_type: "percent" as const, value: 500, is_inclusive: false };
const coherent = { subtotal_minor: 200, discount_minor: 20, taxable_base_minor: 180, tax_minor: 9, charge_minor: 0, rounding_minor: 0, grand_minor: 189 };
assert.deepEqual(reconcileSaleTotals([line], [exclusive], coherent), []);
assert.deepEqual(reconcileSaleTotals([line], [{ ...exclusive, is_inclusive: true }],
  { ...coherent, tax_minor: 9, grand_minor: 180 }), []);
assert.deepEqual(reconcileSaleTotals([line], [exclusive], { ...coherent, grand_minor: 199 }), ["grand_total"]);
assert.deepEqual(reconcileSaleTotals([{ ...line, qty: 3 }], [exclusive], coherent), ["subtotal"]);
assert.ok(reconcileSaleTotals([line], [exclusive], { ...coherent, discount_minor: 250 }).includes("discount"));
assert.ok(reconcileSaleTotals([line], [exclusive], { ...coherent, taxable_base_minor: 10 }).includes("taxable_base"));
assert.deepEqual(reconcileSaleTotals([line], [{ ...exclusive, value: 2000 }], coherent), ["grand_total", "tax"]);
const overnight = { days: [1], start: "22:00", end: "01:00" };
assert.equal(menuAvailableAt(overnight, "Asia/Kolkata", new Date("2026-12-14T18:00Z")), true);
assert.equal(menuAvailableAt(overnight, "Asia/Kolkata", new Date("2026-12-14T19:00Z")), true);
assert.equal(menuAvailableAt(overnight, "Asia/Kolkata", new Date("2026-12-14T19:30Z")), false);
assert.equal(menuAvailableAt(overnight, "UTC", new Date("2026-12-14T19:00Z")), false);
console.log("Order totals and menu scheduling regression checks passed.");
