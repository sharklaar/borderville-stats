# D1 cutover rehearsal and production checklist

## Current status (3 December 2026)

The live apex now routes to the production Worker through Cloudflare; some
resolvers may still return cached GitHub Pages addresses. Cloudflare
nameservers are active. The test Worker uses a separate D1 database
and has not replaced production. Do not assume that a Worker route or Access
policy on the test hostname applies to the live domain.

The reviewed clean source is `migration-data/staging-04.sqlite3`, built from
snapshot-02. The user says there have been no subsequent Airtable changes.
`prepare_cutover_rehearsal.py` produces a fresh-database-only import, excludes
the two mistaken player entries (`ross` and `sam w`) without deleting their
historical relationships, and includes schema migrations 002–005. It checks
all imported rows and foreign keys in SQLite. Files in `migration-data/` are
private and must never be committed.

On 3 December the generated SQL was imported into the isolated
`borderville-cutover-rehearsal-20261203` D1 database, exported, imported into
`borderville-restore-rehearsal-20261203`, and exported again. Both exports
matched every row of every application table, with no integrity or foreign-key
errors. Aggregation of the restored data matched the reviewed local aggregate
except for the requested player exclusions and generated timestamp. These are
rehearsal databases, not the production source of truth.

Prepare another fresh import without overwriting existing artifacts:

```sh
python3 scripts/migration/prepare_cutover_rehearsal.py migration-data/staging-04.sqlite3 \
  --output migration-data/clean-import-NEW.sql
```

Import only into a new, empty database; never replay the import against an
existing database. Export it again, compare all rows and foreign keys, and
verify aggregation before any production traffic or writes. Do not copy the
existing workflow test database: it may contain test records.

## Prerequisites for live routing

* The person who controls the current domain DNS must provide a complete DNS
  inventory (including email and other services) and be involved in planning a
  Cloudflare DNS migration, if that is the selected approach. Preserve and
  verify all records before changing nameservers; changing nameservers affects
  the whole domain and must be scheduled and separately reviewed. No DNS or
  live routes have been changed during this rehearsal.
* Decide and test the live routing architecture. The test Worker currently
  serves the public frontend and D1 aggregation itself; the live site is GitHub
  Pages. A production design must serve the correct static assets and route
  `/data/aggregated.json`, `/api/fixtures/upcoming`, `/admin*` and
  `/api/admin/*` appropriately, with public pages remaining accessible.
* Create a separate production database and a production Access application
  with a restrictive allow policy. Confirm the protected paths, signing
  audience, session cookies, direct `workers.dev` behavior and unauthenticated
  and unauthorized access. Do not reuse the test application's scope blindly.
* Match/payment/game writes require an explicit `ENABLE_MATCH_WRITES` setting:
  `test-only` or `production`. Production remains configured as `disabled`.
  Do not simply enable writes against the
  test Worker or its database.
* Test fixture creation, result entry, edit/delete, player and payment changes,
  resulting statistics, same-origin checks, stale-write conflicts and backup
  recovery against an isolated environment. Verify any frontend deployment
  and protected endpoints together. Predictions remain out of scope.
* The scoring code and public labels are fixed to 2026. Decide the 2027 season
  rollover before relying on future-year statistics, caps and subs balances;
  changing the year without a rollover plan would lose historical baseline.
* Establish routine backups and restoration responsibilities. Cloudflare D1
  Time Travel has plan-dependent retention; keep independent exports for
  longer-term recovery and verify access to them.
* Update or disable the Airtable GitHub Actions aggregation job as part of the
  cutover. Preserve the old site, Airtable data and configurations for rollback.
  Review and commit the outstanding code in coherent, reversible commits.

## Switch and verify

After agreeing the routing and production configuration, freeze Airtable
changes, take a final backup, import into a new production database, compare
against the reviewed snapshot, and enable the new site/routes in a planned
window. Verify public pages, stats, authorized and unauthorized admin access,
and an approved controlled write. Record the final configuration, database
bookmark, backup location and rollback procedure before accepting live edits.
Once D1 is the source of truth, a rollback must account for all D1 changes;
returning to the old Airtable snapshot alone would omit new matches and edits.

## DNS draft prepared (3 December 2026)

A free Cloudflare zone for `bordervillefc.co.uk` is pending activation; public
nameservers have not been changed. Cloudflare scanned 23 records; two more certificate TXT records were found in
the manager screenshots and added. An attempted direct DNS comparison was not
valid: responses for the Cloudflare server contained the existing delegation,
so they did not independently verify the pending zone. The dashboard was compared with the complete manager screenshots; the user
confirmed the screenshots end at the final record. All imported A and CNAME records were
set to DNS-only to preserve direct routing and avoid proxying mail and service
records. Scanning cannot establish that there are no additional records;
compare the complete zone with the current DNS provider before activation.

Cloudflare assigned `danica.ns.cloudflare.com` and `jerome.ns.cloudflare.com`.
The current public delegation remains `ns1.wearehue.co.uk` and
`ns2.wearehue.co.uk`; the onboarding screen suggested different old servers,
so confirm the actual delegation at the registrar. Public DNS checks showed
no DS record, but the domain manager must verify DNSSEC at the registrar.
Apex MX points to the apex host, so enabling the Cloudflare proxy there can
affect mail; determine the correct mail routing before proxying the apex.
Do not ask the manager to switch nameservers until the record inventory and
rollback are reviewed. Changing nameservers by itself does not migrate the
site or enable the admin tools.

## Nameserver activation (3 December 2026)

Public Google and Cloudflare DNS resolvers now report danica.ns.cloudflare.com
and jerome.ns.cloudflare.com. Cloudflare dashboard reports the domain active.
Apex DNS remains the four GitHub Pages IPs and HTTPS apex returned 200 from
GitHub. www DNS remains CNAME to apex; a direct HTTPS check failed certificate
hostname validation. Its state before activation was not recorded, so whether
this is pre-existing is unknown. Resolve separately before changing routing.
No Worker route or production D1 migration has been enabled.

## Production database prepared (3 December 2026)

`borderville-production` was created without a live binding and populated
from the previously rehearsed clean import. A full export was compared
row-by-row against that import: 58 players, 44 matches, 1,212 match-player
links, 215 goals and 132 payments matched; workflow, audit, edits and deleted
game tables were empty. SQLite integrity and foreign-key checks passed. The
private export is `migration-data/production-import-20261203.sql`, and the
post-import D1 bookmark is
`00000000-00000081-00005136-f2caed74c940cda3bfa3dd8b0b2ca18e`.

`worker/wrangler.production.jsonc` and `worker/production-entry.mjs` are
prepared. The config intentionally has no routes or
workers.dev address, production Access settings, and disabled writes. Public
assets are assembled with `prepare_production_assets.py` into the ignored
`migration-data/production-assets` directory; no source CSVs or database
snapshots belong in the asset bundle. A Wrangler dry-run succeeded.
Safe domain routing, rollback and season rollover remain
to be completed. Never exercise test writes against the production database.

## Production Access and router rehearsal (3 December 2026)

A production Access application protects `bordervillefc.co.uk/admin*` and
`bordervillefc.co.uk/api/admin/*`, using the existing named Borderville Admin
email allow policy. At this earlier stage the apex remained DNS-only and the
production Worker had no public route. Reusing the policy means
future policy changes also affect the existing test applications.

`borderville-production-rehearsal.marcs-apps.workers.dev` uses the production
router, the isolated `borderville-cutover-rehearsal-20261203` D1 database and
the existing test Access application. The rehearsal's admin paths were added
to the test Access application; no production data is bound to that Worker.
Public frontend and anonymous admin sign-in redirect were observed in a
browser. Authenticated fixture creation, public team sheet, 0–0 result with
two players of the match, public result and recoverable deletion were tested
end to end. Games-played statistic changed from 41 to 42 and returned to 41
after deleting the test game. The rehearsal database retains a soft-deleted
test record; never use it as production data. Production-host Access is not
yet verified.

Production write mode was subsequently deployed to the isolated rehearsal
Worker only. An authenticated admin created a fixture and removed it using the
confirmation dialog; the deletion marker was verified in rehearsal D1. The
record remains recoverable there. Automated tests cover denied writes for
missing or wrong Access assertions, disabled writes and cross-origin requests,
as well as allowed validation in production mode. The production configuration
still disables writes.

## Routing preparation and rollback (3 December 2026)

The production Worker version `b9759255-cd36-4027-aef5-9c418e56552d` is
deployed with **no targets**, no workers.dev URL, and writes disabled. It binds
the production D1 database, but cannot currently receive web traffic. Wrangler
reported `No targets deployed`; no production database writes were made. The
asset bundle was rebuilt in a separate directory and compared with the deployed
bundle with no differences.

Immediately before cutover preparation, a fresh export was saved as
`migration-data/production-pre-cutover-20261203.sql`. It was restored to a
temporary in-memory SQLite database and compared row by row across every table
with `production-import-20261203.sql`; all rows matched, integrity was OK and
foreign-key checks found no errors. Both exports are private and Git-ignored.
The last Git commit before the migration/admin changes is `cff1528`.

The intended cutover is an apex Worker route `bordervillefc.co.uk/*`, pointing
at `borderville-production`, with the apex DNS records proxied. The Worker
serves public assets and D1 statistics, and delegates protected admin paths to
the Access-verifying handler. Public pages must remain public. The route and
orange-cloud proxy were subsequently enabled as described below. Cloudflare requires a proxied DNS
record for a Worker route; switching the proxy changes live traffic. Verify the
Cloudflare edge certificate for the apex is active first. Do not assume the
GitHub Pages certificate is the Cloudflare edge certificate.

Before cutover record the existing DNS, SSL/TLS configuration, GitHub Pages
settings, D1 export/bookmark, worker version and Access policy. The four apex
A records currently point to 185.199.108.153, 185.199.109.153,
185.199.110.153 and 185.199.111.153. The MX and mail CNAME point at the apex;
the user confirmed neither domain email nor that mail hostname is used. Keep
the records unchanged nevertheless. Cloudflare may synthesize a DNS-only mail
target when the apex is proxied; that does not establish that mail works.

At cutover, configure and test the apex route and proxy in a controlled window,
keeping writes disabled until public pages, D1 statistics, Access redirects,
authorized login and denied access have been verified. Enable writes only
after the checks and a fresh D1 backup, and verify a controlled real workflow.
Avoid editing Airtable after D1 becomes authoritative. `www` currently fails
HTTPS hostname validation and requires a separately verified route/redirect and
certificate; do not claim it is fixed by the apex switch.

Rollback before writes: disable the apex route, return all apex A records to
DNS-only with the four GitHub Pages addresses above, and check GitHub Pages over
HTTP and HTTPS from independent resolvers. DNS caches can delay the change;
admin pages and D1-powered functionality will not be available on the old site.
Keep the Worker, Access configuration, D1 and its backups. After writes begin,
first stop writes and export D1, recording the bookmark and every new or
changed record; returning to GitHub Pages/Airtable does not transfer those
changes. Reconcile them before resuming editing in the old system.

Google Public DNS reported Cloudflare nameservers, while the local resolver
still returned the old nameservers. The apex served GitHub Pages over HTTPS;
`www` had a certificate hostname mismatch. Recheck these at cutover, including
Cloudflare dashboard zone and edge-certificate status and an independent
resolver. The local resolver result is not proof of current parent delegation.

## Apex routing activated (3 December 2026)

The zone dashboard now maps `bordervillefc.co.uk/*` to
`borderville-production`. The apex A record for `185.199.108.153` was set to
proxied; the other three apex A records remain DNS-only in the dashboard, but
Cloudflare proxies the entire A/AAAA set when any record in it is proxied.
The original four IP addresses remain intact. Google and Cloudflare public DNS
both returned Cloudflare IPs; the local browser was still seeing cached GitHub
Pages responses at the time of the check.

Requests sent to Cloudflare's current apex IP over HTTPS returned the Worker
homepage and GET `/data/aggregated.json` (58 players, 41 statistical matches).
The live aggregate matched the clean workflow comparison for matches, goals,
partnerships and payment ledgers; the only player differences were the intended
exclusions for `ross` and `sam w`. Anonymous `/admin` and `/api/admin/players`
requests redirected to the production Access login. Authenticated access on
the live hostname is not yet verified. Writes remain disabled. The Worker
route was added through the dashboard; before a future Wrangler deploy, verify
that its route management will not remove or replace this dashboard route.

## Production writes enabled (3 December 2026)

After the user confirmed live admin access and asked to enter the current game,
production Worker version `b7cb082e-f002-46a4-9a66-d8fe72f62daa` was deployed
with `ENABLE_MATCH_WRITES=production`, the production D1 binding and the
dashboard-managed route. The homepage returned 200 and an unauthenticated
fixture POST redirected to Access. No test fixture was written to production.
The independent pre-write backup is `production-pre-cutover-20261203.sql`.
Treat D1 as the source of truth for any new entries; preserve and reconcile
new changes before any rollback to Airtable. The 2027 season rollover remains
outstanding.

## Admin roles

The Worker validates the Cloudflare Access assertion before looking up its
email in the `ADMIN_ROLES` Worker secret. The secret is a JSON object mapping
email addresses to `superuser`, `admin`, `subs` or `read`; unknown or missing
addresses fail closed. The Cloudflare Access allow policy remains a separate
prerequisite for every role, including future read-only users. Update the
secret and the Access policy together when adding or changing users. Secrets
are preserved by normal Wrangler deployments. The rehearsal Worker needs its
own matching secret and test policy; never use a production D1 binding to test.

The old public subs page redirects to the protected admin tool. The public D1
aggregation omits detailed payment transactions and ledger entries, while
retaining player subs balances shown on existing public cards. Older GitHub
Pages snapshots and repository history may still contain previously published
data and are not erased by this change.
