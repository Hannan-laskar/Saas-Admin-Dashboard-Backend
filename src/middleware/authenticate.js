import ApiError from '../utils/ApiError.js';
import User from '../models/user.model.js';
import { verifyAccessToken } from '../lib/tokens.js';

// Requires `Authorization: Bearer <access token>`, then sets req.user.
// The user is reloaded on every request, so disabling an account takes effect immediately.
export default async function authenticate(req, _res, next) {
  const [scheme, token] = (req.get('authorization') ?? '').split(' ');
  if (scheme !== 'Bearer' || !token) {
    throw ApiError.unauthorized('Missing access token');
  }

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch {
    throw ApiError.unauthorized('Invalid or expired access token');
  }

  const user = await User.findById(payload.sub);
  if (!user || user.status !== 'active') {
    throw ApiError.unauthorized('Invalid or expired access token');
  }

  req.user = user;
  next();
}
