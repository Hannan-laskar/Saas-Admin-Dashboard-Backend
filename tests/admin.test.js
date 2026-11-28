import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { setupTestDB } from './helpers/db.js';
import { createApp } from '../src/app.js';
import User from '../src/models/user.model.js';
import RefreshToken from '../src/models/refreshToken.model.js';
import { seedSuperAdmin } from '../src/services/admin.service.js';

setupTestDB();
const app = createApp();
const API = '/api/v1/admin/users';
const PASSWORD = 'password-1234';

async function makeUser(name, { superAdmin = false } = {}) {
  const res = await request(app)
    .post('/api/v1/auth/register')
    .send({ email: `${name}@example.com`, password: PASSWORD, name });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  if (superAdmin) await User.updateOne({ _id: res.body.user.id }, { isSuperAdmin: true });
  const auth = (req) => req.set('Authorization', `Bearer ${res.body.accessToken}`);
  const rt = res.headers['set-cookie'].find((c) => c.startsWith('rt=')).split(';')[0].slice(3);
  return {
    id: res.body.user.id,
    email: res.body.user.email,
    rt,
    get: (path) => auth(request(app).get(path)),
    patch: (path, body) => auth(request(app).patch(path)).send(body),
  };
}

const login = (email, password = PASSWORD) =>
  request(app).post('/api/v1/auth/login').send({ email, password });

test('admin routes require authentication and super admin', async () => {
  const user = await makeUser('regular');
  assert.equal((await request(app).get(API)).status, 401);
  assert.equal((await user.get(API)).status, 403);
  assert.equal((await user.patch(`${API}/${user.id}`, { isSuperAdmin: true })).status, 403);
});

test('lists users newest first with pagination metadata and no password hashes', async () => {
  const root = await makeUser('root', { superAdmin: true });
  for (const name of ['amy', 'bob', 'cat']) await makeUser(name);

  const page1 = await root.get(`${API}?limit=3`);
  assert.equal(page1.status, 200);
  assert.equal(page1.body.total, 4);
  assert.equal(page1.body.totalPages, 2);
  assert.deepEqual(
    page1.body.users.map((u) => u.name),
    ['cat', 'bob', 'amy'],
  );
  assert.ok(page1.body.users.every((u) => u.passwordHash === undefined && u.id));

  const page2 = await root.get(`${API}?limit=3&page=2`);
  assert.deepEqual(page2.body.users.map((u) => u.name), ['root']);
});

test('filters users by search and status', async () => {
  const root = await makeUser('root', { superAdmin: true });
  const amy = await makeUser('amy');
  await makeUser('bob');
  await User.updateOne({ _id: amy.id }, { status: 'disabled' });

  const search = await root.get(`${API}?search=BO`);
  assert.deepEqual(search.body.users.map((u) => u.name), ['bob']);

  // Regex characters are matched literally, not interpreted.
  assert.equal((await root.get(`${API}?search=.*`)).body.total, 0);

  const disabled = await root.get(`${API}?status=disabled`);
  assert.deepEqual(disabled.body.users.map((u) => u.name), ['amy']);
});

test('rejects invalid list queries', async () => {
  const root = await makeUser('root', { superAdmin: true });
  assert.equal((await root.get(`${API}?limit=1000`)).status, 400);
  assert.equal((await root.get(`${API}?page=0`)).status, 400);
  assert.equal((await root.get(`${API}?status=banned`)).status, 400);
});

test('disabling a user locks them out and revokes their sessions', async () => {
  const root = await makeUser('root', { superAdmin: true });
  const amy = await makeUser('amy');

  const res = await root.patch(`${API}/${amy.id}`, { status: 'disabled' });
  assert.equal(res.status, 200);
  assert.equal(res.body.user.status, 'disabled');
  assert.equal(await RefreshToken.countDocuments({ userId: amy.id, revokedAt: null }), 0);

  assert.equal((await amy.get('/api/v1/auth/me')).status, 401);
  assert.equal((await login(amy.email)).status, 401);

  // Re-enabling allows a fresh login, but old sessions stay revoked.
  assert.equal((await root.patch(`${API}/${amy.id}`, { status: 'active' })).status, 200);
  assert.equal((await login(amy.email)).status, 200);
  const oldRefresh = await request(app)
    .post('/api/v1/auth/refresh')
    .set('Cookie', `rt=${amy.rt}`);
  assert.equal(oldRefresh.status, 401);
});

test('a promoted user gains admin access immediately; demotion removes it', async () => {
  const root = await makeUser('root', { superAdmin: true });
  const amy = await makeUser('amy');

  assert.equal((await root.patch(`${API}/${amy.id}`, { isSuperAdmin: true })).status, 200);
  assert.equal((await amy.get(API)).status, 200);
  assert.equal((await root.patch(`${API}/${amy.id}`, { isSuperAdmin: false })).status, 200);
  assert.equal((await amy.get(API)).status, 403);
});

test('a super admin cannot disable or demote themselves', async () => {
  const root = await makeUser('root', { superAdmin: true });
  assert.equal((await root.patch(`${API}/${root.id}`, { status: 'disabled' })).status, 409);
  assert.equal((await root.patch(`${API}/${root.id}`, { isSuperAdmin: false })).status, 409);
  const me = await User.findById(root.id);
  assert.equal(me.status, 'active');
  assert.equal(me.isSuperAdmin, true);
});

test('rejects bad user updates', async () => {
  const root = await makeUser('root', { superAdmin: true });
  const amy = await makeUser('amy');
  assert.equal((await root.patch(`${API}/${'0'.repeat(24)}`, { status: 'active' })).status, 404);
  assert.equal((await root.patch(`${API}/not-an-id`, { status: 'active' })).status, 400);
  assert.equal((await root.patch(`${API}/${amy.id}`, {})).status, 400);
  assert.equal((await root.patch(`${API}/${amy.id}`, { email: 'x@example.com' })).status, 400);
  assert.equal((await root.patch(`${API}/${amy.id}`, { isSuperAdmin: 'yes' })).status, 400);
});

test('seedSuperAdmin creates a new super admin who can log in', async () => {
  const { user, created } = await seedSuperAdmin({
    email: 'boss@example.com',
    password: 'boss-password-1',
    name: 'Boss',
  });
  assert.equal(created, true);
  assert.equal(user.isSuperAdmin, true);
  const res = await login('boss@example.com', 'boss-password-1');
  assert.equal(res.status, 200);
  assert.equal(res.body.user.isSuperAdmin, true);
});

test('seedSuperAdmin promotes and re-activates an existing user without changing the password', async () => {
  const amy = await makeUser('amy');
  await User.updateOne({ _id: amy.id }, { status: 'disabled' });

  const { created } = await seedSuperAdmin({
    email: amy.email,
    password: 'a-different-password',
    name: 'Ignored',
  });
  assert.equal(created, false);
  const user = await User.findById(amy.id);
  assert.equal(user.isSuperAdmin, true);
  assert.equal(user.status, 'active');
  assert.equal(user.name, 'amy');
  assert.equal((await login(amy.email, PASSWORD)).status, 200);
});

test('seedSuperAdmin needs a password to create a new user', async () => {
  await assert.rejects(seedSuperAdmin({ email: 'new@example.com', name: 'New' }), {
    statusCode: 400,
  });
  assert.equal(await User.countDocuments(), 0);
});
