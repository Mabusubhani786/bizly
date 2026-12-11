import postgres from "postgres";

export const PARENT_DATABASE = "bizly";

const vendorCodePattern = /^[a-z][a-z0-9_]{2,23}$/;
const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const vendorDatabasePattern = /^bizly_vendor_[0-9a-f]{32}$/;

export class DatabaseSetupError extends Error {}

export function validateVendorCode(value: string) {
  if (!vendorCodePattern.test(value)) {
    throw new DatabaseSetupError("Use a vendor code of 3–24 lowercase letters, digits, or underscores, starting with a letter.");
  }
  return value;
}

export function vendorDatabaseName(uuid: string) {
  if (!uuidPattern.test(uuid)) throw new DatabaseSetupError("Invalid vendor UUID.");
  return "bizly_vendor_" + uuid.replaceAll("-", "");
}

export function vendorRuntimeRole(vendorCode: string) {
  return "bizly_app_" + validateVendorCode(vendorCode);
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

  constructor(connectionString: string) {
    this.endpoint = databaseEndpoint(connectionString);
    if (this.endpoint.port === "6543") {
      throw new DatabaseSetupError("Database provisioning requires a direct or session-pooler URL.");
    }
  }

  connect(database: string) {
    if (database !== PARENT_DATABASE && database !== "postgres" && !vendorDatabasePattern.test(database)) {
      throw new DatabaseSetupError("Invalid database target for Bizly provisioning.");
    }
    const url = new URL(this.endpoint);
    url.pathname = "/" + database;
    return postgres(url.toString(), { max: 1, prepare: false, connect_timeout: 10 });
  }
}
