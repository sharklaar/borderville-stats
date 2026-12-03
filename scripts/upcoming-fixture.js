(async () => {
  const container = document.getElementById('upcoming-fixture');
  if (!container) return;
  try {
    const response = await fetch('/api/fixtures/upcoming', { cache: 'no-store' });
    if (!response.ok) return;
    const { fixture } = await response.json();
    if (!fixture) return;
    const heading = document.createElement('h2'); heading.textContent = 'Upcoming match';
    const date = document.createElement('p'); date.textContent = new Date(fixture.date + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' });
    const teams = document.createElement('div'); teams.className = 'fixture-sheets';
    for (const side of ['pink', 'blue']) {
      const section = document.createElement('section'); section.className = 'fixture-sheet fixture-sheet--' + side;
      const title = document.createElement('h3'); title.textContent = side === 'pink' ? 'Pink' : 'Blue'; section.appendChild(title);
      const list = document.createElement('ul');
      fixture[side].players.forEach(player => { const li = document.createElement('li'); li.textContent = player.name + (player.id === fixture[side].captainId ? ' (C)' : ''); list.appendChild(li); });
      section.appendChild(list); teams.appendChild(section);
    }
    container.replaceChildren(heading, date, teams); container.hidden = false;
  } catch (_) { /* No fixture is shown when the test service is unavailable. */ }
})();
