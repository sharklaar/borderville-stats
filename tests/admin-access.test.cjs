const { test } = require('node:test');
const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');

test('admin routes require a valid Access assertion with the configured audience', async () => {
  const worker = (await import('../worker/index.mjs')).default;
  const originalFetch = global.fetch;
  const previousCrypto = global.crypto;
  global.crypto = webcrypto;
  const pair = await webcrypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const jwk = await webcrypto.subtle.exportKey('jwk', pair.publicKey); jwk.kid = 'test-key';
  global.fetch = async url => { assert.equal(String(url), 'https://team.cloudflareaccess.com/cdn-cgi/access/certs'); return Response.json({ keys: [jwk] }); };
  const env = { ACCESS_TEAM_DOMAIN: 'team.cloudflareaccess.com', ACCESS_AUDIENCE: 'admin-app', ADMIN_ROLES: JSON.stringify({ 'owner@example.test': 'superuser', 'admin@example.test': 'admin', 'subs@example.test': 'subs', 'reader@example.test': 'read' }) };
  const encoded = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  async function token(overrides = {}) {
    const header = encoded({ alg: 'RS256', kid: 'test-key' });
    const claims = encoded({ iss: 'https://team.cloudflareaccess.com', aud: ['admin-app'], email: 'owner@example.test', exp: Math.floor(Date.now() / 1000) + 60, ...overrides });
    const message = `${header}.${claims}`;
    const signature = await webcrypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, Buffer.from(message));
    return message + '.' + Buffer.from(signature).toString('base64url');
  }
  const call = (path, assertion, settings = env) => worker.fetch(new Request('https://example.test' + path, { headers: assertion ? { 'Cf-Access-Jwt-Assertion': assertion } : {} }), settings);
  try {
    assert.equal((await call('/api/admin/session')).status, 401);
    assert.equal((await call('/admin/match-entry')).status, 401);
    assert.equal((await call('/api/admin/players', 'malformed')).status, 401);
    assert.equal((await call('/api/admin/session', await token({ aud: ['other'] }))).status, 401);
    assert.equal((await call('/api/admin/session', await token({ exp: 1 }))).status, 401);
    const predictionEnv = { ...env, PREDICTIONS_ACCESS_AUDIENCE: 'prediction-app' };
    const predictionToken = await token({ aud: ['prediction-app'], email: 'player@example.test' });
    assert.equal((await call('/predict', predictionToken, { ...env })).status, 401);
    assert.equal((await call('/predict', await token(), predictionEnv)).status, 401);
    assert.equal((await call('/admin', predictionToken, predictionEnv)).status, 401);
    assert.equal((await call('/predict', predictionToken, predictionEnv)).status, 302);
    const good = await token();
    assert.equal((await (await call('/api/admin/session', good)).json()).authenticated, true);
    const html = await (await call('/admin', good)).text();
    assert.match(html, /href="\/admin\/fixture-entry"/);
    assert.match(html, /href="\/admin\/edit-games"/);
    assert.equal((await call('/admin/edit-games')).status, 401);
    assert.match(await (await call('/admin/edit-games', good)).text(), /Edit games/);
    assert.match(await (await call('/admin/match-entry', good)).text(), /\/api\/admin\/players/);
    assert.equal((await call('/api/admin/session', good, { ...env, ACCESS_AUDIENCE: '' })).status, 401);
    assert.equal((await call('/api/admin/players', good)).status, 503);
    const dbEnv = { ...env, BORDERVILLE_DB: { prepare(sql) {
      assert.match(sql, /json_extract/);
      return { async all() { return { results: [{ id: 'p1', name: 'Pat' }] }; } };
    } } };
    assert.deepEqual((await (await call('/api/admin/players', good, dbEnv)).json()).players, [{ id: 'p1', name: 'Pat' }]);
    assert.equal((await call('/api/admin/players', null, dbEnv)).status, 401);
    const writeEnv = { ...env, BORDERVILLE_DB: {}, ENABLE_MATCH_WRITES: 'production' };
    const write = (assertion, settings = writeEnv, origin = 'https://example.test') => worker.fetch(new Request('https://example.test/api/admin/fixtures', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin, ...(assertion ? { 'Cf-Access-Jwt-Assertion': assertion } : {}) }, body: '{}'
    }), settings);
    assert.equal((await write()).status, 401);
    assert.equal((await write(await token({ aud: ['other'] }))).status, 401);
    assert.equal((await write(good, { ...writeEnv, ENABLE_MATCH_WRITES: 'disabled' })).status, 403);
    assert.equal((await write(good, writeEnv, 'https://other.test')).status, 403);
    assert.equal((await write(good)).status, 400);
    const admin = await token({ email: 'ADMIN@example.test' });
    const subs = await token({ email: 'subs@example.test' });
    const reader = await token({ email: 'reader@example.test' });
    const unknown = await token({ email: 'unknown@example.test' });
    assert.equal((await call('/admin', unknown)).status, 403);
    assert.equal((await call('/admin', good, { ...env, ADMIN_ROLES: '{' })).status, 403);
    for (const path of ['/admin/subs', '/api/admin/payments', '/api/admin/payment-history']) {
      assert.equal((await call(path, admin)).status, 403, path);
      assert.equal((await call(path, reader)).status, 403, path);
    }
    for (const path of ['/admin/fixture-entry', '/admin/fixtures', '/admin/players', '/api/admin/fixtures']) assert.equal((await call(path, subs)).status, 403, path);
    assert.equal((await call('/admin/subs', subs)).status, 200);
    assert.equal((await call('/admin/subs', good)).status, 200);
    assert.equal((await call('/admin/players', admin)).status, 200);
    assert.equal((await call('/admin/players', reader)).status, 200);
    assert.equal((await write(reader)).status, 403);
    assert.equal((await write(subs)).status, 403);
    assert.equal((await write(admin)).status, 400);
    const paymentWrite = assertion => worker.fetch(new Request('https://example.test/api/admin/payments', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://example.test', 'Cf-Access-Jwt-Assertion': assertion }, body: '{}' }), writeEnv);
    assert.equal((await paymentWrite(admin)).status, 403);
    assert.equal((await paymentWrite(reader)).status, 403);
    assert.equal((await paymentWrite(subs)).status, 400);
    assert.equal((await paymentWrite(good)).status, 400);
    const subsHtml = await (await call('/admin', subs)).text();
    assert.match(subsHtml, /href="\/admin\/subs"/);
    assert.doesNotMatch(subsHtml, /href="\/admin\/fixture-entry"/);
    const adminHtml = await (await call('/admin', admin)).text();
    assert.doesNotMatch(adminHtml, /href="\/admin\/subs"/);
    const readHtml = await (await call('/admin', reader)).text();
    assert.match(readHtml, /Read-only access/);
    assert.doesNotMatch(readHtml, /href="\/admin\/fixture-entry"/);
  } finally { global.fetch = originalFetch; global.crypto = previousCrypto; }
});
