import { argon2, scrypt, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const derive = promisify(argon2);
const deriveLegacy = promisify(scrypt);
const settings = { memory: 19456, passes: 2, parallelism: 1, tagLength: 32 };
export const legacyPasswordHash = /^scrypt\$([a-f\d]{32})\$([a-f\d]{128})$/;
const argonHash =
  /^\$argon2id\$v=19\$m=19456,t=2,p=1\$([A-Za-z0-9+/]{22})\$([A-Za-z0-9+/]{43})$/;
const unpadded = (bytes) => bytes.toString("base64").replace(/=+$/, "");

export async function hashPassword(password) {
  const nonce = randomBytes(16);
  const hash = await derive("argon2id", {
    ...settings,
    message: password,
    nonce,
  });
  return `$argon2id$v=19$m=19456,t=2,p=1$${unpadded(nonce)}$${unpadded(hash)}`;
}

export async function verifyPassword(password, encoded) {
  const match = argonHash.exec(encoded);
  if (match) {
    const nonce = Buffer.from(match[1], "base64");
    const expected = Buffer.from(match[2], "base64");
    const actual = await derive("argon2id", {
      ...settings,
      message: password,
      nonce,
    });
    return timingSafeEqual(expected, actual);
  }

  const legacy = legacyPasswordHash.exec(encoded);
  if (!legacy) return false;
  // The previous implementation passed the hex salt as a UTF-8 string.
  const actual = await deriveLegacy(password, legacy[1], 64, {
    N: 131072,
    r: 8,
    p: 1,
    maxmem: 192 * 1024 * 1024,
  });
  return timingSafeEqual(Buffer.from(legacy[2], "hex"), actual);
}
