// Keep the selected season while navigating between statistics pages.
function seasonDataUrl({ currentByDefault = false } = {}) {
  const season = currentByDefault
    ? new URLSearchParams(location.search).get('season')
    : sessionStorage.getItem('bordervilleSeason');
  if (/^20\d{2}$|^2100$/.test(season || '')) {
    if (currentByDefault) sessionStorage.setItem('bordervilleSeason', season);
    return `./data/season-${season}.json`;
  }
  if (currentByDefault) sessionStorage.removeItem('bordervilleSeason');
  return './data/aggregated.json';
}
function showSeasonSelector(data, { currentByDefault = false } = {}) {
  const seasons = data?.meta?.availableSeasons;
  if (!Array.isArray(seasons) || !seasons.length || document.getElementById('seasonView')) return;
  const main = document.querySelector('main');
  if (!main) return;
  const label = document.createElement('label');
  label.className = 'season-picker';
  label.textContent = 'Season';
  const select = document.createElement('select');
  select.id = 'seasonView';
  select.className = 'season-picker__select';
  select.setAttribute('aria-label', 'Select season');
  for (const year of seasons) select.add(new Option(String(year), String(year)));
  select.value = String(data.meta.year);
  select.addEventListener('change', () => {
    if (currentByDefault) {
      const url = new URL(location.href);
      url.searchParams.set('season', select.value);
      location.assign(url);
    } else {
      sessionStorage.setItem('bordervilleSeason', select.value);
      location.reload();
    }
  });
  label.appendChild(select);
  main.prepend(label);
}
