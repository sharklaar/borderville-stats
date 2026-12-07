# 2027 season release preparation

The public site remains on the existing production version until a production deployment is performed. Do not use the rehearsal database for production.

## Checks on 7 December 2026

- A production D1 export was restored into SQLite and passed integrity and foreign-key checks. Its 11 tables matched the exported snapshot row for row. The private, Git-ignored backup is `migration-data/production-pre-2027-20261207.sql`.
- The production public aggregate, previous committed calculation and new 2026 calculation matched for all 58 player records, including all-time caps and subs. They also matched on 42 completed matches, 220 goals and partnerships. The new 2027 view preserved every player's all-time caps, player-of-the-match count and subs balance.
- Production Worker version `6aaf641a-2052-487d-a27e-938f3232ae35` was serving 100% of traffic when checked. Its encrypted `ADMIN_ROLES` secret includes the separate role update made before this check; retain it on deployment and rollback.
- The release was built in `/private/tmp/borderville-release-assets-20261207` and deployed to the separate `borderville-production-rehearsal` Worker, version `1c97df95-ca7b-4bbf-9162-5ad0139c2db0`, using `borderville-cutover-rehearsal-20261203` D1. Access sign-in, the December 2026 fixture assigned to 2027, upcoming modal, result entry, season aggregates, caps and subs were checked there. The test result was soft-deleted and both seasons' player records returned to their previous values.
- `worker/wrangler.production.jsonc` deliberately has no `route` or `routes` and sets `workers_dev` to false, leaving the existing dashboard-managed route in place. Its configured D1, Access audience and write-mode bindings match the observed production version.

## At production release

1. Check for any new production game or payment writes since the comparison. Export a fresh backup immediately before release and validate it. Reconcile any changes and repeat the comparisons as necessary. The 7 December backup is not a substitute for a fresh release-time backup.
2. Build a fresh asset bundle with `scripts/migration/prepare_production_assets.py`, ensure the production Wrangler configuration uses that exact bundle, and run a dry run. Preserve the existing `ADMIN_ROLES` secret and dashboard-managed route.
3. Deploy the production Worker and assets together. Verify the 2027 and 2026 public views, current subs and caps, upcoming fixtures, Access protection and an authenticated admin form. Avoid creating a dummy game in production.
4. If rollback is needed, first understand whether any game or payment writes occurred after release. Switching the Worker to version `6aaf641a-2052-487d-a27e-938f3232ae35` reverts the code but does not revert D1 data. Export and reconcile later writes before any data restore; do not overwrite the live database with an old export. The old 2026-only calculation cannot correctly account for completed 2027 games, including December games assigned to 2027, so assess the effect before resuming writes.
