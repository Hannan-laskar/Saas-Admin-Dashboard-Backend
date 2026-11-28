import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import config from '../config/index.js';
import ApiError from '../utils/ApiError.js';
import User from '../models/user.model.js';
import Organization from '../models/organization.model.js';
import Membership from '../models/membership.model.js';
import RefreshToken from '../models/refreshToken.model.js';
import {
  signAccessToken,
  generateRefreshToken,
  hashToken,
  refreshTokenExpiry,
} from '../lib/tokens.js';

const INVALID_CREDENTIALS = 'Invalid credentials';

// Compared against when the email doesn't exist, so response time doesn't reveal
// whether an account is registered. Computed lazily to keep startup fast.
let dummyHash;
const getDummyHash = async () =>
  (dummyHash ??= await bcrypt.hash('dummy-password', config.auth.bcryptRounds));

export function slugify(name) {
  const base = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `${base || 'org'}-${crypto.randomBytes(3).toString('hex')}`;
}

async function issueSession(user, ctx, familyId = crypto.randomUUID()) {
  const refreshToken = generateRefreshToken();
  const expiresAt = refreshTokenExpiry();
  const doc = await RefreshToken.create({
    userId: user._id,
    tokenHash: hashToken(refreshToken),
    familyId,
    expiresAt,
    userAgent: ctx.userAgent,
    ip: ctx.ip,
  });
  return { accessToken: signAccessToken(user), refreshToken, refreshExpiresAt: expiresAt, doc };
}

const revokeFamily = (familyId) =>
  RefreshToken.updateMany({ familyId, revokedAt: null }, { revokedAt: new Date() });

export async function register({ email, password, name, orgName }, ctx) {
  const passwordHash = await bcrypt.hash(password, config.auth.bcryptRounds);
  const user = await User.create({ email, passwordHash, name });

  // Standalone MongoDB has no transactions, so undo manually if setup fails midway.
  let organization;
  try {
    const orgDisplayName = orgName ?? `${name}'s Organization`;
    organization = await Organization.create({
      name: orgDisplayName,
      slug: slugify(orgDisplayName),
      createdBy: user._id,
    });
    await Membership.create({ userId: user._id, orgId: organization._id, role: 'owner' });
  } catch (err) {
    await Promise.all([
      User.deleteOne({ _id: user._id }),
      organization && Organization.deleteOne({ _id: organization._id }),
    ]);
    throw err;
  }

  const session = await issueSession(user, ctx);
  return { user, organization, ...session };
}

export async function login({ email, password }, ctx) {
  const user = await User.findOne({ email }).select('+passwordHash');
  if (!user) {
    await bcrypt.compare(password, await getDummyHash());
    throw ApiError.unauthorized(INVALID_CREDENTIALS);
  }
  if (!(await bcrypt.compare(password, user.passwordHash))) {
    throw ApiError.unauthorized(INVALID_CREDENTIALS);
  }
  if (user.status !== 'active') {
    throw ApiError.unauthorized('Account is disabled');
  }

  user.lastLoginAt = new Date();
  await user.save();
  return { user, ...(await issueSession(user, ctx)) };
}

export async function refresh(rawToken, ctx) {
  if (!rawToken) throw ApiError.unauthorized('Missing refresh token');

  const existing = await RefreshToken.findOne({ tokenHash: hashToken(rawToken) });
  if (!existing || existing.expiresAt <= new Date()) {
    throw ApiError.unauthorized('Invalid refresh token');
  }

  // Claim the token atomically: only one request can revoke an unrevoked token.
  // A token that was already revoked means it's being replayed, possibly stolen.
  const claimed = await RefreshToken.findOneAndUpdate(
    { _id: existing._id, revokedAt: null },
    { revokedAt: new Date() },
  );
  if (!claimed) {
    await revokeFamily(existing.familyId);
    throw ApiError.unauthorized('Refresh token reuse detected');
  }

  const user = await User.findById(existing.userId);
  if (!user || user.status !== 'active') {
    await revokeFamily(existing.familyId);
    throw ApiError.unauthorized('Invalid refresh token');
  }

  const session = await issueSession(user, ctx, existing.familyId);
  await RefreshToken.updateOne({ _id: existing._id }, { replacedBy: session.doc._id });
  return { user, ...session };
}

// Idempotent: an unknown or already-revoked token is not an error.
export async function logout(rawToken) {
  if (!rawToken) return;
  const existing = await RefreshToken.findOne({ tokenHash: hashToken(rawToken) });
  if (existing) await revokeFamily(existing.familyId);
}

export async function logoutAll(userId) {
  await RefreshToken.updateMany({ userId, revokedAt: null }, { revokedAt: new Date() });
}

export async function getMe(user) {
  const memberships = await Membership.find({ userId: user._id }).populate(
    'orgId',
    'name slug',
  );
  return {
    user,
    memberships: memberships
      .filter((m) => m.orgId)
      .map((m) => ({
        organization: { id: m.orgId._id.toString(), name: m.orgId.name, slug: m.orgId.slug },
        role: m.role,
      })),
  };
}
