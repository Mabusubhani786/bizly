import "dotenv/config";
import { RequestError } from "../helper/request-error.ts";
import { ensureVendorImageBucket, imageBucket } from "./vendor-storage.ts";

try {
  await ensureVendorImageBucket(true);
  console.log(`Private Supabase bucket ${imageBucket} is ready.`);
  if (!process.env.SUPABASE_STORAGE_SECRET_KEY?.trim()) {
    console.log("Bizly enforces the image type and size limits on uploads. A Storage REST key enables bucket-level limits.");
  }
} catch (error) {
  console.error(error instanceof RequestError ? error.message : "Supabase image bucket setup failed.");
  process.exitCode = 1;
}
