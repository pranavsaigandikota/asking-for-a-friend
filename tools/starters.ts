/**
 * Builds starters/starters.json from real questions on Stack Exchange, using starters/picks.json.
 * The picks say which sentences to keep. The words themselves are never changed.
 * Run: npm run starters
 */
import { readFileSync, writeFileSync } from "node:fs";
import { shortenNames } from "../shared/disguise";
import { FLOWS, PLAIN, type Look } from "../shared/style";
import type { Topic } from "../shared/topics";

type Pick = { /** Our title. The real one is part of the text. */ t: string; site: string; id: number; topic: Topic; title?: false; q: number[]; a: (number[] | null)[]; s?: string; /** What kind of problem it is, so the app can find posts that need the same advice without asking AI. */ k?: { choice: string; want: string; side: string } };
type Row = { question_id: number; answer_id?: number; title?: string; body: string; score: number; content_license?: string; owner?: { display_name?: string; link?: string } };

const LOOKS: Record<Topic, [Look["color"], Look["color"]]> = {
  love: ["rose", "cherry"], friends: ["honey", "coral"], family: ["ember", "lilac"], work: ["tide", "sky"],
  school: ["plum", "coal"], home: ["moss", "mint"], money: ["fog", "mint"], stress: ["ink", "sky"], misc: ["coal", "fog"],
};
const SITES: Record<string, [string, string]> = {
  interpersonal: ["Interpersonal Skills Stack Exchange", "interpersonal.stackexchange.com"],
  workplace: ["The Workplace Stack Exchange", "workplace.stackexchange.com"],
  academia: ["Academia Stack Exchange", "academia.stackexchange.com"],
  money: ["Personal Finance Stack Exchange", "money.stackexchange.com"],
  parenting: ["Parenting Stack Exchange", "parenting.stackexchange.com"],
};

const unescape = (s: string) =>
  s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&hellip;/g, "...").replace(/&[a-z]+;/g, " ");
const count = (s: string) => s.split(/\s+/).length;
/** The numbers in picks.json count these, so changing this function would break them. */
const sentences = (html: string) =>
  html
    .replace(/<(pre|blockquote|h\d)[\s\S]*?<\/\1>/g, "\n")
    .replace(/<\/(p|li|div)>|<br\s*\/?>|<hr\s*\/?>/g, "\n")
    .split("\n")
    .map((b) => unescape(b.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim().replace(/^Answer: /, ""))
    .filter((b) => !/^(edit|update|note|tl;?dr|ps|p\.s)\b/i.test(b))
    .flatMap((b) => b.split(/(?<=[.!?]["')\u201d]?)\s+(?=["'(\u201c]?[A-Z])/))
    .filter((x) => /[.!?]["')\u201d]?$/.test(x) && count(x) >= 3 && count(x) <= 40 && !/https?:/.test(x));

/** Asks for a few questions at a time and reads every page, so a long list costs few requests. */
async function get(path: (ids: string) => string, ids: number[], site: string): Promise<Row[]> {
  const rows: Row[] = [];
  for (let i = 0; i < ids.length; i += 15) {
    for (let page = 1; page <= 20; page++) {
      const r = await fetch(`https://api.stackexchange.com/2.3/${path(ids.slice(i, i + 15).join(";"))}?order=desc&sort=votes&site=${site}&filter=withbody&pagesize=100&page=${page}`);
      if (!r.ok) throw new Error(`Stack Exchange said ${r.status}`);
      const body = (await r.json()) as { items: Row[]; backoff?: number; has_more?: boolean };
      rows.push(...body.items);
      if (body.backoff) await new Promise((done) => setTimeout(done, body.backoff! * 1000));
      if (!body.has_more) break;
    }
  }
  return rows;
}
const credit = (row: Row, site: string) => ({
  site: SITES[site]![0],
  url: `https://${SITES[site]![1]}/${row.answer_id ? `a/${row.answer_id}` : `q/${row.question_id}`}`,
  author: unescape(row.owner?.display_name ?? "a former member"),
  ...(row.owner?.link ? { authorUrl: row.owner.link } : {}),
  license: row.content_license ?? "",
  votes: row.score,
});
function join(from: string[], numbers: number[], where: string): string {
  return numbers
    .map((n) => {
      if (from[n] === undefined) throw new Error(`${where} has no sentence ${n}`);
      return from[n];
    })
    .join(" ");
}

/** First names in the posts. They are cut down to one letter like everyone else's, and About says so. */
const NAMES = ["Dave", "Anne", "Brian", "Bob"];
const short = (text: string) => shortenNames(text, NAMES);
const picks = JSON.parse(readFileSync("starters/picks.json", "utf8")) as Pick[];
type Credit = ReturnType<typeof credit>;
const starters: { title: string; text: string; topic: Topic; look: Look; source: Credit; summary?: string; kind?: Pick["k"]; answers: { text: string; source: Credit }[] }[] = [];
for (const site of Object.keys(SITES)) {
  const mine = picks.filter((p) => p.site === site);
  if (!mine.length) continue;
  const ids = mine.map((p) => p.id);
  const questions = await get((list) => `questions/${list}`, ids, site);
  const answers = await get((list) => `questions/${list}/answers`, ids, site);
  for (const p of mine) {
    const q = questions.find((x) => x.question_id === p.id);
    if (!q?.content_license) throw new Error(`${p.id} is gone or has no license`);
    const top = answers.filter((a) => a.question_id === p.id && a.content_license && a.score >= 2).slice(0, 3);
    const text = [join(sentences(q.body), p.q, `question ${p.id}`), p.title === false ? "" : unescape(q.title!)].filter(Boolean).join(" ");
    const kept = p.a.flatMap((numbers, i) => (numbers && top[i] ? [{ text: join(sentences(top[i].body), numbers, `answer ${i} to ${p.id}`), source: credit(top[i], site) }] : []));
    starters.push({
      title: short(p.t),
      text: short(text),
      topic: p.topic,
      look: { ...PLAIN },
      source: credit(q, site),
      ...(p.k ? { kind: p.k } : {}),
      ...(p.s && kept.length >= 3 ? { summary: short(p.s) } : {}),
      answers: kept.map((a) => ({ ...a, text: short(a.text) })),
    });
  }
}
// Mixed so the first screen shows every topic.
const byTopic = [...new Set(starters.map((s) => s.topic))].map((topic) => starters.filter((s) => s.topic === topic));
const mixed = Array.from({ length: Math.max(...byTopic.map((list) => list.length)) }, (_, i) => byTopic.flatMap((list) => list[i] ?? [])).flat().reverse();
// Neighbours get different designs, so the first screen shows what a card can look like.
mixed.forEach((s, i) => {
  const n = mixed.length - 1 - i;
  s.look = { ...PLAIN, color: LOOKS[s.topic][Math.floor(n / 8) % 2]!, flow: FLOWS[(n * 3) % FLOWS.length]! };
});
writeFileSync("starters/starters.json", `${JSON.stringify(mixed, null, 1)}\n`);
console.log(`${mixed.length} questions, ${mixed.reduce((n, s) => n + s.answers.length, 0)} answers`);
