(async () => {
  const link = document.querySelector('[data-admin-link]');
  if (!link) return;
  try {
    const response = await fetch('/api/admin/session', { credentials: 'same-origin', cache: 'no-store', redirect: 'error' });
    if (response.ok && (await response.json()).authenticated) link.textContent = 'Admin';
  } catch (_) { /* Leave the sign-in link visible if the session check fails. */ }
})();
