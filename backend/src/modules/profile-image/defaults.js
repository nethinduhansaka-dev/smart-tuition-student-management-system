export const neutralAvatar = "default-avatar.webp";

export function defaultAvatarName(role, gender) {
  const value = typeof gender === "string" ? gender.trim().toLowerCase() : "";
  return ["admin", "teacher", "student"].includes(role) &&
    ["male", "female"].includes(value)
    ? `${role}-${value}.webp`
    : neutralAvatar;
}
