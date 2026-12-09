import { errors } from "jose";
import {
  signIn,
  changeOwnPassword,
  refreshSession,
  revokeSession,
} from "./service.js";
import { accessCookie, refreshCookie } from "./tokens.js";

export function authController(config) {
  const cookie = {
    httpOnly: true,
    secure: config.production,
    sameSite: "strict",
    path: "/api/v1",
  };
  const refreshOptions = { ...cookie, path: "/api/v1/auth" };
  const clear = (res) =>
    res
      .clearCookie(accessCookie, cookie)
      .clearCookie(refreshCookie, refreshOptions)
      .clearCookie("stsms_session", cookie);
  function disableOldCookie(res) {
    res.clearCookie("stsms_session", cookie);
  }
  async function revokeBrowserSession(req) {
    const access = req.cookies[accessCookie];
    let claims;
    if (access) {
      try {
        claims = await req.app.locals.accessTokens.verify(access);
      } catch (error) {
        if (!(error instanceof errors.JOSEError)) throw error;
      }
    }
    await revokeSession(
      req.cookies[refreshCookie],
      claims,
      req.cookies.stsms_session,
    );
  }
  async function sendSession(req, res, result) {
    const access = await req.app.locals.accessTokens.issue(
      result.user.id,
      result.id,
      result.expiresAt,
    );
    res
      .cookie(accessCookie, access.token, { ...cookie, maxAge: access.maxAge })
      .cookie(refreshCookie, result.refresh, {
        ...refreshOptions,
        expires: result.expiresAt,
      })
      .json({ data: result.user });
  }
  return {
    login: async (req, res) => {
      const result = await signIn(req.validated.body, config.sessionHours);
      await revokeBrowserSession(req);
      disableOldCookie(res);
      await sendSession(req, res, result);
    },
    me: (req, res) => res.json({ data: req.user }),
    refresh: async (req, res) => {
      try {
        const result = await refreshSession(req.cookies[refreshCookie]);
        await sendSession(req, res, result);
      } catch (error) {
        if (error.status === 401) clear(res);
        throw error;
      }
    },
    logout: async (req, res) => {
      await revokeBrowserSession(req);
      clear(res).json({ data: { loggedOut: true } });
    },
    password: async (req, res) => {
      await changeOwnPassword(req.user, req.validated.body);
      clear(res).json({ data: { changed: true } });
    },
  };
}
