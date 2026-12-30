import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { client, db } from "../../drizzle/index.ts";
import { roleRows } from "../../drizzle/role-fields.ts";
import { business, roles } from "../../drizzle/schema.ts";
import { locations } from "../../drizzle/workflow-schema.ts";

async function seed() {
  await db.transaction(async (tx) => {
    await tx.insert(roles).values(roleRows("tenant")).onConflictDoNothing({ target: roles.id });
    await tx.insert(business).values({
      locations: [{
        id: randomUUID(), code: "LOC01", name: "Main",
        is_default: true, is_active: true, is_deleted: false,
      }],
    }).onConflictDoNothing({ target: business.business_key });

    const [profile] = await tx.select({ uuid: business.uuid, locations: business.locations })
      .from(business).where(eq(business.business_key, "business"));
    if (!profile) throw new Error("Business setup did not return a profile.");
    for (const location of profile.locations) {
      if (location.is_deleted || typeof location.id !== "string") continue;
      await tx.insert(locations).values({
        uuid: location.id, business_id: profile.uuid, code: location.code, name: location.name,
        is_default: location.is_default, is_active: location.is_active,
      }).onConflictDoNothing();
    }
  });
  console.log("Postgres business and default locations are ready.");
}

try {
  await seed();
} catch {
  console.error("Postgres setup failed. Check the connection and applied migrations.");
  process.exitCode = 1;
} finally {
  await client.end({ timeout: 5 });
}
