import { and, eq } from "drizzle-orm";
import type { FastifyReply, FastifyRequest } from "fastify";
import { currentOrganizationCode, getTradingDatabase } from "../../drizzle/index.ts";
import { userAuthTokens, users } from "../../drizzle/schema.ts";
import { queueAccountLink, setAccountPassword } from "../db/account-recovery.ts";
import { hashPassword, verifyPassword } from "../helper/password.helper.ts";
import { formatSuccessResponse } from "../helper/response-formatter.ts";
import { isObject, recordIdentity, RequestError, respondToError } from "../helper/rest.controller.ts";
import { tenantAccount } from "../router/tenant-access.ts";

const handle = (action: (request: FastifyRequest) => Promise<void>, message: string) =>
  async (request: FastifyRequest, reply: FastifyReply) => {
    try {
      await action(request);
      return reply.header("Cache-Control", "no-store").send(formatSuccessResponse({ message, data: { success: true } }));
    } catch (error) {
      return respondToError(reply, "account recovery", error);
    }
  };

function passwordField(body: Record<string, unknown>) {
  const password = body.password;
  if (typeof password !== "string" || password.length < 8 || Buffer.byteLength(password, "utf8") > 72) {
    throw new RequestError("Use at least 8 characters and at most 72 UTF-8 bytes for your password.");
  }
  return password;
}

export const requestPasswordReset = handle(async request => {
  const code = currentOrganizationCode();
  const email = isObject(request.body) && typeof request.body.email === "string" ? request.body.email.trim().toLowerCase() : "";
  if (!email || email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new RequestError("A valid email is required.");
  if (!code) throw new RequestError("A vendor workspace is required.");
  await getTradingDatabase().transaction(async tx => {
    const [account] = await tx.select().from(users).where(and(eq(users.email, email), eq(users.status, "active"))).for("update");
    if (account) await queueAccountLink(tx, account, "password_reset", code);
  });
}, "If this account can be reset, an email will be sent.");

export const sendStaffInvite = handle(async request => {
  const actor = tenantAccount(request);
  const code = currentOrganizationCode();
  if (actor?.role_code !== "VENDOR_OWNER" || !code) throw new RequestError("Owner access required.", 403);
  const { id } = request.params as { id?: string };
  await getTradingDatabase().transaction(async tx => {
    const [account] = await tx.select().from(users)
      .where(and(recordIdentity(users, id), eq(users.role_code, "VENDOR_STAFF"), eq(users.status, "invited"))).for("update");
    if (!account?.email) throw new RequestError("An invited staff account with an email is required.", 404);
    await queueAccountLink(tx, account, "staff_invite", code);
  });
}, "Staff invitation queued.");

function finishLink(purpose: "password_reset" | "staff_invite") {
  return handle(async request => {
    const body = request.body;
    if (!currentOrganizationCode() || !isObject(body) || typeof body.token !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(body.token)) {
      throw new RequestError("This link is invalid or has expired.");
    }
    await setAccountPassword(getTradingDatabase(), body.token, passwordField(body), purpose);
  }, "Password saved. Sign in with your new password.");
}
export const confirmPasswordReset = finishLink("password_reset");
export const activateStaff = finishLink("staff_invite");

export const changeVendorPassword = handle(async request => {
  const actor = tenantAccount(request);
  const body = request.body;
  if (!actor || !isObject(body) || typeof body.current_password !== "string") throw new RequestError("Current password is required.");
  const current = body.current_password;
  const next = passwordField(body);
  if (next === current) throw new RequestError("Choose a different password.");
  const replacement = await hashPassword(next);
  await getTradingDatabase().transaction(async tx => {
    const [user] = await tx.select().from(users).where(and(eq(users.uuid, actor.uuid), eq(users.status, "active"))).for("update");
    if (!user?.password || !await verifyPassword(current, user.password)) throw new RequestError("Current password is invalid.", 403);
    const now = new Date();
    await tx.update(users).set({ password: replacement, one_time_token: null, must_change_password: false,
      failed_login_count: 0, locked_until: null, updated_time: now, updated_by: user.uuid }).where(eq(users.uuid, user.uuid));
    await tx.update(userAuthTokens).set({ is_revoked: true, revoked_at: now, updated_by: user.uuid })
      .where(and(eq(userAuthTokens.user_id, user.uuid), eq(userAuthTokens.is_revoked, false)));
  });
}, "Password changed. Sign in again.");
