import { and, eq } from "drizzle-orm";
import { notifications, users } from "../../drizzle/schema.ts";
import { isUuid } from "../helper/rest.controller.ts";
import type { TradingTransaction } from "./workflow-connections.ts";

export async function recordCatalogCreation(
  tx: TradingTransaction,
  kind: "product" | "menu",
  record: { uuid: string; name: string; created_by: string },
) {
  if (!isUuid(record.created_by)) return;
  const [owner] = await tx.select({ uuid: users.uuid }).from(users).where(and(
    eq(users.uuid, record.created_by), eq(users.role_code, "VENDOR_OWNER"), eq(users.status, "active"),
  ));
  if (!owner) return;

  await tx.insert(notifications).values({
    user_id: owner.uuid,
    type: `${kind}_created`,
    text: `You created ${kind} “${record.name}”.`,
    ref: { kind, id: record.uuid },
    created_by: owner.uuid,
  });
}
