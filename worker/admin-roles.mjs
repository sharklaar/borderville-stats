// Access is granted only from the verified email claim, never from request headers.
export function roleForEmail(email, config) {
  if (typeof email !== 'string' || !email.trim()) return null;
  let roles;
  try { roles = JSON.parse(config || '{}'); } catch (_) { return null; }
  if (!roles || typeof roles !== 'object' || Array.isArray(roles)) return null;
  const normalized = email.trim().toLowerCase();
  const entry = Object.entries(roles).find(([address]) => address.trim().toLowerCase() === normalized);
  return entry && ['superuser', 'admin', 'subs', 'read'].includes(entry[1]) ? entry[1] : null;
}

export function canAccessAdmin(role, path, method) {
  if (!role) return false;
  if (path === '/admin' || path === '/admin/' || path === '/api/admin/session') return method === 'GET';
  // Payment forms need the player picker, but this endpoint can also edit players.
  if (path === '/api/admin/manage-players' && method === 'GET') return true;
  if (path === '/api/admin/players' && method === 'GET') return true;
  const subs = path === '/admin/subs' || path === '/api/admin/payments' || path === '/api/admin/payment-history';
  if (subs) return role === 'superuser' || role === 'subs';
  if (role === 'subs') return false;
  if (role === 'read') return method === 'GET' && path !== '/admin/fixture-entry' && path !== '/admin/match-entry' && path !== '/admin/result-entry';
  return role === 'admin' || role === 'superuser';
}
