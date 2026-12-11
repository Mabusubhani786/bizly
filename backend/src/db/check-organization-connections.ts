import "dotenv/config";
import { parseArgs } from "node:util";
import { DatabaseSetupError } from "./database-address.ts";
import { connectOrganizationDatabases } from "./organization-connections.ts";

async function check() {
  const { values } = parseArgs({ options: { organization: { type: "string" } } });
  const databases = connectOrganizationDatabases();
  try {
    let count = 0;
    for await (const entry of databases.checkConnections(values.organization)) {
      if (count++ === 0) console.log("bizly registry connection verified.");
      console.log(`${entry.organizationCode}\t${entry.databaseName}\t${entry.connection}\t${entry.databaseStatus}`);
      if (entry.connection === "failed" || (entry.connection === "skipped" &&
          (values.organization !== undefined || entry.databaseStatus === "failed"))) process.exitCode = 1;
    }
    if (count === 0) console.log("bizly registry connection verified. No organizations registered.");
  } finally {
    await databases.close();
  }
}

try {
  await check();
} catch (error) {
  console.error(error instanceof DatabaseSetupError ? error.message : "Could not check the bizly registry. Verify the connection and parent schema.");
  process.exitCode = 1;
}
