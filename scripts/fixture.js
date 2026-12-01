(async () => {
  const date = document.getElementById('fixture-date');
  const content = document.getElementById('fixture-content');
  const status = document.getElementById('vote-status');
  const buttons = document.getElementById('vote-buttons');
  try {
    const response = await fetch('/api/fixture', { cache: 'no-store' });
    if (!response.ok) throw new Error('unavailable');
    const { fixture } = await response.json();
    if (!fixture) { date.textContent = 'No upcoming fixture has been announced yet.'; return; }
    date.textContent = new Date(fixture.date + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' });
    for (const team of ['pink', 'blue']) {
      const list = document.getElementById('team-' + team);
      fixture[team].forEach(name => { const li = document.createElement('li'); li.textContent = name; list.appendChild(li); });
    }
    content.hidden = false;
    function showResults(totals, confirmed = false) {
      document.getElementById('prediction-title').textContent = 'The predictions are in';
      document.getElementById('prediction-help').textContent = confirmed ? 'Voting is closed. Here is what everyone predicted.' : 'Here are the current standings. Thanks for voting!';
      buttons.hidden = true;
      const results = document.getElementById('vote-results');
      results.replaceChildren();
      for (const [choice, label] of [['pink', 'Pink'], ['draw', 'Draw'], ['blue', 'Blue']]) {
        const item = document.createElement('span'); item.textContent = `${label}: ${totals[choice] || 0}`; results.appendChild(item);
      }
      results.hidden = false;
    }
    if (fixture.confirmed) { showResults(fixture.totals, true); return; }
    let voter = localStorage.getItem('borderville-voter');
    if (!voter) { voter = crypto.randomUUID(); localStorage.setItem('borderville-voter', voter); }
    const key = 'borderville-voted-' + fixture.id;
    if (localStorage.getItem(key)) {
      buttons.hidden = true;
      try {
        const result = await fetch('/api/prediction-results', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ matchId: fixture.id, voter }) });
        if (!result.ok) throw new Error();
        showResults((await result.json()).totals);
      } catch (_) { status.textContent = 'Your prediction is saved, but the standings are unavailable. Please refresh to try again.'; }
      return;
    }
    buttons.addEventListener('click', async event => {
      const button = event.target.closest('button[data-choice]');
      if (!button) return;
      buttons.querySelectorAll('button').forEach(b => b.disabled = true);
      try {
        const result = await fetch('/api/predictions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ matchId: fixture.id, choice: button.dataset.choice, voter }) });
        const data = await result.json();
        if (!result.ok) throw new Error(data.error || 'Could not save your prediction.');
        localStorage.setItem(key, '1'); status.textContent = ''; showResults(data.totals);
      } catch (error) { status.textContent = error.message; buttons.querySelectorAll('button').forEach(b => b.disabled = false); }
    });
  } catch (_) { date.textContent = 'The fixture is unavailable right now. Please try again later.'; }
})();
