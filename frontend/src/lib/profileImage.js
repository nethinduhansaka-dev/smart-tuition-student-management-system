export const MAX_PROFILE_IMAGE_BYTES = 5 * 1024 * 1024;
export function validateProfileImage(file) {
  if (!file || !["image/jpeg", "image/png", "image/webp"].includes(file.type))
    return "Choose a JPEG, PNG or WebP image.";
  if (!file.size) return "This file is empty. Choose another image.";
  if (file.size > MAX_PROFILE_IMAGE_BYTES)
    return "Choose an image no larger than 5 MB.";
  return "";
}
