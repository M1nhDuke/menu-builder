// Creates the image bucket with browser-upload CORS on any S3-compatible store.
// Local: `pnpm storage:setup`. R2: configure CORS and public access in its dashboard instead.
import { BucketAlreadyOwnedByYou, CreateBucketCommand, PutBucketCorsCommand, S3Client } from "@aws-sdk/client-s3";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

export async function ensureBucket(bucket) {
  const client = new S3Client({
    endpoint: process.env.S3_ENDPOINT,
    region: process.env.S3_REGION ?? "us-east-1",
    forcePathStyle: true,
    credentials: { accessKeyId: process.env.S3_ACCESS_KEY_ID ?? "", secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? "" },
  });
  await client.send(new CreateBucketCommand({ Bucket: bucket })).catch((e) => {
    if (!(e instanceof BucketAlreadyOwnedByYou) && e.name !== "BucketAlreadyExists") throw e;
  });
  const origin = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
  await client.send(
    new PutBucketCorsCommand({
      Bucket: bucket,
      CORSConfiguration: { CORSRules: [{ AllowedOrigins: [origin], AllowedMethods: ["PUT"], AllowedHeaders: ["*"], MaxAgeSeconds: 3600 }] },
    }),
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (existsSync(".env")) process.loadEnvFile(".env");
  await ensureBucket(process.env.S3_BUCKET);
  console.log(`bucket ${process.env.S3_BUCKET} ready`);
}
