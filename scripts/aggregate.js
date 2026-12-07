const fs = require("fs");
const path = require("path");
const { fetchAllRecords, getConfig } = require("./fetchAirtable");
const { aggregateRecords } = require("./aggregate-core.cjs");
require("dotenv").config();

const TABLES = {
  PLAYERS: "tbl58HHS5mKXWlAby",
  GOALS: "tblOF43XjjpmpkY2Q",
  MATCHES: "tbl4EwCT6YXa1TyWs",
  SUBS: "tblq8kusq5ZPQeJOE", // ✅ NEW (Subs transactions)
};

async function main() {
  console.log("Starting aggregate.js…", process.cwd());
  const localIndex = process.argv.indexOf("--local-records");
  const outputIndex = process.argv.indexOf("--output");
  if (localIndex !== -1 && (!process.argv[localIndex + 1] || outputIndex === -1 || !process.argv[outputIndex + 1])) {
    throw new Error("Local aggregation requires --local-records <file> and --output <file>.");
  }
  const local = localIndex === -1 ? null : JSON.parse(fs.readFileSync(process.argv[localIndex + 1], "utf8"));
  const { token, baseId } = local ? {} : getConfig();

  const [playersRaw, matchesRaw, goalsRaw, subsRaw] = local ? [local.players, local.matches, local.goals, local.payments] : await Promise.all([
    fetchAllRecords({ baseId, tableId: TABLES.PLAYERS, token }),
    fetchAllRecords({ baseId, tableId: TABLES.MATCHES, token }),
    fetchAllRecords({ baseId, tableId: TABLES.GOALS, token }),
    fetchAllRecords({ baseId, tableId: TABLES.SUBS, token }), // ✅ NEW
  ]);

  const seasonIndex = process.argv.indexOf("--season");
  const season = seasonIndex === -1 ? 2027 : Number(process.argv[seasonIndex + 1]);
  if (!Number.isInteger(season) || season < 2026 || season > 2100) throw new Error("Invalid season");
  const result = aggregateRecords({ players: playersRaw, matches: matchesRaw, goals: goalsRaw, payments: subsRaw }, season);
  const outPath = outputIndex !== -1 ? path.resolve(process.argv[outputIndex + 1]) : path.join(process.cwd(), "data", "aggregated.json");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(result, null, 2), "utf8");
  console.log(`Aggregated stats written to ${outPath}`);
}
main().catch((err) => { console.error("Error in aggregate.js:", err); process.exit(1); });
