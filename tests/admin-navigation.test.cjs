const test = require('node:test');
const assert = require('node:assert/strict');

test('every admin tool includes the shared navigation and marks its section', async () => {
  const matches = await import('../worker/match-pages.mjs');
  const editing = await import('../worker/game-edit-pages.mjs');
  const management = await import('../worker/admin-management-pages.mjs');
  const pages = [
    [matches.fixtureEntryPage, '/admin/fixture-entry'],
    [matches.fixtureListPage, '/admin/fixtures'],
    [matches.resultEntryPage, '/admin/fixtures'],
    [editing.editGameListPage, '/admin/edit-games'],
    [editing.editGamePage, '/admin/edit-games'],
    [management.playersPage, '/admin/players'],
    [management.paymentsPage, '/admin/subs'],
  ];
  const links = ['/admin', '/admin/fixture-entry', '/admin/fixtures', '/admin/edit-games', '/admin/players', '/admin/subs', '/'];
  for (const [render, active] of pages) {
    const html = render();
    assert.match(html, /<nav class="admin-nav-desktop" aria-label="Admin navigation">/);
    assert.match(html, /<details class="admin-nav-mobile">/);
    for (const href of links) assert.ok(html.includes(`href="${href}"`), `${render.name} missing ${href}`);
    assert.ok(html.includes(`href="${active}" aria-current="page"`), `${render.name} does not mark ${active} as current`);
  }
});
