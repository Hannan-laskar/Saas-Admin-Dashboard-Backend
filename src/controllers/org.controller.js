import * as orgService from '../services/org.service.js';

export async function listMyOrgs(req, res) {
  res.json({ organizations: await orgService.listMyOrgs(req.user) });
}

export async function createOrg(req, res) {
  res.status(201).json({ organization: await orgService.createOrg(req.user, req.body) });
}

export function getOrg(req, res) {
  res.json({ organization: { ...req.organization.toJSON(), role: req.membership.role } });
}

export async function updateOrg(req, res) {
  const organization = await orgService.updateOrg(req.organization, req.body);
  res.json({ organization: { ...organization.toJSON(), role: req.membership.role } });
}

export async function deleteOrg(req, res) {
  await orgService.deleteOrg(req.organization);
  res.status(204).end();
}

export async function listMembers(req, res) {
  res.json({ members: await orgService.listMembers(req.organization._id) });
}

export async function addMember(req, res) {
  const member = await orgService.addMember(req.membership, req.organization._id, req.body);
  res.status(201).json({ member });
}

export async function changeMemberRole(req, res) {
  const member = await orgService.changeMemberRole(
    req.membership,
    req.organization._id,
    req.validated.params.userId,
    req.body.role,
  );
  res.json({ member });
}

export async function removeMember(req, res) {
  await orgService.removeMember(req.membership, req.organization._id, req.validated.params.userId);
  res.status(204).end();
}
