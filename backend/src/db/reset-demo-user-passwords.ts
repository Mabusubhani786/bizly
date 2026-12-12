import "dotenv/config";
import { parseArgs } from "node:util";
import { hashPassword, verifyPassword } from "../helper/password.helper.ts";
import { ClusterConnections, databaseErrorCode, DatabaseSetupError, PARENT_DATABASE, withClusterLock } from "./database-address.ts";
import { demoUserPassword } from "./demo-user-password.ts";

type UserPassword = { uuid: string; password: string | null };
type PasswordChange = { uuid: string; previousPassword: string | null; hash: string };
type DatabaseReset = { name: string; client: ReturnType<ClusterConnections["connect"]>; changes: PasswordChange[] };

async function resetPasswords(connections: ClusterConnections) {
  await withClusterLock(connections, null, async (catalog) => {
    const parent = connections.connect(PARENT_DATABASE);
    const clients = [parent];
    let database = PARENT_DATABASE;
    try {
      const [identity] = await parent<{ name: string }[]>`select current_database() as name`;
      if (identity?.name !== PARENT_DATABASE) throw new DatabaseSetupError("Unexpected parent database identity.");

      const vendors = await parent<{ name: string; code: string; ready: boolean }[]>`
        select vendor_name as name, organization_code as code, database_status = 'ready' as ready
        from public.vendor where status <> 'purged' order by vendor_name
      `;
      const targets = [{ name: PARENT_DATABASE, code: null, ready: true }, ...vendors];
      const resets: DatabaseReset[] = [];

      for (const { name, code, ready } of targets) {
        database = name;
        const [entry] = await catalog<{ marker: string | null }[]>`
          select shobj_description(oid, 'pg_database') as marker from pg_database where datname = ${name}
        `;
        if (!entry && !ready) continue;
        if (entry?.marker !== "bizly-managed:" + name) throw new DatabaseSetupError("Database is missing its Bizly management marker.");

        const client = code ? connections.connect(name) : parent;
        if (code) {
          clients.push(client);
          const [layout] = await client<{ name: string; hasUsers: boolean }[]>`
            select current_database() as name, to_regclass('public."user"') is not null as "hasUsers"
          `;
          if (layout?.name !== name) throw new DatabaseSetupError("Unexpected vendor database identity.");
          if (!layout.hasUsers && !ready) continue;
          const [profile] = await client<{ code: string | null }[]>`
            select organization_code as code from public.business where business_key = 'business'
          `;
          if (profile?.code !== code) throw new DatabaseSetupError("Vendor database does not match its registry entry.");
        }

        const rows = await client<UserPassword[]>`select uuid, password from public."user" order by id`;
        const changes: PasswordChange[] = [];
        for (const row of rows) {
          if (row.password && await verifyPassword(demoUserPassword, row.password)) continue;
          changes.push({ uuid: row.uuid, previousPassword: row.password, hash: await hashPassword(demoUserPassword) });
        }
        resets.push({ name, client, changes });
      }

      for (const { name, client, changes } of resets) {
        database = name;
        if (changes.length) {
          await client.begin(async (tx) => {
            await tx`set local lock_timeout = '5s'`;
            for (const { uuid, previousPassword, hash } of changes) {
              const [updated] = await tx`update public."user" set password = ${hash}
                where uuid = ${uuid} and password is not distinct from ${previousPassword} returning id`;
              if (!updated) throw new DatabaseSetupError("A user changed during the reset. Rerun the command to finish.");
            }
          });
        }
        const stored = await client<UserPassword[]>`select uuid, password from public."user"`;
        for (const row of stored) {
          if (!row.password || !await verifyPassword(demoUserPassword, row.password)) {
            throw new DatabaseSetupError("A stored password did not match. Rerun the command to finish.");
          }
        }
        console.log(`${name}: updated ${changes.length}, verified ${stored.length} user passwords.`);
      }
    } catch (error) {
      const detail = error instanceof DatabaseSetupError ? error.message : databaseErrorCode(error) ?? "database operation failed";
      throw new DatabaseSetupError(`${database}: ${detail}`);
    } finally {
      await Promise.allSettled(clients.map((client) => client.end({ timeout: 5 })));
    }
  });
}

async function main() {
  const { values } = parseArgs({ options: { help: { type: "boolean" } } });
  if (values.help) {
    console.log("npm run db:passwords:demo resets Bizly application user passwords in the configured demo cluster.");
    return;
  }
  await resetPasswords(ClusterConnections.fromEnv(process.env));
}

main().catch((error: unknown) => {
  console.error(error instanceof DatabaseSetupError ? error.message : "Demo password reset failed.");
  process.exitCode = 1;
});
