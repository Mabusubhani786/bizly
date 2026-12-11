import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { client, db } from "../../drizzle/index.ts";
import { business, users } from "../../drizzle/schema.ts";
import { locations } from "../../drizzle/workflow-schema.ts";
import { hashPassword } from "../helper/password.helper.ts";

async function seed() {
  const email = process.env.OWNER_EMAIL?.trim().toLowerCase();
  const password = process.env.OWNER_PASSWORD;

  await db.transaction(async (tx) => {
    await tx.insert(business).values({
      payment_methods: [{ label: "Cash", is_active: true }],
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

    if (!email) return;
    const [existing] = await tx.select({ role: users.role_code }).from(users).where(eq(users.email, email)).limit(1);
    if (existing) {
      if (existing.role !== "VENDOR_OWNER") throw new Error("Seed email belongs to a different role: VENDOR_OWNER");
      return;
    }
    if (!password || password.length < 8) throw new Error("Set a password of at least 8 characters for VENDOR_OWNER.");
    await tx.insert(users).values({
      name: "Owner", email, role_code: "VENDOR_OWNER", password: await hashPassword(password), status: "active",
    }).onConflictDoNothing({ target: users.email });
  });
  console.log("Postgres business and any configured Owner are ready.");
}

try {
  await seed();
} catch (error) {
  const message = error instanceof Error ? error.message : "";
  if (message.startsWith("Set a password") || message.startsWith("Seed email")) console.error(message);
  else console.error("Postgres setup failed. Check the connection and applied migrations.");
  process.exitCode = 1;
} finally {
  await client.end({ timeout: 5 });
}
