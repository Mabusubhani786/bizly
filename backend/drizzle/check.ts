import "dotenv/config";
import { users } from "./schema.ts";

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
        uuid: users.uuid,
        created_time: users.created_time,
        updated_time: users.updated_time,
        created_by: users.created_by,
        updated_by: users.updated_by,
      }).from(users).limit(1);
      console.log("Postgres connection and users identity and audit columns verified.");
    } finally {
      await client.end({ timeout: 5 });
    }
  } catch {
    console.error("Could not query users. Check DATABASE_URL and whether the migration has been applied.");
    process.exitCode = 1;
  }
}
