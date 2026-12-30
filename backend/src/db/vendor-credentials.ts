import { createCipheriv, createDecipheriv, createHash, createHmac, pbkdf2Sync, randomBytes } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { and, eq, sql } from "drizzle-orm";
import { vendorDatabaseCredentials, vendors } from "../../drizzle/parent/schema.ts";
import { ClusterConnections, databaseErrorCode, DatabaseSetupError } from "./database-address.ts";
import type { ParentDb } from "./workflow-connections.ts";

export async function retryPoolerAuthentication<T>(hostname: string, connect: () => Promise<T>, wait: (ms: number) => Promise<void> = delay) {
  try {
    return await connect();
  } catch (error) {
    if (!hostname.endsWith(".pooler.supabase.com") || databaseErrorCode(error) !== "28P01") throw error;
    // Supavisor can briefly cache the old verifier after a role password changes.
    await wait(16_000);
    return connect();
  }
}

export function vendorCredentialKey() {
  const key = process.env.VENDOR_DB_ENCRYPTION_KEY?.trim() ?? "";
  if (!/^[0-9a-f]{64}$/i.test(key)) {
    throw new DatabaseSetupError("Set VENDOR_DB_ENCRYPTION_KEY to a 32-byte hex key before provisioning vendor credentials.");
  }
  return Buffer.from(key, "hex");
}

export function encryptVendorPassword(password: string, vendorUuid: string, key: Buffer) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  cipher.setAAD(Buffer.from(vendorUuid));
  const encrypted = Buffer.concat([cipher.update(password, "utf8"), cipher.final()]);
  return [nonce, cipher.getAuthTag(), encrypted].map((part) => part.toString("base64url")).join(".");
}

export function decryptVendorPassword(envelope: string, vendorUuid: string, key: Buffer) {
  try {
    const parts = envelope.split(".");
    if (parts.length !== 3) throw new Error();
    const [nonce, tag, encrypted] = parts.map((part) => Buffer.from(part, "base64url"));
    if (nonce!.length !== 12 || tag!.length !== 16 || !encrypted!.length) throw new Error();
    const cipher = createDecipheriv("aes-256-gcm", key, nonce!, { authTagLength: 16 });
    cipher.setAAD(Buffer.from(vendorUuid));
    cipher.setAuthTag(tag!);
    return Buffer.concat([cipher.update(encrypted!), cipher.final()]).toString("utf8");
  } catch {
    throw new DatabaseSetupError("Vendor database credential could not be decrypted with the configured key.");
  }
}

/** Build the verifier PostgreSQL accepts in CREATE ROLE without sending the generated password in DDL. */
export function postgresPasswordVerifier(password: string) {
  const salt = randomBytes(16);
  const iterations = 4096;
  const saltedPassword = pbkdf2Sync(password, salt, iterations, 32, "sha256");
  const key = (label: string) => createHmac("sha256", saltedPassword).update(label).digest();
  const stored = createHash("sha256").update(key("Client Key")).digest("base64");
  const server = key("Server Key").toString("base64");
  return `SCRAM-SHA-256$${iterations}:${salt.toString("base64")}$${stored}:${server}`;
}

/** Use this resolver with withVendorDatabase. Never return its URL from an API response. */
export function storedVendorConnection(parent: Pick<ParentDb, "select">, connections: ClusterConnections) {
  return async (target: { uuid: string; database_name: string; runtime_role: string }, query = parent) => {
    const [credential] = await query.select({
      encrypted: vendorDatabaseCredentials.password_encrypted,
      // An older parent database returns null until its URL column is added and backfilled.
      connectionUrl: sql<string | null>`to_jsonb(${vendorDatabaseCredentials})->>'connection_url'`,
    })
      .from(vendorDatabaseCredentials).innerJoin(vendors, eq(vendorDatabaseCredentials.vendor_id, vendors.id))
      .where(and(
        eq(vendors.uuid, target.uuid), eq(vendors.database_name, target.database_name),
        eq(vendors.runtime_role, target.runtime_role),
      ));
    if (!credential) throw new DatabaseSetupError("This vendor database has no stored credential.");
    const password = decryptVendorPassword(credential.encrypted, target.uuid, vendorCredentialKey());
    return connections.vendorUrl(target.database_name, target.runtime_role, password, credential.connectionUrl);
  };
}
