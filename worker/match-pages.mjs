import { adminNavigation } from "./admin-navigation.mjs";
import { renderPotm } from "./potm.mjs";
import { adminTheme as css } from "./admin-theme.mjs";
function page(title, body, script) { return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><style>${css}</style></head><body>${adminNavigation(title === "Create game" ? "create" : "results")}<main><p class="admin-kicker">Borderville · match admin</p><h1>${title}</h1>${body}</main><script>${script}</script></body></html>`; }
export function fixtureEntryPage() {
  return page('Create game', `<p>Choose the teams and captains before the match.</p><label>Match date <input id="date" type="date" required></label><label>Season <input id="season" type="number" min="2026" max="2100" value="2027" required></label><label>Search players <input id="playerSearch" type="search" autocomplete="off" placeholder="Search name or nickname"></label><div id="playerList" aria-label="Players"></div><div class="teams"><section class="team"><h2>Pink</h2><div id="pink" class="team-list"></div><label>Captain <select id="pinkCaptain"></select></label></section><section class="team blue"><h2>Blue</h2><div id="blue" class="team-list"></div><label>Captain <select id="blueCaptain"></select></label></section></div><p id="status" role="status"></p><button id="save" type="button">Save fixture</button>`, `
(async function(){
  var requestId = crypto.randomUUID(), players = [], selected={pink:new Set(),blue:new Set()};
  var status=document.getElementById('status'), save=document.getElementById('save');
  function draw(){
    var list=document.getElementById('playerList'), query=document.getElementById('playerSearch').value.trim().toLocaleLowerCase();list.replaceChildren();
    players.filter(function(p){return p.name.toLocaleLowerCase().includes(query)||String(p.nicknames||'').toLocaleLowerCase().includes(query)}).forEach(function(p){
      var row=document.createElement('div'),name=document.createElement('span');row.className='player-row';name.textContent=p.name;row.appendChild(name);
      ['pink','blue'].forEach(function(side){
        var button=document.createElement('button');button.type='button';button.className='pick-'+side;button.textContent=side==='pink'?'Pink':'Blue';
        button.setAttribute('aria-label',button.textContent+' team: '+p.name);button.setAttribute('aria-pressed',String(selected[side].has(p.id)));
        button.addEventListener('click',function(){var wasSelected=selected[side].has(p.id);selected.pink.delete(p.id);selected.blue.delete(p.id);if(!wasSelected)selected[side].add(p.id);document.getElementById('playerSearch').value='';draw()});row.appendChild(button);
      });list.appendChild(row);
    });
    ['pink','blue'].forEach(function(side){
      var box=document.getElementById(side);box.replaceChildren();
      players.filter(function(p){return selected[side].has(p.id)}).forEach(function(p){var line=document.createElement('div');line.textContent=p.name;box.appendChild(line)});
      var select=document.getElementById(side+'Captain'), current=select.value;select.replaceChildren(new Option('Choose captain',''));
      players.filter(function(p){return selected[side].has(p.id)}).forEach(function(p){select.add(new Option(p.name,p.id))});
      if(selected[side].has(current))select.value=current;
    });
  }
  document.getElementById('playerSearch').addEventListener('input',draw);
  try { var response=await fetch('/api/admin/players');if(!response.ok)throw Error('Could not load players.');players=(await response.json()).players;players.sort(function(a,b){return a.name.localeCompare(b.name,undefined,{sensitivity:'base'})});draw(); }
  catch(e){status.textContent=e.message;save.disabled=true;return}
  save.addEventListener('click',async function(){
    save.disabled=true;status.textContent='Saving fixture…';
    try{var body={requestId:requestId,date:document.getElementById('date').value,season:Number(document.getElementById('season').value),pink:{playerIds:Array.from(selected.pink),captainId:document.getElementById('pinkCaptain').value},blue:{playerIds:Array.from(selected.blue),captainId:document.getElementById('blueCaptain').value}};
      var res=await fetch('/api/admin/fixtures',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});var data=await res.json();if(!res.ok)throw Error(data.error||'Save failed');
      location.assign('/admin?created=1');
    }catch(e){status.textContent=e.message;save.disabled=false}
  });
})();`);
}
export function fixtureListPage() {
  return page('Saved fixtures', `<p>Select a fixture to enter its result after the match.</p><p><a href="/admin/fixture-entry">Create another fixture</a></p><div id="fixtures">Loading…</div>`, `
(async function(){var target=document.getElementById('fixtures');try{var r=await fetch('/api/admin/fixtures');if(!r.ok)throw Error('Unable to load fixtures');var d=await r.json();target.replaceChildren();if(!d.fixtures.length){target.textContent='No fixtures awaiting results.';return}d.fixtures.forEach(function(f){var p=document.createElement('p'),a=document.createElement('a');a.href='/admin/result-entry?id='+encodeURIComponent(f.id);a.textContent=f.date+' — Enter result';p.appendChild(a);target.appendChild(p)})}catch(e){target.textContent=e.message}})();`);
}
export function resultEntryPage() {
  return page('Enter match result', `<p id="summary">Loading fixture…</p><div id="form" hidden><div class="teams"><section class="team"><h2>Pink</h2><div id="pinkPlayers"></div><label>Goalkeeper <select id="pinkGk"></select></label><fieldset><legend>Defenders</legend><div id="pinkDefs"></div></fieldset></section><section class="team blue"><h2>Blue</h2><div id="bluePlayers"></div><label>Goalkeeper <select id="blueGk"></select></label><fieldset><legend>Defenders</legend><div id="blueDefs"></div></fieldset></section></div><h2>Goals</h2><p>Score is calculated from the goals entered. Leave empty for 0–0.</p><div id="goals"></div><button type="button" id="addGoal">Add goal</button><fieldset><legend>OTFs</legend><div id="otfs"></div></fieldset><fieldset><legend>Player of the match</legend><div id="motm"></div></fieldset><label>Match notes <textarea id="notes" rows="4" maxlength="10000"></textarea></label><p id="status" role="status"></p><button id="save" type="button">Confirm result</button></div>`, `
(async function(){
 var renderPotm=${renderPotm.toString()};
 var id=new URLSearchParams(location.search).get('id'),requestId=crypto.randomUUID(),fixture,goalRows=[],status=document.getElementById('status'),save=document.getElementById('save');
 function el(tag,text){var n=document.createElement(tag);if(text)n.textContent=text;return n}
 function choices(box,people){people.forEach(function(p){var l=el('label'),x=el('input');x.type='checkbox';x.value=p.id;l.append(x,document.createTextNode(' '+p.name));box.appendChild(l)})}
 function selected(id){return Array.from(document.querySelectorAll('#'+id+' input:checked')).map(function(x){return x.value})}
 try{var r=await fetch('/api/admin/fixtures/'+encodeURIComponent(id));var data=await r.json();if(!r.ok||data.fixture.status!=='fixture')throw Error(data.error||'Fixture is no longer awaiting a result.');fixture=data.fixture;}
 catch(e){document.getElementById('summary').textContent=e.message;return}
 document.getElementById('summary').textContent='Match date: '+fixture.date+' · Season: '+fixture.season;document.getElementById('form').hidden=false;
 ['pink','blue'].forEach(function(side){var people=fixture[side].players, list=document.getElementById(side+'Players'),gk=document.getElementById(side+'Gk');gk.add(new Option('No goalkeeper selected',''));people.forEach(function(p){var line=el('div',p.name+(p.id===fixture[side].captainId?' (C)':''));list.appendChild(line);gk.add(new Option(p.name,p.id))});choices(document.getElementById(side+'Defs'),people)});
 var everyone=fixture.pink.players.concat(fixture.blue.players);choices(document.getElementById('otfs'),everyone);
 function updatePotm(){var box=document.getElementById('motm'),old=Array.from(box.querySelectorAll('select')).map(function(x){return x.value}).filter(Boolean);renderPotm(box,{pink:fixture.pink.players,blue:fixture.blue.players},goalRows.map(function(g){return {team:g.team.value}}),old)}
 updatePotm();
 document.getElementById('addGoal').addEventListener('click',function(){
   var row=el('div'),team=el('select'),own=el('input'),scorer=el('select'),assist=el('select'),remove=el('button');
   team.add(new Option('Pink scores','pink'));team.add(new Option('Blue scores','blue'));own.type='checkbox';remove.type='button';remove.textContent='Remove goal';
   function refreshAssist(){var previous=assist.value;assist.replaceChildren(new Option('No assist',''));fixture[team.value].players.filter(function(p){return p.id!==scorer.value}).forEach(function(p){assist.add(new Option(p.name,p.id))});assist.value=Array.from(assist.options).some(function(o){return o.value===previous})?previous:''}
   function refresh(){var side=team.value,opp=side==='pink'?'blue':'pink';scorer.replaceChildren(new Option('Choose scorer',''));fixture[own.checked?opp:side].players.forEach(function(p){scorer.add(new Option(p.name,p.id))});refreshAssist()}
   team.addEventListener('change',function(){refresh();updatePotm()});own.addEventListener('change',refresh);scorer.addEventListener('change',refreshAssist);refresh();function labelled(text,control,cls){var label=el('label',text);label.className=cls;label.appendChild(control);return label}var l=labelled('Own goal ',own,'own-goal');row.append(labelled('Team',team,'goal-team'),labelled('Scorer',scorer,'goal-scorer'),labelled('Assist',assist,'goal-assist'),l,remove);document.getElementById('goals').appendChild(row);
   var entry={row:row,team:team,own:own,scorer:scorer,assist:assist};goalRows.push(entry);updatePotm();remove.addEventListener('click',function(){row.remove();goalRows=goalRows.filter(function(x){return x!==entry});updatePotm()});
 });
 save.addEventListener('click',async function(){if(!confirm('Confirm this result? It will close the fixture.'))return;save.disabled=true;status.textContent='Saving result…';
  try{var body={requestId:requestId,version:fixture.version,pink:{goalkeeperId:document.getElementById('pinkGk').value||null,defenderIds:selected('pinkDefs')},blue:{goalkeeperId:document.getElementById('blueGk').value||null,defenderIds:selected('blueDefs')},otfIds:selected('otfs'),motmIds:Array.from(document.querySelectorAll('#motm select')).map(function(x){return x.value}),notes:document.getElementById('notes').value,goals:goalRows.map(function(g){return {team:g.team.value,isOwnGoal:g.own.checked,scorerId:g.scorer.value,assistId:g.assist.value||null}})};
   var response=await fetch('/api/admin/fixtures/'+encodeURIComponent(id)+'/result',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});var d=await response.json();if(!response.ok)throw Error(d.error||'Save failed');status.textContent='Result saved: Pink '+d.pinkGoals+' – '+d.blueGoals+' Blue.';save.hidden=true;
  }catch(e){status.textContent=e.message;save.disabled=false}
 });
})();`);
}
