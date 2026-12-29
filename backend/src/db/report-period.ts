import { sql } from "drizzle-orm";
import { RequestError } from "../helper/request-error.ts";

export function reportPeriod(zone: string, weekStart: number, period: unknown) {
  const today = sql`(now() at time zone ${zone})::date`;
  const starts = {
    today,
    last_2_days: sql`${today} - 1`,
    last_7_days: sql`${today} - 6`,
    last_30_days: sql`${today} - 29`,
    this_week: sql`${today} - ((extract(dow from ${today})::int - ${weekStart} + 7) % 7)`,
    this_month: sql`date_trunc('month', ${today}::timestamp)::date`,
  };
  if (typeof period !== "string" || !Object.hasOwn(starts, period)) throw new RequestError("Invalid analytics period.");
  return { today, start: starts[period as keyof typeof starts] };
}
