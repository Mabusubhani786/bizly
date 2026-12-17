import { and, desc, eq, gt, inArray, isNull, lte, ne, sql } from "drizzle-orm";
import { business, categories, menus, pricingRules, products, users } from "../../drizzle/schema.ts";
import { devices, deviceUsers, locations, stockBalances, syncReceipts, workspaceSnapshots } from "../../drizzle/workflow-schema.ts";
import { DatabaseSetupError } from "./database-address.ts";
import type { TradingDb, TradingTransaction } from "./workflow-connections.ts";

const MAX_OFFLINE_APPROVAL_MS = 7 * 86_400_000;

async function requireOwner(tx: TradingTransaction, ownerUuid: string) {
  const [owner] = await tx.select({ id: users.id }).from(users).where(and(
    eq(users.uuid, ownerUuid), eq(users.role_code, "VENDOR_OWNER"), eq(users.status, "active"),
  ));
  if (!owner) throw new DatabaseSetupError("An active vendor Owner is required.");
}

export async function registerDevice(db: TradingDb, userUuid: string, locationUuid: string, name: string) {
  const label = name.trim();
  if (!label || label.length > 200) throw new DatabaseSetupError("A valid device name is required.");
  return db.transaction(async (tx) => {
    const [user] = await tx.select().from(users).where(eq(users.uuid, userUuid));
    const [location] = await tx.select().from(locations).where(and(
      eq(locations.uuid, locationUuid), eq(locations.is_active, true),
    ));
    if (!user || user.status !== "active" || !location ||
        (user.role_code !== "VENDOR_OWNER" && !user.locations.some((item) => item.id === locationUuid))) {
      throw new DatabaseSetupError("Active user and assigned location are required.");
    }
    const [device] = await tx.insert(devices).values({
      name: label, location_id: locationUuid, created_by: userUuid,
    }).returning();
    return device!;
  });
}

export async function approveDevice(db: TradingDb, ownerUuid: string, deviceUuid: string, userUuids: string[], offlineUntil: Date) {
  const now = new Date();
  const uniqueUsers = [...new Set(userUuids)];
  if (!uniqueUsers.length || !Number.isFinite(offlineUntil.getTime()) || offlineUntil <= now) {
    throw new DatabaseSetupError("An approved device needs assigned users and a future offline expiry.");
  }
  if (offlineUntil.getTime() - now.getTime() > MAX_OFFLINE_APPROVAL_MS) {
    throw new DatabaseSetupError("Device approval cannot exceed seven days.");
  }
  return db.transaction(async (tx) => {
    await requireOwner(tx, ownerUuid);
    const [device] = await tx.select().from(devices).where(eq(devices.uuid, deviceUuid)).for("update");
    if (device?.status !== "pending") throw new DatabaseSetupError("Only pending devices can be approved.");
    const accounts = await tx.select().from(users).where(and(inArray(users.uuid, uniqueUsers), eq(users.status, "active")));
    if (accounts.length !== uniqueUsers.length || accounts.some((user) =>
      user.role_code !== "VENDOR_OWNER" && !user.locations.some((location) => location.id === device.location_id))) {
      throw new DatabaseSetupError("Assign only active users who can use this location.");
    }
    await tx.insert(deviceUsers).values(uniqueUsers.map((userUuid) => ({
      device_id: deviceUuid, user_id: userUuid, offline_until: offlineUntil, created_by: ownerUuid,
    })));
    await tx.update(devices).set({ status: "active", approved_by: ownerUuid, approved_at: now, updated_by: ownerUuid })
      .where(eq(devices.uuid, deviceUuid));
  });
}

export async function createWorkspaceSnapshot(db: TradingDb, ownerUuid: string, locationUuid: string, onlyIfChanged = false) {
  return db.transaction(async (tx) => {
    await requireOwner(tx, ownerUuid);
    const [location] = await tx.select().from(locations).where(and(
      eq(locations.uuid, locationUuid), eq(locations.is_active, true),
    )).for("update");
    if (!location) throw new DatabaseSetupError("Active location required.");
    const [latest] = await tx.select({ uuid: workspaceSnapshots.uuid, version: workspaceSnapshots.version }).from(workspaceSnapshots)
      .where(eq(workspaceSnapshots.location_id, locationUuid)).orderBy(desc(workspaceSnapshots.version)).limit(1);
    const [settings] = await tx.select({
      currency_code: business.currency_code, currency_exponent: business.currency_exponent,
      timezone: business.timezone, negative_stock_policy: business.negative_stock_policy, return_window_days: business.return_window_days,
      payment_methods: business.payment_methods, receipt_header: business.receipt_header, receipt_footer: business.receipt_footer,
    }).from(business).where(eq(business.uuid, location.business_id));
    const catalog = await tx.select({
      id: products.id, uuid: products.uuid, name: products.name, is_available: products.is_available, price_minor: products.price_minor,
      track_inventory: products.track_inventory, is_taxable: products.is_taxable, category_refs: products.categories,
      variant_name: products.variant_name, stock_unit: products.stock_unit, units_per_sale: products.units_per_sale,
    }).from(products).where(eq(products.is_deleted, false)).orderBy(products.uuid);
    const activeCategories = await tx.select().from(categories)
      .where(and(eq(categories.is_deleted, false), eq(categories.is_active, true))).orderBy(categories.uuid);
    const activeMenus = await tx.select({ uuid: menus.uuid, name: menus.name, items: menus.items, schedule: menus.schedule }).from(menus)
      .where(and(eq(menus.is_deleted, false), eq(menus.is_active, true))).orderBy(menus.uuid);
    const rules = await tx.select().from(pricingRules).where(and(eq(pricingRules.is_deleted, false), eq(pricingRules.is_active, true)))
      .orderBy(pricingRules.uuid);
    const payload = { settings, products: catalog, categories: activeCategories, menus: activeMenus, rules };
    if (onlyIfChanged && latest) {
      const [unchanged] = await tx.select().from(workspaceSnapshots).where(and(
        eq(workspaceSnapshots.uuid, latest.uuid), sql`${workspaceSnapshots.payload} - 'stock' = ${JSON.stringify(payload)}::jsonb`,
      ));
      if (unchanged) return unchanged;
    }
    const stock = await tx.select({ product_id: stockBalances.product_id, quantity: stockBalances.quantity })
      .from(stockBalances).where(eq(stockBalances.location_id, locationUuid));
    const [snapshot] = await tx.insert(workspaceSnapshots).values({
      location_id: locationUuid, version: (latest?.version ?? 0) + 1, created_by: ownerUuid,
      payload: { ...payload, stock },
    }).returning();
    return snapshot!;
  });
}

export async function refreshDeviceSnapshots(db: TradingDb) {
  const [owner] = await db.select({ uuid: users.uuid }).from(users)
    .where(and(eq(users.role_code, "VENDOR_OWNER"), eq(users.status, "active"))).orderBy(users.id).limit(1);
  if (!owner) return;
  const sites = await db.selectDistinct({ uuid: locations.uuid }).from(locations)
    .innerJoin(devices, eq(devices.location_id, locations.uuid))
    .where(and(eq(locations.is_active, true), eq(devices.status, "active")));
  for (const site of sites) await createWorkspaceSnapshot(db, owner.uuid, site.uuid, true);
}

export async function confirmDeviceSnapshot(db: TradingDb, deviceUuid: string, userUuid: string, snapshotUuid: string) {
  return db.transaction(async (tx) => {
    const [device] = await tx.select().from(devices).where(eq(devices.uuid, deviceUuid)).for("update");
    const [assignment] = await tx.select().from(deviceUsers).where(and(
      eq(deviceUsers.device_id, deviceUuid), eq(deviceUsers.user_id, userUuid),
    ));
    const [user] = await tx.select({ status: users.status, role: users.role_code, locations: users.locations })
      .from(users).where(eq(users.uuid, userUuid));
    const [location] = device ? await tx.select({ active: locations.is_active })
      .from(locations).where(eq(locations.uuid, device.location_id)) : [];
    if (device?.status !== "active" || user?.status !== "active" || !assignment ||
        assignment.revoked_at || assignment.offline_until <= new Date() || !location?.active ||
        (user.role !== "VENDOR_OWNER" && !user.locations.some(({ id }) => id === device.location_id))) {
      throw new DatabaseSetupError("This user cannot prepare the device.");
    }
    const [snapshot] = await tx.select({ uuid: workspaceSnapshots.uuid, version: workspaceSnapshots.version })
      .from(workspaceSnapshots).where(eq(workspaceSnapshots.location_id, device.location_id))
      .orderBy(desc(workspaceSnapshots.version)).limit(1);
    if (snapshot?.uuid !== snapshotUuid) throw new DatabaseSetupError("The device has not acknowledged the current snapshot.");
    await tx.update(devices).set({ snapshot_id: snapshotUuid, ready_at: device.ready_at ?? new Date(), updated_by: userUuid })
      .where(eq(devices.id, device.id));
  });
}

export async function readDeviceSnapshot(db: TradingDb, deviceUuid: string, userUuid: string) {
  return db.transaction(async tx => {
    const [snapshot] = await tx.select({
      uuid: workspaceSnapshots.uuid, version: workspaceSnapshots.version, payload: workspaceSnapshots.payload,
      location_id: workspaceSnapshots.location_id, offline_until: deviceUsers.offline_until,
      stock_watermark: devices.last_resolved_sequence,
    }).from(devices)
      .innerJoin(deviceUsers, eq(deviceUsers.device_id, devices.uuid))
      .innerJoin(users, eq(users.uuid, deviceUsers.user_id))
      .innerJoin(locations, eq(locations.uuid, devices.location_id))
      .innerJoin(workspaceSnapshots, eq(workspaceSnapshots.location_id, devices.location_id))
      .where(and(eq(devices.uuid, deviceUuid), eq(devices.status, "active"), eq(users.uuid, userUuid),
        eq(users.status, "active"), eq(locations.is_active, true), isNull(deviceUsers.revoked_at),
        gt(deviceUsers.offline_until, new Date())))
      .orderBy(desc(workspaceSnapshots.version)).limit(1);
    if (!snapshot) return undefined;
    const stock = await tx.select({ product_id: stockBalances.product_id, quantity: stockBalances.quantity })
      .from(stockBalances).where(eq(stockBalances.location_id, snapshot.location_id));
    const held = await tx.select({ sequence: syncReceipts.sequence }).from(syncReceipts).where(and(
      eq(syncReceipts.device_id, deviceUuid), lte(syncReceipts.sequence, snapshot.stock_watermark), ne(syncReceipts.status, "applied"),
    ));
    const payload: Record<string, unknown> = { ...snapshot.payload, stock };
    return { ...snapshot, payload, held_stock_sequences: held.map(row => row.sequence) };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}
