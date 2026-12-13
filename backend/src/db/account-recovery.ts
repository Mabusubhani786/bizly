import { randomBytes } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { userAuthTokens, users } from "../../drizzle/schema.ts";
import { notificationOutbox } from "../../drizzle/workflow-schema.ts";
import { hashPassword } from "../helper/password.helper.ts";
import { RequestError } from "../helper/rest.controller.ts";
import { hashToken } from "../helper/token.helper.ts";
import { encryptVendorPassword, vendorCredentialKey } from "./vendor-credentials.ts";
import type { TradingDb, TradingTransaction } from "./workflow-connections.ts";

export type AccountLinkPurpose = "password_reset" | "staff_invite";
const sqlTokenHash = sql<string>`${users.one_time_token}->>'hash'`;

export async function queueAccountLink(tx: TradingTransaction, account: typeof users.$inferSelect,
  purpose: AccountLinkPurpose, customerCode: string) {
  if (!account.email) return;
  const now = Date.now();
  if (account.one_time_token?.purpose === purpose &&
      Date.parse(account.one_time_token.expires_at) > now + (purpose === "password_reset" ? 3540 : 259140) * 1000) return;
  const token = randomBytes(32).toString("base64url");
  const hash = hashToken(token);
  const expires_at = new Date(now + (purpose === "password_reset" ? 3600 : 259200) * 1000).toISOString();
  await tx.update(users).set({ one_time_token: { purpose, hash, expires_at } }).where(eq(users.uuid, account.uuid));
  await tx.insert(notificationOutbox).values({
    recipient_id: account.uuid, event_key: purpose + ":" + hash, channel: "email",
    payload: { purpose, customerCode, hash, token: encryptVendorPassword(token, "account:" + account.uuid + ":" + hash, vendorCredentialKey()) },
    created_by: account.uuid,
  });
}

export async function setAccountPassword(db: TradingDb, token: string, password: string, purpose: AccountLinkPurpose) {
  const hash = hashToken(token);
  await db.transaction(async tx => {
    const [user] = await tx.select().from(users).where(and(
      eq(users.status, purpose === "staff_invite" ? "invited" : "active"),
      purpose === "staff_invite" ? eq(users.role_code, "VENDOR_STAFF") : undefined,
      eq(sqlTokenHash, hash),
    )).limit(1).for("update");
    const deadline = Date.parse(user?.one_time_token?.expires_at ?? "");
    if (user?.one_time_token?.purpose !== purpose || !Number.isFinite(deadline) || deadline <= Date.now()) {
      throw new RequestError("This link is invalid or has expired.", 400);
    }
    const passwordHash = await hashPassword(password);
    const now = new Date();
    await tx.update(users).set({ password: passwordHash, status: "active", one_time_token: null,
      failed_login_count: 0, locked_until: null, must_change_password: false, updated_by: user.uuid, updated_time: now })
      .where(eq(users.uuid, user.uuid));
    await tx.update(userAuthTokens).set({ is_revoked: true, revoked_at: now, updated_by: user.uuid })
      .where(and(eq(userAuthTokens.user_id, user.uuid), eq(userAuthTokens.is_revoked, false)));
  });
}
