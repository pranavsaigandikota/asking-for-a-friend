/** Searches the running app with every line in starters/practice.json and counts how often the right question comes back. Run: npm run try-matching */
import { ConvexHttpClient } from "convex/browser";
import { readFileSync } from "node:fs";

const file = process.argv[2] ?? "starters/practice.json";
const url = process.env.VITE_CONVEX_URL ?? /VITE_CONVEX_URL=(\S+)/.exec(readFileSync(".env.local", "utf8"))[1];
const lines = JSON.parse(readFileSync(file, "utf8"));
const app = new ConvexHttpClient(url);
const secret = Array.from(crypto.getRandomValues(new Uint8Array(22)), (n) => "abcdefghijklmnopqrstuvwxyz234567"[n % 32]).join("");
let first = 0, top3 = 0;
for (const { ask, want } of lines) {
  const found = await app.action("search:meaning", { text: ask, secret, mature: true });
  if (!found) throw new Error("No answer. The daily search limit is used up, or there's no embedding model.");
  const ids = found.posts.map((p) => Number(p.source?.url.split("/").pop()));
  const at = ids.findIndex((id) => want.includes(id));
  if (at === 0) first++;
  if (at >= 0 && at < 3) top3++;
  if (at !== 0) console.log(at < 0 ? "missed   " : `number ${at + 1} `, ask, want.length ? "" : `said close: ${found.close}`);
}
console.log(`${lines.length} searches: right one first ${first}, in the top three ${top3}`);
