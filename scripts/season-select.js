// Keep the selected season while navigating between statistics pages.
function seasonDataUrl() {
  const season = sessionStorage.getItem('bordervilleSeason');
  return /^20\d{2}$|^2100$/.test(season || '') ? `./data/season-${season}.json` : './data/aggregated.json';
}
function showSeasonSelector(data) {
  const seasons = data?.meta?.availableSeasons;
  if (!Array.isArray(seasons) || !seasons.length || document.getElementById('seasonView')) return;
  const main = document.querySelector('main');
  if (!main) return;
  const label = document.createElement('label');
  label.style.cssText = 'display:flex;align-items:center;gap:.6rem;margin:1rem 0;font-weight:600';
  label.textContent = 'Season';
  const select = document.createElement('select');
  select.id = 'seasonView';
  select.setAttribute('aria-label', 'Select season');
  for (const year of seasons) select.add(new Option(String(year), String(year)));
  select.value = String(data.meta.year);
  select.addEventListener('change', () => { sessionStorage.setItem('bordervilleSeason', select.value); location.reload(); });
  label.appendChild(select);
  main.prepend(label);
}
