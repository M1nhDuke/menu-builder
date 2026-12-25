import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, ListObjectsV2Command, NotFound, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

// S3-compatible object storage: SeaweedFS locally, Cloudflare R2 in production.
const client = new S3Client({
  endpoint: process.env.S3_ENDPOINT,
  region: process.env.S3_REGION ?? "us-east-1",
  forcePathStyle: true,
  // Default CRC32 checksums would be baked into presigned URLs and break browser uploads.
  requestChecksumCalculation: "WHEN_REQUIRED",
  responseChecksumValidation: "WHEN_REQUIRED",
  credentials: { accessKeyId: process.env.S3_ACCESS_KEY_ID ?? "", secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? "" },
});
const bucket = () => process.env.S3_BUCKET ?? "menu-builder";

// The exact type and byte length are signed: the store itself rejects any other upload.
export function presignUpload(key: string, contentType: string, size: number) {
  return getSignedUrl(client, new PutObjectCommand({ Bucket: bucket(), Key: key, ContentType: contentType, ContentLength: size }), {
    expiresIn: 300,
    signableHeaders: new Set(["content-type", "content-length"]),
  });
}

export async function describeObject(key: string) {
  try {
    const head = await client.send(new HeadObjectCommand({ Bucket: bucket(), Key: key }));
    return { size: head.ContentLength ?? 0, contentType: head.ContentType ?? "" };
  } catch (e) {
    if (e instanceof NotFound || (e as { name?: string }).name === "NotFound") return null;
    throw e;
  }
}

export async function readFirstBytes(key: string, count: number) {
  const res = await client.send(new GetObjectCommand({ Bucket: bucket(), Key: key, Range: `bytes=0-${count - 1}` }));
  return (await res.Body?.transformToByteArray()) ?? new Uint8Array();
}

export async function deleteObjects(keys: (string | null | undefined)[]) {
  for (const key of keys) {
    if (!key) continue;
    // Best effort: a failed delete leaves an orphan object, never a broken menu.
    await client.send(new DeleteObjectCommand({ Bucket: bucket(), Key: key })).catch((e) => console.error(`[storage] delete ${key}:`, e));
  }
}

// Every object under a prefix, including uploads that were never attached (a deleted restaurant's folder).
export async function deleteFolder(prefix: string) {
  let token: string | undefined;
  do {
    const page = await client.send(new ListObjectsV2Command({ Bucket: bucket(), Prefix: prefix, ContinuationToken: token }));
    await deleteObjects((page.Contents ?? []).map((o) => o.Key));
    token = page.NextContinuationToken;
  } while (token);
}

export function publicUrl(key: string | null) {
  if (!key) return null;
  if (!process.env.S3_PUBLIC_URL) throw new Error("S3_PUBLIC_URL is not set (see .env.example)");
  return `${process.env.S3_PUBLIC_URL}/${key}`;
}
