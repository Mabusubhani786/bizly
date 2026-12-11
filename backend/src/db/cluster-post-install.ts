import "dotenv/config";
import { readFile } from "node:fs/promises";
import { ClusterConnections, DatabaseSetupError } from "./database-address.ts";
import { createPlan, provisionVendor, setupParent, type VendorRegistration } from "./tenant-provisioning.ts";
import { vendorCredentialKey } from "./vendor-credentials.ts";

type PostInstallConfig = {
  plan: Parameters<typeof createPlan>[1];
  vendors: Omit<VendorRegistration, "planCode" | "existingDatabasePassword">[];
};

async function readPostInstallConfig(connections: ClusterConnections) {
  const seedSql = await readFile(new URL("../../drizzle/post-install.sql", import.meta.url), "utf8");
  const client = connections.connect("postgres");
  try {
    const [config] = await client.unsafe<PostInstallConfig[]>(seedSql);
    if (!config?.plan || !config.vendors?.length) {
      throw new DatabaseSetupError("post-install.sql must return a plan and at least one vendor.");
    }
    return config;
  } finally {
    await client.end({ timeout: 5 });
  }
}

async function main() {
  const email = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SUPER_ADMIN_PASSWORD;
  if (!email || email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !password || password.length < 8) {
    throw new DatabaseSetupError("Set SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD (at least eight characters).");
  }

  vendorCredentialKey();
  const connections = ClusterConnections.fromEnv(process.env);
  const { plan, vendors } = await readPostInstallConfig(connections);

  await setupParent(connections, { email, password });
  await createPlan(connections, plan);
  console.log("Parent database bizly and Super Admin are ready.");

  for (const vendor of vendors) {
    const result = await provisionVendor(connections, { ...vendor, planCode: plan.code }, true);
    console.log(result.organization_code + ": " + result.database_name + " (" + result.runtime_role + ")");
  }
}

main().catch((error) => {
  const code = (error as { code?: unknown })?.code;
  const suffix = typeof code === "string" && /^[A-Z\d_]+$/.test(code) ? " (" + code + ")" : "";
  console.error(error instanceof DatabaseSetupError ? error.message : "Cluster post-install failed" + suffix + ".");
  process.exitCode = 1;
});
