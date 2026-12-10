import { errors } from "jose";
import { Session, User } from "../models/index.js";
import { publicUser } from "../modules/auth/service.js";
import { accessCookie } from "../modules/auth/tokens.js";
import { fail } from "../utils/errors.js";

export async function authenticate(req, _res, next) {
  const token = req.cookies[accessCookie];
  if (!token)
    fail(401, "ACCESS_REFRESH_REQUIRED", "Please sign in to continue.");
  let claims;
  try {
    claims = await req.app.locals.accessTokens.verify(token);
  } catch (error) {
    if (error instanceof errors.JWTExpired)
      fail(401, "ACCESS_REFRESH_REQUIRED", "Your access token has expired.");
    if (error instanceof errors.JOSEError)
      fail(401, "UNAUTHENTICATED", "Please sign in to continue.");
    throw error;
  }
  const session = await Session.exists({
    _id: claims.sid,
    user: claims.sub,
    expiresAt: { $gt: new Date() },
    usedTokenHashes: { $exists: true },
  });
  const user =
    session && (await User.findOne({ _id: claims.sub, status: "Active" }));
  if (!user)
    fail(
      401,
      "UNAUTHENTICATED",
      "Your session has ended. Please sign in again.",
    );
  req.user = publicUser(user);
  next();
}

export const roles =
  (...allowed) =>
  (req, res, next) => {
    if (!allowed.includes(req.user.role))
      fail(403, "FORBIDDEN", "You do not have permission for this action.");
    next();
  };
