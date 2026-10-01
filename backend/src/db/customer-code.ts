/**
 * `customer_code` generation.
 *
 * Its own module purely so it can be imported and tested: `post-install.ts` is a
 * side-effecting CLI that connects and seeds on import, so a generator living
 * there could only ever be tested by copying it, which proves nothing.
 */

import { randomInt } from "node:crypto";

/** `randomInt` is unbiased; `randomBytes(n)[0] % n` is not. Node stdlib either way. */
const pick = (chars: string): string => chars.charAt(randomInt(chars.length));

/**
 * A 10-character `customer_code`, e.g. "aF3!k9z_Qb".
 *
 * Built by placing one character from each required class first, then filling
 * the remainder and shuffling. Guaranteeing the classes by construction is why
 * this needs no retry loop for the complexity rule - only the unique index can
 * reject a code, and the `$setOnInsert` upsert below keeps the existing row.
 *
 * The requested charset is:
 *   abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*()-=_+
 * and the requested pattern only admits `@ $ ! % * ? & _` as specials. So the
 * eight charset members the pattern rejects - `# ^ ( ) - = +` - are dead weight:
 * drawing from them would mint codes that CUSTOMER_CODE_PATTERN then refuses.
 *
 * `CODE_CHARSET` is the intersection, further reduced by SPECIALS below, because
 * three of those eight specials break URL routing and database naming. So it is
 * NOT the raw charset and NOT merely the pattern intersection - the generator
 * deliberately produces a narrower set than CUSTOMER_CODE_PATTERN accepts, which
 * is fine: the pattern stays the validating gate for codes that arrive from
 * somewhere else. 69 characters: 26 lower + 26 upper + 10 digits + 5 specials.
 *
 * ponytail: two members of that intersection are unsafe in the two places a
 * customer_code travels, and neither is fixable inside the generator:
 *   `$` - MongoDB forbids it in a database name, so a code containing one makes
 *         `bizly_client_<code>` unprovisionable.
 *   `?` - starts the query string, so a code containing one breaks
 *         `/customers/:code` in the URL.
 * Dropping those two from `SPECIALS` below is the entire fix if either bites.
 */
const CODE_CHARSET =
  "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@*&_";

/**
 * The specials CUSTOMER_CODE_PATTERN accepts, minus the ones that break routing.
 *
 * Dropped, with the reason - all three are in the pattern, so the pattern is
 * deliberately wider than what we generate:
 *
 *   `%` - in a URL path it reads as a percent-escape. A code like `%6pVj!FYaX`
 *         makes `decodeURIComponent` throw `URI malformed`, and Vite answers 404
 *         before the app ever loads. Confirmed against a running dev server.
 *   `?` - terminates the path and starts the query string, so the route silently
 *         truncates. Measured at ~20% of codes when it was included.
 *   `$` - MongoDB forbids it in a database name, so `bizly_client_<code>` cannot
 *         be provisioned for such a customer. Still in PATTERN, still unused
 *         here, because the fix for that one belongs in client-db.ts, not here.
 *
 * What survives is `! @ * & _` - safe in a URL path, in a MongoDB database name,
 * and in the connection string.
 *
 * IMPORTANT: CODE_CHARSET, not just SPECIALS, is what the filler loop draws from.
 * Narrowing SPECIALS alone leaves the filler full of `$ % ?` and ~31% of codes
 * are still un-typeable. Both had to change together.
 */
const SPECIALS = "!@*&_";

const CODE_LENGTH = 10;

const generateCustomerCode = (): string => {
  // One of each class the pattern demands, placed up front so the lookaheads
  // can never fail. Shuffling afterwards removes the "always starts with a
  // lowercase letter" tell.
  const chars = [
    pick("abcdefghijklmnopqrstuvwxyz"),
    pick("ABCDEFGHIJKLMNOPQRSTUVWXYZ"),
    pick("0123456789"),
    pick(SPECIALS),
  ];

  while (chars.length < CODE_LENGTH) {
    chars.push(pick(CODE_CHARSET));
  }

  // Fisher-Yates. Writing this by hand beats pulling in a shuffle dependency for
  // ten items, and it is the only unbiased option without `sort(() => ...)`.
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    const swap = chars[i] as string;
    chars[i] = chars[j] as string;
    chars[j] = swap;
  }

  return chars.join("");
};

export default generateCustomerCode;
