import mongoose from 'mongoose';
import ApiError from '../utils/ApiError.js';
import Organization from '../models/organization.model.js';
import Membership, { roleRank } from '../models/membership.model.js';

// All of these run after `authenticate`, so req.user is set.

export function requireSuperAdmin(req, _res, next) {
  if (!req.user.isSuperAdmin) return next(ApiError.forbidden());
  next();
}

// Resolves :orgId into req.organization and req.membership. Non-members get 404
// (not 403) so outsiders can't probe which organizations exist. Super admins who
// aren't members act as owners; their req.membership has `viaSuperAdmin: true`.
export async function loadMembership(req, _res, next) {
  const orgId = req.validated?.params?.orgId ?? req.params.orgId;
  const notFound = ApiError.notFound('Organization not found');
  if (!mongoose.isValidObjectId(orgId)) throw notFound;

  const [organization, membership] = await Promise.all([
    Organization.findById(orgId),
    Membership.findOne({ orgId, userId: req.user._id }),
  ]);
  if (!organization) throw notFound;

  if (membership) {
    req.membership = membership;
  } else if (req.user.isSuperAdmin) {
    req.membership = { userId: req.user._id, orgId: organization._id, role: 'owner', viaSuperAdmin: true };
  } else {
    throw notFound;
  }

  req.organization = organization;
  next();
}

// Must run after loadMembership. Roles are ranked member < admin < owner.
export function requireOrgRole(minRole) {
  return (req, _res, next) => {
    if (roleRank(req.membership?.role) < roleRank(minRole)) {
      return next(ApiError.forbidden(`Requires ${minRole} role or higher`));
    }
    next();
  };
}
