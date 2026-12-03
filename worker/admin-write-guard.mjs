// Access identity is verified by the router before any admin handler is called.
// Writes require an explicit environment setting, a same-origin POST and JSON.
export function adminWriteAllowed(request, env) {
  const enabled = env.ENABLE_MATCH_WRITES === 'test-only' || env.ENABLE_MATCH_WRITES === 'production';
  const contentType = (request.headers.get('Content-Type') || '').split(';', 1)[0].trim().toLowerCase();
  return enabled && request.method === 'POST' && request.headers.get('Origin') === new URL(request.url).origin && contentType === 'application/json';
}
