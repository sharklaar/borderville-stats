// Shared navigation for every authenticated admin screen.
const links = [
  ['home', '/admin', 'Admin home'],
  ['create', '/admin/fixture-entry', 'Create game'],
  ['results', '/admin/fixtures', 'Enter result'],
  ['edit', '/admin/edit-games', 'Edit games'],
  ['players', '/admin/players', 'Players'],
  ['subs', '/admin/subs', 'Subs payments'],
  ['site', '/', 'View site'],
];

export function adminNavigation(active) {
  const items = links.map(([key, href, label]) => `<a href="${href}"${key === active ? ' aria-current="page"' : ''}>${label}</a>`).join('');
  return `<header class="admin-header"><div class="admin-header-inner"><a class="admin-nav-brand" href="/admin"><img src="/images/bv-logo.png" alt=""><span>Borderville <small>Admin</small></span></a><nav class="admin-nav-desktop" aria-label="Admin navigation">${items}</nav><details class="admin-nav-mobile"><summary>Menu <span aria-hidden="true">☰</span></summary><nav aria-label="Admin navigation">${items}</nav></details></div></header>`;
}
