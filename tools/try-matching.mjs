/**
 * Searches the running app with every line in starters/practice.json and counts how often the right question comes back.
 * The same searches go through Convex's plain word search too, to see if searching by meaning is worth it.
 * Run: npm run try-matching starters/fresh.json
 */
import { ConvexHttpClient } from "convex/browser";
import { readFileSync } from "node:fs";

const file = process.argv[2] ?? "starters/practice.json";
const url = process.env.VITE_CONVEX_URL ?? /VITE_CONVEX_URL=(\S+)/.exec(readFileSync(".env.local", "utf8"))[1];
const lines = JSON.parse(readFileSync(file, "utf8"));
const app = new ConvexHttpClient(url);
const secret = () => Array.from(crypto.getRandomValues(new Uint8Array(22)), (n) => "abcdefghijklmnopqrstuvwxyz234567"[n % 32]).join("");
const score = { meaning: { first: 0, top3: 0 }, words: { first: 0, top3: 0 } };
const place = (posts, want) => posts.map((p) => Number(p.source?.url.split("/").pop())).findIndex((id) => want.includes(id));
const say = (at) => (at < 0 ? "missed" : `number ${at + 1}`);
const answers = [];
// Four at a time, like four people typing at once.
for (let i = 0; i < lines.length; i += 4) {
  const me = secret();
  answers.push(
    ...(await Promise.all(
      lines.slice(i, i + 4).map(async ({ ask, want }) => {
        const [found, words] = await Promise.all([app.action("search:meaning", { text: ask, secret: me, mature: true }), app.query("search:instant", { text: ask, mature: true })]);
        if (!found) throw new Error("No answer. The daily search limit is used up, or there's no embedding model.");
        return { ask, want, at: { meaning: place(found.posts, want), words: place(words, want) }, close: found.close };
      }),
    )),
  );
}
// Some lines have no right answer on purpose. They only check that the app doesn't claim a match.
const real = answers.filter((a) => a.want.length);
for (const { ask, at } of real) {
  for (const kind of ["meaning", "words"]) {
    if (at[kind] === 0) score[kind].first++;
    if (at[kind] >= 0 && at[kind] < 3) score[kind].top3++;
  }
  console.log(`| ${ask} | ${say(at.meaning)} | ${say(at.words)} |`);
}
for (const a of answers.filter((a) => !a.want.length)) console.log(`nothing fits: ${a.ask}, said close: ${a.close}`);
console.log(`${real.length} searches. By meaning: first ${score.meaning.first}, top three ${score.meaning.top3}. By words only: first ${score.words.first}, top three ${score.words.top3}.`);
