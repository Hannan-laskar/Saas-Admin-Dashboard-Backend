import { rateLimit } from 'express-rate-limit';
import config from '../config/index.js';
import ApiError from '../utils/ApiError.js';

// Brute-force protection for register/login: per IP, 15-minute window.
export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: config.auth.rateLimitMax,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, _res, next) =>
    next(ApiError.tooManyRequests('Too many attempts, please try again later')),
});

// CSRF defence for endpoints authenticated by the refresh cookie: a browser always
// sends Origin on cross-site POSTs, so reject any origin other than the frontend's.
// Requests without Origin (curl, server-to-server) carry no ambient browser cookie risk.
export function requireTrustedOrigin(req, _res, next) {
  const origin = req.get('origin');
  if (origin && config.corsOrigin !== '*' && origin !== config.corsOrigin) {
    return next(ApiError.forbidden('Untrusted origin'));
  }
  next();
}
