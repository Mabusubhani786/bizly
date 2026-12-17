import { and, eq, isNotNull, ne } from "drizzle-orm";
import { orders, users } from "../../drizzle/schema.ts";
import { paymentRecords } from "../../drizzle/workflow-schema.ts";
import { uuidPattern } from "./sync-input.ts";
import { type ParentDb, type TradingDb, withVendorDatabase } from "./workflow-connections.ts";

/** The vendor and user UUIDs come from the authenticated session. */
export async function findVendorReceipt(
  parent: ParentDb,
  vendorUuid: string,
  credentials: Parameters<typeof withVendorDatabase>[2],
  userUuid: string,
  code: string,
) {
  if (!uuidPattern.test(code)) return undefined;

  return withVendorDatabase(parent, vendorUuid, credentials, async (db, vendor) => {
    if (vendor.status !== "active") return undefined;
    const [user] = await db.select({ id: users.uuid, role: users.role_code, locations: users.locations, revenueVisible: users.revenue_visible })
      .from(users).where(and(eq(users.uuid, userUuid), eq(users.status, "active")));
    if (!user || (user.role !== "VENDOR_OWNER" && user.role !== "VENDOR_STAFF")) return undefined;

    return readVendorReceipt(db, user, code);
  });
}

export async function readVendorReceipt(db: TradingDb, user: {
  id: string; role: typeof users.$inferSelect.role_code; locations: typeof users.$inferSelect.locations; revenueVisible: boolean;
}, code: string) {
  if (!uuidPattern.test(code)) return undefined;
  const [receipt] = await db.select({
    code: orders.receipt_code, number: orders.order_number, confirmedAt: orders.confirmed_at,
    orderType: orders.order_type, status: orders.status, settlementStatus: orders.payment_status,
    currencyCode: orders.currency_code, currencyExponent: orders.currency_exponent,
    location: orders.location, items: orders.items, totals: orders.totals, orderUuid: orders.uuid,
    payments: orders.payments, creator: orders.creator,
  }).from(orders).where(and(eq(orders.receipt_code, code), ne(orders.status, "draft"), isNotNull(orders.confirmed_at)));
  if (!receipt) return undefined;
  if (user.role === "VENDOR_STAFF" && !user.locations.some((location) => String(location.id) === String(receipt.location.id))) return undefined;
  if (user.role === "VENDOR_STAFF" && !user.revenueVisible && String(receipt.creator.id) !== user.id) return undefined;
  const { orderUuid, payments, creator: _creator, ...bill } = receipt;
  const devicePayments = await db.select({ method: paymentRecords.method }).from(paymentRecords)
    .where(eq(paymentRecords.order_id, orderUuid)).orderBy(paymentRecords.id);
  const methods = [...payments.filter((payment) => !payment.is_pay_later).map((payment) => payment.method),
    ...devicePayments.flatMap(({ method }) => method ? [method] : [])];
  return { ...bill, paymentMethods: [...new Set(methods)] };
}
