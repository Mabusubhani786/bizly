import "dotenv/config";
import { roleRows } from "./role-fields.ts";
import { roles, users } from "./schema.ts";

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl || databaseUrl.includes("[YOUR-PASSWORD]")) {
  console.error("Set DATABASE_URL to a complete Postgres URI in backend/.env.");
  process.exitCode = 1;
} else {
  try {
    const { client, db } = await import("./index.ts");
    try {
      await db.select({
        id: users.id,
        role_code: users.role_code,
        role_id: users.role_id,
        role_name: users.role_name,
        uuid: users.uuid,
        created_time: users.created_time,
        updated_time: users.updated_time,
        created_by: users.created_by,
        updated_by: users.updated_by,
      }).from(users).limit(1);
      const catalog = await db.select({ id: roles.id, role_code: roles.role_code, role_name: roles.role_name }).from(roles);
      for (const expected of roleRows("tenant")) {
        if (!catalog.some(role => role.id === expected.id && role.role_code === expected.role_code && role.role_name === expected.role_name)) {
          throw new Error("The trading role catalog is missing " + expected.role_code + ".");
        }
      }
      console.log('Postgres connection, role catalog and "user" identity, role and audit columns verified.');
    } finally {
      await client.end({ timeout: 5 });
    }
  } catch {
    console.error('Could not verify the trading role catalog or "user" table columns. Check DATABASE_URL and the trading migrations.');
    process.exitCode = 1;
  }
}
