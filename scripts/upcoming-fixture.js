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
    const link = document.getElementById('prediction-link');
    if (link) link.href = '/predict?match=' + encodeURIComponent(fixture.id);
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
  } catch (_) { /* A missing or unavailable fixture leaves the homepage unchanged. */ }
})();
