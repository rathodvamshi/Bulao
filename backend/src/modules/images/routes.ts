import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv, Env } from "../../config/env";
import { CloudinaryStorage } from "../../providers/storage/cloudinary";
import { recordUsage } from "../../providers/usage";
import { now, requireAuth, rateLimit } from "../auth/session";
import { ApiError, ok } from "../../middleware/errors";
function storage(env: Env) {
  if (
    !env.CLOUDINARY_API_KEY ||
    !env.CLOUDINARY_API_SECRET ||
    !env.CLOUDINARY_CLOUD_NAME
  )
    throw new ApiError(
      "PROVIDER_UNAVAILABLE",
      503,
      "Photo uploads are temporarily unavailable. You can continue without a photo.",
    );
  return new CloudinaryStorage({
    cloudName: env.CLOUDINARY_CLOUD_NAME,
    apiKey: env.CLOUDINARY_API_KEY,
    secret: env.CLOUDINARY_API_SECRET,
    preset: env.CLOUDINARY_UPLOAD_PRESET || "",
  });
}
export const images = new Hono<AppEnv>();
images.use("*", requireAuth);
images.post("/authorize", async (c) => {
  const input = z
    .object({
      mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
      bytes: z
        .number()
        .int()
        .positive()
        .max(5 * 1024 * 1024),
    })
    .parse(await c.req.json());
  // A service wizard allows six work photos and six shop photos, plus retries.
  await rateLimit(c.env.DB, `image:${c.get("userId")}`, 30, 86400);
  const authorized = await storage(c.env).authorizeUpload(
    c.get("userId"),
    input.mimeType,
    input.bytes,
  );
  await c.env.DB.prepare(
    "INSERT INTO image_intents(asset_id,user_id,expires_at) VALUES(?,?,?)",
  )
    .bind(authorized.fields.public_id, c.get("userId"), now() + 3600)
    .run();
  return ok(c, authorized);
});
images.post("/confirm", async (c) => {
  const { assetId, purpose, proof } = z
    .object({
      assetId: z.string().max(200),
      purpose: z.enum(["profile", "service"]).default("profile"),
      proof: z
        .object({
          version: z.number().int().positive(),
          format: z.string().max(16),
          bytes: z.number().int().positive(),
          signature: z.string().max(128),
        })
        .optional(),
    })
    .parse(await c.req.json());
  const intent = await c.env.DB.prepare(
    "SELECT asset_id FROM image_intents WHERE asset_id=? AND user_id=? AND expires_at>?",
  )
    .bind(assetId, c.get("userId"), now())
    .first();
  if (!intent) throw new ApiError("INVALID_IMAGE", 403);
  const asset = await storage(c.env).verifyAsset(c.get("userId"), assetId, proof);
  const writes = [c.env.DB.prepare(`
    INSERT INTO uploaded_image_assets(id,user_id,purpose,thumbnail_url,medium_url,full_url,created_at)
    VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET
    purpose=excluded.purpose,thumbnail_url=excluded.thumbnail_url,
    medium_url=excluded.medium_url,full_url=excluded.full_url
  `).bind(asset.id,c.get('userId'),purpose,asset.thumbnailUrl,asset.mediumUrl,asset.fullUrl,now())];
  if (purpose === "profile") {
    writes.push(c.env.DB.prepare("UPDATE users SET photo_url=? WHERE id=?")
      .bind(asset.thumbnailUrl, c.get("userId")));
  }
  await c.env.DB.batch(writes);
  await recordUsage(c.env.DB, "cloudinary", "verified_upload", true);
  return ok(c, asset);
});
