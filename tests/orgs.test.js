import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { setupTestDB } from './helpers/db.js';
import { createApp } from '../src/app.js';
import User from '../src/models/user.model.js';
import Membership from '../src/models/membership.model.js';

setupTestDB();
const app = createApp();
const API = '/api/v1/orgs';

// Registers a user (who also gets a personal org) and returns an authed client.
async function makeUser(name) {
  const res = await request(app)
    .post('/api/v1/auth/register')
    .send({ email: `${name}@example.com`, password: 'password-1234', name });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const auth = (req) => req.set('Authorization', `Bearer ${res.body.accessToken}`);
  return {
    id: res.body.user.id,
    email: res.body.user.email,
    org: res.body.organization,
    get: (path) => auth(request(app).get(path)),
    post: (path, body) => auth(request(app).post(path)).send(body),
    patch: (path, body) => auth(request(app).patch(path)).send(body),
    del: (path) => auth(request(app).delete(path)),
  };
}

// An org owned by `owner`, plus an admin and a member.
async function makeTeam() {
  const [owner, admin, member, outsider] = await Promise.all(
    ['owner', 'admin', 'member', 'outsider'].map(makeUser),
  );
  const orgId = owner.org.id;
  assert.equal((await owner.post(`${API}/${orgId}/members`, { email: admin.email, role: 'admin' })).status, 201);
  assert.equal((await owner.post(`${API}/${orgId}/members`, { email: member.email })).status, 201);
  return { owner, admin, member, outsider, orgId, base: `${API}/${orgId}` };
}

test('GET /orgs lists my orgs with role; POST /orgs makes me owner', async () => {
  const alice = await makeUser('alice');
  const created = await alice.post(API, { name: 'Second Org' });
  assert.equal(created.status, 201);
  assert.equal(created.body.organization.role, 'owner');
  assert.match(created.body.organization.slug, /^second-org-[a-f0-9]{6}$/);

  const list = await alice.get(API);
  assert.equal(list.status, 200);
  assert.deepEqual(
    list.body.organizations.map((o) => [o.name, o.role]),
    [["alice's Organization", 'owner'], ['Second Org', 'owner']],
  );
});

test('org routes require authentication', async () => {
  assert.equal((await request(app).get(API)).status, 401);
});

test('member can read the org and members but cannot modify', async () => {
  const { member, base } = await makeTeam();
  const org = await member.get(base);
  assert.equal(org.status, 200);
  assert.equal(org.body.organization.role, 'member');

  const members = await member.get(`${base}/members`);
  assert.equal(members.status, 200);
  assert.deepEqual(members.body.members.map((m) => m.role).sort(), ['admin', 'member', 'owner']);
  assert.equal(members.body.members[0].user.passwordHash, undefined);

  assert.equal((await member.patch(base, { name: 'Hacked' })).status, 403);
  assert.equal((await member.del(base)).status, 403);
  assert.equal((await member.post(`${base}/members`, { email: 'x@example.com' })).status, 403);
});

test('non-members get 404, the same as for a missing org; bad ids get 400', async () => {
  const { outsider, base } = await makeTeam();
  const notMine = await outsider.get(base);
  const missing = await outsider.get(`${API}/${'0'.repeat(24)}`);
  assert.equal(notMine.status, 404);
  assert.equal(missing.status, 404);
  assert.deepEqual(notMine.body, missing.body);
  assert.equal((await outsider.patch(base, { name: 'x' })).status, 404);
  assert.equal((await outsider.get(`${API}/not-an-id`)).status, 400);
});

test('admin can update the org but not delete it', async () => {
  const { admin, base } = await makeTeam();
  const res = await admin.patch(base, { name: 'Renamed' });
  assert.equal(res.status, 200);
  assert.equal(res.body.organization.name, 'Renamed');
  assert.equal((await admin.patch(base, {})).status, 400);
  assert.equal((await admin.del(base)).status, 403);
});

test('admin can add plain members only', async () => {
  const { admin, base } = await makeTeam();
  const carol = await makeUser('carol');
  assert.equal((await admin.post(`${base}/members`, { email: carol.email, role: 'admin' })).status, 403);
  assert.equal((await admin.post(`${base}/members`, { email: carol.email, role: 'owner' })).status, 403);
  const ok = await admin.post(`${base}/members`, { email: carol.email });
  assert.equal(ok.status, 201);
  assert.equal(ok.body.member.role, 'member');
  assert.equal(ok.body.member.user.email, carol.email);
});

test('adding an unknown email is 404; adding an existing member is 409', async () => {
  const { owner, member, base } = await makeTeam();
  assert.equal((await owner.post(`${base}/members`, { email: 'ghost@example.com' })).status, 404);
  assert.equal((await owner.post(`${base}/members`, { email: member.email })).status, 409);
});

test('admin cannot change or remove owners or admins, nor promote members', async () => {
  const { owner, admin, member, base } = await makeTeam();
  assert.equal((await admin.patch(`${base}/members/${owner.id}`, { role: 'member' })).status, 403);
  assert.equal((await admin.del(`${base}/members/${owner.id}`)).status, 403);
  assert.equal((await admin.patch(`${base}/members/${member.id}`, { role: 'admin' })).status, 403);
});

test('admin can remove a member; a member cannot remove others', async () => {
  const { admin, member, owner, base } = await makeTeam();
  assert.equal((await member.del(`${base}/members/${admin.id}`)).status, 403);
  assert.equal((await member.del(`${base}/members/${owner.id}`)).status, 403);
  assert.equal((await admin.del(`${base}/members/${member.id}`)).status, 204);
  assert.equal((await member.get(base)).status, 404);
});

test('a member can leave the org', async () => {
  const { member, base } = await makeTeam();
  assert.equal((await member.del(`${base}/members/${member.id}`)).status, 204);
  assert.equal((await member.get(base)).status, 404);
});

test('role changes take effect immediately, without a new token', async () => {
  const { owner, member, base } = await makeTeam();
  assert.equal((await member.patch(base, { name: 'Nope' })).status, 403);
  const res = await owner.patch(`${base}/members/${member.id}`, { role: 'admin' });
  assert.equal(res.status, 200);
  assert.equal(res.body.member.role, 'admin');
  assert.equal((await member.patch(base, { name: 'Yes' })).status, 200);
});

test('the last owner cannot be demoted, removed, or leave', async () => {
  const { owner, base } = await makeTeam();
  assert.equal((await owner.patch(`${base}/members/${owner.id}`, { role: 'admin' })).status, 409);
  assert.equal((await owner.del(`${base}/members/${owner.id}`)).status, 409);
  assert.equal(await Membership.countDocuments({ role: 'owner', orgId: owner.org.id }), 1);
});

test('with a second owner, the original owner can step down and leave', async () => {
  const { owner, admin, base } = await makeTeam();
  assert.equal((await owner.patch(`${base}/members/${admin.id}`, { role: 'owner' })).status, 200);
  assert.equal((await owner.patch(`${base}/members/${owner.id}`, { role: 'member' })).status, 200);
  assert.equal((await owner.del(`${base}/members/${owner.id}`)).status, 204);
  // The remaining owner is now the last one.
  assert.equal((await admin.del(`${base}/members/${admin.id}`)).status, 409);
});

test('changing the role of a non-member is 404', async () => {
  const { owner, outsider, base } = await makeTeam();
  assert.equal((await owner.patch(`${base}/members/${outsider.id}`, { role: 'admin' })).status, 404);
  assert.equal((await owner.del(`${base}/members/${outsider.id}`)).status, 404);
});

test('owner can delete the org, which removes all memberships', async () => {
  const { owner, member, orgId, base } = await makeTeam();
  assert.equal((await owner.del(base)).status, 204);
  assert.equal(await Membership.countDocuments({ orgId }), 0);
  assert.equal((await owner.get(base)).status, 404);
  assert.equal((await member.get(base)).status, 404);
});

test('a super admin can act as owner in any org without being listed in it', async () => {
  const { base, orgId } = await makeTeam();
  const root = await makeUser('root');
  await User.updateOne({ _id: root.id }, { isSuperAdmin: true });

  const org = await root.get(base);
  assert.equal(org.status, 200);
  assert.equal(org.body.organization.role, 'owner');
  assert.equal((await root.patch(base, { name: 'Moderated' })).status, 200);

  const members = await root.get(`${base}/members`);
  assert.ok(!members.body.members.some((m) => m.user.id === root.id));
  const myOrgs = await root.get(API);
  assert.ok(!myOrgs.body.organizations.some((o) => o.id === orgId));
});
