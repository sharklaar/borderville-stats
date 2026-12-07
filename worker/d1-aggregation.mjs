import core from '../scripts/aggregate-core.cjs';
const { aggregateRecords } = core;
const MATCH_ROLES = ['Player of the Match','Honourable Mentions','Captain (Blue)','Captain (Pink)','Blue Team Players','Pink Team Players','Blue Goalkeeper','Pink Goalkeeper','Clean Sheet (Blue)','Clean Sheet (Pink)','Blue Defenders','Pink Defenders','OTFs (Over The Fences)'];
function fields(raw) { return Object.fromEntries(Object.entries(JSON.parse(raw)).filter(([,value])=>value!=='')); }
// D1 batch reads are transactional: every table comes from one coherent database state.
export async function recordsFromD1(db) {
 const queries=['SELECT * FROM players','SELECT * FROM matches WHERE id NOT IN (SELECT match_id FROM deleted_games)','SELECT * FROM match_players WHERE match_id NOT IN (SELECT match_id FROM deleted_games) ORDER BY position','SELECT * FROM goals WHERE match_id IS NULL OR match_id NOT IN (SELECT match_id FROM deleted_games)','SELECT * FROM payments'];
 const [players,matches,links,goals,payments]=await db.batch(queries.map(q=>db.prepare(q)));
 const roles=new Map();for(const row of links.results){let byRole=roles.get(row.match_id);if(!byRole){byRole={};roles.set(row.match_id,byRole)}(byRole[row.role] ||= []).push(row.player_id)}
 return {
  players:players.results.map(row=>{const f=fields(row.source_json);f.Excluded=f.Excluded==='checked';delete f['Profile Photo'];return {id:row.id,fields:f}}),
  matches:matches.results.map(row=>{const f=fields(row.source_json),byRole=roles.get(row.id)||{};for(const role of MATCH_ROLES)f[role]=byRole[role]||[];f['Date Played']=row.date;f['Counts for stats']=f['Counts for stats']==='checked';for(const key of ['Pink Goals','Blue Goals'])if(key in f){const n=Number(f[key]);if(!Number.isInteger(n))throw Error('Invalid score in database');f[key]=n}return {id:row.id,fields:f}}),
  goals:goals.results.map(row=>{const f=fields(row.source_json);for(const [key,col] of [['Match','match_id'],['Scorer','scorer_id'],['Assist','assist_id']])f[key]=row[col]?[row[col]]:[];return {id:row.id,fields:f}}),
  payments:payments.results.filter(row=>fields(row.source_json).Voided!=='checked').map(row=>{const f=fields(row.source_json);f.Player=row.player_id?[row.player_id]:[];f.Date=row.date;return {id:row.id,fields:f}})
 };
}
export async function aggregateD1(db, season=2027){return aggregateRecords(await recordsFromD1(db), season)}
export async function testSiteStatistics(env, season=2027){
 if(!env.BORDERVILLE_DB)return Response.json({error:'Test database unavailable'},{status:503,headers:{'Cache-Control':'no-store'}});
 try{const data=await aggregateD1(env.BORDERVILLE_DB, season);delete data.subsTransactions;delete data.subsLedger;if(data.meta)delete data.meta.subsTransactionsIncluded;return Response.json(data,{headers:{'Cache-Control':'no-store'}})}catch(e){console.error('Test statistics generation failed',e);return Response.json({error:'Unable to generate test statistics'},{status:503,headers:{'Cache-Control':'no-store'}})}
}
