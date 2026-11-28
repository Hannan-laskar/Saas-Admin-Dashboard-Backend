import bcrypt from 'bcryptjs';
import config from '../config/index.js';
import ApiError from '../utils/ApiError.js';
import User from '../models/user.model.js';
import { logoutAll } from './auth.service.js';

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export async function listUsers({ page, limit, search, status }) {
  const filter = {};
  if (status) filter.status = status;
  if (search) {
    const pattern = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ email: pattern }, { name: pattern }];
  }

  const [users, total] = await Promise.all([
    User.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    User.countDocuments(filter),
  ]);
  return { users, page, limit, total, totalPages: Math.ceil(total / limit) };
}

export async function updateUser(actor, userId, { status, isSuperAdmin }) {
  // Blocking self-lockout also guarantees at least one super admin always remains.
  const isSelf = actor._id.equals(userId);
  if (isSelf && (status === 'disabled' || isSuperAdmin === false)) {
    throw ApiError.conflict('You cannot disable or demote your own account');
  }

  const user = await User.findById(userId);
  if (!user) throw ApiError.notFound('User not found');

  const disabling = status === 'disabled' && user.status !== 'disabled';
  if (status !== undefined) user.status = status;
  if (isSuperAdmin !== undefined) user.isSuperAdmin = isSuperAdmin;
  await user.save();

  // Access tokens are already rejected for disabled users (authenticate reloads the
  // user), but refresh tokens must be revoked so no session survives re-enabling.
  if (disabling) await logoutAll(user._id);
  return user;
}

// Creates the super admin, or promotes (and re-activates) an existing user.
// An existing user's password is never changed.
export async function seedSuperAdmin({ email, password, name }) {
  const existing = await User.findOne({ email });
  if (existing) {
    existing.isSuperAdmin = true;
    existing.status = 'active';
    await existing.save();
    return { user: existing, created: false };
  }

  if (!password) throw ApiError.badRequest('A password is required to create a new user');
  const passwordHash = await bcrypt.hash(password, config.auth.bcryptRounds);
  const user = await User.create({ email, passwordHash, name, isSuperAdmin: true });
  return { user, created: true };
}
