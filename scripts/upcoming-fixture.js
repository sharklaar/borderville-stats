(async () => {
  const modal = document.getElementById('upcoming-fixture');
  if (!modal) return;
  const teams = document.getElementById('fixture-modal-teams');
  const date = document.getElementById('fixture-modal-date');
  const close = modal.querySelector('.fixture-modal__close');
  close.addEventListener('click', () => modal.close());
  modal.addEventListener('click', event => { if (event.target === modal) modal.close(); });

  try {
    const response = await fetch('/api/fixtures/upcoming', { cache: 'no-store' });
    if (!response.ok) return;
    const { fixture } = await response.json();
    if (!fixture) return;
    const fixtureLink = document.getElementById('fixture-link');
    if (fixtureLink) { fixtureLink.hidden = false; fixtureLink.addEventListener('click', event => { event.preventDefault(); modal.showModal(); }); }
    date.textContent = new Date(fixture.date + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' });
    for (const side of ['pink', 'blue']) {
      const section = document.createElement('section');
      section.className = 'fixture-modal__team fixture-modal__team--' + side;
      const heading = document.createElement('h3'); heading.textContent = side === 'pink' ? 'Pink' : 'Blue';
      const list = document.createElement('ul');
      for (const player of fixture[side].players) {
        const item = document.createElement('li');
        const photo = document.createElement('img');
        photo.className = 'fixture-modal__photo';
        photo.alt = '';
        photo.src = './images/playerPhotos/' + encodeURIComponent(player.name.trim().replace(/\s+/g, '_')) + '.png';
        photo.addEventListener('error', () => { photo.src = './images/playerPhotos/No_Photo.png'; }, { once: true });
        const name = document.createElement('span'); name.textContent = player.name;
        item.append(photo, name);
        if (player.id === fixture[side].captainId) {
          const captain = document.createElement('span'); captain.className = 'fixture-modal__captain'; captain.textContent = 'C'; captain.setAttribute('aria-label', 'Captain'); item.appendChild(captain);
        }
        list.appendChild(item);
      }
      section.append(heading, list); teams.appendChild(section);
    }
    modal.showModal();
    close.focus();
    initialisePrediction(fixture.id);
  } catch (_) { /* A missing or unavailable fixture leaves the homepage unchanged. */ }
})();

async function initialisePrediction(matchId) {
  const form = document.getElementById('prediction-form');
  if (!form) return;
  const pink = document.getElementById('prediction-pink');
  const blue = document.getElementById('prediction-blue');
  const save = document.getElementById('prediction-save');
  const status = document.getElementById('prediction-status');
  const summary = document.getElementById('prediction-summary');
  let voter;
  try {
    voter = localStorage.getItem('borderville-prediction-voter');
    if (!voter) { voter = crypto.randomUUID(); localStorage.setItem('borderville-prediction-voter', voter); }
  } catch (_) { status.textContent = 'Enable browser storage to predict.'; save.disabled = true; return; }
  save.disabled = true;
  for (const select of [pink, blue]) {
    for (let i = 0; i <= 30; i++) select.add(new Option(String(i), String(i)));
    select.value = '0';
  }
  const wheels = [pink, blue];
  function updateWheels() {
    for (const select of wheels) {
      const side = select.id.endsWith('pink') ? 'pink' : 'blue';
      document.getElementById('score-' + side).textContent = select.value;
      for (const button of form.querySelectorAll('[data-wheel="' + side + '"]')) {
        button.disabled = select.disabled || (button.dataset.delta === '1' ? Number(select.value) >= 30 : Number(select.value) <= 0);
      }
    }
  }
  for (const select of wheels) {
    select.addEventListener('change', updateWheels);
    select.parentElement.addEventListener('wheel', event => {
      if (select.disabled) return;
      event.preventDefault();
      select.value = String(Math.max(0, Math.min(30, Number(select.value) + (event.deltaY < 0 ? 1 : -1))));
      updateWheels();
    }, { passive: false });
  }
  form.querySelectorAll('[data-wheel]').forEach(button => button.addEventListener('click', () => {
    const select = button.dataset.wheel === 'pink' ? pink : blue;
    select.value = String(Math.max(0, Math.min(30, Number(select.value) + Number(button.dataset.delta))));
    updateWheels();
  }));

  updateWheels();

  function showResult(data) {
    if (data.submitted) {
      pink.value = String(data.prediction.pink);
      blue.value = String(data.prediction.blue);
      pink.disabled = blue.disabled = true;
      updateWheels();
      save.hidden = true;
      status.textContent = 'Prediction saved';
      summary.replaceChildren();
      if (data.summary) {
        for (const text of [`Pink win: ${data.summary.pinkPercent}%`, `Blue win: ${data.summary.bluePercent}%`,
          `Most predicted: ${data.summary.mostPredicted.map(score => `${score.pink}–${score.blue}`).join(', ')}`]) {
          const item = document.createElement('span'); item.textContent = text; summary.appendChild(item);
        }
        summary.hidden = false;
      } else {
        status.textContent = 'Prediction saved · Results appear after 3 predictions';
      }
    } else if (data.closed) {
      pink.disabled = blue.disabled = true;
      updateWheels();
      save.hidden = true;
      status.textContent = 'Predictions are closed';
    }
  }
  form.addEventListener('submit', async event => {
    event.preventDefault();
    save.disabled = true; status.textContent = 'Saving…';
    try {
      const response = await fetch('/api/score-predictions', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Prediction-Voter': voter },
        body: JSON.stringify({ matchId, pink: Number(pink.value), blue: Number(blue.value) }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to save your prediction.');
      showResult(data);
    } catch (error) { status.textContent = error.message || 'Unable to save your prediction.'; save.disabled = false; }
  });
  try {
    const response = await fetch('/api/score-predictions?match=' + encodeURIComponent(matchId), { cache: 'no-store', headers: { 'X-Prediction-Voter': voter } });
    if (!response.ok) throw new Error('Unable to load predictions.');
    showResult(await response.json());
  } catch (_) { status.textContent = 'Unable to load predictions.'; save.disabled = true; return; }
  save.disabled = false;
}
