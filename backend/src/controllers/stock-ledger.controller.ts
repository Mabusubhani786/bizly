import RestController from "@/helper/rest.controller.ts";
import StockLedger, {
  type IStockLedgerEntry,
} from "@/schemas/stock-ledger.schema.ts";

/**
 * Append-only history (SCHEMA.md §9). `readOnly` makes POST/PUT/DELETE return 405,
 * so the ledger cannot be rewritten even by a mistake in a route registration.
 * The router also mounts only GET for this collection — the guard is a backstop,
 * not the primary defence.
 */
class StockLedgerController extends RestController<
  IStockLedgerEntry,
  Partial<IStockLedgerEntry>
> {
  protected override readonly model = StockLedger;
  protected override get readOnly(): boolean {
    return true;
  }

  protected override getSearchFields(): string[] {
    return ["reason"];
  }

  constructor() {
    super({
      tableName: "stock_ledger",
      schema: "stock_ledger",
      lookupID: "_id",
      searchAble: true,
      orderBy: "-created_date",
    });
  }
}

export default new StockLedgerController();