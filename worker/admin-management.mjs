import { adminWriteAllowed } from "./admin-write-guard.mjs";

export const playerPositions = Object.freeze({
  GK: "GK",
  DEF: "Defender",
  MID: "Midfield",
  FWD: "Forward",
});
// Administration is available only behind Access and only writes to the isolated test DB.
const reply = (value, status = 200) => Response.json(value, {status, headers:{'Cache-Control':'no-store'}});
const validId = x => typeof x === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
function dateValid(s) { if (typeof s !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(s)) return false; const d = new Date(s+'T00:00:00Z'); return !isNaN(d) && d.toISOString().slice(0,10) === s; }
async function readBody(req) { const raw = await req.text(); if (raw.length > 30000) throw Error('Request too large'); return JSON.parse(raw); }
function text(value, max) { return typeof value === 'string' && value.length <= max; }
export async function adminManagement(req, env, resource, role) {
 if (!env.BORDERVILLE_DB) return reply({error:'Database not configured'},503);
 const db=env.BORDERVILLE_DB;
 try {
  if (req.method === 'GET') {
   if(resource === 'payment-history') { const id=new URL(req.url).searchParams.get('id'); if(!validId(id))return reply({error:'Invalid payment ID'},400); const {results}=await db.prepare('SELECT changed_at,actor,action,before_json,after_json FROM payment_audit WHERE payment_id=? ORDER BY changed_at,id').bind(id).all();return reply({history:results}); }
   if (resource === 'players') {
    const {results}=await db.prepare('SELECT id,name,source_json FROM players ORDER BY name COLLATE NOCASE,id').all();
    return reply({players:results.map(p=>{const f=JSON.parse(p.source_json);return role === 'subs' ? {id:p.id,name:p.name,excluded:f.Excluded==='checked'} : {id:p.id,name:p.name,nicknames:f.Nicknames||'',position:f.Position||'',excluded:f.Excluded==='checked',version:p.source_json}})});
   }
   const {results}=await db.prepare('SELECT pay.id,pay.player_id,p.name AS player_name,pay.date,pay.source_json FROM payments pay LEFT JOIN players p ON p.id=pay.player_id ORDER BY pay.date DESC,pay.id').all();
   return reply({payments:results.map(p=>{const f=JSON.parse(p.source_json);return {id:p.id,playerId:p.player_id,playerName:p.player_name,date:p.date,amountPaid:f['Amount Paid']||0,subsAdded:f['Subs Added']||0,notes:f.Notes||'',voided:f.Voided==='checked',version:JSON.stringify([p.player_id,p.date,p.source_json])}})});
  }
  if (req.method !== 'POST' || !adminWriteAllowed(req,env)) return reply({error:'Admin writes are unavailable'},403);
  const b=await readBody(req); if (!validId(b.id)) return reply({error:'Invalid record ID.'},400);
  if (resource === 'players') {
   if (!text(b.name,120) || !b.name.trim() || !text(b.nicknames,200) || typeof b.excluded !== 'boolean') return reply({error:'Check the player details.'},400);
   if (typeof b.position !== "string" || !Object.hasOwn(playerPositions, b.position)) return reply({error:'Choose GK, Defender, Midfield or Forward.'},400);
   const duplicate=await db.prepare('SELECT id FROM players WHERE lower(trim(name))=lower(?) AND id<>?').bind(b.name.trim(),b.id).first();
   if(duplicate)return reply({error:'A player with this name already exists. Check removed players too.'},409);
   const existing=await db.prepare('SELECT name,source_json FROM players WHERE id=?').bind(b.id).first();
   if (existing && b.version !== existing.source_json) return reply({error:'This player changed. Reload before saving.'},409);
   if (!existing && b.version !== null) return reply({error:'Player not found.'},409);
   const f=existing?JSON.parse(existing.source_json):{}; Object.assign(f,{Name:b.name.trim(),Nicknames:b.nicknames.trim(),Position:b.position,Excluded:b.excluded?'checked':''});
   if(existing) { const result=await db.prepare('UPDATE players SET name=?,source_json=? WHERE id=? AND source_json=?').bind(f.Name,JSON.stringify(f),b.id,b.version).run(); if(result.meta.changes!==1)return reply({error:'This player changed. Reload before saving.'},409); }
   else await db.prepare('INSERT INTO players (id,name,source_row,source_json) VALUES (?,?,0,?)').bind(b.id,f.Name,JSON.stringify(f)).run();
   return reply({ok:true});
  }
  if (!validId(b.playerId) || !dateValid(b.date) || typeof b.amountPaid !== 'number' || !Number.isFinite(b.amountPaid) || b.amountPaid < -100000 || b.amountPaid > 100000 || Math.abs(b.amountPaid * 100 - Math.round(b.amountPaid * 100)) > 1e-7 || typeof b.subsAdded !== 'number' || !Number.isInteger(b.subsAdded) || b.subsAdded < -10000 || b.subsAdded > 10000 || !text(b.notes,1000) || typeof b.voided !== 'boolean') return reply({error:'Check the payment details.'},400);
  const player=await db.prepare('SELECT id FROM players WHERE id=?').bind(b.playerId).first();if(!player)return reply({error:'Player not found.'},400);
  const existing=await db.prepare('SELECT player_id,date,source_json FROM payments WHERE id=?').bind(b.id).first();
  if(existing && b.version !== JSON.stringify([existing.player_id,existing.date,existing.source_json]))return reply({error:'This payment changed. Reload before saving.'},409);
  if(!existing && b.version !== null)return reply({error:'Payment not found.'},409);
  const f=existing?JSON.parse(existing.source_json):{};Object.assign(f,{'Amount Paid':b.amountPaid,'Subs Added':b.subsAdded,Notes:b.notes.trim(),Voided:b.voided?'checked':''});
  // The Access assertion has already been verified by the router before reaching here.
  let actor='unknown'; try { const payload=req.headers.get('Cf-Access-Jwt-Assertion').split('.')[1].replace(/-/g,'+').replace(/_/g,'/');const claims=JSON.parse(atob(payload));actor=typeof claims.email==='string'?claims.email:typeof claims.sub==='string'?claims.sub:'unknown'; } catch (_) {}
  const next=JSON.stringify(f), after=JSON.stringify({playerId:b.playerId,date:b.date,source: f}), auditId=crypto.randomUUID(), now=new Date().toISOString();
  let results;
  if(existing) {
   const before=JSON.stringify({playerId:existing.player_id,date:existing.date,source:JSON.parse(existing.source_json)});
   results=await db.batch([
    db.prepare("INSERT INTO payment_audit (id,payment_id,changed_at,actor,action,before_json,after_json) SELECT ?,?,?,?,'updated',?,? WHERE EXISTS (SELECT 1 FROM payments WHERE id=? AND source_json=? AND player_id IS ? AND date IS ?)").bind(auditId,b.id,now,actor,before,after,b.id,existing.source_json,existing.player_id,existing.date),
    db.prepare('UPDATE payments SET player_id=?,date=?,source_json=? WHERE id=? AND source_json=? AND player_id IS ? AND date IS ?').bind(b.playerId,b.date,next,b.id,existing.source_json,existing.player_id,existing.date)
   ]);
   if(results[1].meta.changes!==1)return reply({error:'This payment changed. Reload before saving.'},409);
  } else {
   await db.batch([
    db.prepare('INSERT INTO payments (id,player_id,date,source_row,source_json) VALUES (?,?,?,0,?)').bind(b.id,b.playerId,b.date,next),
    db.prepare("INSERT INTO payment_audit (id,payment_id,changed_at,actor,action,before_json,after_json) VALUES (?,?,?,?,'created',NULL,?)").bind(auditId,b.id,now,actor,after)
   ]);
  }
  return reply({ok:true});
 } catch(e) {console.error('Admin management error',e);return reply({error:'Unable to save or load data. Reload and check before retrying.'},503);}
}
