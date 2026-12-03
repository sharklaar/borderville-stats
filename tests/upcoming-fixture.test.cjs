const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const code = fs.readFileSync('scripts/upcoming-fixture.js', 'utf8');

function element() {
  return { children: [], listeners: {}, append(...items) { this.children.push(...items); }, appendChild(item) { this.children.push(item); }, addEventListener(type, cb) { this.listeners[type] = cb; }, setAttribute(key, value) { this[key] = value; }, focus() { this.focused = true; } };
}
async function render(fixture) {
  const close = element(), modal = element(), date = element(), teams = element();
  modal.querySelector = () => close;
  modal.showModal = () => { modal.open = true; };
  modal.close = () => { modal.open = false; };
  const document = { getElementById: id => ({ 'upcoming-fixture': modal, 'fixture-modal-date': date, 'fixture-modal-teams': teams })[id], createElement: element };
  await vm.runInNewContext(code, { document, fetch: async () => ({ ok: true, json: async () => ({ fixture }) }), Date, encodeURIComponent });
  return { modal, teams, close };
}
test('fixture modal opens only for a fixture, shows teams and closes', async () => {
  assert.equal((await render(null)).modal.open, undefined);
  const { modal, teams, close } = await render({ date: '2026-12-10', pink: { captainId: 'p', players: [{ id: 'p', name: 'Sam Wheat' }] }, blue: { captainId: null, players: [{ id: 'b', name: 'A < B' }] } });
  assert.equal(modal.open, true);
  assert.equal(teams.children.length, 2);
  const player = teams.children[0].children[1].children[0];
  assert.match(player.children[0].src, /Sam_Wheat\.png$/);
  assert.equal(player.children[2]['aria-label'], 'Captain');
  assert.equal(teams.children[1].children[1].children[0].children[1].textContent, 'A < B');
  close.listeners.click();
  assert.equal(modal.open, false);
});
