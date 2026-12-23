import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, test } from 'node:test';
import { createHelper } from './helper.mjs';

const TOKEN = 't'.repeat(32);
const cleanups = [];
afterEach(async () => {
  for (const c of cleanups.splice(0)) await c();
});

async function start({ existing = [], failing = false, stateFile } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'helper-'));
  const on = new Set(existing);
  const made = [];
  const state = stateFile ?? join(dir, 'sites.json');
  const control = { failing };
  const helper = await createHelper({
    runner: {
      exists: async (s) => on.has(s),
      create: async (s, opts) => {
        made.push({ site: s, ...opts });
        on.add(s);
        if (control.failing) throw new Error('disk full');
      },
      makeKey: async () => ({ apiKey: 'KEY', apiSecret: 'SECRET' }),
    },
    stateFile: state,
    token: TOKEN,
    siteUrl: 'http://{site}:8080',
    suffix: '.localhost',
    reserved: ['accounting.localhost'],
    log: () => {},
  });
  await new Promise((r) => helper.server.listen(0, '127.0.0.1', r));
  cleanups.push(async () => {
    await new Promise((r) => helper.server.close(r));
    await helper.idle();
    await rm(dir, { recursive: true, force: true });
  });
  const call = async (method, path, data, token = TOKEN) => {
    const res = await fetch(`http://127.0.0.1:${helper.server.address().port}${path}`, {
      method,
      headers: { authorization: `Bearer ${token}` },
      body: data ? JSON.stringify(data) : undefined,
    });
    return { status: res.status, body: await res.json() };
  };
  return { ...helper, call, made, control, state };
}

test('refuses a caller without the token', async () => {
  const h = await start();
  const res = await h.call('POST', '/sites', { siteName: 'a.localhost', owner: 'c1' }, 'wrong');
  assert.equal(res.status, 401);
  assert.equal(h.made.length, 0);
});

test('creates a site once, then gives its owner a key that is not written to disk', async () => {
  const h = await start();
  const first = await h.call('POST', '/sites', { siteName: 'a.localhost', owner: 'c1' });
  assert.equal(first.status, 202);
  assert.equal(first.body.state, 'creating');
  await h.call('POST', '/sites', { siteName: 'a.localhost', owner: 'c1' });
  await h.idle();
  assert.equal(h.made.length, 1);

  const seen = await h.call('GET', '/sites/a.localhost?owner=c1');
  assert.deepEqual(seen.body, {
    siteName: 'a.localhost',
    state: 'ready',
    baseUrl: 'http://a.localhost:8080',
  });
  const key = await h.call('POST', '/sites/a.localhost/key', { owner: 'c1' });
  assert.equal(key.body.apiSecret, 'SECRET');
  assert.ok(!(await readFile(h.state, 'utf8')).includes('SECRET'));
});

test("never gives one company another company's site", async () => {
  const h = await start();
  await h.call('POST', '/sites', { siteName: 'a.localhost', owner: 'c1' });
  await h.idle();
  assert.equal((await h.call('POST', '/sites', { siteName: 'a.localhost', owner: 'c2' })).status, 409);
  assert.equal((await h.call('POST', '/sites/a.localhost/key', { owner: 'c2' })).status, 409);
  assert.equal((await h.call('GET', '/sites/a.localhost?owner=c2')).status, 409);
});

test('gives no key for a site it did not create', async () => {
  const h = await start({ existing: ['old.localhost'] });
  const create = await h.call('POST', '/sites', { siteName: 'old.localhost', owner: 'c1' });
  assert.equal(create.status, 409);
  assert.equal((await h.call('POST', '/sites/old.localhost/key', { owner: 'c1' })).status, 409);
});

test('refuses names that are unsafe, outside the allowed ending, or reserved', async () => {
  const h = await start();
  for (const siteName of ['--force.localhost', '../x.localhost', 'a b.localhost', 'A.localhost', 'localhost', 'a.example.com'])
    assert.equal((await h.call('POST', '/sites', { siteName, owner: 'c1' })).status, 400, siteName);
  const reserved = await h.call('POST', '/sites', { siteName: 'accounting.localhost', owner: 'c1' });
  assert.equal(reserved.status, 409);
  assert.equal(h.made.length, 0);
});

test('a failed creation can be tried again and carries on with the half-made site', async () => {
  const h = await start({ failing: true });
  await h.call('POST', '/sites', { siteName: 'a.localhost', owner: 'c1' });
  await h.idle();
  assert.equal((await h.call('GET', '/sites/a.localhost?owner=c1')).body.state, 'failed');
  h.control.failing = false;
  await h.call('POST', '/sites', { siteName: 'a.localhost', owner: 'c1' });
  await h.idle();
  assert.deepEqual(h.made.map((m) => m.resume), [false, true]);
  assert.equal((await h.call('GET', '/sites/a.localhost?owner=c1')).body.state, 'ready');
});

test('refuses to start with a short token', async () => {
  await assert.rejects(createHelper({ token: 'short', stateFile: 'x' }), /32 characters/);
});
