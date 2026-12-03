const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {webcrypto}=require('node:crypto');
let DatabaseSync;try{({DatabaseSync}=require('node:sqlite'))}catch(_){}
test('D1 statistics update for a confirmed result and payment, and exclude fixtures and voids', {skip:!DatabaseSync}, async()=>{
 global.crypto ||= webcrypto;
 const {aggregateD1,testSiteStatistics}=await import('../worker/d1-aggregation.mjs');
 const {createFixture,saveResult}=await import('../worker/match-workflow.mjs');
 const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON');for(const file of ['schema.sql','002_match_workflow.sql','004_game_editing.sql','005_deleted_games.sql'])db.exec(fs.readFileSync('scripts/migration/d1/'+file,'utf8'));
 const adapter={prepare(sql){let args=[];const o={bind(...x){args=x;return o},async first(){return db.prepare(sql).get(...args)||null},async all(){return {results:db.prepare(sql).all(...args)}},execute(){const st=db.prepare(sql);return st.columns().length?{results:st.all(...args)}:{meta:{changes:Number(st.run(...args).changes)}}}};return o},async batch(statements){db.exec('BEGIN');try{const r=statements.map(s=>s.execute());db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}};
 const pink='11111111-1111-4111-8111-111111111111',blue='22222222-2222-4222-8222-222222222222';
 for(const [id,name] of [[pink,'Pink'],[blue,'Blue']])db.prepare('INSERT INTO players VALUES(?,?,1,?)').run(id,name,JSON.stringify({Name:name}));
 const env={BORDERVILLE_DB:adapter,ENABLE_MATCH_WRITES:'test-only'};
 const request=b=>new Request('https://test.example/api/admin/fixtures',{method:'POST',headers:{Origin:'https://test.example','Content-Type':'application/json'},body:JSON.stringify(b)});
 const fixture=(await (await createFixture(request({requestId:'33333333-3333-4333-8333-333333333333',date:'2026-10-01',pink:{playerIds:[pink],captainId:pink},blue:{playerIds:[blue],captainId:blue}}),env)).json()).fixture;
 let output=await aggregateD1(adapter);assert.equal(output.players[pink].stats.caps2026,0);
 const result={requestId:'44444444-4444-4444-8444-444444444444',version:fixture.version,pink:{goalkeeperId:null,defenderIds:[]},blue:{goalkeeperId:null,defenderIds:[]},otfIds:[],motmIds:[pink,blue],notes:'Test result',goals:[]};
 assert.equal((await saveResult(request(result),env,fixture.id)).status,200);
 db.prepare('INSERT INTO payments VALUES(?,?,?,0,?)').run('55555555-5555-4555-8555-555555555555',pink,'2026-10-02',JSON.stringify({'Amount Paid':20,'Subs Added':5}));
 output=await aggregateD1(adapter);assert.equal(output.players[pink].stats.caps2026,1);assert.equal(output.players[pink].stats.motm2026,1);assert.equal(output.players[pink].stats.subs,4);assert.equal(output.matches.find(m=>m.id===fixture.id).notes,'Test result');
 const publicData=await (await testSiteStatistics(env)).json();assert.equal(publicData.subsTransactions,undefined);assert.equal(publicData.subsLedger,undefined);assert.equal(publicData.players[pink].stats.subs,4);
 db.prepare("UPDATE payments SET source_json=json_set(source_json,'$.Voided','checked')").run();output=await aggregateD1(adapter);assert.equal(output.players[pink].stats.subs,-1);assert.equal(output.subsTransactions.length,0);db.close();
});
