// Shared validation and browser rendering for the score-dependent award.
export function validPlayersOfMatch(ids, teams, scores) {
  if (!Array.isArray(ids)) return false;
  if (scores.pink === scores.blue) return ids.length === 2 && ids.filter(id => teams.pink.has(id)).length === 1 && ids.filter(id => teams.blue.has(id)).length === 1;
  const winner = scores.pink > scores.blue ? 'pink' : 'blue';
  return ids.length === 1 && teams[winner].has(ids[0]);
}
export function renderPotm(container, teams, goals, selected) {
  const score = { pink: 0, blue: 0 };
  goals.forEach(goal => { if (goal.team === 'pink' || goal.team === 'blue') score[goal.team]++; });
  const sides = score.pink === score.blue ? ['pink', 'blue'] : [score.pink > score.blue ? 'pink' : 'blue'];
  container.replaceChildren();
  sides.forEach(side => {
    const label = document.createElement('label'), select = document.createElement('select');
    label.textContent = (side === 'pink' ? 'Pink' : 'Blue') + ' player of the match';
    select.dataset.side = side;
    select.add(new Option('Choose player', ''));
    teams[side].forEach(p => select.add(new Option(p.name, p.id)));
    const previous = selected.find(id => teams[side].some(p => p.id === id));
    select.value = previous || '';
    label.appendChild(select); container.appendChild(label);
  });
}
