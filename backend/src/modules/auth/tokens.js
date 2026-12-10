import { SignJWT, errors, jwtVerify } from "jose";

export const accessCookie = "stsms_access";
export const refreshCookie = "stsms_refresh";
const issuer = "stsms-api";
const type = "stsms-access+jwt";
export const objectId = /^[a-f\d]{24}$/;
const algorithm = "HS256";

export function createAccessTokens({
  jwtSecret,
  origin,
  accessTokenMinutes = 10,
}) {
  if (!/^[a-f\d]{64}$/i.test(jwtSecret || ""))
    throw new Error(
      "JWT_SECRET must be 32 random bytes encoded as 64 hex characters.",
    );
  const secret = Buffer.from(jwtSecret, "hex");
  const lifetime = accessTokenMinutes * 60;
  return {
    async issue(userId, sessionId, sessionExpiry) {
      const issued = Math.floor(Date.now() / 1000);
      const expires = Math.min(
        issued + lifetime,
        Math.floor(sessionExpiry.getTime() / 1000),
      );
      const token = await new SignJWT({ sid: String(sessionId) })
        .setProtectedHeader({ alg: algorithm, typ: type })
        .setIssuer(issuer)
        .setAudience(origin)
        .setSubject(String(userId))
        .setIssuedAt(issued)
        .setExpirationTime(expires)
        .sign(secret);
      return { token, maxAge: Math.max(0, expires * 1000 - Date.now()) };
    },
    async verify(token) {
      const { payload } = await jwtVerify(token, secret, {
        algorithms: [algorithm],
        issuer,
        audience: origin,
        typ: type,
        requiredClaims: ["exp", "iat", "sub", "sid"],
        maxTokenAge: lifetime,
      });
      if (
        typeof payload.sub !== "string" ||
        !objectId.test(payload.sub) ||
        typeof payload.sid !== "string" ||
        !objectId.test(payload.sid) ||
        !Number.isInteger(payload.iat) ||
        !Number.isInteger(payload.exp) ||
        payload.exp <= payload.iat ||
        payload.exp - payload.iat > lifetime
      )
        throw new errors.JWTInvalid("Invalid STSMS access claims");
      return payload;
    },
  };
}
