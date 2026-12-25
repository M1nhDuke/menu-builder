import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { items, restaurants } from "@/db/schema";
import { revalidateRestaurant } from "./cache";
import { ownedItem, ownedRestaurant } from "./catalog";
import type { Ctx } from "./context";
import { actorOf } from "./access";
import { DomainError } from "./errors";
import { assertDishPhotos } from "./plans";
import { MAX_IMAGE_BYTES } from "@/lib/images";
import { hexColor } from "@/lib/color";
import { deleteObjects, describeObject, presignUpload, readFirstBytes } from "./storage";

// Accepted image types, their file extension and their leading signature bytes.
const IMAGE_TYPES = {
  "image/jpeg": { ext: "jpg", matches: (b: Uint8Array) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  "image/png": { ext: "png", matches: (b: Uint8Array) => [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v) },
  "image/webp": { ext: "webp", matches: (b: Uint8Array) => ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP" },
} as const;
type ImageType = keyof typeof IMAGE_TYPES;
const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.slice(from, to));
const isImageType = (t: string): t is ImageType => t in IMAGE_TYPES;

export type ImageTarget = { kind: "logo" | "cover"; restaurantId: string } | { kind: "photo"; itemId: string };

// Where a target's image lives: the key prefix, the column and the current key.
async function locate(ctx: Ctx, target: ImageTarget) {
  if (target.kind === "photo") {
    const { restaurantId } = await ownedItem(ctx, target.itemId);
    const [row] = await ctx.db.select({ key: items.photoKey }).from(items).where(eq(items.id, target.itemId));
    return {
      restaurantId,
      prefix: `r/${restaurantId}/items/${target.itemId}/`,
      current: row.key,
      save: (key: string | null) => ctx.db.update(items).set({ photoKey: key }).where(eq(items.id, target.itemId)),
    };
  }
  const { restaurantId } = await ownedRestaurant(ctx, target.restaurantId);
  const column = target.kind === "logo" ? "logoKey" : "coverKey";
  const [row] = await ctx.db.select({ key: restaurants[column] }).from(restaurants).where(eq(restaurants.id, restaurantId));
  return {
    restaurantId,
    prefix: `r/${restaurantId}/${target.kind}/`,
    current: row.key,
    save: (key: string | null) => ctx.db.update(restaurants).set({ [column]: key }).where(eq(restaurants.id, restaurantId)),
  };
}

const fileInput = z.object({ contentType: z.string(), size: z.number().int() });

// Step 1: a short-lived URL the browser PUTs the file to directly.
export async function requestImageUpload(ctx: Ctx, target: ImageTarget, file: z.input<typeof fileInput>) {
  const { prefix } = await locate(ctx, target);
  if (target.kind === "photo") await assertDishPhotos(ctx.db, actorOf(ctx).orgId);
  const { contentType, size } = fileInput.parse(file);
  if (!isImageType(contentType) || size < 1 || size > MAX_IMAGE_BYTES) throw new DomainError("INVALID_IMAGE");
  const key = `${prefix}${randomBytes(12).toString("base64url")}.${IMAGE_TYPES[contentType].ext}`;
  return { key, url: await presignUpload(key, contentType, size) };
}

// Step 2: check what actually landed in storage, then attach it and delete the image it replaces.
export async function attachImage(ctx: Ctx, target: ImageTarget, key: string) {
  const { restaurantId, prefix, current, save } = await locate(ctx, target);
  if (target.kind === "photo") await assertDishPhotos(ctx.db, actorOf(ctx).orgId); // an upload issued before a downgrade
  if (!z.string().max(300).parse(key).startsWith(prefix) || !/^[\w-]{16}\.(jpg|png|webp)$/.test(key.slice(prefix.length))) {
    throw new DomainError("INVALID_IMAGE");
  }
  const stored = await describeObject(key);
  if (!stored) throw new DomainError("INVALID_IMAGE");
  const valid =
    isImageType(stored.contentType) &&
    stored.size <= MAX_IMAGE_BYTES &&
    key.endsWith(`.${IMAGE_TYPES[stored.contentType].ext}`) &&
    IMAGE_TYPES[stored.contentType].matches(await readFirstBytes(key, 12));
  if (!valid) {
    await deleteObjects([key]);
    throw new DomainError("INVALID_IMAGE");
  }
  await save(key);
  if (current && current !== key) await deleteObjects([current]);
  revalidateRestaurant(restaurantId);
}

export async function removeImage(ctx: Ctx, target: ImageTarget) {
  const { restaurantId, current, save } = await locate(ctx, target);
  await save(null);
  await deleteObjects([current]);
  revalidateRestaurant(restaurantId);
}

// Each field is optional (left unchanged); a blank value clears it.
const clearable = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (typeof v === "string" ? v.trim() || null : v), schema.nullable().optional());
const text = (max: number) => clearable(z.string().max(max));

const brandingInput = z.object({
  accentColor: clearable(hexColor),
  phone: text(40),
  email: clearable(z.email().max(200).transform((e) => e.toLowerCase())),
  address: text(200),
  website: clearable(z.url({ protocol: /^https?$/ }).max(300)),
  hours: text(500),
});

export async function updateBranding(ctx: Ctx, restaurantId: string, input: z.input<typeof brandingInput>) {
  const { restaurantId: id } = await ownedRestaurant(ctx, restaurantId);
  const data = brandingInput.parse(input);
  await ctx.db.update(restaurants).set(data).where(eq(restaurants.id, id));
  revalidateRestaurant(id);
}
