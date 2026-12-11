const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {webcrypto} = require('node:crypto');
let DatabaseSync;try{({DatabaseSync}=require('node:sqlite'))}catch(_){}
test('player and payment changes preserve records and reject stale updates', {skip:!DatabaseSync}, async()=>{
 global.crypto ||= webcrypto;
 const {adminManagement}=await import('../worker/admin-management.mjs');
 const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON');db.exec(fs.readFileSync('scripts/migration/d1/schema.sql','utf8'));db.exec(fs.readFileSync('scripts/migration/d1/003_payment_audit.sql','utf8'));
 const adapter={prepare(sql){let values=[];const obj={bind(...args){values=args;return obj},async first(){return db.prepare(sql).get(...values)||null},async all(){return {results:db.prepare(sql).all(...values)}},async run(){const r=db.prepare(sql).run(...values);return {meta:{changes:Number(r.changes)}}},execute(){const r=db.prepare(sql).run(...values);return {meta:{changes:Number(r.changes)}}}};return obj},async batch(stmts){db.exec('BEGIN');try{const result=stmts.map(s=>s.execute());db.exec('COMMIT');return result}catch(e){db.exec('ROLLBACK');throw e}}};
 const env={BORDERVILLE_DB:adapter,ENABLE_MATCH_WRITES:'test-only'};
 const req=(data,origin='https://test.example')=>new Request('https://test.example/api/admin/manage-players',{method:'POST',headers:{origin,'Content-Type':'application/json'},body:JSON.stringify(data)});
 const get=()=>new Request('https://test.example/api/admin/manage-players');
 const pid='11111111-1111-4111-8111-111111111111',payment='22222222-2222-4222-8222-222222222222';
 const p={id:pid,version:null,name:'Sam Wheat',nicknames:'Sam',position:'DEF',excluded:false};
 assert.equal((await adminManagement(req(p,'https://other.example'),env,'players')).status,403);
 for (const position of ['', '6/8/10', 'Striker', ['DEF']]) {
  assert.equal((await adminManagement(req({...p,position}),env,'players')).status,400);
 }
 assert.equal((await adminManagement(req(p),env,'players')).status,200);
 let player=(await (await adminManagement(get(),env,'players')).json()).players[0];
 const money={id:payment,version:null,playerId:pid,date:'2026-12-03',amountPaid:20,subsAdded:5,notes:'',voided:false};
 assert.equal((await adminManagement(req({...money,date:'2026-02-30'}),env,'payments')).status,400);
 assert.equal((await adminManagement(req(money),env,'payments')).status,200);
 assert.equal((await adminManagement(req({...p,version:player.version,position:'MID',excluded:true}),env,'players')).status,200);
 assert.equal((await (await adminManagement(get(),env,'players')).json()).players[0].position,'MID');
 assert.equal((await adminManagement(req({...p,version:player.version,name:'Stale'}),env,'players')).status,409);
 assert.equal(db.prepare('SELECT player_id FROM payments').get().player_id,pid);
 let record=(await (await adminManagement(get(),env,'payments')).json()).payments[0];
 assert.equal(record.playerName,'Sam Wheat');assert.equal(record.subsAdded,5);
 assert.equal((await adminManagement(req({...money,version:record.version,voided:true}),env,'payments')).status,200);
 record=(await (await adminManagement(get(),env,'payments')).json()).payments[0];assert.equal(record.voided,true);assert.equal(record.subsAdded,5);
 const history=(await (await adminManagement(new Request('https://test.example/api/admin/payment-history?id='+payment),env,'payment-history')).json()).history;assert.equal(history.length,2);assert.equal(JSON.parse(history[1].before_json).source.Voided,'');assert.equal(JSON.parse(history[1].after_json).source.Voided,'checked');
 assert.equal((await adminManagement(req({...money,version:JSON.stringify([pid,money.date,JSON.stringify({'Amount Paid':20,'Subs Added':5,Notes:'',Voided:''})]),voided:true}),env,'payments')).status,409);assert.equal(db.prepare('SELECT count(*) AS n FROM payment_audit').get().n,2);
 const adjustment={...money,id:'33333333-3333-4333-8333-333333333333',amountPaid:-4,subsAdded:-1};
 assert.equal((await adminManagement(req(adjustment),env,'payments')).status,200);
 let negative=(await (await adminManagement(get(),env,'payments')).json()).payments.find(p=>p.id===adjustment.id);
 assert.equal(negative.amountPaid,-4);assert.equal(negative.subsAdded,-1);
 assert.equal((await adminManagement(req({...adjustment,version:negative.version,notes:'Corrected'}),env,'payments')).status,200);
 const adjustments=(await (await adminManagement(new Request('https://test.example/api/admin/payment-history?id='+adjustment.id),env,'payment-history')).json()).history;
 assert.equal(JSON.parse(adjustments[1].after_json).source['Subs Added'],-1);
 assert.equal((await adminManagement(req({...adjustment,id:'44444444-4444-4444-8444-444444444444',amountPaid:-0.001}),env,'payments')).status,400);
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
 db.exec('DROP TABLE payment_audit');const previous=console.error;console.error=()=>{};try{assert.equal((await adminManagement(req({...money,version:record.version,notes:'Must roll back'}),env,'payments')).status,503)}finally{console.error=previous}assert.equal(JSON.parse(db.prepare('SELECT source_json FROM payments').get().source_json).Notes,'');db.close();
});
