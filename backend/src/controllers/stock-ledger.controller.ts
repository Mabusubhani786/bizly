import { inArray } from "drizzle-orm";
import RestController from "@/helper/rest.controller.ts";
import { getTradingDatabase } from "../../drizzle/index.ts";
import { orders, stockLedger } from "../../drizzle/schema.ts";
import { staffOrderLocation } from "../router/tenant-access.ts";

export default new RestController(stockLedger, {
  resource: "stock_ledger",
  searchable: ["reason"],
  order: ["-created_time"],
  filter(request) {
    const scope = staffOrderLocation(request);
    // Ledger rows without a linked order have no location to authorize.
    return scope ? inArray(stockLedger.order_id, getTradingDatabase().select({ uuid: orders.uuid }).from(orders).where(scope)) : undefined;
  },
});
