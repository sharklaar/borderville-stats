const json = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const validId = value => typeof value === 'string' && /^[0-9a-f-]{36}$/i.test(value);

async function summary(db, id) {
  const { results } = await db.prepare(`SELECT pink_score, blue_score, COUNT(*) AS n FROM score_predictions
    WHERE match_id = ? GROUP BY pink_score, blue_score ORDER BY n DESC, pink_score, blue_score`).bind(id).all();
  let total = 0, pink = 0, blue = 0;
  for (const row of results) {
    total += row.n;
    if (row.pink_score > row.blue_score) pink += row.n;
    if (row.blue_score > row.pink_score) blue += row.n;
  }
  const max = results[0]?.n || 0;
  if (total < 3) return null;
  return { total, pinkPercent: total ? Math.round(100 * pink / total) : 0,
    bluePercent: total ? Math.round(100 * blue / total) : 0,
    mostPredicted: results.filter(row => row.n === max).map(row => ({ pink: row.pink_score, blue: row.blue_score })) };
}

export async function scorePredictions(request, env) {
  const db = env.BORDERVILLE_DB;
  const token = request.headers.get('X-Prediction-Voter') || '';
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(token)) return json({ error: 'Unable to identify this browser.' }, 400);
  if (env.PREDICTIONS_UK_ONLY === 'true' && request.cf?.country !== 'GB') return json({ error: 'Predictions are available in the UK.' }, 403);
  const voter = 'browser:' + token.toLowerCase();
  if (!db) return json({ error: 'Predictions are unavailable.' }, 503);
  const url = new URL(request.url);
  try {
    if (request.method === 'GET') {
      const id = url.searchParams.get('match');
      if (!validId(id)) return json({ error: 'Invalid fixture.' }, 400);
      const fixture = await db.prepare(`SELECT w.status FROM fixture_workflow w WHERE w.match_id=?
        AND NOT EXISTS (SELECT 1 FROM deleted_games d WHERE d.match_id=w.match_id)`).bind(id).first();
      if (!fixture) return json({ error: 'Fixture not found.' }, 404);
      const vote = await db.prepare('SELECT pink_score, blue_score FROM score_predictions WHERE match_id=? AND voter_email=?').bind(id, voter).first();
      return json({ submitted: !!vote, closed: fixture.status !== 'fixture',
        ...(vote ? { prediction: { pink: vote.pink_score, blue: vote.blue_score }, summary: await summary(db, id) } : {}) });
    }
    if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
    if (request.headers.get('Origin') !== url.origin || (request.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase() !== 'application/json') return json({ error: 'Invalid request.' }, 403);
    const body = await request.json();
    if (!validId(body?.matchId) || !Number.isInteger(body.pink) || !Number.isInteger(body.blue) || body.pink < 0 || body.pink > 30 || body.blue < 0 || body.blue > 30) return json({ error: 'Choose a valid score.' }, 400);
    const result = await db.prepare(`INSERT INTO score_predictions (match_id, voter_email, pink_score, blue_score, created_at)
      SELECT w.match_id, ?, ?, ?, ? FROM fixture_workflow w WHERE w.match_id=? AND w.status='fixture'
      AND NOT EXISTS (SELECT 1 FROM deleted_games d WHERE d.match_id=w.match_id)
      ON CONFLICT(match_id, voter_email) DO NOTHING`).bind(voter, body.pink, body.blue, new Date().toISOString(), body.matchId).run();
    const vote = await db.prepare('SELECT pink_score, blue_score FROM score_predictions WHERE match_id=? AND voter_email=?').bind(body.matchId, voter).first();
    if (!vote) return json({ error: 'Predictions are closed or the fixture is unavailable.' }, 409);
    return json({ submitted: true, alreadySubmitted: !result.meta.changes,
      prediction: { pink: vote.pink_score, blue: vote.blue_score }, summary: await summary(db, body.matchId) });
  } catch (error) { console.error('Score prediction failed', error); return json({ error: 'Predictions are temporarily unavailable.' }, 503); }
}
