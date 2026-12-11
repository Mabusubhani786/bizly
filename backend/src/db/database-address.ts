import postgres, { type ReservedSql } from "postgres";

export const PARENT_DATABASE = "bizly";

const vendorCodePattern = /^[a-z][a-z0-9_]{2,23}$/;
const legacyVendorDatabasePattern = /^bizly_vendor_(?:[a-z][a-z0-9_]{2,23}|[0-9a-f]{32})$/;
const vendorNamePattern = /^[a-z][a-z0-9_]{2,47}$/;
const reservedDatabases = new Set([PARENT_DATABASE, "postgres", "template0", "template1", "rdsadmin", "supabase_admin"]);

function isNamedVendorDatabase(name: string) {
  return vendorNamePattern.test(name) && !reservedDatabases.has(name) && !/^(?:pg_|bizly_)/.test(name);
}

export function isManagedDatabaseName(name: string) {
  return name === PARENT_DATABASE || legacyVendorDatabasePattern.test(name) || isNamedVendorDatabase(name);
}

export class DatabaseSetupError extends Error {}

export function validateVendorCode(value: string) {
  if (!vendorCodePattern.test(value)) {
    throw new DatabaseSetupError("Use a vendor code of 3–24 lowercase letters, digits, or underscores, starting with a letter.");
  }
  return value;
}

export function vendorDatabaseName(businessName: string) {
  const name = businessName.normalize("NFKD").replace(/\p{Mark}/gu, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  if (!isNamedVendorDatabase(name)) {
    throw new DatabaseSetupError("The business name must produce an available lowercase database name of 3–48 characters.");
  }
  return name;
}

export function vendorRuntimeRole(database: string) {
  if (!isNamedVendorDatabase(database)) throw new DatabaseSetupError("Invalid vendor database name.");
  return "bizly_app_" + database;
}

function databaseEndpoint(connectionString: string) {
  try {
    const endpoint = new URL(connectionString);
    if (!["postgres:", "postgresql:"].includes(endpoint.protocol) || !endpoint.hostname) {
      throw new Error();
    }
    return endpoint;
  } catch {
    throw new DatabaseSetupError("A complete PostgreSQL connection URL is required.");
  }
}

export function databaseName(connectionString: string) {
  const endpoint = databaseEndpoint(connectionString);
  try {
    return decodeURIComponent(endpoint.pathname.slice(1));
  } catch {
    throw new DatabaseSetupError("Invalid PostgreSQL database name in connection URL.");
  }
}

export class ClusterConnections {
  private readonly endpoint: URL;

  static fromEnv(env: { DATABASE_URL?: string }) {
    const runtime = env.DATABASE_URL?.trim();
    if (!runtime) throw new DatabaseSetupError("Set DATABASE_URL in backend/.env.");
    const endpoint = databaseEndpoint(runtime);
    if (endpoint.port === "6543" && endpoint.hostname.endsWith(".pooler.supabase.com")) {
      endpoint.port = "5432";
    }
    return new ClusterConnections(endpoint.toString());
  }

  constructor(connectionString: string) {
    this.endpoint = databaseEndpoint(connectionString);
    if (this.endpoint.port === "6543") {
      throw new DatabaseSetupError("Database provisioning requires a direct or session-pooler URL.");
    }
  }

  connect(database: string) {
    if (database !== "postgres" && !isManagedDatabaseName(database)) {
      throw new DatabaseSetupError("Invalid database target for Bizly provisioning.");
    }
    const url = new URL(this.endpoint);
    url.pathname = "/" + database;
    return postgres(url.toString(), { max: 1, prepare: false, connect_timeout: 10 });
  }

  vendorUrl(database: string, role: string, password: string) {
    if (database === PARENT_DATABASE || !isManagedDatabaseName(database) || !/^bizly_app_[a-z][a-z0-9_]{2,47}$/.test(role)) {
      throw new DatabaseSetupError("Invalid vendor database or login.");
    }
    const endpoint = new URL(this.endpoint);
    const project = endpoint.hostname.endsWith(".pooler.supabase.com") ? endpoint.username.split(".")[1] : undefined;
    endpoint.username = project ? role + "." + project : role;
    endpoint.password = encodeURIComponent(password);
    endpoint.pathname = "/" + database;
    return endpoint.toString();
  }

  get address() {
    return this.endpoint.host;
  }
}

export async function withClusterLock<T>(
  connections: ClusterConnections, key: string | null, run: (sql: ReservedSql) => Promise<T>,
) {
  const client = connections.connect("postgres");
  const gate = "bizly:database-maintenance";
  try {
    const sql = await client.reserve();
    try {
      if (key) {
        await sql`select pg_advisory_lock_shared(hashtextextended(${gate}, 0))`;
        try {
          await sql`select pg_advisory_lock(hashtextextended(${key}, 0))`;
          try {
            return await run(sql);
          } finally {
            await sql`select pg_advisory_unlock(hashtextextended(${key}, 0))`;
          }
        } finally {
          await sql`select pg_advisory_unlock_shared(hashtextextended(${gate}, 0))`;
        }
      }
      await sql`select pg_advisory_lock(hashtextextended(${gate}, 0))`;
      try {
        return await run(sql);
      } finally {
        await sql`select pg_advisory_unlock(hashtextextended(${gate}, 0))`;
      }
    } finally {
      sql.release();
    }
  } finally {
    await client.end({ timeout: 5 });
  }
}
