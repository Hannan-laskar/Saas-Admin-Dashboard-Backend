import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setupTestDB } from './helpers/db.js';
import User from '../src/models/user.model.js';
import Organization from '../src/models/organization.model.js';
import Membership, { roleRank } from '../src/models/membership.model.js';
import RefreshToken from '../src/models/refreshToken.model.js';

setupTestDB();

const makeUser = (overrides = {}) =>
  User.create({ email: ' Jane@Example.com ', passwordHash: 'hash', name: 'Jane', ...overrides });

const makeOrg = (user) => Organization.create({ name: 'Acme', slug: 'acme', createdBy: user._id });

test('User normalizes email and applies defaults', async () => {
  const user = await makeUser();
  assert.equal(user.email, 'jane@example.com');
  assert.equal(user.isSuperAdmin, false);
  assert.equal(user.status, 'active');
});

test('User toJSON exposes id and never passwordHash', async () => {
  const json = (await makeUser()).toJSON();
  assert.equal(typeof json.id, 'string');
  assert.equal(json._id, undefined);
  assert.equal(json.passwordHash, undefined);
});

test('User passwordHash is excluded from queries unless selected', async () => {
  await makeUser();
  assert.equal((await User.findOne()).passwordHash, undefined);
  assert.equal((await User.findOne().select('+passwordHash')).passwordHash, 'hash');
});

test('User email must be unique (case-insensitive)', async () => {
  await makeUser();
  await assert.rejects(makeUser({ email: 'JANE@example.com' }), { code: 11000 });
});

test('Membership is unique per user and org', async () => {
  const user = await makeUser();
  const org = await makeOrg(user);
  await Membership.create({ userId: user._id, orgId: org._id, role: 'owner' });
  await assert.rejects(
    Membership.create({ userId: user._id, orgId: org._id, role: 'member' }),
    { code: 11000 },
  );
});

test('Membership rejects unknown roles; roles are ranked', async () => {
  const user = await makeUser();
  const org = await makeOrg(user);
  await assert.rejects(Membership.create({ userId: user._id, orgId: org._id, role: 'god' }), {
    name: 'ValidationError',
  });
  assert.ok(roleRank('owner') > roleRank('admin'));
  assert.ok(roleRank('admin') > roleRank('member'));
  assert.equal(roleRank('nope'), 0);
});

test('RefreshToken has a TTL index on expiresAt', async () => {
  const indexes = await RefreshToken.collection.indexes();
  const ttl = indexes.find((i) => i.key.expiresAt === 1);
  assert.equal(ttl?.expireAfterSeconds, 0);
});
