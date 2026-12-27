/**
 * Takes problems through the running app the way a person would: ask, answer the first of the three, and one more only when
 * the app asks for it, then get the ending. Test answers are taken back at once and nothing is posted.
 * A problem is a text, or { problem, advice } to answer the disguise with something that fits.
 * Run: npm run try-twist -- problems.json results.json
 */
import { ConvexHttpClient } from "convex/browser";
import { readFileSync, writeFileSync } from "node:fs";

const [from, to] = process.argv.slice(2);
const url = process.env.VITE_CONVEX_URL ?? /VITE_CONVEX_URL=(\S+)/.exec(readFileSync(".env.local", "utf8"))[1];
const app = new ConvexHttpClient(url);
const random = () => Array.from(crypto.getRandomValues(new Uint8Array(22)), (n) => "abcdefghijklmnopqrstuvwxyz234567"[n % 32]).join("");
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const isReal = new Set(JSON.parse(readFileSync("starters/starters.json", "utf8")).map((s) => s.text));
const ADVICE = "I would say it out loud once, calmly, and then see what happens.";

async function takeBack(post, secret) {
  const thread = await app.query("posts:thread", { id: post, secret, mature: true });
  for (const a of [...thread.waiting, ...thread.list.filter((x) => x.mine)]) await app.mutation("answers:remove", { id: a.id, secret });
}

/** "reveal" is their own problem in disguise, whether they picked it or it was next to the one they picked. */
const endOf = (reveal) => (!reveal ? "no reveal" : reveal.mine.length ? "reveal" : reveal.backup || reveal.letter ? "backup" : reveal.plain ? "closest" : "same advice");

async function walk(one) {
  const { problem: text, advice = ADVICE } = typeof one === "string" ? { problem: one } : one;
  const [slug, secret] = [random(), random()];
  const at = Date.now();
  const since = () => Math.round((Date.now() - at) / 100) / 10;
  const started = await app.mutation("drafts:start", { slug, secret, text, mature: true });
  if (!started.ok) return { problem: text, went: started.why };
  let draft;
  do {
    await wait(300);
    draft = await app.query("drafts:get", { slug, secret });
  } while (draft.step === "working");
  // This is the only wait a person sits through. Their own is written while they answer.
  const seconds = since();
  if (draft.step !== "ready") return { problem: text, seconds, went: draft.stop };
  const say = async (index) => {
    const refused = await app.mutation("drafts:answer", { slug, secret, index, text: advice });
    if (refused) throw new Error(refused);
    return app.query("drafts:get", { slug, secret });
  };
  const first = draft.choose[0];
  const others = draft.choose.map((i) => draft.three[i]);
  let after = await say(first);
  if (after.helped) await takeBack(after.helped, secret);
  // A person takes longer to answer than this script does, so here it waits for theirs.
  while (after.own === "working" && since() < 70) {
    await wait(300);
    after = await app.query("drafts:get", { slug, secret });
  }
  const hidden = since();
  const oneMore = after.next !== null;
  if (oneMore) after = await say(after.next);
  // Their advice for their own problem and the list of what AI changed come a moment after the reveal, in any order. There's
  // not always something to reword, so that one isn't waited for as long.
  for (let i = 0; i < 25 && after.reveal && !after.reveal.plain && ((!after.reveal.backup && !after.reveal.real && !after.reveal.swaps.length) || (after.reveal.yours === null && i < 15)); i++) {
    await wait(400);
    after = await app.query("drafts:get", { slug, secret });
  }
  await app.mutation("drafts:forget", { slug, secret });
  const { reveal } = after;
  return { problem: text, seconds, hidden, went: endOf(reveal), oneMore, shown: reveal ? after.three[reveal.mine[0] ?? reveal.index] : null, swaps: reveal?.swaps ?? [], advice, yours: reveal?.yours ?? null, others };
}

const problems = JSON.parse(readFileSync(from, "utf8"));
const results = [];
// A few at a time, like a busy minute.
for (let i = 0; i < problems.length; i += 4) results.push(...(await Promise.all(problems.slice(i, i + 4).map((p) => walk(p).catch((e) => ({ problem: p.problem ?? p, went: `error: ${e.message}` }))))));
writeFileSync(to, JSON.stringify(results, null, 2));
for (const r of results) console.log(`\n${r.went}, waited ${r.seconds}s for the three, theirs was ready after ${r.hidden}s\n  THEIRS   ${r.problem}\n  DISGUISE ${r.shown}${(r.others ?? []).map((d) => `\n  one of the three ${d.slice(0, 110)}`).join("")}`);
console.log(`\n${results.filter((r) => r.went === "reveal").length} of ${results.length} got the reveal, ${results.filter((r) => r.went === "backup").length} a letter written ahead of time, ${results.filter((r) => r.went === "closest" || r.went === "same advice").length} only real ones`);
