const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

test('production routing fails closed for admin and blocks old API endpoints', async () => {
  const worker = (await import('../worker/production-entry.mjs')).default;
  const env = { ASSETS: { fetch: async () => new Response('public asset') } };
  const call = path => worker.fetch(new Request('https://example.test' + path), env);
  assert.equal(await (await call('/')).text(), 'public asset');
  assert.equal((await call('/admin')).status, 401);
  assert.equal((await call('/predict')).status, 401);
  assert.equal((await call('/predict/api')).status, 401);
  assert.equal((await call('/api/admin/players')).status, 401);
  assert.equal((await call('/data/aggregated.json')).status, 503);
  assert.equal((await call('/api/players')).status, 404);
  assert.equal((await call('/api/fixture')).status, 404);
  const oldSubs = await call('/super-secret-subs-page.html');
  assert.equal(oldSubs.status, 302);
  assert.equal(oldSubs.headers.get('location'), 'https://example.test/admin/subs');
});

test('production configuration keeps the dashboard-managed route and enables protected writes', () => {
  const raw = fs.readFileSync('worker/wrangler.production.jsonc', 'utf8').replace(/^\s*\/\/.*$/gm, '');
  const config = JSON.parse(raw);
  assert.equal(config.workers_dev, false);
  assert.equal(config.routes, undefined);
  assert.equal(config.vars.ENABLE_MATCH_WRITES, 'production');
  assert.match(config.vars.ACCESS_AUDIENCE, /^[a-f0-9]{64}$/);
  assert.match(config.vars.ACCESS_TEAM_DOMAIN, /^[a-z0-9-]+\.cloudflareaccess\.com$/);
  assert.equal(config.d1_databases[0].database_name, 'borderville-production');
});
