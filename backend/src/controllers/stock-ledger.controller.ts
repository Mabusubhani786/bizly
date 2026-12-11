import RestController from "@/helper/rest.controller.ts";
import { stockLedger } from "../../drizzle/schema.ts";

export default new RestController(stockLedger, {
  resource: "stock_ledger",
  searchable: ["reason"],
  order: ["-created_time"],
});
