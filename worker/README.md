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
