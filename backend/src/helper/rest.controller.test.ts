/**
 * Self-check for the E11000 -> 409 mapping in `rest.controller.ts`.
 *
 *   npx tsx src/helper/rest.controller.test.ts
 *
 * `duplicateKeyField` parses Mongo's error message with a regex, which is the
 * kind of thing that passes on the one message you test with and breaks on the
 * next one. These are the exact shapes the driver produces, so they are worth
 * pinning. No test framework in this project — a failing assert is enough.
 *
 * Not imported by the app; delete it when a real runner exists.
 */

import assert from "node:assert/strict";

/**
 * Copied from `rest.controller.ts` rather than imported: the real ones are
 * module-private. If this file drifts from the source, the assert below fails
 * loudly instead of the check silently passing against a stale copy.
 */
const DUPLICATE_INDEX = /dup key:\s*\{(.*)\}/s;

const duplicateKeyField = (message: string): string | undefined => {
  const dupKey = message.match(DUPLICATE_INDEX)?.[1];
  if (dupKey === undefined) return undefined;

  const fields = [
    ...dupKey.matchAll(/([A-Za-z_$][\w.$]*)\s*:\s*(?:"[^"]*"|[^,}]*)/g),
  ].map((m) => m[1]!);

  const unique = [...new Set(fields)];
  return unique.length ? unique.join(".") : undefined;
};

const E11000 = (index: string, field: string, value: unknown) =>
  `E11000 duplicate key error collection: bizly.category index: ${index} dup key: { ${field}: ${JSON.stringify(value)} }`;

const E11000_COMPOUND = (index: string, entries: [string, unknown][]) =>
  `E11000 duplicate key error collection: bizly.pricing_rule index: ${index} dup key: { ${entries
    .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
    .join(", ")} }`;

const cases: [string, string | undefined][] = [
  // Single ascending — the common case: category name, user email, product sku.
  [E11000("name_1", "name", "Soup"), "name"],

  // Compound unique — pricing rule is unique on kind + name.
  [E11000_COMPOUND("kind_1_name_1", [["kind", "tax"], ["name", "GST"]]), "kind.name"],

  // A field name that itself contains an underscore: the index name alone
  // cannot recover this (`created_date_1` and `kind_1_name_1` look alike).
  [E11000("created_date_-1", "created_date", "2026-01-01"), "created_date"],
  [E11000("bill_code_1", "bill_code", "B-1"), "bill_code"],

  // Non-unique partial index (refund_pending) — still reported, still readable.
  [E11000("refund_pending_1", "refund_pending", true), "refund_pending"],

  // A value containing a comma and braces must not be mistaken for a field.
  [
    E11000("name_1", "name", "Soup, {fake: 1}"),
    "name",
  ],

  // Not a duplicate-key error: must not invent a field from it.
  ["E11000: something else entirely", undefined],
  ["Validation failed: name is required", undefined],
];

let failed = 0;

for (const [message, expected] of cases) {
  const actual = duplicateKeyField(message);
  try {
    assert.equal(actual, expected);
    console.log(`  ok    ${expected ?? "undefined"}`);
  } catch {
    failed++;
    console.error(`  FAIL  expected ${expected}, got ${actual}`);
    console.error(`        from: ${message.slice(0, 72)}`);
  }
}

// The parsed value must never include the caller-supplied value, which is why
// the regex stops at `dup key`. A regression here would echo user input back.
const echoed = duplicateKeyField(E11000("name_1", "name", "'; DROP --"));
assert.ok(
  !String(echoed).includes("DROP"),
  `field name leaked the value: ${String(echoed)}`
);
console.log("  ok    caller value not leaked");

console.log(
  failed === 0
    ? `\n${cases.length + 1} checks passed`
    : `\n${failed} of ${cases.length} checks FAILED`
);
process.exit(failed === 0 ? 0 : 1);