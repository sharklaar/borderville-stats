fetch('/api/fixture', { cache: 'no-store' })
  .then(response => response.ok ? response.json() : null)
  .then(data => { if (data?.fixture) document.getElementById('fixture-link').hidden = false; })
  .catch(() => {});
