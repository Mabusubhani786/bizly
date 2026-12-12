import {
  CreateBucketCommand, DeleteObjectsCommand, GetObjectCommand, HeadBucketCommand, PutObjectCommand,
  S3Client, S3ServiceException, type S3ClientConfig,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { RequestError } from "../helper/request-error.ts";

export function supabaseS3Config(env: NodeJS.ProcessEnv = process.env): S3ClientConfig | undefined {
  const accessKeyId = env.SUPABASE_S3_ACCESS_KEY_ID?.trim();
  const secretAccessKey = env.SUPABASE_S3_SECRET_ACCESS_KEY?.trim();
  if (!accessKeyId && !secretAccessKey) return undefined;

  const endpoint = URL.parse(env.SUPABASE_S3_ENDPOINT?.trim() ?? "");
  const region = env.SUPABASE_S3_REGION?.trim();
  const local = endpoint?.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname);
  if (!accessKeyId || !secretAccessKey || !region || !endpoint ||
      (endpoint.protocol !== "https:" && !local) || endpoint.username || endpoint.password || endpoint.search || endpoint.hash ||
      !endpoint.pathname.replace(/\/+$/, "").endsWith("/storage/v1/s3")) {
    throw new RequestError("Supabase S3 configuration is incomplete or invalid.", 503);
  }

  const project = URL.parse(env.SUPABASE_URL?.trim() ?? "");
  if (endpoint.hostname.endsWith(".storage.supabase.co") && project?.hostname.endsWith(".supabase.co") &&
      endpoint.hostname.replace(".storage.supabase.co", ".supabase.co") !== project.hostname) {
    throw new RequestError("Supabase S3 and Storage URLs must use the same project.", 503);
  }

  return {
    endpoint: endpoint.href.replace(/\/+$/, ""),
    region,
    credentials: { accessKeyId, secretAccessKey },
    forcePathStyle: true,
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    maxAttempts: 2,
  };
}

export function supabaseS3(config: S3ClientConfig) {
  async function run<T>(operation: (client: S3Client) => Promise<T>) {
    const client = new S3Client(config);
    try {
      return await operation(client);
    } catch {
      throw new RequestError("Supabase S3 is temporarily unavailable.", 503);
    } finally {
      client.destroy();
    }
  }

  return {
    ensureBucket: (bucket: string) => run(async client => {
      const options = { abortSignal: AbortSignal.timeout(20000) };
      try {
        await client.send(new HeadBucketCommand({ Bucket: bucket }), options);
        return;
      } catch (error) {
        if (!(error instanceof S3ServiceException) || error.$metadata.httpStatusCode !== 404) throw error;
      }
      try {
        await client.send(new CreateBucketCommand({ Bucket: bucket }), options);
      } catch (error) {
        if (!(error instanceof S3ServiceException) || !["BucketAlreadyOwnedByYou", "BucketAlreadyExists"].includes(error.name)) {
          throw error;
        }
      }
    }),
    put: (bucket: string, path: string, bytes: Uint8Array, contentType: string) => run(client =>
      client.send(new PutObjectCommand({ Bucket: bucket, Key: path, Body: bytes, ContentType: contentType }),
        { abortSignal: AbortSignal.timeout(20000) })),
    sign: (bucket: string, path: string) => run(client =>
      getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: path }), { expiresIn: 300 })),
    remove: (bucket: string, paths: string[]) => run(async client => {
      try {
        const result = await client.send(new DeleteObjectsCommand({
          Bucket: bucket, Delete: { Objects: paths.map(Key => ({ Key })), Quiet: true },
        }), { abortSignal: AbortSignal.timeout(20000) });
        if (result.Errors?.some(error => error.Code !== "NoSuchKey")) throw new Error("S3 reported an object deletion failure.");
      } catch (error) {
        if (!(error instanceof Error) || error.name !== "NoSuchBucket") throw error;
      }
    }),
  };
}
