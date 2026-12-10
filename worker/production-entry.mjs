// Production router. Admin access fails closed until the Access variables are set.
import app from './index.mjs';
import { testSiteStatistics } from './d1-aggregation.mjs';

export default {
  async fetch(request, env, ctx) {
    const path = new URL(request.url).pathname;
    if (path === '/super-secret-subs-page.html' || path === '/super-secret-subs-page') return Response.redirect(new URL('/admin/subs', request.url), 302);
    if (request.method === 'GET' && path === '/data/aggregated.json') return testSiteStatistics(env);
    const season = path.match(/^\/data\/season-(20\d{2}|2100)\.json$/);
    if (request.method === 'GET' && season && Number(season[1]) >= 2026) return testSiteStatistics(env, Number(season[1]));
    if (path === '/api/score-predictions' || path === '/predict' || path === '/predict/api' || path === '/api/fixtures/upcoming' || path === '/admin' || path.startsWith('/admin/') || path.startsWith('/api/admin/')) return app.fetch(request, env, ctx);
    // The legacy Airtable and prediction endpoints are not part of this migration.
    if (path.startsWith('/api/') || path === '/match-entry' || path === '/players' || path === '/subs') return new Response('Not found', { status: 404 });
    return env.ASSETS.fetch(request);
  }
};
