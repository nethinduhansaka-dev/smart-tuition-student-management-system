import { apiImageUrl } from "./api.js";

const publicBase = import.meta.env?.BASE_URL ?? "/";
const avatarDirectory = `${publicBase}images/avatars/`;
export const neutralAvatar = `${avatarDirectory}default-avatar.webp`;
const knownAvatar = /^(admin|teacher|student)-(male|female)\.webp$/;

export function defaultAvatarUrl(user) {
  if (typeof user?.defaultAvatar === "string" && knownAvatar.test(user.defaultAvatar))
    return avatarDirectory + user.defaultAvatar;
  const gender = user?.profile?.gender;
  const value = typeof gender === "string" ? gender.trim().toLowerCase() : "";
  const name = `${user?.role}-${value}.webp`;
  return knownAvatar.test(name) ? avatarDirectory + name : neutralAvatar;
}

export function avatarSources(user, preview) {
  return [
    ...new Set(
      [
        preview?.startsWith("blob:") ? preview : null,
        apiImageUrl(user?.profileImageUrl),
        defaultAvatarUrl(user),
        neutralAvatar,
      ].filter(Boolean),
    ),
  ];
}
