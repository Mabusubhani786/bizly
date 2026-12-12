import { sql } from "drizzle-orm";
import type { ParentDb } from "./workflow-connections.ts";

export const planGraceMs = 7 * 86400000;
export const planIsReadOnly = (expiresAt: Date | null, now = new Date()) =>
  expiresAt !== null && now.getTime() >= expiresAt.getTime() + planGraceMs;

export async function lockVendorMutation(tx: Pick<ParentDb, "execute">, code: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${"bizly:trade:" + code}, 0))`);
}
