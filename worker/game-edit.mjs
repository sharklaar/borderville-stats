import { adminWriteAllowed } from "./admin-write-guard.mjs";
import { validPlayersOfMatch } from "./potm.mjs";
// Corrections are limited to matches created by the test workflow.
const json=(x,status=200)=>Response.json(x,{status,headers:{'Cache-Control':'no-store'}});
const validId=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const clean=x=>Array.isArray(x)&&x.every(validId)&&new Set(x).size===x.length;
const dateValid=x=>{if(typeof x!=='string'||!/^\d{4}-\d\d-\d\d$/.test(x))return false;const d=new Date(x+'T00:00:00Z');return !isNaN(d)&&d.toISOString().slice(0,10)===x};
const err=x=>json({error:x},400);
const roles={pink:{team:'Pink Team Players',captain:'Captain (Pink)',defs:'Pink Defenders',gk:'Pink Goalkeeper',cs:'Clean Sheet (Pink)'},blue:{team:'Blue Team Players',captain:'Captain (Blue)',defs:'Blue Defenders',gk:'Blue Goalkeeper',cs:'Clean Sheet (Blue)'}};
async function snapshot(db,id){
 const game=await db.prepare('SELECT m.id,m.name,m.date,m.source_json,w.status,w.version FROM matches m JOIN fixture_workflow w ON w.match_id=m.id WHERE m.id=? AND NOT EXISTS (SELECT 1 FROM deleted_games d WHERE d.match_id=m.id)').bind(id).first();if(!game)return null;
 const {results:players}=await db.prepare('SELECT role,player_id,position FROM match_players WHERE match_id=? ORDER BY position').bind(id).all();
 const {results:goals}=await db.prepare('SELECT id,scorer_id,assist_id,source_json FROM goals WHERE match_id=? ORDER BY source_row,id').bind(id).all();
 return {game,players,goals};
}
export async function listEditableGames(env){
 if(!env.BORDERVILLE_DB)return json({error:'Database not configured'},503);
 try{const {results}=await env.BORDERVILLE_DB.prepare('SELECT m.id,m.date,w.status FROM matches m JOIN fixture_workflow w ON w.match_id=m.id WHERE NOT EXISTS (SELECT 1 FROM deleted_games d WHERE d.match_id=m.id) ORDER BY m.date DESC,m.id').all();return json({games:results})}catch(e){console.error(e);return json({error:'Unable to load games'},503)}
}
export async function editGame(req,env,id){
 const db=env.BORDERVILLE_DB;if(!db||!validId(id))return json({error:'Game not found'},404);
 try{
 const old=await snapshot(db,id);if(!old)return json({error:'This game is not available for editing.'},404);
 if(req.method==='GET'){
  const get=role=>old.players.filter(p=>p.role===role).map(p=>p.player_id);
  const sides={};for(const side of ['pink','blue']){const r=roles[side];sides[side]={playerIds:get(r.team),captainId:get(r.captain)[0]||'',goalkeeperId:get(r.gk)[0]||null,defenderIds:get(r.defs)}}
  const goals=old.goals.map(g=>{const own=JSON.parse(g.source_json)['Is Own Goal']==='1';const scorerTeam=sides.pink.playerIds.includes(g.scorer_id)?'pink':sides.blue.playerIds.includes(g.scorer_id)?'blue':null;return {id:g.id,team:own?(scorerTeam==='pink'?'blue':'pink'):scorerTeam,isOwnGoal:own,scorerId:g.scorer_id,assistId:g.assist_id}});
  if(goals.some(g=>!g.team))return json({error:'A goal scorer is not on either team. This game needs manual review.'},409);
  return json({game:{id,date:old.game.date,season:Number(JSON.parse(old.game.source_json).Season)||Number(old.game.date.slice(0,4)),status:old.game.status,version:old.game.version,pink:sides.pink,blue:sides.blue,otfIds:get('OTFs (Over The Fences)'),motmIds:get('Player of the Match'),notes:JSON.parse(old.game.source_json).Notes||'',goals}});
 }
 if(!adminWriteAllowed(req,env))return json({error:'Admin writes are unavailable'},403);
 const raw=await req.text();if(raw.length>30000)return err('Request too large.');const b=JSON.parse(raw);
 if(typeof b.version!=='string'||b.version!==old.game.version||b.status!==old.game.status)return json({error:'Game changed. Reload it before saving.'},409);
 if(!dateValid(b.date))return err('Choose a valid match date.');
 if(!Number.isInteger(b.season)||b.season<2026||b.season>2100)return err('Choose a valid season.');
 for(const side of ['pink','blue']){const t=b[side];if(!t||!clean(t.playerIds)||!t.playerIds.length||t.playerIds.length>9||!t.playerIds.includes(t.captainId))return err('Choose 1–9 players and a captain for each team.');}
 const all=[...b.pink.playerIds,...b.blue.playerIds];if(new Set(all).size!==all.length)return err('A player cannot be on both teams.');
 const {results:available}=await db.prepare("SELECT id FROM players WHERE id IN (SELECT value FROM json_each(?)) AND (lower(COALESCE(json_extract(source_json, '$.Excluded'), '')) != 'checked' OR id IN (SELECT player_id FROM match_players WHERE match_id=? AND role IN ('Pink Team Players','Blue Team Players')))").bind(JSON.stringify(all),id).all();if(available.length!==all.length)return err('One or more players are unavailable.');
 const sets={pink:new Set(b.pink.playerIds),blue:new Set(b.blue.playerIds)},score={pink:0,blue:0};
 if(b.status==='completed'){
  for(const side of ['pink','blue']){const t=b[side];if(!clean(t.defenderIds)||t.defenderIds.length>3||t.defenderIds.some(p=>!sets[side].has(p))||(t.goalkeeperId&&!sets[side].has(t.goalkeeperId)))return err('Check goalkeeper and defender selections.');}
  if(!clean(b.otfIds)||!clean(b.motmIds)||b.motmIds.length<1||b.motmIds.length>2||[...b.otfIds,...b.motmIds].some(p=>!all.includes(p)))return err('Check OTFs and players of the match.');
  if(!Array.isArray(b.goals)||b.goals.length>100||typeof b.notes!=='string'||b.notes.length>10000)return err('Check goals and notes.');
  const seen=new Set(),existing=new Set(old.goals.map(g=>g.id));
  for(const g of b.goals){if(!g||!['pink','blue'].includes(g.team)||typeof g.isOwnGoal!=='boolean'||(g.id&&(!validId(g.id)||!existing.has(g.id)||seen.has(g.id))))return err('Invalid goal.');if(g.id)seen.add(g.id);const other=g.team==='pink'?'blue':'pink';if(!sets[g.isOwnGoal?other:g.team].has(g.scorerId)||(g.assistId&&!sets[g.team].has(g.assistId))||(!g.isOwnGoal&&g.assistId===g.scorerId))return err('Check the scorer and assist for each goal.');score[g.team]++;}
  if(!validPlayersOfMatch(b.motmIds,sets,score))return err('Choose one player of the match from the winning team, or one from each team for a draw.');
 }
 const change=crypto.randomUUID(),source=JSON.parse(old.game.source_json);source['Date Played']=b.date;source.Season=b.season;
 if(b.status==='completed'){source['Pink Goals']=score.pink;source['Blue Goals']=score.blue;source['Winning Team']=score.pink===score.blue?'DRAW':score.pink>score.blue?'PINK':'BLUE';source.Notes=b.notes.trim();}
 const stmts=[db.prepare('INSERT INTO game_changes (id,match_id,expected_version,expected_status,changed_at,previous_json) VALUES (?,?,?,?,?,?)').bind(change,id,b.version,b.status,new Date().toISOString(),JSON.stringify(old)),db.prepare('UPDATE fixture_workflow SET version=? WHERE match_id=?').bind(change,id),db.prepare('UPDATE matches SET date=?,source_json=? WHERE id=?').bind(b.date,JSON.stringify(source),id),db.prepare("DELETE FROM match_players WHERE match_id=? AND role IN ('Pink Team Players','Blue Team Players','Captain (Pink)','Captain (Blue)','Pink Defenders','Blue Defenders','Pink Goalkeeper','Blue Goalkeeper','Clean Sheet (Pink)','Clean Sheet (Blue)','OTFs (Over The Fences)','Player of the Match')").bind(id)];
 const add=(role,ids)=>ids.forEach((pid,i)=>stmts.push(db.prepare('INSERT INTO match_players (match_id,player_id,role,position) VALUES (?,?,?,?)').bind(id,pid,role,i)));
 for(const side of ['pink','blue']){const r=roles[side],t=b[side];add(r.team,t.playerIds);add(r.captain,[t.captainId]);if(b.status==='completed'){add(r.defs,t.defenderIds);if(t.goalkeeperId)add(r.gk,[t.goalkeeperId]);if(score[side==='pink'?'blue':'pink']===0)add(r.cs,[...new Set([...t.defenderIds,...(t.goalkeeperId?[t.goalkeeperId]:[])])]);}}
 if(b.status==='completed'){
  add('OTFs (Over The Fences)',b.otfIds);add('Player of the Match',b.motmIds);
  const oldGoals=new Map(old.goals.map(g=>[g.id,g])),retained=b.goals.filter(g=>g.id).map(g=>g.id);
  stmts.push(db.prepare('DELETE FROM goals WHERE match_id=? AND id NOT IN (SELECT value FROM json_each(?))').bind(id,JSON.stringify(retained)));
  b.goals.forEach((g,i)=>{const goalId=g.id||crypto.randomUUID(),existing=oldGoals.get(goalId),f=existing?JSON.parse(existing.source_json):{Name:old.game.name+'#'+(i+1)};f['Is Own Goal']=g.isOwnGoal?'1':'0';if(existing)stmts.push(db.prepare('UPDATE goals SET scorer_id=?,assist_id=?,source_json=? WHERE id=? AND match_id=?').bind(g.scorerId,g.assistId||null,JSON.stringify(f),goalId,id));else stmts.push(db.prepare('INSERT INTO goals (id,match_id,scorer_id,assist_id,source_row,source_json) VALUES (?,?,?,?,0,?)').bind(goalId,id,g.scorerId,g.assistId||null,JSON.stringify(f)));});
 }
 await db.batch(stmts);return json({ok:true});
 }catch(e){console.error('Game edit failed',e);return json({error:'Game was not saved. Reload it and check the details before trying again.'},409)}
}

// A deletion hides a workflow game but preserves all its records for recovery.
export async function deleteGame(req,env,id){
 const db=env.BORDERVILLE_DB;if(!db||!validId(id))return json({error:'Game not found'},404);
 if(!adminWriteAllowed(req,env))return json({error:'Admin writes are unavailable'},403);
 try{const raw=await req.text();if(raw.length>1000)return err('Request too large.');const b=JSON.parse(raw);
  if(typeof b.version!=='string'||!['fixture','completed'].includes(b.status))return err('Invalid game version.');
  const change=crypto.randomUUID(),now=new Date().toISOString();
  await db.batch([db.prepare('INSERT INTO game_changes (id,match_id,expected_version,expected_status,changed_at) VALUES (?,?,?,?,?)').bind(change,id,b.version,b.status,now),db.prepare('INSERT INTO deleted_games (match_id,deleted_at) VALUES (?,?)').bind(id,now),db.prepare('UPDATE fixture_workflow SET version=? WHERE match_id=?').bind(change,id)]);
  return json({ok:true});
 }catch(e){console.error('Game deletion failed',e);return json({error:'Game was not deleted. It may have changed or already been deleted; refresh and check.'},409)}
}
