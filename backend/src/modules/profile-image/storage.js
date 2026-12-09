import { mkdir, writeFile, unlink, readFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { fail } from "../../utils/errors.js";

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const imageKeyPattern =
  /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}\.webp$/;
export const imageUrl = (key) =>
  key && imageKeyPattern.test(key)
    ? `/api/v1/users/me/profile-image/${key}`
    : null;
export const accountImageUrl = (id, key) =>
  imageUrl(key) ? `/api/v1/users/${id}/profile-image/${key}` : null;
const defaultDirectory = fileURLToPath(
  new URL("../../../.local-data/profile-images/", import.meta.url),
);

export function createImageStorage(directory = defaultDirectory) {
  const root = resolve(directory);
  const pathFor = (key) => {
    if (!imageKeyPattern.test(key))
      fail(404, "IMAGE_NOT_FOUND", "Profile photo is unavailable.");
    return join(root, key);
  };
  return {
    async write(bytes) {
      const key = `${randomUUID()}.webp`;
      await mkdir(root, { recursive: true, mode: 0o700 });
      try {
        await writeFile(pathFor(key), bytes, { flag: "wx", mode: 0o600 });
      } catch (error) {
        // A failed write can leave a partial file, but it is never referenced by a user.
        if (error.code !== "EEXIST") await unlink(pathFor(key)).catch(() => {});
        throw error;
      }
      return key;
    },
    read: (key) => readFile(pathFor(key)),
    async remove(key) {
      if (!key) return;
      try {
        await unlink(pathFor(key));
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
    },
  };
}

export async function normalizeImage(bytes, mime) {
  if (!Buffer.isBuffer(bytes) || !bytes.length)
    fail(422, "INVALID_IMAGE", "Choose a valid JPEG, PNG or WebP image.");
  if (bytes.length > MAX_IMAGE_BYTES)
    fail(413, "IMAGE_TOO_LARGE", "Choose an image no larger than 5 MB.");
  try {
    const processor = sharp(bytes, {
      limitInputPixels: 16000000,
      failOn: "warning",
    });
    const info = await processor.metadata();
    const format = {
      "image/jpeg": "jpeg",
      "image/png": "png",
      "image/webp": "webp",
    }[mime];
    if (!format || info.format !== format || (info.pages || 1) !== 1)
      throw new Error("Unsupported image");
    // Decode and re-encode; original bytes, filenames and EXIF/GPS metadata are never saved.
    return await processor
      .rotate()
      .resize(512, 512, { fit: "cover", position: "centre" })
      .webp({ quality: 85 })
      .toBuffer();
  } catch {
    fail(
      422,
      "INVALID_IMAGE",
      "This image could not be read. Use a still JPEG, PNG or WebP image up to 16 megapixels.",
    );
  }
}
