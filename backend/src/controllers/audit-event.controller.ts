import { and, gte, lt, sql } from "drizzle-orm";
import RestController, { RequestError } from "@/helper/rest.controller.ts";
import { auditEvents, users } from "../../drizzle/schema.ts";

function readDay(value: unknown) {
  if (value === undefined || value === "") return;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new RequestError("Use YYYY-MM-DD for audit dates.");
  }
  const time = new Date(value + "T00:00:00.000Z");
  if (!Number.isFinite(time.getTime()) || time.toISOString().slice(0, 10) !== value) {
    throw new RequestError("Invalid audit date.");
  }
  return time;
}

export default new RestController(auditEvents, {
  resource: "audit_events",
  searchable: ["action", "entity"],
  order: ["-created_time", "-id"],
  listFilter(filters) {
    const from = readDay(filters.from);
    const through = readDay(filters.through);
    const actor = filters.actor;
    delete filters.from;
    delete filters.through;
    delete filters.actor;
    if (from && through && from > through) throw new RequestError("Audit start date must precede the end date.");
    if (actor !== undefined && (typeof actor !== "string" || actor.length > 160)) {
      throw new RequestError("Invalid audit actor.");
    }
    const term = actor?.trim();
    if (through) through.setUTCDate(through.getUTCDate() + 1);
    return and(
      from ? gte(auditEvents.created_time, from) : undefined,
      through ? lt(auditEvents.created_time, through) : undefined,
      term ? sql`(${auditEvents.actor}->>'id' = ${term} or
        strpos(lower(${auditEvents.actor}->>'name'), lower(${term})) > 0 or exists (
          select 1 from ${users} where ${users.uuid}::text = ${auditEvents.actor}->>'id'
            and (strpos(lower(${users.name}), lower(${term})) > 0 or strpos(lower(${users.email}), lower(${term})) > 0)
        ))` : undefined,
    );
  },
});
