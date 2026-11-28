import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { setupTestDB } from './helpers/db.js';
import { createApp } from '../src/app.js';
import User from '../src/models/user.model.js';
import RefreshToken from '../src/models/refreshToken.model.js';

setupTestDB();
const app = createApp();

const CREDS = { email: 'Jane@Example.com', password: 'correct-horse-battery', name: 'Jane' };
const FRONTEND = 'http://localhost:3000';

// Returns the raw `rt` cookie value and its full Set-Cookie header.
function getRefreshCookie(res) {
  const header = (res.headers['set-cookie'] ?? []).find((c) => c.startsWith('rt='));
  return { header, value: header?.split(';')[0].slice(3) };
}

const register = (body = CREDS) => request(app).post('/api/v1/auth/register').send(body);
const login = (body = { email: CREDS.email, password: CREDS.password }) =>
  request(app).post('/api/v1/auth/login').send(body);
const refreshWith = (rt) =>
  request(app).post('/api/v1/auth/refresh').set('Cookie', `rt=${rt}`).set('Origin', FRONTEND);
const me = (token) => request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`);

test('register creates user, org and owner membership, and starts a session', async () => {
  const res = await register();
  assert.equal(res.status, 201);
  assert.equal(res.body.user.email, 'jane@example.com');
  assert.equal(res.body.user.passwordHash, undefined);
  assert.equal(res.body.organization.name, "Jane's Organization");
  assert.ok(res.body.accessToken);

  const { header, value } = getRefreshCookie(res);
  assert.ok(value);
  assert.match(header, /HttpOnly/);
  assert.match(header, /Path=\/api\/v1\/auth/);
  assert.match(header, /SameSite=Lax/);

  const meRes = await me(res.body.accessToken);
  assert.equal(meRes.status, 200);
  assert.equal(meRes.body.user.email, 'jane@example.com');
  assert.equal(meRes.body.memberships.length, 1);
  assert.equal(meRes.body.memberships[0].role, 'owner');
  assert.equal(meRes.body.memberships[0].organization.id, res.body.organization.id);
});

test('register stores a hash, not the password', async () => {
  await register();
  const user = await User.findOne().select('+passwordHash');
  assert.notEqual(user.passwordHash, CREDS.password);
  assert.match(user.passwordHash, /^\$2[aby]\$/);
});

test('register rejects a duplicate email with 409', async () => {
  await register();
  const res = await register({ ...CREDS, email: 'JANE@example.com' });
  assert.equal(res.status, 409);
});

test('register validates input with 400 and details', async () => {
  const res = await register({ email: 'not-an-email', password: 'short', name: '' });
  assert.equal(res.status, 400);
  const paths = res.body.error.details.map((d) => d.path).sort();
  assert.deepEqual(paths, ['email', 'name', 'password']);
});

test('register ignores attempts to self-grant super admin', async () => {
  const res = await register({ ...CREDS, isSuperAdmin: true });
  assert.equal(res.status, 201);
  assert.equal(res.body.user.isSuperAdmin, false);
});

test('login succeeds and records lastLoginAt', async () => {
  await register();
  const res = await login();
  assert.equal(res.status, 200);
  assert.ok(res.body.accessToken);
  assert.ok(getRefreshCookie(res).value);
  assert.ok((await User.findOne()).lastLoginAt);
});

test('login gives the same 401 for wrong password and unknown email', async () => {
  await register();
  const wrongPw = await login({ email: CREDS.email, password: 'wrong-password' });
  const unknown = await login({ email: 'nobody@example.com', password: 'whatever-pw' });
  assert.equal(wrongPw.status, 401);
  assert.equal(unknown.status, 401);
  assert.equal(wrongPw.body.error.message, 'Invalid credentials');
  assert.equal(unknown.body.error.message, 'Invalid credentials');
});

test('/auth/me rejects missing, malformed, wrongly signed and expired tokens', async () => {
  const { body } = await register();
  const { sub } = jwt.decode(body.accessToken);
  const forged = jwt.sign({ sa: true }, 'some-other-secret', { subject: sub });
  const expired = jwt.sign({ sa: false }, process.env.JWT_ACCESS_SECRET, {
    subject: sub,
    expiresIn: -10,
  });

  assert.equal((await request(app).get('/api/v1/auth/me')).status, 401);
  assert.equal((await me('garbage')).status, 401);
  assert.equal((await me(forged)).status, 401);
  assert.equal((await me(expired)).status, 401);
});

test('refresh rotates the token and returns a new access token', async () => {
  const rt1 = getRefreshCookie(await register()).value;
  const res = await refreshWith(rt1);
  assert.equal(res.status, 200);
  assert.ok(res.body.accessToken);
  const rt2 = getRefreshCookie(res).value;
  assert.ok(rt2);
  assert.notEqual(rt2, rt1);
  assert.equal((await me(res.body.accessToken)).status, 200);
});

test('reusing a rotated refresh token revokes the whole family', async () => {
  const rt1 = getRefreshCookie(await register()).value;
  const rt2 = getRefreshCookie(await refreshWith(rt1)).value;

  const replay = await refreshWith(rt1);
  assert.equal(replay.status, 401);
  assert.match(replay.body.error.message, /reuse/);

  // The legitimate latest token is now dead too.
  assert.equal((await refreshWith(rt2)).status, 401);
  assert.equal(await RefreshToken.countDocuments({ revokedAt: null }), 0);
});

test('refresh rejects a missing or unknown token', async () => {
  const missing = await request(app).post('/api/v1/auth/refresh');
  assert.equal(missing.status, 401);
  assert.equal((await refreshWith('not-a-real-token')).status, 401);
});

test('refresh rejects an untrusted Origin', async () => {
  const rt = getRefreshCookie(await register()).value;
  const res = await request(app)
    .post('/api/v1/auth/refresh')
    .set('Cookie', `rt=${rt}`)
    .set('Origin', 'https://evil.example');
  assert.equal(res.status, 403);
});

test('logout revokes the session and clears the cookie', async () => {
  const rt = getRefreshCookie(await register()).value;
  const res = await request(app)
    .post('/api/v1/auth/logout')
    .set('Cookie', `rt=${rt}`)
    .set('Origin', FRONTEND);
  assert.equal(res.status, 204);
  assert.match(getRefreshCookie(res).header, /Expires=Thu, 01 Jan 1970/);
  assert.equal((await refreshWith(rt)).status, 401);
});

test('logout without a cookie still succeeds', async () => {
  assert.equal((await request(app).post('/api/v1/auth/logout')).status, 204);
});

test('logout-all revokes every session of the user', async () => {
  const { body } = await register();
  const rtA = getRefreshCookie(await login()).value;
  const rtB = getRefreshCookie(await login()).value;

  const res = await request(app)
    .post('/api/v1/auth/logout-all')
    .set('Authorization', `Bearer ${body.accessToken}`);
  assert.equal(res.status, 204);
  assert.equal((await refreshWith(rtA)).status, 401);
  assert.equal((await refreshWith(rtB)).status, 401);
});

test('a disabled user cannot log in, use access tokens, or refresh', async () => {
  const reg = await register();
  const rt = getRefreshCookie(reg).value;
  await User.updateOne({}, { status: 'disabled' });

  assert.equal((await me(reg.body.accessToken)).status, 401);
  assert.equal((await login()).status, 401);
  assert.equal((await refreshWith(rt)).status, 401);
});

test('CORS allows credentials for the frontend origin', async () => {
  const res = await request(app).options('/api/v1/auth/login').set('Origin', FRONTEND);
  assert.equal(res.headers['access-control-allow-origin'], FRONTEND);
  assert.equal(res.headers['access-control-allow-credentials'], 'true');
});
