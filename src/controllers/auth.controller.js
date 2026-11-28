import * as authService from '../services/auth.service.js';
import { REFRESH_COOKIE, setRefreshCookie, clearRefreshCookie } from '../lib/tokens.js';

const requestContext = (req) => ({ userAgent: req.get('user-agent'), ip: req.ip });

function sendSession(res, status, { user, accessToken, refreshToken, refreshExpiresAt }, extra) {
  setRefreshCookie(res, refreshToken, refreshExpiresAt);
  res.status(status).json({ accessToken, user, ...extra });
}

export async function register(req, res) {
  const session = await authService.register(req.body, requestContext(req));
  sendSession(res, 201, session, { organization: session.organization });
}

export async function login(req, res) {
  sendSession(res, 200, await authService.login(req.body, requestContext(req)));
}

export async function refresh(req, res) {
  try {
    const session = await authService.refresh(req.cookies[REFRESH_COOKIE], requestContext(req));
    sendSession(res, 200, session);
  } catch (err) {
    clearRefreshCookie(res);
    throw err;
  }
}

export async function logout(req, res) {
  await authService.logout(req.cookies[REFRESH_COOKIE]);
  clearRefreshCookie(res);
  res.status(204).end();
}

export async function logoutAll(req, res) {
  await authService.logoutAll(req.user._id);
  clearRefreshCookie(res);
  res.status(204).end();
}

export async function me(req, res) {
  res.json(await authService.getMe(req.user));
}
