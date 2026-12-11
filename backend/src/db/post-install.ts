import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { client, db } from "../../drizzle/index.ts";
import { business, users } from "../../drizzle/schema.ts";
import { locations } from "../../drizzle/workflow-schema.ts";
import { hashPassword } from "../helper/password.helper.ts";

async function seed() {
  const accounts = [
    { name: "Bizly Admin", role_code: "SUPER_ADMIN", email: process.env.SUPER_ADMIN_EMAIL, password: process.env.SUPER_ADMIN_PASSWORD },
    { name: "Owner", role_code: "VENDOR_OWNER", email: process.env.OWNER_EMAIL, password: process.env.OWNER_PASSWORD },
  ] as const;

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

    for (const account of accounts) {
      const email = account.email?.trim().toLowerCase();
      if (!email) continue;
      const [existing] = await tx.select({ role: users.role_code }).from(users).where(eq(users.email, email)).limit(1);
      if (existing) {
        if (existing.role !== account.role_code) throw new Error("Seed email belongs to a different role: " + account.role_code);
        continue;
      }
      if (!account.password || account.password.length < 8) {
        throw new Error("Set a password of at least 8 characters for " + account.role_code + ".");
      }
      await tx.insert(users).values({
        name: account.name, email, role_code: account.role_code,
        password: await hashPassword(account.password), status: "active",
      }).onConflictDoNothing({ target: users.email });
    }
  });
  console.log("Postgres business and configured accounts are ready.");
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
