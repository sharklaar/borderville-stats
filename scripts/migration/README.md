# Prepare an Airtable CSV snapshot

Run from the repository root with Python 3; no additional packages or network are needed:

```sh
python3 scripts/migration/prepare_snapshot.py \
  --players "$HOME/Downloads/Players-Grid view (1).csv" \
  --matches "$HOME/Downloads/Matches-Grid view (2).csv" \
  --goals "$HOME/Downloads/Goals-Grid view (1).csv" \
  --payments "$HOME/Downloads/Subs Payments-Grid view.csv" \
  --output migration-data/snapshot-01
```

Choose a new output directory for each run: the script refuses to overwrite one.
`migration-data/` is ignored by Git. The output includes copies of the original
CSVs, their SHA-256 hashes and record counts, `dataset.json` with source fields
and resolved links, and `report.json` with issues and CSV row numbers (header is
row 1). The folder and files are created with restrictive permissions; they
contain personal and financial data. Keep them private and do not commit them.

The script exits 1 when it finds missing or ambiguous links and 2 for input or
file errors. Warnings still need human review. Do not treat a zero exit code as
approval to import: it is a staging snapshot, not a Cloudflare database or a
complete Airtable backup. Originals and all source strings are preserved. IDs
are deterministic UUIDs made from primary names/IDs, not Airtable record IDs;
renaming a primary value changes its generated ID. Dates from match and payment
CSV columns are interpreted as day/month/year; goal lookup dates stay as text.
Payment Player names are resolved to player IDs; the original names remain in the source fields.

These CSVs omit Airtable record IDs and do not preserve schema, formula logic,
automations, views, or actual attachment files. Confirm the exports include all
rows/fields and obtain those items separately. Review role/team warnings with
the source before using the data. Preserve match status and stats eligibility
as separate concepts; no fixture classification is assigned by this script.

## Build a local staging database

```sh
python3 scripts/migration/build_local_db.py migration-data/snapshot-02 \
  --output migration-data/staging-02.sqlite3
```

The SQLite database contains source fields and resolved relationships, except
player dates of birth, ages and Airtable photo metadata, which are omitted. The original snapshot still
contains them. It is
for inspection only: it is not configured for D1 and is not used by the site.
The command checks foreign keys and record counts and refuses to overwrite an
existing file. The database contains personal and financial information and must
remain private. This script does not generate site statistics or migrate photos.

## Generate a local comparison

```sh
python3 scripts/migration/aggregate_local.py migration-data/staging-03.sqlite3 \
  --output migration-data/aggregated-local-03.json
```

Choose a new output path for each run. This uses the same calculations as the
website aggregator, without changing `data/aggregated.json` or querying Airtable.
This is a comparison artifact: IDs are generated IDs rather than Airtable IDs,
and Airtable profile photo metadata is omitted; website photos come from repository files.
Do not replace the website's data with it until ID and photo compatibility have
been addressed and the calculated output has been independently checked.

## Preview the generated site

Create an isolated copy using a generated local data file:

```sh
python3 scripts/migration/create_preview.py --data migration-data/aggregated-local-04.json \
  --output migration-data/preview-04
python3 -m http.server 8765 --bind 127.0.0.1 --directory migration-data/preview-04
```

Open http://127.0.0.1:8765/ in a browser and stop the server with Ctrl+C.
The copy is static: it uses generated data from the local database, but does not
read the database live. Changes require regenerating the data and preview in
new output paths. It does not implement the admin Worker or predictions.
