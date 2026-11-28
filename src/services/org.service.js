import ApiError from '../utils/ApiError.js';
import User from '../models/user.model.js';
import Organization from '../models/organization.model.js';
import Membership from '../models/membership.model.js';
import { slugify } from './auth.service.js';

// `actor` everywhere below is the caller's req.membership ({ userId, role }),
// so super admins acting through loadMembership count as owners.

const PRIVILEGED_ROLES = ['owner', 'admin'];

function toMemberDTO(membership) {
  const user = membership.userId;
  return {
    user: { id: user._id.toString(), email: user.email, name: user.name, status: user.status },
    role: membership.role,
    joinedAt: membership.createdAt,
  };
}

// Owners may do anything. Admins may only manage plain members, and may not
// grant admin/owner. Only owners can grant or remove the owner/admin roles.
function assertCanManage(actor, targetRole, newRole) {
  if (actor.role === 'owner') return;
  if (actor.role === 'admin' && targetRole === 'member' && (!newRole || newRole === 'member')) {
    return;
  }
  throw ApiError.forbidden('Only owners can manage owners and admins');
}

// An organization must always keep at least one owner.
async function assertNotLastOwner(orgId, targetMembership) {
  if (targetMembership.role !== 'owner') return;
  const owners = await Membership.countDocuments({ orgId, role: 'owner' });
  if (owners <= 1) {
    throw ApiError.conflict('An organization must have at least one owner');
  }
}

async function findTargetMembership(orgId, userId) {
  const membership = await Membership.findOne({ orgId, userId });
  if (!membership) throw ApiError.notFound('Member not found');
  return membership;
}

export async function listMyOrgs(user) {
  const memberships = await Membership.find({ userId: user._id })
    .populate('orgId')
    .sort({ createdAt: 1 });
  return memberships
    .filter((m) => m.orgId)
    .map((m) => ({ ...m.orgId.toJSON(), role: m.role }));
}

export async function createOrg(user, { name }) {
  const organization = await Organization.create({
    name,
    slug: slugify(name),
    createdBy: user._id,
  });
  try {
    await Membership.create({ userId: user._id, orgId: organization._id, role: 'owner' });
  } catch (err) {
    await Organization.deleteOne({ _id: organization._id });
    throw err;
  }
  return { ...organization.toJSON(), role: 'owner' };
}

export async function updateOrg(organization, { name }) {
  if (name !== undefined) organization.name = name;
  await organization.save();
  return organization;
}

export async function deleteOrg(organization) {
  await Membership.deleteMany({ orgId: organization._id });
  await Organization.deleteOne({ _id: organization._id });
}

export async function listMembers(orgId) {
  const memberships = await Membership.find({ orgId })
    .populate('userId', 'email name status')
    .sort({ createdAt: 1 });
  return memberships.filter((m) => m.userId).map(toMemberDTO);
}

export async function addMember(actor, orgId, { email, role }) {
  assertCanManage(actor, 'member', role);

  const user = await User.findOne({ email });
  if (!user) throw ApiError.notFound('No user with that email');
  if (await Membership.exists({ orgId, userId: user._id })) {
    throw ApiError.conflict('User is already a member of this organization');
  }

  const membership = await Membership.create({ orgId, userId: user._id, role });
  await membership.populate('userId', 'email name status');
  return toMemberDTO(membership);
}

export async function changeMemberRole(actor, orgId, targetUserId, newRole) {
  const target = await findTargetMembership(orgId, targetUserId);
  assertCanManage(actor, target.role, newRole);
  if (target.role === newRole) {
    await target.populate('userId', 'email name status');
    return toMemberDTO(target);
  }
  if (newRole !== 'owner') await assertNotLastOwner(orgId, target);

  target.role = newRole;
  await target.save();
  await target.populate('userId', 'email name status');
  return toMemberDTO(target);
}

export async function removeMember(actor, orgId, targetUserId) {
  const target = await findTargetMembership(orgId, targetUserId);
  const isSelf = target.userId.equals(actor.userId);

  // Anyone may leave. Removing someone else needs at least admin, plus the manage rules.
  if (!isSelf) {
    if (!PRIVILEGED_ROLES.includes(actor.role)) {
      throw ApiError.forbidden('Requires admin role or higher');
    }
    assertCanManage(actor, target.role);
  }
  await assertNotLastOwner(orgId, target);
  await target.deleteOne();
}
