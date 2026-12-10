/**
 * The schema registry (SCHEMA.md §2).
 *
 * Single business, single database. Importing this registers all 12 models on the
 * default connection — there is no parent/client split and no `useDb()` any more.
 *
 * The old layout kept `parent/` (platform) and `client/` (per-tenant) in
 * separate directories, because a vendor owned a whole database. That is gone:
 * `customer`, `plan`, `role`, `location`, `payment`, `cancellation` and `return`
 * no longer exist as collections — the first three are gone as concepts and the
 * last four are embedded in `business` and `order`.
 */

export { Business, BUSINESS_ID, MAX_LOCATIONS } from "./business.schema.ts";
export type { IBusiness, IBusinessLocation } from "./business.schema.ts";

export { User, USER_STATUS, MAX_FAILED_LOGINS, LOCK_MINUTES, GRANTABLE_PERMISSIONS } from "./user.schema.ts";
export type { IUser, IOneTimeToken, UserStatus } from "./user.schema.ts";

export { UserAuthToken } from "./user-auth-token.schema.ts";
export type { IUserAuthToken } from "./user-auth-token.schema.ts";

export { Category } from "./category.schema.ts";
export type { ICategory } from "./category.schema.ts";

export { Product } from "./product.schema.ts";
export type { IProduct } from "./product.schema.ts";

export { Menu, generatePublicToken } from "./menu.schema.ts";
export type { IMenu, IMenuItem } from "./menu.schema.ts";

export {
  PricingRule,
  RULE_KINDS,
  ORDER_TYPES,
  VALUE_TYPES,
  APPLIES_TO,
} from "./pricing-rule.schema.ts";
export type {
  IPricingRule,
  IPricingRuleTarget,
  RuleKind,
  OrderType,
  TargetKind,
} from "./pricing-rule.schema.ts";

export {
  Order,
  ORDER_STATUS,
  PAYMENT_STATUS,
  MAX_PAYMENTS_PER_ORDER,
  MAX_RETURNS_PER_ORDER,
} from "./order.schema.ts";
export type {
  IOrder,
  IOrderItem,
  IAppliedRule,
  IPaymentEntry,
  ICancellation,
  IReturnEntry,
  OrderStatus,
} from "./order.schema.ts";

export { StockLedger, STOCK_REASONS } from "./stock-ledger.schema.ts";
export type { IStockLedgerEntry, StockReason } from "./stock-ledger.schema.ts";

export { Notification, NOTIFICATION_TYPES, NOTIFICATION_TTL_DAYS } from "./notification.schema.ts";
export type { INotification, NotificationType } from "./notification.schema.ts";

export { AuditEvent, AUDIT_ACTIONS } from "./audit-event.schema.ts";
export type { IAuditEvent, AuditAction } from "./audit-event.schema.ts";

export { Counter, counterId } from "./counter.schema.ts";
export type { ICounter } from "./counter.schema.ts";

export * from "./shared/fields.ts";
export { immutableDocument } from "./shared/immutable.ts";
