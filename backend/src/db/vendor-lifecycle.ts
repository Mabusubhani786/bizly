import { and, eq, gt, isNotNull, isNull } from "drizzle-orm";
import { ownerActivations, platformAdmins, vendorLifecycleEvents, vendorOwners, vendors } from "../../drizzle/parent/schema.ts";
import { users } from "../../drizzle/schema.ts";
import { hashToken } from "../helper/token.helper.ts";
import { isPasswordHashed } from "../helper/password.helper.ts";
import { DatabaseSetupError } from "./database-address.ts";
import { withVendorDatabase, type ParentDb } from "./workflow-connections.ts";
import { lockVendorMutation } from "./vendor-policy.ts";

type Vendor = typeof vendors.$inferSelect;
export type VendorLifecycleAction = "activate" | "suspend" | "resume" | "delete" | "restore";
type ParentTransaction = Parameters<Parameters<ParentDb["transaction"]>[0]>[0];
const days = (count: number) => count * 86400000;

export const canInviteVendorOwner = (vendor: Pick<Vendor, "status" | "database_status">) =>
  vendor.database_status === "ready" && (vendor.status === "pending" || vendor.status === "active");

export async function ownerInvitationAccepted(db: Pick<ParentDb, "select">, vendorId: number) {
  const [accepted] = await db.select({ id: ownerActivations.id }).from(ownerActivations)
    .innerJoin(vendorOwners, eq(ownerActivations.owner_id, vendorOwners.uuid))
    .where(and(eq(vendorOwners.vendor_id, vendorId), isNotNull(ownerActivations.consumed_at))).limit(1);
  return Boolean(accepted);
}

export async function issueOwnerActivation(parent: ParentDb, adminUuid: string, ownerUuid: string, tokenHash: string,
  onIssued?: (tx: ParentTransaction, expiresAt: Date) => Promise<void>,
) {
  if (!/^[a-f0-9]{64}$/.test(tokenHash)) throw new DatabaseSetupError("Invalid activation digest.");
  return parent.transaction(async (tx) => {
    const [admin] = await tx.select({ uuid: platformAdmins.uuid }).from(platformAdmins)
      .where(eq(platformAdmins.uuid, adminUuid));
    if (!admin) throw new DatabaseSetupError("Platform administrator required.");
    const [owner] = await tx.select().from(vendorOwners).where(eq(vendorOwners.uuid, ownerUuid)).for("update");
    if (!owner) throw new DatabaseSetupError("Owner not found.");
    const [vendor] = await tx.select().from(vendors).where(eq(vendors.id, owner.vendor_id));
    if (!vendor || !canInviteVendorOwner(vendor) || await ownerInvitationAccepted(tx, vendor.id)) {
      throw new DatabaseSetupError("The vendor owner cannot be invited in the current state.");
    }
    const now = new Date();
    await tx.update(ownerActivations).set({ expires_at: now, updated_by: adminUuid })
      .where(and(eq(ownerActivations.owner_id, ownerUuid), isNull(ownerActivations.consumed_at), gt(ownerActivations.expires_at, now)));
    const [activation] = await tx.insert(ownerActivations).values({
      owner_id: ownerUuid, token_hash: tokenHash, expires_at: new Date(now.getTime() + 72 * 3600000), created_by: adminUuid,
    }).returning({ expiresAt: ownerActivations.expires_at });
    if (onIssued) await onIssued(tx, activation!.expiresAt);
    return activation!;
  });
}

export async function activateVendorOwner(
  parent: ParentDb, token: string, passwordHash: string,
  credentials: Parameters<typeof withVendorDatabase>[2],
  { mustChangePassword = false, activateWorkspace = true } = {},
) {
  if (!isPasswordHashed(passwordHash)) throw new DatabaseSetupError("A password hash is required.");
  const digest = hashToken(token);
  return parent.transaction(async (tx) => {
    const [activationOwner] = await tx.select({ owner: vendorOwners }).from(ownerActivations)
      .innerJoin(vendorOwners, eq(ownerActivations.owner_id, vendorOwners.uuid))
      .where(eq(ownerActivations.token_hash, digest));
    if (!activationOwner) throw new DatabaseSetupError("Activation link is invalid or expired.");
    const { owner } = activationOwner;
    await tx.select({ id: vendorOwners.id }).from(vendorOwners).where(eq(vendorOwners.id, owner.id)).for("update");
    const [activation] = await tx.select().from(ownerActivations).where(and(
      eq(ownerActivations.token_hash, digest), isNull(ownerActivations.consumed_at),
      gt(ownerActivations.expires_at, new Date()),
    )).for("update");
    const [vendor] = await tx.select().from(vendors).where(eq(vendors.id, owner.vendor_id)).for("update");
    if (!activation || !vendor || !canInviteVendorOwner(vendor)) {
      throw new DatabaseSetupError("Activation link is invalid or expired.");
    }
    await withVendorDatabase(tx, vendor.uuid, credentials, async (db) => {
      await db.transaction(async (tenantTx) => {
        const [account] = await tenantTx.select().from(users).where(eq(users.uuid, owner.uuid)).for("update");
        if (account?.role_code !== "VENDOR_OWNER") throw new DatabaseSetupError("Vendor owner account is unavailable.");
        // A retry after the tenant committed can finish the parent transition without changing the password twice.
        if (account.status === "active" && account.one_time_token?.purpose === "activation_receipt" &&
            account.one_time_token.hash === digest) return;
        if (account.status !== "invited") throw new DatabaseSetupError("Vendor owner account is already active.");
        await tenantTx.update(users).set({
          password: passwordHash, status: "active", must_change_password: mustChangePassword, updated_by: owner.uuid,
          one_time_token: { purpose: "activation_receipt", hash: digest, expires_at: activation.expires_at.toISOString() },
        }).where(eq(users.uuid, owner.uuid));
      });
    });
    await tx.update(ownerActivations).set({ consumed_at: new Date(), updated_by: owner.uuid })
      .where(eq(ownerActivations.id, activation.id));
    if (activateWorkspace && vendor.status === "pending") {
      await tx.update(vendors).set({ status: "active", updated_by: owner.uuid }).where(eq(vendors.id, vendor.id));
      await tx.insert(vendorLifecycleEvents).values({
        vendor_id: vendor.id, from_status: "pending", to_status: "active", reason: "Owner activation", created_by: owner.uuid,
      });
    }
    return { vendorUuid: vendor.uuid, ownerUuid: owner.uuid };
  });
}

export async function changeVendorStatus(
  parent: ParentDb, vendorUuid: string, adminUuid: string,
  action: VendorLifecycleAction, reason: string, now = new Date(),
  afterChange?: (tx: ParentTransaction, vendor: Vendor, nextStatus: Vendor["status"]) => Promise<void>,
) {
  const note = reason.trim();
  if (!note) throw new DatabaseSetupError("A lifecycle reason is required.");
  return parent.transaction(async (tx) => {
    const [admin] = await tx.select({ id: platformAdmins.id }).from(platformAdmins).where(eq(platformAdmins.uuid, adminUuid));
    if (!admin) throw new DatabaseSetupError("Platform administrator required.");
    const [identity] = await tx.select({ code: vendors.organization_code }).from(vendors).where(eq(vendors.uuid, vendorUuid));
    if (!identity) throw new DatabaseSetupError("Vendor not found.");
    await lockVendorMutation(tx, identity.code);
    const [vendor] = await tx.select().from(vendors).where(eq(vendors.uuid, vendorUuid)).for("update");
    if (!vendor) throw new DatabaseSetupError("Vendor not found.");
    let changes: Partial<Vendor>;
    if (action === "activate" && vendor.status === "pending" && vendor.database_status === "ready") {
      changes = { status: "active" };
    } else if (action === "suspend" && vendor.status === "active") {
      changes = { status: "suspended", suspended_at: now };
    } else if (action === "resume" && vendor.status === "suspended") {
      changes = { status: "active", suspended_at: null };
    } else if (action === "delete" && ["pending", "active", "suspended"].includes(vendor.status)) {
      changes = { status: "pending_deletion", restore_status: vendor.status, deleted_at: now, purge_after: new Date(now.getTime() + days(30)) };
    } else if (action === "restore" && vendor.status === "pending_deletion" && vendor.purge_after &&
        now < vendor.purge_after && vendor.restore_status && ["pending", "active", "suspended"].includes(vendor.restore_status)) {
      changes = { status: vendor.restore_status, deleted_at: null, purge_after: null, restore_status: null };
    } else throw new DatabaseSetupError("Vendor lifecycle action is unavailable in the current state.");
    await tx.update(vendors).set({ ...changes, updated_by: adminUuid }).where(eq(vendors.id, vendor.id));
    await tx.insert(vendorLifecycleEvents).values({
      vendor_id: vendor.id, from_status: vendor.status, to_status: changes.status!, reason: note, created_by: adminUuid,
    });
    if (afterChange) await afterChange(tx, vendor, changes.status!);
    return changes.status!;
  });
}
