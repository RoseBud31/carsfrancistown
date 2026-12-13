// Saves a full copy of the live D1 database (every table, as SQL) to
// backups/carsfrancistown-YYYY-MM-DD-HHMM.sql. Photos live in R2 and are not
// part of this file; see README "Backups".
//
//   npm run backup            the live database (needs `npx wrangler login`)
//   npm run backup -- --local the local development database
//
// Restore into an empty database with:
//   npx wrangler d1 execute carsfrancistown --remote --file backups/<file>.sql
import { spawnSync } from "node:child_process";
import { mkdirSync, statSync } from "node:fs";
import { join } from "node:path";

const local = process.argv.includes("--local");
const stamp = new Date().toISOString().slice(0, 16).replace("T", "-").replace(":", "");
const dir = join(import.meta.dirname, "..", "backups");
mkdirSync(dir, { recursive: true });
const file = join(dir, `carsfrancistown-${local ? "local-" : ""}${stamp}.sql`);

console.log(`Exporting the ${local ? "local" : "live"} database to ${file} ...`);
const r = spawnSync("npx", ["wrangler", "d1", "export", "DB", local ? "--local" : "--remote", "--output", file], {
  stdio: "inherit",
  shell: process.platform === "win32",
});
if (r.status !== 0) {
  console.error("\nThe backup failed. If it says you are not logged in, run: npx wrangler login");
  process.exit(r.status ?? 1);
}
console.log(`\nDone: ${file} (${Math.round(statSync(file).size / 1024)} KB). Keep a copy somewhere safe, e.g. Google Drive.`);
