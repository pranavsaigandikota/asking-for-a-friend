/** Puts starters/starters.json into the database, a few at a time. Safe to run twice. Run: npm run load-starters */
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";

const all = JSON.parse(readFileSync("starters/starters.json", "utf8"));
let added = 0;
for (let i = 0; i < all.length; i += 6) {
  const run = spawnSync(process.execPath, ["node_modules/convex/bin/main.js", "run", ...process.argv.slice(2), "starters:add", JSON.stringify({ starters: all.slice(i, i + 6) })], { encoding: "utf8" });
  if (run.status !== 0) throw new Error(run.stderr || run.stdout);
  added += Number(run.stdout.trim());
}
console.log(`Added ${added} of ${all.length} questions`);
