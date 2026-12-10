(async () => {
  const id = new URL(location.href).searchParams.get('match');
  const form = document.getElementById('prediction-form');
  const status = document.getElementById('prediction-status');
  const summary = document.getElementById('prediction-summary');
  const button = document.getElementById('prediction-save');
  const pink = document.getElementById('prediction-pink');
  const blue = document.getElementById('prediction-blue');
  for (const select of [pink, blue]) {
    for (let i = 0; i <= 30; i++) select.add(new Option(String(i), String(i)));
    select.value = '0';
  }
  function show(data) {
    if (data.submitted) {
      form.hidden = true;
      status.textContent = `Your prediction: Pink ${data.prediction.pink} – ${data.prediction.blue} Blue. Saved!`;
      document.getElementById('prediction-help').textContent = 'Your prediction is locked in.';
      summary.replaceChildren();
      for (const line of [`Pink win: ${data.summary.pinkPercent}%`, `Blue win: ${data.summary.bluePercent}%`,
        `Most predicted: ${data.summary.mostPredicted.map(s => `${s.pink}–${s.blue}`).join(', ')}`]) {
        const el = document.createElement('span'); el.textContent = line; summary.appendChild(el);
      }
      summary.hidden = false;
    } else {
      status.textContent = data.closed ? 'Predictions are closed for this match.' : '';
      form.hidden = data.closed;
    }
  }
  try {
    const response = await fetch('/predict/api?match=' + encodeURIComponent(id || ''), { cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Unable to load predictions.');
    show(data);
  } catch (error) { status.textContent = error.message; return; }
  form.addEventListener('submit', async event => {
    event.preventDefault(); button.disabled = true; status.textContent = 'Saving…';
    try {
      const response = await fetch('/predict/api', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ matchId: id, pink: Number(pink.value), blue: Number(blue.value) }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to save your prediction.');
      show(data);
    } catch (error) { status.textContent = error.message; button.disabled = false; }
  });
})();
