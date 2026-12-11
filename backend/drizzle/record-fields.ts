import { serial, text, timestamp, uuid } from "drizzle-orm/pg-core";

export const recordFields = () => ({
  id: serial().primaryKey(),
  uuid: uuid().defaultRandom().notNull().unique(),
  created_time: timestamp({ withTimezone: true }).defaultNow().notNull(),
  updated_time: timestamp({ withTimezone: true }).defaultNow().notNull().$onUpdate(() => new Date()),
  created_by: text().default("system").notNull(),
  updated_by: text().default("system").notNull(),
});
