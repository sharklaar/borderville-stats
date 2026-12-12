const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const c = vm.createContext({});
vm.runInContext(fs.readFileSync('scripts/fpl-scoring.js', 'utf8'), c);
vm.runInContext(fs.readFileSync('scripts/leaderboards.js', 'utf8').replace(/main\(\);\s*$/, ''), c);
const players = Object.fromEntries(['a', 'b', 'c', 'g'].map(id => [id, {name: id}]));
const match = (id, extra = {}) => ({id, countsForStats: true, playersPink: ['a','b','c','g'], pinkDefs: ['a','b'], pinkGKId: 'g', pinkGoals: 2, blueGoals: 1, winningTeam: 'PINK', ...extra});

test('totals FPL points only while defending together, ranking cumulative rather than average', () => {
  const matches = [match('1'), match('2', {pinkDefs:['b','a']}), match('3', {pinkDefs:['a','c'], blueGoals:0}), match('4', {pinkDefs:['a']})];
  const goals = [{matchId:'1', scorerId:'a'}, {matchId:'4', scorerId:'a'}];
  // a+b: 20 + 5 goal points in first game, 20 in second = 45.
  // a+c: 28 in their single game, higher average but lower total.
  const rows = c.rankDefensivePartners(matches, goals, players, new Set(matches.map(m=>m.id)));
  assert.equal(rows[0].ids.join(','), 'a,b');
  assert.equal(rows[0].points, 45);
  assert.equal(rows[0].games, 2);
  assert.equal(rows[1].points, 28);
  assert.equal(c.rankDefensivePartners(matches, goals, players, new Set(['2']))[0].points, 20);
});

test('forms duos in trios and excludes keepers, duplicate defenders and non-stat matches', () => {
  const matches = [match('1', {pinkDefs:['a','b','c','g','a']}),match('2',{countsForStats:false})];
  const rows = c.rankDefensivePartners(matches, [], players, new Set(['1','2']));
  assert.equal(rows.length, 3);
  assert.ok(rows.every(r=>r.games===1 && r.points===20 && !r.ids.includes('g')));
});

test('shared scorer applies match roles, results and events to player totals', () => {
  const data = {
    players: {
      keeper: { name: 'Keeper', meta: { position: 'FWD' } },
      defender: { name: 'Defender' },
      forward: { name: 'Forward', meta: { position: 'DEF' } },
      opponent: { name: 'Opponent' },
      excluded: { name: 'Excluded', meta: { excluded: true } },
      absent: { name: 'Absent' },
    },
    matches: [
      { id: 'played', playersPink: ['keeper', 'defender', 'forward', 'excluded'],
        playersBlue: ['opponent'], pinkGKId: 'keeper', pinkDefs: ['defender'],
        blueDefs: ['opponent'], pinkGoals: 2, blueGoals: 0, winningTeam: 'PINK',
        captainPinkId: 'defender', motmIds: ['defender'], otfIds: ['defender'] },
      { id: 'friendly', countsForStats: false, playersPink: ['forward'], playersBlue: ['opponent'],
        pinkGoals: 5, blueGoals: 0, winningTeam: 'PINK', motmIds: ['forward'] },
    ],
    goals: [
      { matchId: 'played', scorerId: 'keeper' },
      { matchId: 'played', scorerId: 'defender', assistId: 'forward' },
      { matchId: 'played', scorerId: 'forward' },
      { matchId: 'played', scorerId: 'opponent', isOwnGoal: true },
      { matchId: 'friendly', scorerId: 'forward' },
    ],
  };
  const rows = c.buildFplTable(data);
  assert.deepEqual(Array.from(rows, row => row.id), ['defender', 'keeper', 'forward', 'opponent']);
  const byId = Object.fromEntries(Array.from(rows, row => [row.id, row]));
  // Keeper: appearance 1 + win 5 + clean sheet 8 + goalkeeper goal 9.
  assert.equal(byId.keeper.total, 23);
  // Defender: appearance 1 + win 5 + clean sheet 8 + goal 5 + MOTM 5 + captain 1 - OTF 1.
  assert.equal(byId.defender.total, 24);
  assert.equal(byId.defender.captainMotm, 1);
  // Forward: appearance 1 + win 3 + goal 3 + assist 2; the friendly does not count.
  assert.equal(byId.forward.total, 9);
  assert.equal(byId.forward.apps, 1);
  // Opponent: appearance 1 + conceded two 3 - own goal 2.
  assert.equal(byId.opponent.total, 2);
  assert.equal(byId.opponent.concede2, 1);
  assert.equal(byId.opponent.og, 1);
});

test('shared scorer awards defensive points for conceding one in a draw', () => {
  const data = { players: { a: { name: 'A' }, b: { name: 'B' } },
    matches: [{ id: 'draw', playersPink: ['a'], playersBlue: ['b'], pinkDefs: ['a'], blueGKId: 'b', pinkGoals: 1, blueGoals: 1 }], goals: [] };
  const rows = c.buildFplTable(data);
  assert.deepEqual(Array.from(rows, row => [row.id, row.total, row.concede1, row.wins]),
    [['a', 5, 1, 0], ['b', 5, 1, 0]]);
});


test('awards two points for conceding exactly three in a defensive role', () => {
  const data = { players: { a: { name: 'A' }, b: { name: 'B' } },
    matches: [{ id: 'three', playersPink: ['a'], playersBlue: ['b'], pinkDefs: ['a'], pinkGoals: 0, blueGoals: 3 }], goals: [] };
  const row = c.buildFplTable(data).find(r => r.id === 'a');
  assert.equal(row.concede3, 1);
  assert.equal(row.total, 3);
});

test('uses 2026 points weights and keeps 2027 scoring for matches assigned to 2027', () => {
  const fixtures = [
    { id: 'old', date: '2026-12-01' },
    { id: 'current', date: '2026-12-08', season: 2027 },
  ].map(game => match(game.id, { ...game, pinkGoals: 3, blueGoals: 3, winningTeam: 'DRAW', motmIds: ['a'] }));
  const goals = fixtures.map(game => ({ matchId: game.id, scorerId: 'a', assistId: 'b' }));
  const data = { players, matches: fixtures, goals };

  for (const [year, defenderTotal, assisterTotal, pairTotal] of [[2026, 10, 4, 14], [2027, 13, 5, 18]]) {
    const rows = c.buildFplTable({ ...data, meta: { year } });
    assert.equal(rows.find(row => row.id === 'a').total, defenderTotal);
    assert.equal(rows.find(row => row.id === 'b').total, assisterTotal);
    assert.equal(c.rankDefensivePartners(fixtures, goals, players, new Set([year === 2026 ? 'old' : 'current']))[0].points, pairTotal);
  }
});
