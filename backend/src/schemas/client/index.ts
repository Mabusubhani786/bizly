/**
 * Client (tenant) schemas — everything a vendor owns.
 *
 * These are deliberately NOT registered on the default connection. Each client
 * has its own database, so the same schema has to be compiled once per client
 * connection. Importing this module gives you the raw schemas; `src/db/client-db.ts`
 * compiles them onto the right connection.
 *
 * Note there is no `customer` schema here on purpose: the customer record lives
 * in the parent database and is the only thing tying a client database back to
 * the platform.
 */
import { categorySchema } from "./catalog/category.schema.ts";
import { locationSchema } from "./catalog/location.schema.ts";
import { menuSchema } from "./catalog/menu.schema.ts";
import { productSchema } from "./catalog/product.schema.ts";
import { pricingRuleSchema } from "./pricing/pricing-rule.schema.ts";
import { orderSchema } from "./orders/order.schema.ts";
import { paymentSchema } from "./orders/payment.schema.ts";
import { cancellationSchema } from "./orders/cancellation.schema.ts";
import { returnSchema } from "./orders/return.schema.ts";
import { stockLedgerSchema } from "./ops/stock-ledger.schema.ts";

/**
 * The 10 collections every client database gets, in dependency-friendly order.
 * `ref:` strings resolve lazily by model name, so order is only for readability.
 */
export const CLIENT_MODELS: [string, import("mongoose").Schema][] = [
  ["Location", locationSchema],
  ["Category", categorySchema],
  ["Product", productSchema],
  ["Menu", menuSchema],
  ["PricingRule", pricingRuleSchema],
  ["Order", orderSchema],
  ["Payment", paymentSchema],
  ["Cancellation", cancellationSchema],
  ["Return", returnSchema],
  ["StockLedger", stockLedgerSchema],
];

export default CLIENT_MODELS;