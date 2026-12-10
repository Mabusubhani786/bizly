/**
 * RULE-03 totals arithmetic, as a pure function. No Mongo, no Mongoose, no
 * request objects — so AC-18 can be asserted without a database.
 *
 * Resolved reading of the [A] rule (PRD OQ-11, decided 2026-10-09):
 *   1. subtotal = Σ(unit_price_minor × qty)
 *   2. item-level discount, then order-level discount
 *   3. taxable base = subtotal − discount + TAXABLE charges
 *   4. tax on that base; INCLUSIVE taxes are extracted from price, not added
 *   5. non-taxable charges added to the grand total, never taxed
 *   6. rounded to the minor unit, difference kept in rounding_minor
 *
 * Every amount is an integer count of the currency's minor unit and every rate
 * is basis points (§1.6). No floats: a float `0.1 * 10000` is 1000.0000000000001
 * in IEEE-754, and a bill that is off by a fraction of a paisa is a wrong bill.
 */

import type { RuleKind } from "@/schemas/pricing-rule.schema.ts";
import { VALUE_TYPES } from "@/schemas/pricing-rule.schema.ts";

/** Derived from the tuple rather than imported — there is no `ValueType` export. */
type ValueType = (typeof VALUE_TYPES)[number];

export interface TotalLine {
  unit_price_minor: number;
  qty: number;
}

export interface TotalRule {
  kind: RuleKind;
  value_type: ValueType;
  /** bps when `percent`, minor units when `fixed`. */
  value: number;
  is_inclusive: boolean;
  /** Charges only (RULE-05): whether this charge joins the taxable base. */
  is_taxable?: boolean;
}

export interface OrderDiscount {
  type: "percent" | "fixed";
  value: number;
}

export interface OrderTotals {
  subtotal_minor: number;
  discount_minor: number;
  taxable_base_minor: number;
  tax_minor: number;
  charge_minor: number;
  rounding_minor: number;
  grand_minor: number;
}

/** `Math.round` on a non-negative half-up boundary; `rate` is basis points. */
const applyBps = (amountMinor: number, bps: number) =>
  Math.round((amountMinor * bps) / 10000);

/**
 * Inclusive tax is already inside `amountMinor`, so it is extracted rather than
 * added: tax = amount − (amount / (1 + rate)). A 5% inclusive tax on 100 yields
 * 4.76, not 5.
 */
const extractInclusive = (amountMinor: number, bps: number) =>
  Math.round(amountMinor - amountMinor / (1 + bps / 10000));

export function computeOrderTotals(
  lines: TotalLine[],
  rules: TotalRule[],
  orderDiscount: OrderDiscount | null,
): OrderTotals {
  const subtotalMinor = lines.reduce(
    (sum, l) => sum + l.unit_price_minor * l.qty,
    0,
  );

  // --- RULE-03 (2): item-level discount first, then order-level -------------
  const discountRules = rules.filter((r) => r.kind === "discount");
  let itemDiscountMinor = 0;
  for (const rule of discountRules) {
    itemDiscountMinor +=
      rule.value_type === "percent"
        ? applyBps(subtotalMinor, rule.value)
        : rule.value;
  }
  const orderDiscountMinor =
    orderDiscount === null
      ? 0
      : orderDiscount.type === "percent"
        ? applyBps(subtotalMinor, orderDiscount.value)
        : orderDiscount.value;

  // RULE-04: an order discount may not exceed the subtotal.
  const rawDiscountMinor = itemDiscountMinor + orderDiscountMinor;
  const discountMinor = Math.min(
    Math.max(rawDiscountMinor, 0),
    subtotalMinor,
  );

  const netMinor = subtotalMinor - discountMinor;

  // --- RULE-03 (3): charges join the base only when flagged taxable --------
  const charges = rules.filter((r) => r.kind === "charge");
  const chargeMinor = charges.reduce(
    (sum, r) =>
      sum +
      (r.value_type === "percent" ? applyBps(netMinor, r.value) : r.value),
    0,
  );
  const taxableChargeMinor = charges.reduce(
    (sum, r) =>
      sum +
      (r.is_taxable
        ? r.value_type === "percent"
          ? applyBps(netMinor, r.value)
          : r.value
        : 0),
    0,
  );

  const taxableBaseMinor = netMinor + taxableChargeMinor;

  // --- RULE-03 (4): tax on the base ---------------------------------------
  // Inclusive tax is already inside the price the customer pays, so it is
  // extracted for reporting only and must NOT be added to the bill again.
  // Exclusive tax is added on top. A fixed-amount tax is always exclusive —
  // there is no rate to have been baked into a price.
  let inclusiveTaxMinor = 0;
  let exclusiveTaxMinor = 0;
  for (const rule of rules) {
    if (rule.kind !== "tax") continue;
    if (rule.value_type === "fixed") {
      exclusiveTaxMinor += rule.value;
    } else if (rule.is_inclusive) {
      inclusiveTaxMinor += extractInclusive(taxableBaseMinor, rule.value);
    } else {
      exclusiveTaxMinor += applyBps(taxableBaseMinor, rule.value);
    }
  }
  // `totals.tax_minor` reports the whole tax liability (BR-012 bills show it),
  // while the grand total only carries the part actually added to the price.
  const taxMinor = inclusiveTaxMinor + exclusiveTaxMinor;

  // --- RULE-03 (5)+(6): add exclusive tax and untaxed charges, round -------
  const exact =
    taxableBaseMinor + exclusiveTaxMinor + (chargeMinor - taxableChargeMinor);
  const grandMinor = Math.round(exact);
  const roundingMinor = grandMinor - exact;

  return {
    subtotal_minor: subtotalMinor,
    discount_minor: discountMinor,
    taxable_base_minor: taxableBaseMinor,
    tax_minor: taxMinor,
    charge_minor: chargeMinor,
    rounding_minor: roundingMinor,
    grand_minor: grandMinor,
  };
}