const { test } = require('node:test');
const assert = require('node:assert/strict');

test('standings are available to voters and remain hidden from non-voters until confirmation', async () => {
  const worker = (await import('../worker/index.mjs')).default;
  const originalFetch = global.fetch;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const fields = { 'Date Played': today, 'Pink Team Players': ['p1'], 'Blue Team Players': ['p2'] };
  const votes = new Map();
  global.fetch = async url => {
    const table = new URL(url).pathname.split('/').pop();
    const records = table === 'tbl4EwCT6YXa1TyWs' ? [{ id: 'match1', fields }] : table === 'tbl58HHS5mKXWlAby' ? [{ id: 'p1', fields: { Name: 'Pat' } }, { id: 'p2', fields: { Name: 'Sam' } }] : [];
    return Response.json({ records });
  };
  const db = { prepare(sql) { return { bind(...args) { return {
    async run() { const key = args[0] + args[1]; const exists = votes.has(key); if (!exists) votes.set(key, args[2]); return { meta: { changes: exists ? 0 : 1 } }; },
    async first() { return votes.has(args[0] + args[1]) ? { voted: 1 } : null; },
    async all() { return { results: [...votes.values()].map(choice => ({ choice, total: 1 })) }; }
  }; } }; } };
  const env = { AIRTABLE_TOKEN: 'test', AIRTABLE_BASE_ID: 'base', PREDICTIONS_DB: db };
  const get = () => worker.fetch(new Request('https://example.test/api/fixture'), env);
  const vote = () => worker.fetch(new Request('https://example.test/api/predictions', { method: 'POST', body: JSON.stringify({ matchId: 'match1', choice: 'pink', voter: '12345678-1234-1234-1234-123456789abc' }) }), env);
  const standings = (voter) => worker.fetch(new Request('https://example.test/api/prediction-results', { method: 'POST', body: JSON.stringify({ matchId: 'match1', voter }) }), env);
  try {
    let fixture = (await (await get()).json()).fixture;
    assert.deepEqual(fixture.pink, ['Pat']); assert.equal(fixture.totals, undefined);
    const voter = '12345678-1234-1234-1234-123456789abc';
    const other = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
    assert.equal((await standings(voter)).status, 403);
    const firstVote = await vote(); assert.equal(firstVote.status, 200);
    assert.equal((await firstVote.json()).totals.pink, 1);
    assert.equal((await (await vote()).json()).alreadyVoted, true);
    assert.equal((await (await standings(voter)).json()).totals.pink, 1);
    assert.equal((await standings(other)).status, 403);
    assert.equal((await (await get()).json()).fixture.totals, undefined);
    fields['Winning Team'] = 'DRAW'; fields['Pink Goals'] = 0; fields['Blue Goals'] = 0;
    fixture = (await (await get()).json()).fixture;
    assert.equal(fixture.confirmed, true); assert.equal(fixture.totals.pink, 1);
    assert.equal((await vote()).status, 409);
  } finally { global.fetch = originalFetch; }
});
