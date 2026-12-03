import { Session, User } from "../models/index.js";
import { tokenHash, publicUser } from "../modules/auth/service.js";
import { fail } from "../utils/errors.js";
export async function authenticate(req, res, next) {
  const token = req.cookies.stsms_session;
  if (!token || !/^[a-f\d]{64}$/.test(token))
    fail(401, "UNAUTHENTICATED", "Please sign in to continue.");
  const session = await Session.findOne({
    tokenHash: tokenHash(token),
    expiresAt: { $gt: new Date() },
  });
  const user = session && (await User.findById(session.user));
  if (!user || user.status !== "Active")
    fail(
      401,
      "UNAUTHENTICATED",
      "Your session has expired. Please sign in again.",
    );
  req.user = publicUser(user);
  req.authSession = session;
  next();
}
export const roles =
  (...allowed) =>
  (req, res, next) => {
    if (!allowed.includes(req.user.role))
      fail(403, "FORBIDDEN", "You do not have permission for this action.");
    next();
  };
