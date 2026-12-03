const { test } = require('node:test');
const assert = require('node:assert/strict');

test('admin writes require an explicitly enabled mode, same-origin POST and JSON', async () => {
  const { adminWriteAllowed } = await import('../worker/admin-write-guard.mjs');
  const req = (method = 'POST', origin = 'https://example.test', contentType = 'application/json') => new Request('https://example.test/api/admin/fixtures', { method, headers: { Origin: origin, 'Content-Type': contentType } });
  for (const mode of ['test-only', 'production']) {
    const env = { ENABLE_MATCH_WRITES: mode };
    assert.equal(adminWriteAllowed(req(), env), true);
    assert.equal(adminWriteAllowed(req('POST', 'https://example.test', 'application/json; charset=utf-8'), env), true);
    assert.equal(adminWriteAllowed(req('POST', 'https://other.test'), env), false);
    assert.equal(adminWriteAllowed(req('POST', 'https://example.test', 'application/jsonp'), env), false);
    assert.equal(adminWriteAllowed(req('GET'), env), false);
  }
  for (const mode of [undefined, '', 'disabled', 'true', 'Production']) assert.equal(adminWriteAllowed(req(), { ENABLE_MATCH_WRITES: mode }), false);
});
