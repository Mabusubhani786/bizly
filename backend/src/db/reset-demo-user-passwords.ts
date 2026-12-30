import "dotenv/config";
import { parseArgs } from "node:util";
import { hashPassword } from "../helper/password.helper.ts";
import { ClusterConnections, databaseErrorCode, DatabaseSetupError, PARENT_DATABASE, validateVendorCode, withClusterLock } from "./database-address.ts";
import { demoUserPassword } from "./demo-user-password.ts";

async function resetPasswords(connections: ClusterConnections, code: string) {
  await withClusterLock(connections, null, async (catalog) => {
    const parent = connections.connect(PARENT_DATABASE);
    try {
      const [target] = await parent<{ name: string }[]>`
        select vendor_name as name from public.vendor
        where organization_code = ${code} and status = 'active' and database_status = 'ready'
      `;
      if (!target) throw new DatabaseSetupError("Active demo organization not found.");
      const [entry] = await catalog<{ marker: string | null; demo: boolean }[]>`
        select shobj_description(d.oid, 'pg_database') as marker,
          exists (select 1 from pg_db_role_setting s where s.setdatabase = d.oid
            and s.setrole = 0 and 'bizly.local_demo=on' = any(s.setconfig)) as demo
        from pg_database d where d.datname = ${target.name}
      `;
      if (entry?.marker !== "bizly-managed:" + target.name) throw new DatabaseSetupError("Database is missing its Bizly management marker.");
      if (!entry.demo) throw new DatabaseSetupError("The target must be provisioned with --local-demo.");
      const demo = connections.connect(target.name);
      try {
        const [identity] = await demo<{ name: string; code: string | null }[]>`
          select current_database() as name,
            (select organization_code from public.business where business_key = 'business') as code
        `;
        if (identity?.name !== target.name || identity.code !== code) {
          throw new DatabaseSetupError("The target does not match the demo organization.");
        }

        const count = await demo.begin(async (tx) => {
          await tx`set local lock_timeout = '5s'`;
          const accounts = await tx<{ uuid: string }[]>`
            select uuid from public."user" where status = 'active' and role_code in ('VENDOR_OWNER', 'VENDOR_STAFF')
            order by id for update
          `;
          for (const { uuid } of accounts) {
            const hash = await hashPassword(demoUserPassword);
            await tx`update public."user" set password = ${hash}, one_time_token = null,
              failed_login_count = 0, locked_until = null where uuid = ${uuid}`;
            await tx`update public.user_auth_token set is_revoked = true, revoked_at = now()
              where user_id = ${uuid} and not is_revoked`;
          }
          return accounts.length;
        });
        console.log(`${code}: reset ${count} active demo accounts and revoked their sessions.`);
      } finally {
        await demo.end({ timeout: 5 });
      }
    } finally {
      await parent.end({ timeout: 5 });
    }
  });
}

async function main() {
  const { values } = parseArgs({ options: {
    help: { type: "boolean" }, organization: { type: "string" }, confirm: { type: "string" },
  } });
  if (values.help) {
    console.log("node --import tsx src/db/reset-demo-user-passwords.ts --organization CODE --confirm CODE resets a marked local demo organization.");
    return;
  }
  if (!values.organization || values.confirm !== values.organization) {
    throw new DatabaseSetupError("Supply --organization and an exact matching --confirm.");
  }
  const connections = ClusterConnections.fromEnv(process.env);
  const url = new URL(connections.urlFor(PARENT_DATABASE));
  if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || url.searchParams.has("host")) {
    throw new DatabaseSetupError("Demo password reset requires a loopback PostgreSQL host.");
  }
  await resetPasswords(connections, validateVendorCode(values.organization));
}

main().catch((error: unknown) => {
  console.error(error instanceof DatabaseSetupError ? error.message : databaseErrorCode(error) ?? "Demo password reset failed.");
  process.exitCode = 1;
});
