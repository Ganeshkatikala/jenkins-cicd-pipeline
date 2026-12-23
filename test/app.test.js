'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../src/app');

let server;
let baseUrl;

before(async () => {
  server = createServer();
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test('GET / returns service info', async () => {
  const res = await fetch(`${baseUrl}/`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.service, 'jenkins-cicd-pipeline');
  assert.equal(body.status, 'ok');
  assert.ok(body.version);
});

test('GET /health returns ok', async () => {
  const res = await fetch(`${baseUrl}/health`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.status, 'ok');
});

test('GET /api/greet defaults to world', async () => {
  const res = await fetch(`${baseUrl}/api/greet`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.message, 'Hello, world!');
});

test('GET /api/greet uses the name query parameter', async () => {
  const res = await fetch(`${baseUrl}/api/greet?name=Ganesh`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.message, 'Hello, Ganesh!');
});

test('unknown route returns 404 JSON', async () => {
  const res = await fetch(`${baseUrl}/does-not-exist`);
  assert.equal(res.status, 404);
  const body = await res.json();
  assert.equal(body.error, 'not found');
});

test('non-GET method returns 405', async () => {
  const res = await fetch(`${baseUrl}/health`, { method: 'POST' });
  assert.equal(res.status, 405);
});
