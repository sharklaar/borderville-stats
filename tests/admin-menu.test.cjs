const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const code = fs.readFileSync('scripts/admin-menu.js', 'utf8');

test('admin sign-in remains available and changes label after authentication', async () => {
  async function run(fetch) {
    const link = { href: '/admin', textContent: 'Admin sign in' };
    const document = { querySelector: () => link };
    await vm.runInNewContext(code, { document, fetch });
    return link;
  }
  assert.equal((await run(async () => ({ ok: false }))).textContent, 'Admin sign in');
  assert.equal((await run(async () => ({ ok: true, json: async () => ({ authenticated: false }) }))).textContent, 'Admin sign in');
  assert.equal((await run(async () => { throw Error('redirect'); })).textContent, 'Admin sign in');
  const loggedIn = await run(async () => ({ ok: true, json: async () => ({ authenticated: true }) }));
  assert.equal(loggedIn.textContent, 'Admin'); assert.equal(loggedIn.href, '/admin');
});
