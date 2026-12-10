import RestController from "@/helper/rest.controller.ts";
import AuditEvent, { type IAuditEvent } from "@/schemas/audit-event.schema.ts";

/**
 * Append-only history (SCHEMA.md §9.3). Read-only for the same reason as
 * `stock_ledger`: an audit trail you can edit is not an audit trail. No TTL on
 * this collection either — it is the permanent record.
 */
class AuditEventController extends RestController<
  IAuditEvent,
  Partial<IAuditEvent>
> {
  protected override readonly model = AuditEvent;
  protected override get readOnly(): boolean {
    return true;
  }

  protected override getSearchFields(): string[] {
    return ["action", "entity_type"];
  }

  constructor() {
    super({
      tableName: "audit_events",
      schema: "audit_events",
      lookupID: "_id",
      searchAble: true,
      orderBy: "-created_date",
    });
  }
}

export default new AuditEventController();