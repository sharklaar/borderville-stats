import { adminWriteAllowed } from "./admin-write-guard.mjs";
import { validPlayersOfMatch } from "./potm.mjs";
// Test-only two-stage match workflow. Existing imported rows are never updated.
const ROLES = { pink: ['Pink Team Players', 'Captain (Pink)'], blue: ['Blue Team Players', 'Captain (Blue)'] };
const uuid = () => crypto.randomUUID();
const json = (value, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } });
const invalid = message => json({ error: message }, 400);
const validId = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
function cleanList(value) { return Array.isArray(value) && value.every(validId) && new Set(value).size === value.length; }
function safeDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + 'T00:00:00Z'); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}
async function bodyOf(request) {
  const text = await request.text();
  if (text.length > 30000) throw new Error('Request too large');
  return JSON.parse(text);
}
async function fixtureDetails(db, id) {
  const row = await db.prepare('SELECT m.id, m.name, m.date, m.source_json, w.status, w.version FROM matches m JOIN fixture_workflow w ON w.match_id=m.id WHERE m.id=? AND NOT EXISTS (SELECT 1 FROM deleted_games d WHERE d.match_id=m.id)').bind(id).first();
  if (!row) return null;
  const { results } = await db.prepare('SELECT mp.role, mp.player_id AS id, p.name FROM match_players mp JOIN players p ON p.id=mp.player_id WHERE mp.match_id=? ORDER BY mp.position').bind(id).all();
  const team = side => ({ players: results.filter(r => r.role === ROLES[side][0]).map(r => ({ id: r.id, name: r.name })), captainId: results.find(r => r.role === ROLES[side][1])?.id || null });
  return { id: row.id, name: row.name, date: row.date, season: Number(JSON.parse(row.source_json).Season) || Number(row.date.slice(0, 4)), status: row.status, version: row.version, pink: team('pink'), blue: team('blue') };
}
// Public team sheets should not disclose the order in which players were picked.
export function publicTeamOrder(team, random = Math.random) {
  const captain = team.players.find(player => player.id === team.captainId);
  const others = team.players.filter(player => player.id !== team.captainId);
  for (let i = others.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [others[i], others[j]] = [others[j], others[i]];
  }
  return { ...team, players: captain ? [captain, ...others] : others };
}
export async function listFixtures(env, upcoming = false) {
  if (!env.BORDERVILLE_DB) return json({ error: 'Database not configured' }, 503);
  try {
    const { results } = await env.BORDERVILLE_DB.prepare("SELECT m.id FROM matches m JOIN fixture_workflow w ON w.match_id=m.id WHERE w.status='fixture' AND NOT EXISTS (SELECT 1 FROM deleted_games d WHERE d.match_id=m.id) ORDER BY m.date, m.id").all();
    const fixtures = await Promise.all(results.map(r => fixtureDetails(env.BORDERVILLE_DB, r.id)));
    if (upcoming) {
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
      const fixture = fixtures.find(f => f.date >= today) || null;
      return json({ fixture: fixture ? { ...fixture, pink: publicTeamOrder(fixture.pink), blue: publicTeamOrder(fixture.blue) } : null });
    }
    return json({ fixtures });
  } catch (error) { console.error('Fixture read failed', error); return json({ error: 'Unable to load fixtures' }, 503); }
}
export async function getFixture(env, id) {
  if (!env.BORDERVILLE_DB || !validId(id)) return json({ error: 'Fixture not found' }, 404);
  try { const fixture = await fixtureDetails(env.BORDERVILLE_DB, id); return fixture ? json({ fixture }) : json({ error: 'Fixture not found' }, 404); }
  catch (error) { console.error('Fixture read failed', error); return json({ error: 'Unable to load fixture' }, 503); }
}
export async function createFixture(request, env) {
  if (!env.BORDERVILLE_DB || !adminWriteAllowed(request, env)) return json({ error: 'Admin writes are unavailable' }, 403);
  try {
    const b = await bodyOf(request);
    if (!validId(b.requestId) || !safeDate(b.date) || !Number.isInteger(b.season) || b.season < 2026 || b.season > 2100) return invalid('A valid date and request ID are required.');
    for (const side of ['pink', 'blue']) {
      const t = b[side];
      if (!t || !cleanList(t.playerIds) || !t.playerIds.length || t.playerIds.length > 9 || !t.playerIds.includes(t.captainId)) return invalid('Choose 1–9 players and a captain for each team.');
    }
    const all = [...b.pink.playerIds, ...b.blue.playerIds];
    if (new Set(all).size !== all.length) return invalid('A player cannot be on both teams.');
    const previous = await env.BORDERVILLE_DB.prepare('SELECT match_id FROM fixture_workflow WHERE request_id=?').bind(b.requestId).first();
    if (previous) return json({ fixture: await fixtureDetails(env.BORDERVILLE_DB, previous.match_id), alreadySaved: true });
    const { results } = await env.BORDERVILLE_DB.prepare("SELECT id FROM players WHERE id IN (SELECT value FROM json_each(?)) AND lower(COALESCE(json_extract(source_json, '$.Excluded'), '')) != 'checked'").bind(JSON.stringify(all)).all();
    if (results.length !== all.length) return invalid('One or more players are unavailable.');
    const id = uuid(); const name = 'Fixture ' + b.date;
    const source = JSON.stringify({ Name: name, 'Date Played': b.date, Season: b.season, 'Counts for stats': 'checked' });
    const db = env.BORDERVILLE_DB;
    const statements = [db.prepare('INSERT INTO matches (id,name,date,source_row,source_json) VALUES (?,?,?,?,?)').bind(id, name, b.date, 0, source),
      db.prepare("INSERT INTO fixture_workflow (match_id,request_id,status,created_at) VALUES (?,?,'fixture',?)").bind(id, b.requestId, new Date().toISOString())];
    for (const side of ['pink', 'blue']) {
      b[side].playerIds.forEach((pid, i) => statements.push(db.prepare('INSERT INTO match_players (match_id,player_id,role,position) VALUES (?,?,?,?)').bind(id,pid,ROLES[side][0],i)));
      statements.push(db.prepare('INSERT INTO match_players (match_id,player_id,role,position) VALUES (?,?,?,0)').bind(id,b[side].captainId,ROLES[side][1]));
    }
    await db.batch(statements);
    return json({ fixture: await fixtureDetails(db, id) }, 201);
  } catch (error) {
    console.error('Fixture save failed', error);
    return json({ error: 'Fixture was not saved. Refresh and check the fixture list before trying again.' }, 409);
  }
}
export async function saveResult(request, env, id) {
  if (!env.BORDERVILLE_DB || !adminWriteAllowed(request, env)) return json({ error: 'Admin writes are unavailable' }, 403);
  try {
    const b = await bodyOf(request); const db = env.BORDERVILLE_DB;
    if (!validId(id) || !validId(b.requestId)) return invalid('Invalid match or request ID.');
    const fixture = await fixtureDetails(db, id);
    if (!fixture || fixture.status !== 'fixture' || b.version !== fixture.version) return json({ error: 'This fixture is unavailable or already completed.' }, 409);
    const teams = { pink: new Set(fixture.pink.players.map(x => x.id)), blue: new Set(fixture.blue.players.map(x => x.id)) };
    const all = new Set([...teams.pink, ...teams.blue]);
    for (const side of ['pink','blue']) {
      const role = b[side];
      if (!role || !cleanList(role.defenderIds) || role.defenderIds.length > 3 || role.defenderIds.some(x => !teams[side].has(x)) || (role.goalkeeperId && !teams[side].has(role.goalkeeperId))) return invalid('Check the goalkeeper and defender selections.');
    }
    if (!cleanList(b.otfIds) || !cleanList(b.motmIds) || b.motmIds.length < 1 || b.motmIds.length > 2 || [...b.otfIds,...b.motmIds].some(id => !all.has(id))) return invalid('Choose valid players and 1–2 players of the match.');
    if (!Array.isArray(b.goals) || b.goals.length > 100) return invalid('Invalid goals.');
    if (b.notes !== undefined && (typeof b.notes !== 'string' || b.notes.length > 10000)) return invalid('Match notes must be 10,000 characters or fewer.');
    const scores = { pink: 0, blue: 0 };
    for (const g of b.goals) {
      if (!g || !['pink','blue'].includes(g.team) || typeof g.isOwnGoal !== 'boolean') return invalid('Invalid goal.');
      const opponent = g.team === 'pink' ? 'blue' : 'pink';
      if (!teams[g.isOwnGoal ? opponent : g.team].has(g.scorerId) || (g.assistId && !teams[g.team].has(g.assistId)) || (!g.isOwnGoal && g.assistId && g.assistId === g.scorerId)) return invalid('Check the scorer and assist for each goal.');
      scores[g.team]++;
    }
    const winning = scores.pink === scores.blue ? 'DRAW' : scores.pink > scores.blue ? 'PINK' : 'BLUE';
    if (!validPlayersOfMatch(b.motmIds, teams, scores)) return invalid('Choose one player of the match from the winning team, or one from each team for a draw.');
    const source = JSON.stringify({ Name: fixture.name, 'Date Played': fixture.date, Season: fixture.season, 'Winning Team': winning, 'Pink Goals': scores.pink, 'Blue Goals': scores.blue, 'Counts for stats': 'checked', Notes: (b.notes || '').trim() });
    const revision=uuid();
    const stmts = [db.prepare('INSERT INTO game_changes (id,match_id,expected_version,expected_status,changed_at) VALUES (?,?,?, ?,?)').bind(revision,id,b.version,'fixture',new Date().toISOString()),
      db.prepare('UPDATE fixture_workflow SET version=? WHERE match_id=?').bind(revision,id),
      db.prepare('INSERT INTO fixture_results (match_id,request_id,confirmed_at) VALUES (?,?,?)').bind(id,b.requestId,new Date().toISOString()),
      db.prepare('UPDATE matches SET source_json=? WHERE id=?').bind(source,id),
      db.prepare("UPDATE fixture_workflow SET status='completed' WHERE match_id=? AND status='fixture'").bind(id)];
    const addRole = (role, ids) => ids.forEach((pid,i) => stmts.push(db.prepare('INSERT INTO match_players (match_id,player_id,role,position) VALUES (?,?,?,?)').bind(id,pid,role,i)));
    for (const side of ['pink','blue']) {
      const label = side === 'pink' ? 'Pink' : 'Blue'; const role = b[side];
      addRole(label + ' Defenders', role.defenderIds);
      if (role.goalkeeperId) addRole(label + ' Goalkeeper', [role.goalkeeperId]);
      if (scores[side === 'pink' ? 'blue' : 'pink'] === 0) addRole('Clean Sheet (' + label + ')', [...new Set([...role.defenderIds, ...(role.goalkeeperId ? [role.goalkeeperId] : [])])]);
    }
    addRole('OTFs (Over The Fences)', b.otfIds); addRole('Player of the Match', b.motmIds);
    b.goals.forEach((g,i) => stmts.push(db.prepare('INSERT INTO goals (id,match_id,scorer_id,assist_id,source_row,source_json) VALUES (?,?,?,?,?,?)').bind(uuid(),id,g.scorerId,g.assistId || null,0,JSON.stringify({ Name: fixture.name + '#' + (i+1), 'Is Own Goal': g.isOwnGoal ? '1' : '0' }))));
    await db.batch(stmts);
    return json({ ok: true, matchId: id, pinkGoals: scores.pink, blueGoals: scores.blue });
  } catch (error) { console.error('Result save failed', error); return json({ error: 'Result was not saved. Refresh and check the fixture before trying again.' }, 409); }
}
