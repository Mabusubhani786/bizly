/**
 * Refresh tokens are stored as SHA-256 hashes, never as tokens (Session schema,
 * stack §7.3). A database leak therefore cannot be replayed as a login.
 *
 * SHA-256 rather than bcrypt is correct here: the input is already
 * high-entropy random data, so there is nothing to brute-force, and lookup must
 * be a deterministic indexed comparison on every refresh.
 */

import { createHash } from "node:crypto";

export const hashToken = (token: string): string =>
  createHash("sha256").update(token).digest("hex");