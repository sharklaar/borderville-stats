# Borderville admin Worker

`index.mjs` is the existing Cloudflare Worker source supplied from the dashboard.
The `.mjs` extension keeps its ES module export compatible with this repository's
CommonJS scripts. The imported code has not been changed or deployed.

## Current routes

| Method | Path | Behaviour |
| --- | --- | --- |
| GET | `/` | Admin menu |
| GET | `/match-entry` | Match-entry form and JSON payload preview |
| GET | `/api/players` | Read Airtable players, omit excluded players and sort by name |
| GET | `/subs`, `/players` | Coming-soon pages |

There is no match-saving endpoint yet. Reviewing a match only displays the data;
it does not create match or goal records in Airtable.

## Cloudflare settings

The Worker reads `AIRTABLE_TOKEN` and `AIRTABLE_BASE_ID` from `env`. Keep their
values in Cloudflare's existing secret settings; do not add them to source code.
The Players table ID matches the one used in `scripts/aggregate.js`.

This folder stores the source alongside the website. It is not connected to
automatic deployment. Before configuring deployment, use the existing Worker's
name, compatibility settings and bindings from Cloudflare so changes target the
correct Worker. Once deployment is configured, keep this source and its
configuration as the maintained versions rather than editing both copies.

## Fixture predictions

The public website uses same-origin `GET /api/fixture`, `POST /api/predictions`, and `POST /api/prediction-results`.
These routes must be routed to this Worker on `bordervillefc.co.uk` (without
routing the rest of the static website to it). Configure the Worker and its
existing secrets before deploying this source; the repository is not currently
connected to deployment. The Worker must be able to read the Matches, Players,
and Goals tables in Airtable.

Create a D1 database and apply `migrations/0001_predictions.sql`, then bind it to
the Worker as `PREDICTIONS_DB`. For example, with Wrangler configured for the
correct existing Worker, run `wrangler d1 create borderville-predictions`, add
the returned database ID as a D1 binding, and apply the migration with
`wrangler d1 execute borderville-predictions --remote --file=worker/migrations/0001_predictions.sql`.
Use a separate database for testing. See Cloudflare's D1 documentation for the
current configuration and deployment commands.

A fixture has a date, players on both teams, no Winning Team, blank Pink Goals
and Blue Goals, and no linked goal records. Enter the date in Date Played. Set
Winning Team to PINK, BLUE, or DRAW when the result is confirmed; this closes
voting and makes totals public. Before then, voters see current totals after voting, including on return visits. The next dated fixture is displayed; in the absence
of one, a confirmed match remains visible for seven days. The database stores a
random browser identifier and choice per match. Local storage plus a unique
constraint prevents ordinary repeat submissions, but clearing browser storage or
using another browser permits another vote. No identity or strong anti-abuse
protection is intended. Back up the D1 database separately from Airtable.

Check the actual Airtable field behaviour before relying on the blank-score
rule: formula or rollup fields that automatically return zero for an unplayed
match cannot be distinguished from a completed 0–0 using blank scores. In that
case use a dedicated fixture/status field instead of this rule.

## Main-site admin routes (not deployed)

The public site always shows an Admin sign-in link to `/admin`. Cloudflare
Access prompts unauthenticated visitors to sign in when they follow it. After
`GET /api/admin/session` confirms a verified session, the link reads Admin.
The session check must not initiate a login redirect in the background. All
new `/admin` and `/api/admin/` routes validate the Access assertion; the rest
of the website remains public.

Before deploying, create or configure one Cloudflare Access self-hosted
application covering BOTH `bordervillefc.co.uk/admin*` and
`bordervillefc.co.uk/api/admin/*`, with the intended restrictive allow policy.
Route both paths to the Worker and leave all other site paths on their existing
origin. Set Worker variables `ACCESS_TEAM_DOMAIN` to the team's hostname such
as `example.cloudflareaccess.com` (no scheme) and `ACCESS_AUDIENCE` to this
Access application's audience tag. Do not assume a dashboard login provides an
Access session. Check that the application issues its browser cookie for the
main hostname. Access handles sign-in and policy, while the Worker verifies the
assertion signature, issuer, audience and expiration; missing configuration or
an invalid assertion denies access. The existing Worker paths and deployment
must be reviewed before changing routes or retiring them.

Test signed-out, authorised and unauthorised sessions, menu on desktop and
mobile, direct `/admin` access, the player picker, and direct `workers.dev`
access before making this live. The protected player picker reads `BORDERVILLE_DB` when configured. The
match form remains a preview and does not write to D1. The admin APIs must retain these checks when write routes are added.

## Two-stage match workflow (test only)

The test Worker uses a separate `borderville-workflow-test` D1 database. With
`ENABLE_MATCH_WRITES=test-only`, Access-protected admins can create a fixture
(date, teams and captains) and later confirm its result. The public test page
reads `/api/fixtures/upcoming` to display teams and captains. Results use goal
records to determine the score; a result with no goals is a confirmed 0–0.
Goalkeepers, defenders and OTFs are recorded at result entry. A win requires
one player of the match from the winning team; a draw requires one from each
team. Existing results are unchanged until edited. When a team concedes no goals, its selected goalkeeper and
defenders are recorded as the clean-sheet players. Losing-team players cannot
be selected as player of the match, matching the current aggregation rule.

Writes are Access-protected, require a same-origin JSON request, validate
players and selections on the server, and use a D1 atomic batch. An explicit
workflow table keeps fixtures distinct from historical records and completed
0–0 draws. Fixture request IDs prevent a repeated identical submission; a
unique result record prevents completing the same fixture twice. Cancellations and final import reconciliation are not implemented. The public team sheet is not the predictions feature.
Do not enable match writes on a production Worker until the data model,
editing/repair workflow, backups, end-to-end validation and cutover are ready.


## Player and payment management (local implementation)

The Access-protected `/admin/players` and `/admin/subs` screens use the D1
player and payment tables. Writes require `ENABLE_MATCH_WRITES=test-only` and
a same-origin JSON request. Player removal marks the player excluded rather than
deleting linked records. Payments can be corrected or marked void; local D1
aggregation ignores voided payments. Concurrent edits with an outdated record
version are rejected. Before using payments, apply `003_payment_audit.sql` to
the isolated test database. New payments and subsequent changes have an atomic
audit entry containing the Access identity, timestamp, and before/after values.
Existing imported payments have no earlier audit history. Backups and production authorization remain necessary before production use.
These changes have not been deployed.


## Game corrections (local implementation)

Apply `004_game_editing.sql` to the isolated workflow database before testing
the updated workflow. It adds a version check shared by result confirmation and
corrections, so concurrent changes fail rather than overwrite each other.
`/admin/edit-games` lists only games created through the new workflow: imported
historical games are deliberately excluded. An edit validates both teams and,
for completed games, the result and all roles before saving them in one D1
batch. Existing goal IDs are retained where possible, deleted goal data is kept
in the stored previous snapshot, and failed saves roll back. This is test-only
and has not been deployed or applied to any remote database.

## Test-site statistics from D1

The isolated `borderville-admin-access-test` Worker routes the public site's
`/data/aggregated.json` requests to `worker/d1-aggregation.mjs`. It reads all
source tables in one D1 batch, converts the records to the existing aggregator's
input format, and runs the shared `scripts/aggregate-core.cjs` calculations.
Responses use `Cache-Control: no-store`, so a reload reflects saved test changes.
If D1 or aggregation fails, the endpoint returns an error rather than silently
serving an out-of-date snapshot. The test still uses the existing 2026-specific
scoring rules. No production route or deployment has been changed; the
production pipeline, capacity, failure handling and cutover remain to be reviewed.

## Recoverable game deletion (test only)

Apply `005_deleted_games.sql` to the isolated workflow database before using
this version. The edit-game page can hide a workflow game after confirmation.
Its match, roles, goals, result and change history remain in D1 for recovery;
normal game lists, upcoming fixtures and both aggregation paths exclude it.
A stale edit or result confirmation is rejected. Imported matches cannot be
deleted through this route. There is currently no self-service restore screen;
recovery requires a controlled database operation.
