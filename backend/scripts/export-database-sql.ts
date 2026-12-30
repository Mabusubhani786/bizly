import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import * as parentSchema from "../drizzle/parent/schema.ts";
import * as vendorSchema from "../drizzle/schema.ts";
import * as workflowSchema from "../drizzle/workflow-schema.ts";
import postInstallConfig from "../drizzle/post-install.json" with { type: "json" };
import { applyColumnLayout } from "../src/db/column-layout.ts";
import { readPostInstallPlans } from "../src/db/post-install-plans.ts";

const backend = fileURLToPath(new URL("../", import.meta.url));
const check = process.argv.includes("--check");
const bin = process.env.PG_BIN ?? execFileSync("pg_config", ["--bindir"], { encoding: "utf8" }).trim();
// Always run against an isolated Unix socket. Do not inherit connection settings.
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("PG")));
const scratch = mkdtempSync("/tmp/bizly-sql-");
const data = join(scratch, "data");
const username = "bizly_schema";
const connection = ["--host", scratch, "--port", "5432", "--username", username];
const snapshots = [
  { name: "parent", schema: parentSchema, migrations: "drizzle/parent/migrations" },
  { name: "vendor", schema: { ...vendorSchema, ...workflowSchema }, migrations: "drizzle/migrations" },
];
const vendorNamespaces = ["auth", "drizzle", "extensions", "graphql", "graphql_public", "pgbouncer", "realtime", "storage", "vault"];

function run(command: string, args: string[], input?: string) {
  return execFileSync(join(bin, command), args, { env, encoding: "utf8", ...(input === undefined ? {} : { input }) });
}

function dump(database: string, vendor: boolean) {
  const schemas = vendor ? ["public", ...vendorNamespaces] : ["public"];
  return run("pg_dump", [...connection, "--dbname", database, "--schema-only",
    ...schemas.map(schema => "--schema=" + schema), "--strict-names",
    ...(vendor ? ["--exclude-table=drizzle.__drizzle_migrations", "--exclude-table=drizzle.__drizzle_migrations_id_seq"] : []),
    "--no-owner", "--no-privileges", "--restrict-key=BizlySchemaExport"])
    .replace(/^-- Dumped (?:from database|by pg_dump) version .*\n/gm, "")
    .replace(/^CREATE SCHEMA public;$/m, "CREATE SCHEMA IF NOT EXISTS public;");
}

function seedParentPlans(schemaSql: string) {
  const quote = (value: string) => "'" + value.replaceAll("'", "''") + "'";
  const plans = readPostInstallPlans(postInstallConfig.plans);
  const columns = Object.keys(plans[0]!).join(", ");
  const rows = plans.map(plan =>
    `    (${Object.values(plan).map(value => typeof value === "string" ? quote(value) : value ?? "NULL").join(", ")})`).join(",\n");
  const seed = "-- Default plans from drizzle/post-install.json.\n\n"
    + `INSERT INTO public.plan (${columns}) VALUES\n`
    + rows + "\nON CONFLICT DO NOTHING;\n\n";
  return schemaSql.replace("--\n-- PostgreSQL database dump complete", () => seed + "--\n-- PostgreSQL database dump complete");
}

function inlineConstraints(sql: string) {
  const blocks = sql.split(/(?=^--\n-- Name: .*; Type: .*; Schema: .*; Owner: .*\n--$)/m);
  const tables = new Map<string, { block: string; constraints: string[]; references: Set<string> }>();
  for (const block of blocks) {
    const table = /^CREATE TABLE (\S+) \($/m.exec(block)?.[1];
    if (table) tables.set(table, { block, constraints: [], references: new Set() });
  }

  const remaining = blocks.filter(block => {
    if (!/^-- Name: .*; Type: (?:FK )?CONSTRAINT; Schema: public;/m.test(block)) return true;
    const constraint = /^ALTER TABLE ONLY (\S+)\n    ADD (CONSTRAINT [\s\S]+?);\s*$/m.exec(block);
    const table = constraint && tables.get(constraint[1]!);
    if (!constraint || !table) throw new Error("Unexpected constraint in the PostgreSQL schema dump.");
    const definition = constraint[2]!;
    table.constraints.push(definition);
    if (definition.includes(" FOREIGN KEY ")) {
      const target = / REFERENCES ([^(\s]+)\s*\(/.exec(definition)?.[1];
      if (!target || !tables.has(target)) throw new Error(`Cannot resolve the reference for ${definition}.`);
      if (target !== constraint[1]) table.references.add(target);
    }
    return false;
  });

  // PostgreSQL requires referenced tables and their unique keys to exist at CREATE TABLE time.
  const ordered: string[] = [];
  const created = new Set<string>();
  while (created.size < tables.size) {
    const ready = [...tables].find(([name, table]) =>
      !created.has(name) && [...table.references].every(reference => created.has(reference)));
    if (!ready) throw new Error("The schema contains a foreign-key cycle that requires a separate constraint.");
    const [name, { block, constraints }] = ready;
    created.add(name);
    ordered.push(constraints.length ? block.replace(/\n\);\s*$/, `,\n    ${constraints.join(",\n    ")}\n);\n\n\n`) : block);
  }

  const tableBlocks = new Set([...tables.values()].map(table => table.block));
  const first = remaining.findIndex(block => tableBlocks.has(block));
  const result = [...remaining.slice(0, first), ...ordered, ...remaining.slice(first).filter(block => !tableBlocks.has(block))].join("");
  if (/^\s*ADD CONSTRAINT\b/m.test(result)) throw new Error("The SQL export still has a separate constraint.");
  return result;
}

let started = false;
try {
  run("initdb", ["-D", data, "--username", username, "--auth-local=trust", "--auth-host=reject", "--no-locale", "--encoding=UTF8"]);
  run("pg_ctl", ["-D", data, "-l", join(scratch, "postgres.log"), "-o", `-h '' -k ${scratch}`, "-w", "start"]);
  started = true;

  for (const { name, schema, migrations } of snapshots) {
    run("createdb", [...connection, name]);
    const client = postgres({ host: scratch, port: 5432, username, database: name, max: 1, onnotice() {} });
    try {
      await migrate(drizzle(client), { migrationsFolder: join(backend, migrations) });
      await applyColumnLayout(client, schema);
    } finally {
      await client.end();
    }

    const schemaSql = dump(name, name === "vendor");
    const definitions = inlineConstraints(schemaSql);
    const sql = `-- Bizly ${name} database schema. Generated by npm run db:sql:export.\n`
      + "-- Restore into an empty database for schema inspection. Use Drizzle provisioning for application setup.\n\n"
      + (name === "parent" ? seedParentPlans(definitions) : definitions);
    const restored = `${name}_restored`;
    run("createdb", [...connection, restored]);
    run("psql", [...connection, "--dbname", restored, "--no-psqlrc", "--set", "ON_ERROR_STOP=1",
      "--single-transaction", "--file", "-"], sql);
    if (schemaSql !== dump(restored, name === "vendor")) throw new Error(`The ${name} SQL did not round-trip to the same schema.`);

    const path = join(backend, "drizzle", `${name}.sql`);
    if (check) {
      if (readFileSync(path, "utf8") !== sql) throw new Error(`${name}.sql is outdated. Run npm run db:sql:export.`);
    } else {
      writeFileSync(path, sql);
    }
    console.log(`${name}.sql ${check ? "matches the migrations" : "generated"} and restores successfully.`);
  }
} finally {
  if (started) run("pg_ctl", ["-D", data, "-m", "fast", "-w", "stop"]);
  rmSync(scratch, { recursive: true, force: true });
}
