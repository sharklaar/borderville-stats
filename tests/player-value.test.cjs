const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const ctx=vm.createContext({document:{addEventListener(){}}});
vm.runInContext(fs.readFileSync('scripts/fpl-scoring.js','utf8'),ctx);
vm.runInContext(fs.readFileSync('scripts/app.js','utf8'),ctx);
const players={a:{id:'a',name:'A',meta:{}},b:{id:'b',name:'B',meta:{}}};
const game=(n,season,ids=['a'])=>({id:String(n),date:`2026-12-${String(n).padStart(2,'0')}`,season,countsForStats:true,playersPink:ids,playersBlue:[],pinkGoals:0,blueGoals:0});
test('uses last 15 club games across seasons, counting absences as zero',()=>{
 const matches=Array.from({length:16},(_,i)=>game(i+1,i<10?2026:2027,i<8?['a']:['b']));
 const result=ctx.buildValueHistory({meta:{year:2027},players,matches,goals:[]});
 assert.equal(result.windowSize,15);
 assert.equal(result.history.get('a').appearances,8);
 assert.equal(result.history.get('a').points,7);
 assert.equal(result.history.get('b').points,8);
 const past=ctx.buildValueHistory({meta:{year:2026},players,matches,goals:[]});
 assert.equal(past.windowSize,10);
 assert.equal(past.history.get('a').points,8);
});
test('ignores friendlies and computes only available games when fewer than 15 exist',()=>{
 const matches=[game(1,2026),{...game(2,2026),countsForStats:false},game(3,2027)];
 const result=ctx.buildValueHistory({meta:{year:2026},players,matches,goals:[]});
 assert.equal(result.windowSize,1);
 assert.equal(result.history.get('a').appearances,1);
 assert.equal(result.history.get('a').points,1);
});
