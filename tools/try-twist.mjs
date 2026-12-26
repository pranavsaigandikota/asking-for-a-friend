/**
 * Takes problems through the running app the way a person would: ask, answer a real question when there is one, answer
 * the disguise that comes after it, get the reveal. Test answers are taken back at once and nothing is posted.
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

async function walk(one) {
  const { problem: text, advice = ADVICE } = typeof one === "string" ? { problem: one } : one;
  const [slug, secret] = [random(), random()];
  const at = Date.now();
  const started = await app.mutation("drafts:start", { slug, secret, text, mature: true });
  if (!started.ok) return { problem: text, went: started.why };
  let draft;
  do {
    await wait(300);
    draft = await app.query("drafts:get", { slug, secret });
  } while (draft.step === "working");
  const seconds = Math.round((Date.now() - at) / 100) / 10;
  if (draft.step !== "ready") return { problem: text, seconds, went: draft.stop };
  const real = draft.three.findIndex((t) => isReal.has(t));
  const say = async (index) => {
    const refused = await app.mutation("drafts:answer", { slug, secret, index, text: advice });
    if (refused) throw new Error(refused);
    return app.query("drafts:get", { slug, secret });
  };
  let after = await say(Math.max(real, 0));
  const oneMore = after.next !== null;
  if (after.helped) await takeBack(after.helped, secret);
  if (oneMore) after = await say(after.next);
  // Their advice for their own problem and the list of what AI changed come a moment after the reveal, in any order. There's
  // not always something to reword, so that one isn't waited for as long.
  for (let i = 0; i < 25 && after.reveal && (!after.reveal.swaps.length || (after.reveal.yours === null && i < 15)); i++) {
    await wait(400);
    after = await app.query("drafts:get", { slug, secret });
  }
  await app.mutation("drafts:forget", { slug, secret });
  const mine = after.reveal?.mine ?? [];
  return { problem: text, seconds, went: after.reveal ? "reveal" : "no reveal", pickedReal: real >= 0, oneMore, disguises: mine.map((i) => draft.three[i]), shown: after.reveal ? draft.three[after.reveal.index] : null, swaps: after.reveal?.swaps ?? [], advice, yours: after.reveal?.yours ?? null, others: draft.three.filter((_, i) => !mine.includes(i)) };
}

const problems = JSON.parse(readFileSync(from, "utf8"));
const results = [];
// A few at a time, like a busy minute.
for (let i = 0; i < problems.length; i += 4) results.push(...(await Promise.all(problems.slice(i, i + 4).map((p) => walk(p).catch((e) => ({ problem: p.problem ?? p, went: `error: ${e.message}` }))))));
writeFileSync(to, JSON.stringify(results, null, 2));
for (const r of results) console.log(`\n${r.went} after ${r.seconds}s, ${r.oneMore ? "real one first, then one more" : "disguise at once"}\n  THEIRS   ${r.problem}\n  DISGUISE ${r.shown}${(r.disguises ?? []).filter((d) => d !== r.shown).map((d) => `\n  also     ${d}`).join("")}${(r.others ?? []).map((d) => `\n  real     ${d.slice(0, 110)}`).join("")}`);
console.log(`\n${results.filter((r) => r.went === "reveal").length} of ${results.length} got the reveal`);
