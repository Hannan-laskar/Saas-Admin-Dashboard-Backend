import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import config from '../config/index.js';

const ALGORITHM = 'HS256';

export const REFRESH_COOKIE = 'rt';
// The refresh cookie is only ever sent to the auth endpoints.
const REFRESH_COOKIE_PATH = '/api/v1/auth';

export function signAccessToken(user) {
  return jwt.sign({ sa: Boolean(user.isSuperAdmin) }, config.auth.jwtAccessSecret, {
    algorithm: ALGORITHM,
    subject: user._id.toString(),
    expiresIn: config.auth.accessTokenTtl,
  });
}

// Throws (JsonWebTokenError / TokenExpiredError) on an invalid token.
export function verifyAccessToken(token) {
  return jwt.verify(token, config.auth.jwtAccessSecret, { algorithms: [ALGORITHM] });
}

export function generateRefreshToken() {
  return crypto.randomBytes(64).toString('base64url');
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function refreshTokenExpiry(from = Date.now()) {
  return new Date(from + config.auth.refreshTokenTtlDays * 24 * 60 * 60 * 1000);
}

const baseCookieOptions = () => ({
  httpOnly: true,
  secure: config.isProduction,
  sameSite: 'lax',
  path: REFRESH_COOKIE_PATH,
});

export function setRefreshCookie(res, token, expiresAt) {
  res.cookie(REFRESH_COOKIE, token, { ...baseCookieOptions(), expires: expiresAt });
}

export function clearRefreshCookie(res) {
  res.clearCookie(REFRESH_COOKIE, baseCookieOptions());
}
