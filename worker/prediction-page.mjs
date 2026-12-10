export function predictionPage() {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Predict the score · Borderville</title><link rel="stylesheet" href="/css/styles.css"><link rel="stylesheet" href="/css/fixture.css"></head>
  <body><main class="fixture-wrap"><a class="back-link" href="/">← Back to players</a>
  <section class="prediction" aria-labelledby="prediction-heading"><p class="fixture-eyebrow">BORDERVILLE · MATCH DAY</p>
  <h1 id="prediction-heading">Predict the score</h1><p id="prediction-help">Choose your score to see everyone’s predictions. You can only save once. Your sign-in email is stored with your prediction.</p>
  <form id="prediction-form" hidden><div class="prediction-scores"><label>Pink<select id="prediction-pink" size="3" aria-label="Predicted Pink goals"></select></label><span aria-hidden="true">–</span><label>Blue<select id="prediction-blue" size="3" aria-label="Predicted Blue goals"></select></label></div><button type="submit" id="prediction-save">Save prediction</button></form>
  <p id="prediction-status" role="status" aria-live="polite">Loading…</p><div id="prediction-summary" class="prediction-summary" hidden></div></section></main>
  <script src="/scripts/score-prediction.js?v=1"></script></body></html>`;
}
