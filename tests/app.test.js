import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';

const app = createApp();

test('GET /api/v1/health returns ok', async () => {
  const res = await request(app).get('/api/v1/health');
  assert.equal(res.status, 200);
  assert.equal(res.body.status, 'ok');
});

test('unknown route returns 404 JSON error', async () => {
  const res = await request(app).get('/api/v1/does-not-exist');
  assert.equal(res.status, 404);
  assert.match(res.body.error.message, /not found/);
});

test('GET /api/v1 returns API info', async () => {
  const res = await request(app).get('/api/v1');
  assert.equal(res.status, 200);
  assert.equal(res.body.version, 'v1');
});
