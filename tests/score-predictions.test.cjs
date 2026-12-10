const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
let DatabaseSync; try { ({ DatabaseSync } = require('node:sqlite')); } catch (_) {}
test('score predictions are immutable, authenticated and hidden until the viewer votes', { skip: !DatabaseSync }, async () => {
  const { scorePredictions } = await import('../worker/score-predictions.mjs');
  const db = new DatabaseSync(':memory:');
  for (const path of ['scripts/migration/d1/schema.sql','scripts/migration/d1/002_match_workflow.sql','scripts/migration/d1/004_game_editing.sql','scripts/migration/d1/005_deleted_games.sql','worker/migrations/0002_score_predictions.sql']) db.exec(fs.readFileSync(path,'utf8'));
  const id='11111111-1111-4111-8111-111111111111';
  db.prepare('INSERT INTO matches VALUES(?,?,?,?,?)').run(id,'Match','2099-01-01',0,'{}');
  db.prepare("INSERT INTO fixture_workflow(match_id,request_id,status,created_at) VALUES(?,?,'fixture','now')").run(id,'request');
  const adapter={prepare(sql){let args=[];return {bind(...p){args=p;return this},async first(){return db.prepare(sql).get(...args)||null},async all(){return {results:db.prepare(sql).all(...args)}},async run(){return {meta:{changes:Number(db.prepare(sql).run(...args).changes)}}}}}};
  const env={BORDERVILLE_DB:adapter};
  const req=(method,body,origin='https://example.test')=>new Request('https://example.test/predict/api'+(method==='GET'?'?match='+id:''),{method,headers:method==='POST'?{'Content-Type':'application/json',Origin:origin}:{},...(body?{body:JSON.stringify(body)}:{})});
  const vote=(email,pink,blue,origin)=>scorePredictions(req('POST',{matchId:id,pink,blue},origin),env,{email});
  const view=email=>scorePredictions(req('GET'),env,{email});
  assert.equal((await scorePredictions(req('GET'),env,{})).status,401);
  assert.equal((await vote('a@example.test',3,1,'https://elsewhere.test')).status,403);
  assert.equal((await vote('a@example.test',31,1)).status,400);
  let r=await (await view('a@example.test')).json(); assert.equal(r.submitted,false); assert.equal(r.summary,undefined);
  r=await (await vote('A@example.test',3,1)).json(); assert.deepEqual(r.prediction,{pink:3,blue:1}); assert.equal(r.summary.pinkPercent,100);
  r=await (await view('b@example.test')).json();assert.equal(r.summary,undefined);
  r=await (await vote('a@example.test',0,8)).json();assert.equal(r.alreadySubmitted,true);assert.deepEqual(r.prediction,{pink:3,blue:1});
  r=await (await vote('b@example.test',1,3)).json(); assert.equal(r.summary.pinkPercent,50);assert.equal(r.summary.bluePercent,50);assert.deepEqual(r.summary.mostPredicted,[{pink:1,blue:3},{pink:3,blue:1}]);
  db.prepare("UPDATE fixture_workflow SET status='completed' WHERE match_id=?").run(id);
  assert.equal((await vote('c@example.test',0,0)).status,409);
  r=await (await view('a@example.test')).json();assert.equal(r.closed,true);assert.equal(r.summary.total,2);
});
