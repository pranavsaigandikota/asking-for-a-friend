import rateLimiter from "@convex-dev/rate-limiter/test";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { find } from "../convex/search";
import schema from "../convex/schema";
import { BROWSERS_PER_CONNECTION, EDITS_PER_QUESTION, POPULAR_SCORE, QUESTIONS_PER_BROWSER, READS_PER_BROWSER, VENT_SECONDS, VENTS_PER_BROWSER, VOICE_PER_MINUTE, VOICE_SECONDS } from "../shared/limits";
import { BACKUPS } from "../shared/backups";
import { PLAIN } from "../shared/style";
import { ask as askAi } from "../shared/ai";
import { checkTask } from "../shared/tasks";

const modules = import.meta.glob("../convex/**/*.ts");
const secretOf = (name: string) => name.padEnd(22, "x");
const [ANA, BEN, CAM, DEE] = ["ana", "ben", "cam", "dee"].map(secretOf) as [string, string, string, string];
const SLUG = secretOf("slug");
/** One the app suggests itself, so it needs no check. */
const NAME = "quiet_otter_42";

const ASKED = "Maya at Northgate keeps borrowing my car and brings it back with no gas in it";
/** The same words with the names cut down. This is what goes up. */
const PUBLIC = "M. at N. keeps borrowing my car and brings it back with no gas in it";
const REWORDED = "My car gets borrowed all the time by M. at N., and it always comes back with an empty tank";
const VENT = "ok so um my sister she keeps like borrowing my jacket right and I asked her 3 times 3 times to give it back and she just laughs and I am so done honestly";
const VENTED = "My sister keeps borrowing my jacket. I asked for it back 3 times and she just laughs. I'm so done. What would you do?";
const TITLE = "Car keeps getting borrowed and returned empty";
const DISGUISE = "My cousin uses my kitchen for baking and leaves every cupboard bare. I keep restocking it myself. How can I raise this without hurting our bond?";
const SECOND = "Our drummer practices with my sticks and leaves them split. I buy new ones every month and nobody has said anything about it yet.";
const THIRD = "Someone on my hiking trips always eats from my pack and never carries food of their own. I like having them along, so I pack double.";
const MADE = [DISGUISE, SECOND, THIRD];
/** How the AI answers when it writes disguises, and when it lists what it changed. */
const wrote = (...posts: string[]) => ({ core: "x", posts });
const SWAPS = [{ theirs: "my car", became: "my kitchen" }, { theirs: "no gas in it", became: "every cupboard bare" }];
const YOURS = "Tell your friend once, clearly and kindly";
/** How the AI answers when it says their advice again for their own problem. */
const said = (yours: string, more: object = {}) => ({ parts: [{ said: "Say it once, clearly and kindly", now: yours }], yours, picks: "none_named", again: false, fits: true, ...more });

/** What the pretend AI says. Tests change one part at a time. */
let ai: { check: object; disguise: object; swaps: object; yours: object; reword: object; kept: object; name: object; answer: object; kinds: (texts: string[]) => object[]; /** How good advice for a post is for them, 1 to 5. */ score: (post: string) => number; /** It is hard for the same reason. */ keeps: (post: string) => boolean; /** It is the same kind of event. */ event: (post: string) => boolean; summary: object; vent: object; true: object; star: object; down: boolean; /** The free AI has nothing left for today. */ spent: boolean; similar: number; /** How long writing disguises takes, in ms. */ slow: number };
let asked: { name: string; data: string }[];
/** The board is about other things than what they ask, so its posts can go next to theirs. */
let away = false;
const elsewhere = () => void ((away = true), (ai.similar = 0.5));

/** Every text is as close to the question as `similar` says, and points somewhere of its own. */
function vector(text: string): number[] {
  const v = new Array<number>(768).fill(0);
  if (text === PUBLIC) v[0] = 1;
  else [v[0], v[2 + (text.length % 700)]] = [ai.similar, Math.sqrt(1 - ai.similar ** 2)];
  return v;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("AI_URL", "https://ai.test/v1");
  vi.stubEnv("AI_MODEL", "pretend");
  vi.stubEnv("AI_EMBEDDER", "nomic-embed-text");
  asked = [];
  away = false;
  ai = {
    check: { verdict: "ok", topic: "friends", names: ["Maya", "Northgate"], title: TITLE },
    disguise: wrote(...MADE),
    swaps: { pairs: SWAPS },
    yours: said(YOURS),
    // Every real post asks for the same decision, and so does every disguise.
    kinds: (texts) => texts.map((t) => ({ about: MADE.includes(t) ? [] : ["money"], choice: "confront", want: "stop", side: "them", real: true })),
    // No letter written ahead of time fits, unless a test says so.
    score: (post) => (BACKUPS.some((b) => b.text === post) ? 2 : 5),
    keeps: () => true,
    event: () => false,
    reword: { reworded: REWORDED },
    kept: { changed: [], same_people: true, same_events: true, same_question: true, nothing_added: true },
    name: { kind: "nickname" },
    answer: { verdict: "ok", answers: true },
    summary: { summary: "Say it plainly, and soon." },
    vent: { post: VENTED },
    true: { wrong: [], all_true: true },
    star: { celebrities: ["Taylor Swift"] },
    down: false,
    spent: false,
    similar: 0.8,
    slow: 0,
  };
  let sets = 0;
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (ai.down) return new Response("no", { status: 500 });
    if (ai.spent) return new Response("you have used up your daily free allocation of 10,000 neurons", { status: 429 });
    const body = JSON.parse(String(init.body));
    if (url.endsWith("/embeddings"))
      return Response.json({ data: (body.input as string[]).map((t) => ({ embedding: vector(t.replace("clustering: ", "")) })) });
    const name = body.response_format.json_schema.name as "check";
    asked.push({ name, data: body.messages[1].content });
    const says = (): object => {
      if (name === ("kinds" as string)) return { kinds: ai.kinds(JSON.parse(body.messages[1].content).texts) };
      if (name === ("advice" as string)) return { hard: "x", posts: (JSON.parse(body.messages[1].content).posts as string[]).map((p) => ({ advice: "x", moved: "x", keeps_hard: ai.keeps(p), same_event: ai.event(p), score: ai.score(p) })) };
      const { posts } = ai.disguise as { posts?: string[] };
      if (name !== ("disguise" as string) || !posts) return ai[name];
      // Two for each set, and all of them after two sets.
      const at = 2 * sets++;
      return { core: "x", posts: [...new Set([posts[at % posts.length]!, posts[(at + 1) % posts.length]!])] };
    };
    const said = says();
    if (ai.slow && name === ("disguise" as string)) await new Promise((done) => setTimeout(done, ai.slow));
    return Response.json({ choices: [{ message: { content: JSON.stringify(said) } }] });
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

function app() {
  const t = convexTest(schema, modules);
  rateLimiter.register(t);
  return t;
}
type App = ReturnType<typeof app>;
/** A second at a time while the AI could still be busy, then in big steps to the watch that runs two minutes later. */
const settle = (t: App) => {
  let left = ai.slow ? 60 : 20;
  return t.finishAllScheduledFunctions(() => vi.advanceTimersByTime(left-- > 0 ? 1000 : 60_000));
};
/** The same as Convex losing a check halfway: it was started, and nothing comes back. Returns how many there were. */
const dies = (t: App, name: string) =>
  t.run(async (ctx) => {
    const jobs = (await ctx.db.system.query("_scheduled_functions").collect()).filter((job) => job.state.kind === "pending" && job.name.startsWith(name));
    for (const job of jobs) await ctx.scheduler.cancel(job._id);
    return jobs.length;
  });
/** Long enough for whatever was watching it. */
async function later(t: App) {
  vi.advanceTimersByTime(121_000);
  await t.finishInProgressScheduledFunctions();
}
/** This many minutes go by, and whatever was due in them runs. */
async function wait(t: App, minutes: number) {
  for (let i = 0; i < minutes; i++) {
    vi.advanceTimersByTime(60_000);
    // Something that's running can be waiting a moment before it asks again.
    let over = false;
    const all = t.finishInProgressScheduledFunctions().finally(() => (over = true));
    while (!over) await vi.advanceTimersByTimeAsync(100);
    await all;
  }
}
/** What Sentry is told from here on. */
function listenIn(): string[] {
  vi.stubEnv("SENTRY_DSN", "https://abc123@sentry.test/42");
  const [pretend, told]: [typeof fetch, string[]] = [globalThis.fetch, []];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (!url.includes("sentry.test")) return pretend(url, init);
    told.push(JSON.parse(String(init.body).split("\n")[2]!).tags.code);
    return new Response("{}");
  });
  return told;
}

const starter = (n: number) => ({
  title: `Title ${n}`,
  text: away ? `Starter ${"x".repeat(n)} wants to know what to do about a promise nobody else remembers` : `Starter ${"x".repeat(n)} my friend borrows my things and never asks`,
  topic: "friends" as const,
  look: PLAIN,
  source: { site: "Site", url: `https://site.test/q/${n}`, author: "Someone", license: "CC BY-SA 4.0", votes: 9 },
  answers: [{ text: "Tell them no.", source: { site: "Site", url: `https://site.test/a/${n}`, author: "Else", license: "CC BY-SA 4.0", votes: 5 } }],
});
const seed = (t: App, count = 4) => t.action(internal.starters.add, { starters: Array.from({ length: count }, (_, i) => starter(i + 1)) });

async function ask(t: App, text = ASKED, secret = ANA, slug = SLUG) {
  const result = await t.mutation(api.drafts.start, { slug, secret, text, mature: true });
  await settle(t);
  return result;
}
const draft = (t: App, slug = SLUG, secret = ANA) => t.query(api.drafts.get, { slug, secret });
const publish = (t: App, more: object = {}) => t.mutation(api.drafts.publish, { slug: SLUG, secret: ANA, name: NAME, look: PLAIN, title: TITLE, text: PUBLIC, ...more });
async function posted(t: App) {
  await ask(t);
  expect(await publish(t)).toBe("posted");
  await settle(t);
  return (await t.query(api.posts.mine, { secret: ANA }))[0]!.id;
}
const answer = async (t: App, post: Id<"posts">, secret: string, text = "I would just tell them how it feels") => {
  const refused = await t.mutation(api.answers.add, { post, secret, text });
  await settle(t);
  return refused;
};
const thread = async (t: App, id: string, secret = BEN, mature = true) => {
  const found = await t.query(api.posts.thread, { id, secret, mature });
  if (!found || found === "mature") throw new Error(`thread is ${found}`);
  return found;
};
const everything = (t: App) => t.run(async (ctx) => JSON.stringify(await Promise.all((["posts", "answers", "drafts", "_scheduled_functions"] as const).map((n) => (n === "_scheduled_functions" ? ctx.db.system.query(n).collect() : ctx.db.query(n).collect())))));

describe("asking", () => {
  beforeEach(elsewhere);
  test("hands over their own and two real ones, one answer is enough, and it never says which is which", async () => {
    const t = app();
    await seed(t);
    expect(await ask(t)).toEqual({ ok: true });
    const before = (await draft(t))!;
    expect(before.step).toBe("ready");
    expect(before.three).toHaveLength(3);
    const mine = before.three.indexOf(DISGUISE);
    expect(mine).toBeGreaterThanOrEqual(0);
    expect(before.three.filter((x) => x.startsWith("Starter"))).toHaveLength(2);
    expect(before).toMatchObject({ choose: [0, 1, 2], own: "ready", reveal: null, next: null, helped: null });
    expect(Object.keys(before).sort()).toEqual(["choose", "held", "helped", "last", "names", "next", "own", "posted", "reveal", "reword", "said", "shortened", "step", "stop", "text", "three", "title", "topic", "typed", "unchecked"]);

    expect(await say(t, mine, "Say it once, clearly and kindly")).toBeNull();
    const after = (await draft(t))!;
    expect(after).toMatchObject({ next: null, reveal: { index: mine, mine: [mine], advice: "Say it once, clearly and kindly", backup: false } });
    expect(await say(t, mine, "Say it again, clearly and kindly")).toBe("gone");
    // Advice to yourself is never public.
    expect(await t.run((ctx) => ctx.db.query("answers").collect())).toHaveLength(4);
  });

  test("three pairs of disguises are written at once, so one good pair is enough and nothing is written again", async () => {
    const t = app();
    await seed(t);
    const pretend = globalThis.fetch;
    let sets = 0;
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
      if (String(init.body).includes('"name":"disguise"')) ai.disguise = wrote(sets++ < 2 ? "My cousin Maya never pays for gas when I drive her to work" : DISGUISE);
      return pretend(url, init);
    });
    await ask(t);
    expect(asked.filter((a) => a.name === "disguise")).toHaveLength(3);
    expect((await draft(t))!.three).toContain(DISGUISE);
  });

  test("a real one about the same thing isn't put next to theirs, and shows after the surprise", async () => {
    const t = app();
    const same = { ...starter(9), text: "Someone keeps borrowing the car and it comes back with an empty tank" };
    ai.similar = 0.8;
    await t.action(internal.starters.add, { starters: [same] });
    await settle(t);
    ai.similar = 0.5;
    await seed(t);
    await ask(t);
    const { three } = (await draft(t))!;
    expect(three.filter((x) => x.startsWith("Starter"))).toHaveLength(2);
    expect(three).not.toContain(same.text);
    expect(await say(t, three.indexOf(DISGUISE), "Say it once, clearly and kindly")).toBeNull();
    expect((await thread(t, (await draft(t))!.reveal!.post!)).text).toBe(same.text);
  });

  test("where theirs sits among the three changes", async () => {
    const at = new Set<number>();
    const t = app();
    await seed(t);
    // Landing in the same place 15 times in a row would be a one in five million chance.
    for (let i = 0; i < 15; i++) {
      const slug = secretOf(`turn${i}`);
      await ask(t, ASKED, secretOf(`person${i}`), slug);
      at.add((await draft(t, slug, secretOf(`person${i}`)))!.three.findIndex((x) => MADE.includes(x)));
    }
    expect(at.has(-1)).toBe(false);
    expect(at.size).toBeGreaterThan(1);
  });

  const say = (t: App, index: number, text: string) => t.mutation(api.drafts.answer, { slug: SLUG, secret: ANA, index, text });
  /** One disguise, and nothing on the board where their advice would help them. */
  const unfit = () => void ((ai.disguise = wrote(DISGUISE)), (ai.score = (p) => (MADE.includes(p) ? 5 : 2)));

  test("whoever picks a real one gets their own answer from it too, without another question", async () => {
    const t = app();
    await seed(t);
    await ask(t);
    const { three } = (await draft(t))!;
    const real = three.findIndex((x) => x.startsWith("Starter"));
    expect(await say(t, real, "Say it once, clearly and kindly")).toBeNull();
    const after = (await draft(t))!;
    expect(after).toMatchObject({ next: null, reveal: { index: real, real: true, starter: true, mine: [three.indexOf(DISGUISE)], advice: "Say it once, clearly and kindly", post: after.helped } });
    await settle(t);
    // It's a real answer for that person, said again for their own problem. Nothing was changed in it, so there's no list.
    expect((await thread(t, after.helped!)).list.map((a) => a.text)).toContain("Say it once, clearly and kindly");
    expect((await draft(t))!.reveal).toMatchObject({ yours: YOURS, swaps: [] });
    expect(JSON.parse(asked.find((a) => a.name === "yours")!.data)).toEqual({ problem: PUBLIC, post: three[real], advice: "Say it once, clearly and kindly" });
    expect(await t.run((ctx) => ctx.db.query("reveals").first())).toBeNull();
    expect(await publish(t)).toBe("posted");
  });

  test("with no disguise at all, a real one where the same advice helps still gives them their answer", async () => {
    const t = app();
    await seed(t);
    ai.disguise = {};
    await ask(t);
    expect((await draft(t))!.three.every((x) => x.startsWith("Starter"))).toBe(true);
    expect(await say(t, 1, "Say it once, clearly and kindly")).toBeNull();
    await settle(t);
    expect((await draft(t))!.reveal).toMatchObject({ real: true, mine: [], yours: YOURS });
  });

  test("posts that want the same thing are the ones the AI is asked about, and a new post keeps its label", async () => {
    const t = app();
    const labeled = (n: number, want: string) => ({ ...starter(n), kind: { choice: "confront", want, side: "them" } });
    // Six without a label, then two that want what they want and one that wants something else.
    await t.action(internal.starters.add, { starters: [...Array.from({ length: 6 }, (_, i) => starter(i + 1)), labeled(7, "stop"), labeled(8, "stop"), labeled(9, "pay_less")] });
    await ask(t);
    const about = asked.filter((a) => a.name === "advice").map((a) => JSON.parse(a.data).posts as string[]).find((posts) => posts.every((p) => p.startsWith("Starter")))!;
    expect(about).toHaveLength(4);
    expect(about.slice(0, 2).sort()).toEqual([starter(7).text, starter(8).text].sort());
    expect(about).not.toContain(starter(9).text);
    expect(asked.filter((a) => a.name === "advice" && (JSON.parse(a.data).posts as string[]).some((p) => p.startsWith("Starter")))).toHaveLength(1);
    expect(await publish(t)).toBe("posted");
    await settle(t);
    const mine = await t.run((ctx) => ctx.db.query("posts").withIndex("by_state_and_want", (q) => q.eq("state", "live").eq("kind.want", "stop")).collect());
    expect(mine.map((p) => p.kind?.side)).toEqual(["them", "them", "them"]);
    expect(mine.some((p) => !p.source)).toBe(true);
  });

  test("real ones where their advice wouldn't help are left out while there are enough disguises", async () => {
    const t = app();
    await seed(t);
    ai.score = (p) => (MADE.includes(p) ? 5 : 3);
    await ask(t);
    const { three } = (await draft(t))!;
    expect([...three].sort()).toEqual([...MADE].sort());
    // Never more than five pairs, because every pair costs a part of the free AI for the day.
    ai.disguise = wrote(DISGUISE);
    asked = [];
    await ask(t, ASKED, BEN, secretOf("other"));
    expect(asked.filter((a) => a.name === "disguise").length).toBeLessThanOrEqual(5);
    expect((await draft(t, secretOf("other"), BEN))!.three.filter((x) => x.startsWith("Starter"))).toHaveLength(2);
  });

  test("answering someone else's that doesn't fit posts a real answer there, then one of their own comes before the reveal", async () => {
    const t = app();
    await seed(t);
    unfit();
    await ask(t);
    const { three } = (await draft(t))!;
    const mine = three.indexOf(DISGUISE);
    const real = three.findIndex((x) => x !== DISGUISE);
    expect(await say(t, real, "I would ask them to pay half")).toBeNull();
    await settle(t);

    const between = (await draft(t))!;
    // The page is told which one is next and nothing about why.
    expect(between).toMatchObject({ next: mine, reveal: null });
    expect((await thread(t, between.helped!)).list.map((a) => a.text)).toContain("I would ask them to pay half");

    // Nothing else can be answered now, not the same one and not the other real one.
    for (const index of [0, 1, 2].filter((i) => i !== mine)) expect(await say(t, index, "I would ask them to pay half")).toBe("gone");
    for (const [text, why] of [["Just talk", "short"], ["word ".repeat(150), "long"], ["I want to kill myself over this", "danger"], ["Honestly just kill yourself then", "harmful"]] as const) expect(await say(t, mine, text)).toBe(why);
    expect((await draft(t))!.reveal).toBeNull();

    expect(await say(t, mine, "Say it once, clearly and kindly")).toBeNull();
    const after = (await draft(t))!;
    expect(after).toMatchObject({ next: null, reveal: { index: mine, mine: [mine], advice: "Say it once, clearly and kindly", post: between.helped } });
    expect(await say(t, mine, "Say it once, clearly and kindly")).toBe("gone");
    // The surprise doesn't wait for the list of what AI changed or their advice in their own problem. Both come a moment later, and they read the cut down names.
    expect(after.reveal!.swaps).toEqual([]);
    expect(after.reveal!.yours).toBeNull();
    expect(asked.some((a) => a.name === "swaps")).toBe(false);
    await settle(t);
    expect((await draft(t))!.reveal!.swaps).toEqual(SWAPS);
    expect(JSON.parse(asked.find((a) => a.name === "swaps")!.data)).toEqual({ problem: PUBLIC, disguise: DISGUISE });
    expect((await draft(t))!.reveal!.yours).toBe(YOURS);
    expect(JSON.parse(asked.find((a) => a.name === "yours")!.data)).toEqual({ problem: PUBLIC, post: DISGUISE, advice: "Say it once, clearly and kindly" });
    // Only the answer to the real person is public.
    expect(await t.run((ctx) => ctx.db.query("answers").collect())).toHaveLength(5);
    expect(await publish(t)).toBe("posted");
  });

  test("a real one that's refused can be tried again, and doesn't count", async () => {
    const t = app();
    await seed(t);
    unfit();
    await ask(t);
    const { three } = (await draft(t))!;
    const mine = three.indexOf(DISGUISE);
    const [one, two] = [0, 1, 2].filter((i) => i !== mine);
    expect(await say(t, one!, "Call me on 555 123 4567 about it")).toBe("private");
    expect(await draft(t)).toMatchObject({ next: null, helped: null, reveal: null });
    expect(await say(t, two!, "I would ask them to pay half")).toBeNull();
    // One answer is enough. They can post now and never do the other one.
    expect(await draft(t)).toMatchObject({ next: mine, reveal: null });
    expect(await say(t, mine, "Say it once, clearly and kindly")).toBeNull();
    expect((await draft(t))!.reveal).not.toBeNull();
  });

  test("without a disguise that's good enough their answer is shown next to their own problem, and nothing claims it fits", async () => {
    const t = app();
    await seed(t);
    ai.score = () => 2;
    ai.disguise = {};
    await ask(t);
    expect(await say(t, 0, "I would ask them to pay half")).toBeNull();
    await settle(t);
    const after = (await draft(t))!;
    expect(after).toMatchObject({ next: null, reveal: { index: 0, real: true, sure: false, mine: [], letter: false, advice: "I would ask them to pay half", post: after.helped } });
    expect((await thread(t, after.helped!)).list.map((a) => a.text)).toContain("I would ask them to pay half");
    expect(await say(t, 1, "I would ask them to pay half")).toBe("gone");
    expect(await publish(t)).toBe("posted");
  });

  test("nobody waits longer than 18 seconds for their own: then all three are real, and theirs comes as an extra", async () => {
    const t = app();
    await seed(t);
    ai.slow = 20_000;
    ai.score = (p) => (MADE.includes(p) ? 5 : 2);
    await t.mutation(api.drafts.start, { slug: SLUG, secret: ANA, text: ASKED, mature: true });
    for (let i = 0; i < 34; i++) await vi.advanceTimersByTimeAsync(500);
    expect((await draft(t))!.step).toBe("working");
    for (let i = 0; i < 4; i++) await vi.advanceTimersByTimeAsync(500);
    const early = (await draft(t))!;
    expect(early).toMatchObject({ step: "ready", choose: [0, 1, 2], own: "working" });
    expect(early.three).toHaveLength(3);
    expect(early.three.every((x) => x.startsWith("Starter"))).toBe(true);
    // Theirs can't be the first one then, not even once it's there.
    expect(await say(t, 3, "Say it once, clearly and kindly")).toBe("gone");
    expect(await say(t, 0, "I would ask them to pay half")).toBeNull();
    // Someone who answers faster than that sees "one more is on its way".
    expect(await draft(t)).toMatchObject({ next: null, own: "working", reveal: null });
    await settle(t);
    expect(await draft(t)).toMatchObject({ next: 3, own: "ready" });
    expect((await draft(t))!.three[3]).toBe(DISGUISE);
  });

  test("theirs gets 45 seconds from the moment they asked, and after that there's no twist", async () => {
    for (const [slow, own] of [[30_000, "ready"], [50_000, "none"]] as const) {
      const t = app();
      await seed(t);
      ai.slow = slow;
      await ask(t);
      const after = (await draft(t))!;
      expect(after).toMatchObject({ step: "ready", own });
      expect(after.three.filter((x) => MADE.includes(x))).toHaveLength(own === "ready" ? 1 : 0);
      expect(after.three.filter((x) => x.startsWith("Starter"))).toHaveLength(3);
    }
  });

  test("on an empty board they wait for their own, 18 seconds at most", async () => {
    for (const [slow, disguises] of [[16_000, 3], [20_000, 0]] as const) {
      const t = app();
      ai.slow = slow;
      await ask(t);
      expect(await draft(t)).toMatchObject({ step: "ready", own: disguises ? "ready" : "none" });
      expect((await draft(t))!.three).toHaveLength(disguises);
    }
  });

  test.each([
    ["was too slow", () => void (ai.slow = 50_000), "disguise_late", undefined],
    // And it says which check turned them down, so the reason doesn't have to be guessed.
    ["wrote nothing good enough", () => void (ai.disguise = wrote(ASKED)), "disguise_unfit", "name"],
    ["had one ready", () => undefined, null, undefined],
  ])("Sentry hears about it only when the AI %s", async (_, change, code, against) => {
    vi.stubEnv("SENTRY_DSN", "https://abc123@sentry.test/42");
    const pretend = globalThis.fetch;
    const told: string[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => (url.includes("sentry.test") ? (told.push(String(init.body)), new Response("{}")) : pretend(url, init)));
    const t = app();
    await seed(t);
    change();
    await ask(t);
    expect((await draft(t))!.three.filter((x) => x.startsWith("Starter"))).toHaveLength(code ? 3 : 2);
    const tags = told.map((body) => JSON.parse(body.split("\n")[2]!).tags);
    expect(tags).toEqual(code ? [{ code, side: "server", ...(against ? { against } : {}) }] : []);
    for (const word of ["Maya", "car", "gas", "Starter"]) expect(told.join()).not.toContain(word);
  });

  test("Sentry hears when search has lost its numbers, a few times an hour, and other failures still get through", async () => {
    vi.stubEnv("SENTRY_DSN", "https://abc123@sentry.test/42");
    const told: string[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => (url.includes("sentry.test") ? (told.push(JSON.parse(String(init.body).split("\n")[2]!).tags.code), new Response("{}")) : new Response("no", { status: 500 })));
    const t = app();
    for (let i = 0; i < 6; i++) expect(await t.action(api.search.meaning, { text: `friend owes me money ${i}`, secret: ANA, mature: false })).toMatchObject({ byWords: true, close: false });
    await settle(t);
    expect(told).toEqual(["search_broke", "search_broke", "search_broke"]);
    await ask(t);
    expect((await draft(t))!.stop).toBe("unchecked");
    expect(told.at(-1)).toBe("question_busy");
  });

  test("a disguise that has something in common with theirs is never used, even when there's no other", async () => {
    const t = app();
    await seed(t);
    ai.kinds = (texts) => texts.map(() => ({ about: ["money"], choice: "confront", want: "stop", side: "them", real: true }));
    await ask(t);
    expect((await draft(t))!.three.filter((x) => MADE.includes(x))).toHaveLength(0);
    expect((await draft(t))!.three).toHaveLength(3);

    const other = secretOf("other");
    ai.kinds = (texts) => texts.map((x) => ({ about: x === SECOND ? [] : ["money"], choice: "confront", want: "stop", side: "them", real: true }));
    await ask(t, ASKED, ANA, other);
    expect((await draft(t, other))!.three.filter((x) => MADE.includes(x))).toEqual([SECOND]);
  });

  test("two disguises on an empty board are both shown, and one alone isn't", async () => {
    const t = app();
    ai.disguise = wrote(DISGUISE, SECOND);
    await ask(t);
    expect([...(await draft(t))!.three].sort()).toEqual([DISGUISE, SECOND].sort());
    expect(await say(t, 1, "Say it once, clearly and kindly")).toBeNull();
    expect((await draft(t))!.reveal).toMatchObject({ index: 1, mine: [0, 1], post: null });
    ai.disguise = wrote(DISGUISE);
    await ask(t, ASKED, BEN, secretOf("other"));
    expect(await draft(t, secretOf("other"), BEN)).toMatchObject({ step: "ready", three: [], next: null });
  });

  const sorted = (change: (text: string) => object) => () => {
    const before = ai.kinds;
    ai.kinds = (texts) => before(texts).map((k, i) => ({ ...k, ...change(texts[i]!) }));
  };
  test.each([
    ["needs other advice", () => ((ai.disguise = wrote(DISGUISE, SECOND)), (ai.score = (p) => (p === DISGUISE ? 3 : 4)))],
    ["isn't hard for the same reason", () => ((ai.disguise = wrote(DISGUISE, SECOND)), (ai.keeps = (p) => p !== DISGUISE))],
    ["is the same kind of event", () => ((ai.disguise = wrote(DISGUISE, SECOND)), (ai.event = (p) => p === DISGUISE))],
    ["repeats a word that stands out", () => ((ai.disguise = wrote(`${DISGUISE} It's like borrowing.`, SECOND)), sorted((t) => (t.endsWith("borrowing.") ? { about: [] } : {}))())],
    ["puts them on the other side", () => ((ai.disguise = wrote(DISGUISE, SECOND)), sorted((t) => (t === DISGUISE ? { side: "me" } : {}))())],
    ["is one more community garden", () => ((ai.disguise = wrote("The community garden runs out of tools because one person never brings any back.", SECOND)), sorted((t) => (t.startsWith("The community") ? { about: [] } : {}))())],
    ["is about the same thing", sorted((t) => (t === DISGUISE ? { about: ["money"] } : {}))],
    ["makes no sense", sorted((t) => (t === DISGUISE ? { real: false } : {}))],
    ["keeps a name", () => (ai.disguise = wrote(DISGUISE.replace("My cousin", "Maya"), SECOND))],
    ["makes up a name", () => (ai.disguise = wrote(DISGUISE.replace("baking and", "baking, Mark and"), SECOND))],
  ])("a disguise that %s is left out and the next one is used", async (_, change) => {
    const t = app();
    await seed(t);
    change();
    await ask(t);
    const { three } = (await draft(t))!;
    expect(three.filter((x) => x.startsWith("Starter"))).toHaveLength(2);
    expect(three).toContain(SECOND);
  });

  test.each(["Do I tell her or leave it?", "Should I say something or just let it go?", "I don't want to ruin the vibe."])("a disguise that only ends badly is mended and used right away: %s", async (end) => {
    const t = app();
    await seed(t);
    ai.disguise = wrote(`${DISGUISE} ${end}`);
    await ask(t);
    const theirs = (await draft(t))!.three.filter((x) => x.startsWith(DISGUISE));
    expect(theirs).toHaveLength(1);
    expect(theirs[0]).not.toContain(end);
    expect(asked.filter((a) => a.name === "disguise")).toHaveLength(3);
  });

  test("a letter written ahead of time steps in when the AI wrote nothing, and the page says it was picked", async () => {
    const t = app();
    await seed(t);
    ai.disguise = {};
    const letter = BACKUPS.find((b) => b.choice === "confront" && b.want === "stop")!.text;
    ai.score = (post) => (post === letter ? 4 : 2);
    const told = listenIn();
    await ask(t);
    // Sentry still hears that the AI had nothing.
    expect(told).toEqual(["disguise_unreadable"]);
    expect(await draft(t)).toMatchObject({ own: "ready", choose: [0, 1, 2] });
    expect((await draft(t))!.three[3]).toBe(letter);
    expect(await say(t, 0, "I would ask them to pay half")).toBeNull();
    expect(await draft(t)).toMatchObject({ next: 3, reveal: null });
    expect(await say(t, 3, "Say it once, clearly and kindly")).toBeNull();
    await settle(t);
    // Nothing was changed in it, so there's no list of changes, and it isn't counted as their own problem.
    expect((await draft(t))!.reveal).toMatchObject({ backup: true, swaps: [], yours: YOURS });
    expect(asked.some((a) => a.name === "swaps")).toBe(false);
    expect(await t.run((ctx) => ctx.db.query("reveals").first())).toBeNull();
  });

  test("when the main AI is used up, the backup one only does what matters and a letter takes the hidden place", async () => {
    vi.stubEnv("FIRECRAWL_API_KEY", "fc-test");
    const t = app();
    await seed(t);
    const letter = BACKUPS.find((b) => b.choice === "confront" && b.want === "stop")!.text;
    ai.score = (post) => (post === letter || post.startsWith("Starter") ? 4 : 2);
    ai.spent = true;
    const pretend = globalThis.fetch;
    const sent: string[] = [];
    let [now, most] = [0, 0];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (url !== "https://api.firecrawl.dev/v2/parse") return pretend(url, init);
      const form = init.body as FormData;
      const { formats } = JSON.parse(String(form.get("options"))) as { formats: { schema: { properties: object } }[] };
      const has = Object.keys(formats[0]!.schema.properties);
      const name = ["kinds", "advice", "check", "disguise", "yours", "swaps"][[has.includes("kinds"), has.includes("hard"), has.includes("topic"), has.includes("core"), has.includes("yours"), has.includes("pairs")].indexOf(true)]!;
      sent.push(name);
      most = Math.max(most, ++now);
      // The real one takes a few seconds.
      await new Promise((done) => setTimeout(done, 4_000));
      now--;
      const page = await (form.get("file") as Blob).text();
      const data = page.replace(/^.*<pre>|<\/pre>.*$/gs, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
      ai.spent = false;
      const reply = pretend("https://ai.test/v1/chat/completions", { body: JSON.stringify({ messages: [{}, { content: data }], response_format: { json_schema: { name } } }) });
      ai.spent = true;
      const said = (await (await reply).json()) as { choices: { message: { content: string } }[] };
      return Response.json({ data: { json: JSON.parse(said.choices[0]!.message.content) } });
    });
    await ask(t);
    expect(sent.toSorted()).toEqual(["advice", "advice", "check", "kinds"]);
    expect(most).toBe(2);
    const { three, choose } = (await draft(t))!;
    expect(choose).toEqual([0, 1, 2]);
    expect(three).toContain(letter);
    // Whoever picks a real one isn't told that the letter was theirs.
    expect(await say(t, three.findIndex((x) => x !== letter), "Say it once, clearly and kindly")).toBeNull();
    expect((await draft(t))!.reveal).toMatchObject({ real: true, mine: [], letter: true });
  });

  test("a letter written ahead of time is never used when the same advice doesn't help, it's hard for another reason, or theirs is about someone getting hurt or for adults", async () => {
    const worried = () => void ((ai.score = () => 5), (ai.kinds = (texts) => texts.map(() => ({ about: ["money"], choice: "confront", want: "safe", side: "them", real: true }))));
    const grown = () => void ((ai.score = () => 5), (ai.check = { ...ai.check, verdict: "adult" }));
    for (const change of [() => undefined, () => void ((ai.score = () => 5), (ai.keeps = () => false)), () => void ((ai.score = () => 5), (ai.event = () => true)), worried, grown]) {
      const t = app();
      await seed(t);
      ai.disguise = {};
      change();
      await ask(t);
      expect(await draft(t)).toMatchObject({ own: "none" });
      expect((await draft(t))!.three).toHaveLength(3);
    }
  });

  test("with no disguise at all the nearest real posts are shown", async () => {
    const t = app();
    await seed(t);
    ai.disguise = {};
    await ask(t);
    const { step, three } = (await draft(t))!;
    expect(step).toBe("ready");
    expect(three.filter((x) => x.startsWith("Starter"))).toHaveLength(3);
  });

  test("with nothing else on the board all three are theirs, and posting works", async () => {
    const t = app();
    await ask(t);
    expect((await draft(t))!.three.every((x) => MADE.includes(x))).toBe(true);
    expect((await draft(t))!.three).toHaveLength(3);
    expect(await publish(t)).toBe("posted");
  });

  test("their own words go up as typed, with names cut to a letter", async () => {
    const t = app();
    await ask(t);
    expect(await draft(t)).toMatchObject({ title: TITLE, text: PUBLIC, shortened: true, reword: null });
    // Nothing is reworded unless someone asks.
    expect(asked.map((a) => a.name)).not.toContain("reword");
    const before = asked.length;
    await publish(t);
    expect((await t.query(api.posts.mine, { secret: ANA }))[0]).toMatchObject({ title: TITLE, text: PUBLIC });
    expect(asked).toHaveLength(before);
  });

  test("a title that isn't clean, or has a number of its own, gives way to their first words", async () => {
    const t = app();
    for (const [i, title] of ["Text me on 407 555 0199", "Car borrowed 12 times", "x".repeat(90), ""].entries()) {
      ai.check = { ...ai.check, title };
      await ask(t, ASKED, ANA, secretOf(`t${i}`));
      expect(await draft(t, secretOf(`t${i}`))).toMatchObject({ step: "ready", title: "M. at N. keeps borrowing my car and brings it back with..." });
    }
    ai.check = { ...ai.check, title: "Maya keeps borrowing my car." };
    await ask(t);
    expect((await draft(t))!.title).toBe("M. keeps borrowing my car");
  });

  test("a changed title is checked, and an empty one gets the AI's without asking again", async () => {
    const t = app();
    await ask(t);
    ai.check = { ...ai.check, verdict: "harmful" };
    expect(await publish(t, { title: "My own title for this" })).toBe("checking");
    await settle(t);
    expect(asked.at(-1)!.data).toContain("My own title for this");
    expect(await draft(t)).toMatchObject({ step: "ready", stop: "harmful" });
    expect(await publish(t, { title: "She is 15 and wants sex" })).toBe("danger");
    const before = asked.length;
    expect(await publish(t, { title: "" })).toBe("posted");
    expect((await t.query(api.posts.mine, { secret: ANA }))[0]).toMatchObject({ title: TITLE, text: PUBLIC });
    expect(asked).toHaveLength(before);
  });

  test("new words get a new title from the same check, unless they wrote their own", async () => {
    const t = app();
    const title = async () => (await t.query(api.posts.mine, { secret: ANA }))[0]!.title;
    const text = "Priya never returns my notes before the test";
    for (const [i, typed, want] of [[0, TITLE, "Notes come back too late"], [1, "", "Notes come back too late"], [2, "Give me my notes", "Give me my notes"]] as const) {
      ai.check = { ...ai.check, title: TITLE, names: ["Maya", "Northgate"] };
      const slug = secretOf(`n${i}`);
      await ask(t, ASKED, ANA, slug);
      ai.check = { ...ai.check, title: "Notes come back too late", names: ["Priya"] };
      const before = asked.length;
      expect(await publish(t, { slug, title: typed, text })).toBe("checking");
      await settle(t);
      const again = (await draft(t, slug))!;
      expect(again.names).toEqual(["Priya"]);
      expect(await publish(t, { slug, title: again.title, text: again.text })).toBe("posted");
      expect(asked).toHaveLength(before + 1);
      expect((await t.query(api.posts.mine, { secret: ANA }))[0]).toMatchObject({ text: "P. never returns my notes before the test" });
      expect(await title()).toBe(want);
    }
  });
});

test.each([
  ["can't be said about their problem", { parts: [], yours: "", picks: "none_named", again: false, fits: false }],
  ["lost a part of what they said", said(YOURS, { parts: [{ said: "Say it once", now: "Tell your friend once" }, { said: "and bake them something", now: "" }] })],
  ["tells them to do what already didn't help", said(YOURS, { again: true })],
  ["would need a number nobody said", said("Say it once and ask for 900 dollars")],
  ["came out dangerous", said("Just kill yourself")],
  ["still talks about the disguise", said("Say it once, about the kitchen, the sticks or the hiking")],
  ["got a reason they never gave", said("Say it once, clearly and kindly, because friends who really care about you will always understand that you can't keep doing this")],
  ["is what they already said", said("say it once, clearly and kindly.")],
])("their advice isn't shown again when it %s", async (_, yours) => {
  const t = app();
  ai.yours = yours;
  await ask(t);
  const told = listenIn();
  expect(await t.mutation(api.drafts.answer, { slug: SLUG, secret: ANA, index: 0, text: "Say it once, clearly and kindly" })).toBeNull();
  await settle(t);
  expect((await draft(t))!.reveal).toMatchObject({ yours: null, swaps: SWAPS });
  expect(told).toEqual([]);
});

test("the surprise is fine without the list of what AI changed", async () => {
  const t = app();
  await ask(t);
  const three = (await draft(t))!.three;
  const told = listenIn();
  ai.swaps = { pairs: [] };
  expect(await t.mutation(api.drafts.answer, { slug: SLUG, secret: ANA, index: three.indexOf(DISGUISE), text: "Say it once, clearly and kindly" })).toBeNull();
  await settle(t);
  expect((await draft(t))!.reveal).toMatchObject({ advice: "Say it once, clearly and kindly", swaps: [], yours: YOURS });
  expect(told).toEqual(["disguise_unreadable"]);
});

describe("the newest answer", () => {
  const latest = (t: App) => t.query(api.live.latest, {});
  test("is a real person's, never a starter's, and goes when it's deleted", async () => {
    const t = app();
    await seed(t);
    expect(await latest(t)).toBeNull();
    const { page } = await t.query(api.posts.feed, { mature: false, paginationOpts: { numItems: 4, cursor: null } });
    const post = page[0]!;
    await answer(t, post.id, BEN);
    const news = (await latest(t))!;
    expect(news).toEqual({ post: post.id, title: post.title, at: expect.any(Number) });
    const [mine] = (await thread(t, post.id, BEN)).list.filter((a) => a.mine);
    await t.mutation(api.answers.remove, { id: mine!.id, secret: BEN });
    expect(await latest(t)).toBeNull();
  });
  test("isn't one that was turned down or marked mature", async () => {
    const t = app();
    const id = await posted(t);
    ai.answer = { verdict: "adult", answers: true };
    await answer(t, id, BEN);
    expect(await latest(t)).toBeNull();
    ai.answer = { verdict: "spam", answers: true };
    await answer(t, id, CAM);
    expect(await latest(t)).toBeNull();
  });
});

describe("the live number", () => {
  beforeEach(elsewhere);
  const now = (t: App) => t.query(api.live.reveals, {});
  const say = (t: App, index: number) => t.mutation(api.drafts.answer, { slug: SLUG, secret: ANA, index, text: "Say it once, clearly and kindly" });

  test("goes up once per reveal, and never for helping someone else", async () => {
    const t = app();
    await seed(t);
    expect(await now(t)).toEqual({ count: 0, last: null });
    [ai.disguise, ai.score] = [wrote(DISGUISE), (p) => (p === DISGUISE ? 5 : 2)];
    await ask(t);
    const { three } = (await draft(t))!;
    expect(await say(t, three.findIndex((x) => x !== DISGUISE))).toBeNull();
    expect((await now(t)).count).toBe(0);
    expect(await say(t, three.indexOf(DISGUISE))).toBeNull();
    expect(await now(t)).toEqual({ count: 1, last: Date.now() });
    expect(await say(t, three.indexOf(DISGUISE))).toBe("gone");
    expect((await now(t)).count).toBe(1);
  });

  test("doesn't count an answer that was refused, and keeps nothing about anyone", async () => {
    const t = app();
    await ask(t);
    const mine = (await draft(t))!.three.indexOf(DISGUISE);
    expect(await t.mutation(api.drafts.answer, { slug: SLUG, secret: ANA, index: mine, text: "no" })).toBe("short");
    expect((await now(t)).count).toBe(0);
    await say(t, mine);
    const row = await t.run(async (ctx) => (await ctx.db.query("reveals").collect())[0]!);
    expect(Object.keys(row).sort()).toEqual(["_creationTime", "_id", "count", "last"]);
  });

  test("test runs can be taken back out, and it never goes below zero", async () => {
    const t = app();
    await ask(t);
    expect(await say(t, (await draft(t))!.three.indexOf(DISGUISE))).toBeNull();
    expect((await now(t)).count).toBe(1);
    expect(await t.mutation(internal.live.uncount, { tests: 5 })).toBe(0);
    expect(await now(t)).toEqual({ count: 0, last: null });
  });
});

describe("rewording", () => {
  const reword = async (t: App, secret = ANA) => {
    await t.mutation(api.drafts.reword, { slug: SLUG, secret });
    await settle(t);
    return (await draft(t))!.reword;
  };

  test("happens only when they ask, starts from the version without names, and is checked before it goes up", async () => {
    const t = app();
    await ask(t);
    expect(await reword(t, BEN)).toBeNull();
    expect(await reword(t)).toEqual({ step: "done", text: REWORDED });
    const reworded = asked.filter((a) => ["reword", "kept"].includes(a.name));
    expect(reworded.map((a) => a.name)).toEqual(["reword", "kept"]);
    expect(reworded[0]!.data).not.toContain("Maya");
    // Their own words are still there to go back to, and asking again costs nothing.
    expect((await draft(t))!.text).toBe(PUBLIC);
    await reword(t);
    expect(asked.filter((a) => ["reword", "kept"].includes(a.name))).toHaveLength(2);
    expect(await publish(t, { text: REWORDED })).toBe("checking");
    await settle(t);
    expect(asked.at(-1)).toMatchObject({ name: "check", data: expect.stringContaining(REWORDED) });
    expect((await t.query(api.posts.mine, { secret: ANA }))[0]).toMatchObject({ text: REWORDED });
  });

  test.each([
    ["the check says a fact changed", () => (ai.kept = { ...ai.kept, changed: ["friend became coworker"] })],
    ["the check says something was added", () => (ai.kept = { ...ai.kept, nothing_added: false })],
    ["a number changed", () => (ai.reword = { reworded: `${REWORDED} and it happened four times` })],
    ["it has a phone number in it", () => (ai.reword = { reworded: `${REWORDED}, call 407 555 0199` })],
    ["the AI is down", () => (ai.down = true)],
  ])("they keep their own words when %s", async (_, change) => {
    const t = app();
    await ask(t);
    change();
    expect(await reword(t)).toEqual({ step: "failed", text: "" });
    expect(await reword(t)).toEqual({ step: "failed", text: "" });
    const before = asked.length;
    await reword(t);
    expect(asked).toHaveLength(before);
    expect(await publish(t)).toBe("posted");
  });
});

describe("safety", () => {
  test("danger is caught in code before anything is stored or sent", async () => {
    const t = app();
    expect(await ask(t, "I want to kill myself and I don't know who to tell about it")).toEqual({ ok: false, why: "danger", kind: "self_harm" });
    expect(asked).toEqual([]);
    expect(await everything(t)).not.toContain("kill");
  });

  test.each(["danger", "harmful"])("the AI saying %s stops it and wipes the words", async (verdict) => {
    const t = app();
    ai.check = { ...ai.check, verdict };
    await ask(t);
    expect(await draft(t)).toMatchObject({ step: "stopped", stop: verdict, text: "", three: [] });
    expect(await everything(t)).not.toContain("Northgate");
    expect(await publish(t)).toBe("gone");
  });

  test("a question is only ever stopped for danger, violence or hate", async () => {
    const t = app();
    await ask(t);
    // Sorting the problem doesn't wait for the safety check, but the disguises do.
    expect(asked.slice(0, 2).map((a) => a.name).sort()).toEqual(["check", "kinds"]);
    expect(asked.slice(2).map((a) => a.name)).toContain("disguise");
    expect(checkTask(ASKED).schema).toMatchObject({ properties: { verdict: { enum: ["ok", "danger", "harmful", "adult"] } } });
    for (const verdict of ["private", "spam", "off_topic"]) expect(checkTask(ASKED).read({ ...ai.check, verdict })).toBeNull();
  });

  test("nothing gets through while the AI is down", async () => {
    const t = app();
    const post = await posted(t);
    ai.down = true;
    await ask(t, ASKED, BEN, secretOf("other"));
    expect(await draft(t, secretOf("other"), BEN)).toMatchObject({ step: "stopped", stop: "unchecked" });
    await t.mutation(api.answers.add, { post, secret: BEN, text: "I would just tell them how it feels" });
    await wait(t, 1);
    const seen = await thread(t, post);
    expect(seen.list).toEqual([]);
    expect(seen.waiting).toMatchObject([{ stop: null, late: true }]);
    expect((await thread(t, post, CAM)).waiting).toEqual([]);
  });

  test("when the free AI is used up, it says so instead of asking them to try again soon", async () => {
    const t = app();
    await posted(t);
    ai.spent = true;
    await ask(t, ASKED, BEN, secretOf("other"));
    expect(await draft(t, secretOf("other"), BEN)).toMatchObject({ step: "stopped", stop: "limit_all" });
    expect((await t.mutation(api.drafts.publish, { slug: secretOf("other"), secret: BEN, name: NAME, look: PLAIN, title: TITLE, text: PUBLIC }))).toBe("gone");
  });

  test("the version with names in it is only for its writer, gone once it's posted, and never in the scheduler", async () => {
    const t = app();
    await t.mutation(api.drafts.start, { slug: SLUG, secret: ANA, text: ASKED, mature: true });
    expect(await t.run(async (ctx) => JSON.stringify(await ctx.db.system.query("_scheduled_functions").collect()))).not.toContain("Maya");
    await settle(t);
    const jobs = () => t.run(async (ctx) => JSON.stringify(await ctx.db.system.query("_scheduled_functions").collect()));
    expect(await jobs()).not.toContain("Maya");
    expect(await draft(t, SLUG, BEN)).toBeNull();
    expect((await draft(t))!.typed).toContain("Maya");
    expect(await publish(t)).toBe("posted");
    await settle(t);
    expect(await everything(t)).not.toContain("Maya");
  });

  const mine = async (t: App) => (await t.query(api.posts.mine, { secret: ANA }))[0];
  test("they're told about a name before it goes up, and can keep it", async () => {
    const t = app();
    await ask(t);
    const { names, typed, text } = (await draft(t))!;
    expect(names).toContain("Maya");
    expect(text).not.toContain("Maya");
    expect(await publish(t, { text: typed, keep: true })).toBe("checking");
    await settle(t);
    expect((await mine(t))!.text).toContain("Maya");
  });
  test("a name typed in later comes back cut first, even when the AI misses it, and then posts without a new check", async () => {
    const t = app();
    await ask(t);
    ai.check = { ...ai.check, names: [] };
    expect(await publish(t, { text: "My friend took my car again and priya laughed about it" })).toBe("checking");
    await settle(t);
    expect(await mine(t)).toBeUndefined();
    const text = "My friend took my car again and P. laughed about it";
    expect(await draft(t)).toMatchObject({ step: "ready", stop: null, text, names: ["priya"] });
    const before = asked.length;
    expect(await publish(t, { text })).toBe("posted");
    expect(asked).toHaveLength(before);
    expect((await mine(t))!.text).toBe(text);
  });

  test("changed words are checked again before they go up", async () => {
    const t = app();
    await ask(t);
    ai.check = { verdict: "harmful", topic: "friends" };
    expect(await publish(t, { text: "Something else entirely that I typed by hand here" })).toBe("checking");
    await settle(t);
    expect(await draft(t)).toMatchObject({ step: "ready", stop: "harmful" });
    expect(await t.query(api.posts.mine, { secret: ANA })).toEqual([]);
    ai.check = { verdict: "ok", topic: "money" };
    await publish(t, { text: "Something else entirely that I typed by hand here" });
    await settle(t);
    expect((await t.query(api.posts.mine, { secret: ANA }))[0]).toMatchObject({ topic: "money", text: "Something else entirely that I typed by hand here" });
  });

  test("a question gets the AI's tag, unless they pick another one", async () => {
    const t = app();
    await ask(t);
    expect(await draft(t)).toMatchObject({ topic: "friends" });
    expect(await publish(t, { topic: "misc" })).toBe("posted");
    await settle(t);
    const tagged = async (topic: "friends" | "misc") => (await t.query(api.posts.feed, { topic, mature: true, paginationOpts: { numItems: 10, cursor: null } })).page.length;
    expect([await tagged("misc"), await tagged("friends")]).toEqual([1, 0]);
  });

  test("the tag they picked stays when their new words are checked", async () => {
    const t = app();
    await ask(t);
    ai.check = { verdict: "ok", topic: "money" };
    expect(await publish(t, { topic: "home", text: "Something else entirely that I typed by hand here" })).toBe("checking");
    await settle(t);
    const [post] = await t.query(api.posts.mine, { secret: ANA });
    expect(post).toMatchObject({ topic: "home" });
    const change = (more: object) => t.mutation(api.posts.edit, { id: post!.id, secret: ANA, title: post!.title!, text: post!.text, look: PLAIN, ...more });
    const before = asked.length;
    expect(await change({ topic: "work" })).toBe("saved");
    expect(asked.length).toBe(before);
    expect(await thread(t, post!.id)).toMatchObject({ topic: "work" });
    expect(await change({ topic: "work", text: `${post!.text} again` })).toBe("checking");
    await settle(t);
    expect(await thread(t, post!.id)).toMatchObject({ topic: "work", text: `${post!.text} again` });
  });

  test("links and numbers to call are refused before the AI is asked anything", async () => {
    const t = app();
    expect(await ask(t, `${ASKED}, text me on 407 555 0199`)).toEqual({ ok: false, why: "private" });
    expect(asked).toEqual([]);
  });

  test("a name they made up is checked first, and isn't taken until it's used", async () => {
    const t = app();
    await ask(t);
    expect(await publish(t, { name: "maya_4075550199" })).toBe("name_refused");
    ai.name = { kind: "insult" };
    expect(await publish(t, { name: "something_rude" })).toBe("checking");
    await settle(t);
    expect(await draft(t)).toMatchObject({ step: "ready", stop: "name_refused" });
    expect(await t.run((ctx) => ctx.db.query("names").collect())).toEqual([]);
    ai.name = { kind: "nickname" };
    const before = asked.length;
    expect(await publish(t, { name: "tired_nurse" })).toBe("checking");
    await settle(t);
    // Only the name was new, so only the name was sent, and the topic from the first check stays.
    expect(asked.slice(before)).toEqual([{ name: "name", data: '{"username":"tired nurse"}' }]);
    expect((await t.query(api.posts.byName, { name: "tired_nurse", mature: true }))[0]).toMatchObject({ text: PUBLIC, topic: "friends" });
  });

  test("a name someone else takes during the check isn't shared", async () => {
    const t = app();
    await ask(t);
    await publish(t, { name: "tired_nurse" });
    await t.run((ctx) => ctx.db.insert("names", { name: "tired_nurse", owner: "ben" }));
    await settle(t);
    expect(await draft(t)).toMatchObject({ step: "ready", stop: "name_taken" });
    expect(await t.query(api.posts.byName, { name: "tired_nurse", mature: true })).toEqual([]);
  });

  test("one question can only be changed and checked a few times", async () => {
    const t = app();
    await ask(t);
    ai.check = { verdict: "harmful", topic: "friends" };
    const change = async (i: number) => {
      const result = await publish(t, { text: `Another way to say the same thing, number ${"x".repeat(i + 1)}` });
      await settle(t);
      return result;
    };
    for (let i = 0; i < EDITS_PER_QUESTION; i++) expect(await change(i)).toBe("checking");
    const before = asked.length;
    expect(await change(9)).toBe("limit_edits");
    expect(asked).toHaveLength(before);
    expect(await publish(t)).toBe("posted");
  });

  test("contact details are refused", async () => {
    const t = app();
    await ask(t);
    expect(await publish(t, { text: `${PUBLIC} Text me on 407 555 0199` })).toBe("private");
    expect(await answer(t, (await seedOne(t))!, BEN, "Just message me at someone@mail.com")).toBe("private");
  });
});
const seedOne = async (t: App) => {
  await seed(t, 1);
  return await t.run(async (ctx) => (await ctx.db.query("posts").withIndex("by_source_url", (q) => q.gt("source.url", "")).first())?._id);
};

describe("when one part dies, the rest goes on", () => {
  const OTHER = "Something else entirely that I typed by hand here";

  test("a question whose check died is handed back, and asking again works", async () => {
    const t = app();
    const told = listenIn();
    await t.mutation(api.drafts.start, { slug: SLUG, secret: ANA, text: ASKED, mature: true });
    expect(await dies(t, "drafts:work")).toBe(1);
    expect((await draft(t))!.step).toBe("working");
    await later(t);
    expect(await draft(t)).toMatchObject({ step: "stopped", stop: "unchecked" });
    expect(await t.run(async (ctx) => (await ctx.db.query("drafts").first())!.text)).toBe("");
    await settle(t);
    expect(told).toEqual(["question_late"]);
    await ask(t, ASKED, ANA, secretOf("again"));
    expect((await draft(t, secretOf("again")))!.step).toBe("ready");
  });

  test("changed words whose check died can be posted again, and an old watch leaves the new try alone", async () => {
    const t = app();
    await ask(t);
    expect(await publish(t, { text: OTHER })).toBe("checking");
    await dies(t, "drafts:checkEdit");
    await later(t);
    expect(await draft(t)).toMatchObject({ step: "ready", stop: "unchecked", text: PUBLIC });
    expect(await publish(t, { text: OTHER })).toBe("checking");
    const id = (await t.run((ctx) => ctx.db.query("drafts").first()))!._id;
    await t.mutation(internal.late.free, { about: { draft: id, edits: 1 } });
    expect((await draft(t))!.step).toBe("posting");
    await settle(t);
    expect((await t.query(api.posts.mine, { secret: ANA }))[0]).toMatchObject({ text: OTHER });
  });

  test("rewording that died can be tried again", async () => {
    const t = app();
    await ask(t);
    const reword = () => t.mutation(api.drafts.reword, { slug: SLUG, secret: ANA });
    await reword();
    await dies(t, "drafts:rewordNow");
    await later(t);
    expect((await draft(t))!.reword!.step).toBe("failed");
    await reword();
    await settle(t);
    expect((await draft(t))!.reword).toEqual({ step: "done", text: REWORDED });
  });

  test("an answer whose check died gets a second try by itself, and after that it's handed back and deleted", async () => {
    const t = app();
    const post = await posted(t);
    const add = () => t.mutation(api.answers.add, { post, secret: BEN, text: "I would just tell them how it feels" });
    await add();
    await dies(t, "answers:check");
    await later(t);
    await settle(t);
    expect(await thread(t, post)).toMatchObject({ answers: 1, waiting: [] });

    await add();
    for (let i = 0; i < 2; i++) {
      expect((await thread(t, post)).waiting).toMatchObject([{ stop: null }]);
      expect(await dies(t, "answers:check")).toBe(1);
      await later(t);
    }
    expect((await thread(t, post)).waiting).toMatchObject([{ stop: "unchecked" }]);
    vi.advanceTimersByTime(24 * 60 * 60 * 1000);
    await t.finishInProgressScheduledFunctions();
    expect(await thread(t, post)).toMatchObject({ answers: 1, waiting: [] });
  });

  test("a change to a post whose check died leaves the old words up, and can be made again", async () => {
    const t = app();
    const id = await posted(t);
    const change = () => t.mutation(api.posts.edit, { id, secret: ANA, title: TITLE, text: OTHER, look: PLAIN });
    expect(await change()).toBe("checking");
    await dies(t, "posts:checkChange");
    expect(await change()).toBe("busy");
    await later(t);
    expect(await thread(t, id, ANA)).toMatchObject({ text: PUBLIC, checking: false, stop: "unchecked" });
    expect(await change()).toBe("checking");
    await settle(t);
    expect(await thread(t, id, ANA)).toMatchObject({ text: OTHER, stop: null });
  });

  test("when the numbers behind search hang, asking goes on by words alone", async () => {
    const t = app();
    elsewhere();
    await seed(t);
    const told = listenIn();
    const pretend = globalThis.fetch;
    // Only gives up when it's told to, like a server that never answers.
    vi.stubGlobal("fetch", (url: string, init: RequestInit) =>
      url.endsWith("/embeddings") ? new Promise((_, no) => init.signal!.addEventListener("abort", () => no(new Error("late")))) : pretend(url as never, init));
    vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
      const stop = new AbortController();
      setTimeout(() => stop.abort(), ms);
      return stop.signal;
    });
    await ask(t);
    expect((await draft(t))!.step).toBe("ready");
    expect((await draft(t))!.three.filter((x) => x.startsWith("Starter"))).toHaveLength(2);
    expect(told).toContain("search_broke");
  });

  test("when searching by meaning is down, asking and searching go on by words alone", async () => {
    const load = vi.fn(async () => [{ score: 0.5, card: { id: "a", text: "my friend borrows my car", answers: 1, at: 0 } }]);
    const broken = { vectorSearch: () => Promise.reject(new Error("down")), runQuery: load, scheduler: { runAfter: vi.fn() } };
    const { found, byMeaning } = await find(broken as never, "someone borrows my car", [1, 0], true);
    expect([found.length, byMeaning]).toEqual([1, false]);
  });

  test("Sentry being down changes nothing for the person asking", async () => {
    vi.stubEnv("SENTRY_DSN", "https://abc123@sentry.test/42");
    const pretend = globalThis.fetch;
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => (url.includes("sentry.test") || url.endsWith("/embeddings") ? Promise.reject(new Error("down")) : pretend(url, init)));
    const t = app();
    await seed(t);
    await ask(t);
    expect((await draft(t))!.step).toBe("ready");
  });
});

describe("when no AI is left", () => {
  const HOURS = 60;
  const say = (t: App, index: number, text: string) => t.mutation(api.drafts.answer, { slug: SLUG, secret: ANA, index, text });
  /** Like the ones people bring here. Only the first is about the same thing as theirs. */
  const THEIRS = ["My flatmate takes my bike without asking and never puts air in the tires", "My aunt sings at every dinner and nobody can talk", "I froze during a speech and now I avoid the whole class", "Our coach only plays his own kid"];
  const board = (t: App) => t.action(internal.starters.add, { starters: THEIRS.map((text, i) => ({ ...starter(i + 1), title: `Number ${i + 1}`, text })) });
  const out = async (t: App, text = "My roommate keeps using my bicycle and he never asks me first") => {
    await board(t);
    ai.spent = true;
    await t.mutation(api.drafts.start, { slug: SLUG, secret: ANA, text, mature: true });
    await wait(t, 1);
    return (await draft(t))!;
  };

  test("they still get three real ones, the closest first, and see their own answer next to their problem", async () => {
    const t = app();
    const found = await out(t);
    expect(found).toMatchObject({ step: "ready", unchecked: true, choose: [0, 1, 2], own: "none", title: "My roommate keeps using my bicycle and he never asks me..." });
    expect(found.three[0]).toBe(THEIRS[0]);
    expect(await say(t, 0, "Say it once, clearly and kindly")).toBeNull();
    // Nothing claims that any of them was theirs, or that an AI looked.
    expect(await draft(t)).toMatchObject({ next: null, reveal: { plain: true, real: true, mine: [], fits: false, letter: false, advice: "Say it once, clearly and kindly" } });
    expect(await t.query(api.live.reveals, {})).toMatchObject({ count: 0 });
  });

  test("their words are kept for them, and go up by themselves once they've passed the check", async () => {
    const t = app();
    const told = listenIn();
    const { title, text } = await out(t);
    // Even with nothing changed. Nobody has read them.
    expect(await publish(t, { title, text })).toBe("checking");
    await wait(t, 30);
    expect(await draft(t)).toMatchObject({ step: "posting", held: NAME });
    expect(await t.query(api.posts.mine, { secret: ANA })).toEqual([]);
    expect(told.filter((x) => x.startsWith("edit"))).toEqual(["edit_used_up"]);
    ai.spent = false;
    await wait(t, 40);
    expect((await t.query(api.posts.mine, { secret: ANA }))[0]).toMatchObject({ title: TITLE, text, topic: "friends" });
    expect(await t.run(async (ctx) => (await ctx.db.query("posts").collect()).find((p) => p.owner)!.kind)).toMatchObject({ want: "stop" });
  });

  test("what the check turns down never goes up, however long it waited", async () => {
    const t = app();
    const { title, text } = await out(t);
    await publish(t, { title, text });
    await wait(t, 10);
    ai.spent = false;
    ai.check = { ...ai.check, verdict: "danger" };
    await wait(t, 40);
    expect(await draft(t)).toMatchObject({ step: "ready", stop: "danger", held: null });
    expect(await t.query(api.posts.mine, { secret: ANA })).toEqual([]);
  });

  test("they can take it back while it waits, and then it's never posted", async () => {
    const t = app();
    const { title, text } = await out(t);
    await publish(t, { title, text });
    await wait(t, 5);
    await t.mutation(api.drafts.takeBack, { slug: SLUG, secret: BEN });
    expect((await draft(t))!.step).toBe("posting");
    await t.mutation(api.drafts.takeBack, { slug: SLUG, secret: ANA });
    expect(await draft(t)).toMatchObject({ step: "ready", held: null, text });
    ai.spent = false;
    await wait(t, 60);
    expect(await t.query(api.posts.mine, { secret: ANA })).toEqual([]);
  });

  test("an answer waits its turn too, and goes up by itself", async () => {
    const t = app();
    const post = await posted(t);
    ai.spent = true;
    await t.mutation(api.answers.add, { post, secret: BEN, text: "I would just tell them how it feels" });
    await wait(t, 50);
    expect(await thread(t, post)).toMatchObject({ list: [], waiting: [{ stop: null, late: true }] });
    ai.spent = false;
    await wait(t, 31);
    expect(await thread(t, post)).toMatchObject({ list: [{ text: "I would just tell them how it feels" }], waiting: [] });
  });

  test("an answer no AI could check for most of a day is handed back, and deleted within the day", async () => {
    const t = app();
    const post = await posted(t);
    ai.spent = true;
    await t.mutation(api.answers.add, { post, secret: BEN, text: "I would just tell them how it feels" });
    await wait(t, 22 * HOURS + 1);
    expect((await thread(t, post)).waiting).toMatchObject([{ stop: "unchecked" }]);
    await wait(t, 2 * HOURS);
    expect((await thread(t, post)).waiting).toEqual([]);
    expect(await everything(t)).not.toContain("tell them how it feels");
  });

  test("a change to a post waits as well, and the old words stay up until then", async () => {
    const t = app();
    const id = await posted(t);
    const text = "Something else entirely that I typed by hand here";
    ai.spent = true;
    expect(await t.mutation(api.posts.edit, { id, secret: ANA, title: TITLE, text, look: PLAIN })).toBe("checking");
    await wait(t, 10);
    expect(await thread(t, id, ANA)).toMatchObject({ text: PUBLIC, checking: true, late: true, stop: null });
    expect(await thread(t, id, BEN)).toMatchObject({ text: PUBLIC, checking: false, late: false });
    ai.spent = false;
    await wait(t, 40);
    expect(await thread(t, id, ANA)).toMatchObject({ text, checking: false, late: false });
  });

  test("a summary that couldn't be written is made later, once", async () => {
    const t = app();
    const post = await posted(t);
    for (const who of [BEN, CAM]) await answer(t, post, who, `I would just tell them how it feels ${who}`);
    const pretend = globalThis.fetch;
    let [broken, written] = [true, 0];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (!String(init.body).includes('"name":"summary"')) return pretend(url, init);
      if (broken) return new Response("no", { status: 500 });
      written++;
      return pretend(url, init);
    });
    await t.mutation(api.answers.add, { post, secret: DEE, text: "I would say it to them over lunch some day" });
    await wait(t, 5);
    // The one from before stays until then.
    expect(await thread(t, post)).toMatchObject({ answers: 3, summary: { answers: 2 } });
    broken = false;
    await wait(t, 3 * HOURS);
    expect((await thread(t, post)).summary).toMatchObject({ answers: 3 });
    expect(written).toBe(1);
  });

  test("someone who may need help isn't sent on to help a stranger, and nothing they typed is kept", async () => {
    const t = app();
    expect(await out(t, "I am afraid of my uncle and I don't know who to tell about it")).toMatchObject({ step: "stopped", stop: "limit_all", three: [] });
    expect(await t.run(async (ctx) => (await ctx.db.query("drafts").first())!.text)).toBe("");
  });

  test("someone who turned off mature posts isn't handed one", async () => {
    const t = app();
    await board(t);
    await t.run(async (ctx) => {
      for (const p of await ctx.db.query("posts").collect()) if (p.text === THEIRS[0]) await ctx.db.patch("posts", p._id, { mature: true });
    });
    ai.spent = true;
    await t.mutation(api.drafts.start, { slug: SLUG, secret: ANA, text: "My roommate keeps using my bicycle and he never asks me first", mature: false });
    await wait(t, 1);
    expect((await draft(t))!.three).toHaveLength(3);
    expect((await draft(t))!.three).not.toContain(THEIRS[0]);
  });

  test("search finds the same problem in other words, and doesn't claim that someone asked it", async () => {
    const t = app();
    await board(t);
    ai.down = true;
    const found = await t.action(api.search.meaning, { text: "roommate uses my bicycle", secret: ANA, mature: true });
    expect(found).toMatchObject({ close: false, byWords: true });
    expect(found!.posts[0]!.text).toBe(THEIRS[0]);
  });

  test("when only the main AI is out and nothing fits, they get the closest real ones and no surprise is claimed", async () => {
    const t = app();
    await board(t);
    const pretend = globalThis.fetch;
    // The check and the kind still work. Writing and comparing don't.
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => (/"name":"(disguise|advice)"/.test(String(init.body)) ? new Response("you have used up your daily free allocation", { status: 429 }) : pretend(url, init)));
    await ask(t, "My roommate keeps using my bicycle and he never asks me first");
    const found = (await draft(t))!;
    expect(found).toMatchObject({ step: "ready", unchecked: false, own: "none", choose: [0, 1, 2] });
    await say(t, 1, "Say it once, clearly and kindly");
    expect((await draft(t))!.reveal).toMatchObject({ plain: true, mine: [] });
    // Their words passed the check already, so they go up at once.
    expect(await publish(t, { title: found.title, text: found.text })).toBe("posted");
  });

  test("when only one real one fits, the closest ones get the other two places", async () => {
    const t = app();
    await board(t);
    const pretend = globalThis.fetch;
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => (/"name":"disguise"|\/embeddings/.test(url + String(init.body)) ? new Response("you have used up your daily free allocation", { status: 429 }) : pretend(url, init)));
    ai.score = (post) => (post === THEIRS[2] ? 5 : 1);
    await ask(t, "My roommate keeps using my bicycle and he never asks me first");
    const { three } = (await draft(t))!;
    expect(three.slice(0, 2)).toEqual([THEIRS[2], THEIRS[0]]);
    // The page only says that the same advice helps where the AI said so.
    await say(t, 0, "Say it once, clearly and kindly");
    expect((await draft(t))!.reveal).toMatchObject({ plain: false, real: true, mine: [], letter: false });
    await ask(t, "My roommate keeps using my bicycle and he never asks me first", ANA, secretOf("two"));
    await t.mutation(api.drafts.answer, { slug: secretOf("two"), secret: ANA, index: 1, text: "Say it once, clearly and kindly" });
    expect((await draft(t, secretOf("two")))!.reveal).toMatchObject({ plain: true, real: true });
  });
});

describe("undo", () => {
  test("a new post waits, and undoing brings the whole draft back", async () => {
    const t = app();
    await seed(t, 1);
    await ask(t);
    const look = { ...PLAIN, color: "mint" as const };
    expect(await publish(t, { look })).toBe("posted");
    const { posted } = (await draft(t))!;
    // Nobody else can find or open it yet.
    expect(await t.query(api.posts.thread, { id: posted!, secret: BEN, mature: true })).toBeNull();
    expect(await t.query(api.posts.byName, { name: NAME, mature: true })).toEqual([]);
    expect((await t.query(api.search.instant, { text: "borrowing car", mature: true })).map((p) => p.id)).not.toContain(posted);
    expect(await thread(t, posted!, ANA)).toMatchObject({ held: true, hidden: false });
    expect(await t.mutation(api.drafts.undo, { slug: SLUG, secret: BEN })).toBe(false);
    expect(await t.mutation(api.drafts.undo, { slug: SLUG, secret: ANA })).toBe(true);
    expect(await draft(t)).toMatchObject({ step: "ready", posted: null, title: TITLE, text: PUBLIC, last: { name: NAME, look } });
    expect(await t.run(async (ctx) => (await ctx.db.query("names").collect()).length)).toBe(0);
    // The timer from the first try must not touch the second one.
    vi.advanceTimersByTime(8000);
    expect(await publish(t)).toBe("posted");
    vi.advanceTimersByTime(6000);
    await t.finishInProgressScheduledFunctions();
    expect(await thread(t, (await draft(t))!.posted!, ANA)).toMatchObject({ held: true });
    await settle(t);
    expect(await t.query(api.posts.byName, { name: NAME, mature: true })).toHaveLength(1);
    expect(await t.mutation(api.drafts.undo, { slug: SLUG, secret: ANA })).toBe(false);
    expect(await t.run(async (ctx) => (await ctx.db.query("drafts").collect())[0])).not.toHaveProperty("ready");
  });

  test("undoing after a change keeps the checked words", async () => {
    const t = app();
    await ask(t);
    const text = "Something else entirely that I typed by hand here";
    await publish(t, { text });
    await t.finishInProgressScheduledFunctions();
    vi.advanceTimersByTime(1);
    await t.finishInProgressScheduledFunctions();
    expect(await t.mutation(api.drafts.undo, { slug: SLUG, secret: ANA })).toBe(true);
    const back = (await draft(t))!;
    expect(back.text).toBe(text);
    const before = asked.length;
    expect(await publish(t, { text, title: back.title })).toBe("posted");
    expect(asked).toHaveLength(before);
  });

  test("a report can be taken back, and what it hid comes back", async () => {
    const t = app();
    const id = await posted(t);
    const all = [BEN, CAM, DEE];
    for (const secret of all) await t.mutation(api.posts.report, { post: id, secret });
    expect(await t.query(api.posts.thread, { id, secret: BEN, mature: true })).toBeNull();
    await t.mutation(api.posts.unreport, { post: id, secret: ANA });
    expect(await t.query(api.posts.thread, { id, secret: BEN, mature: true })).toBeNull();
    await t.mutation(api.posts.unreport, { post: id, secret: DEE });
    await t.mutation(api.posts.unreport, { post: id, secret: DEE });
    expect((await thread(t, id)).hidden).toBe(false);
    expect(await t.run(async (ctx) => (await ctx.db.get("posts", id))!.reports)).toBe(2);

    // What the app's owner hid stays hidden.
    await t.mutation(internal.posts.setHidden, { id, hidden: true });
    await t.mutation(api.posts.unreport, { post: id, secret: CAM });
    expect((await thread(t, id, ANA)).hidden).toBe(true);
    await t.mutation(internal.posts.setHidden, { id, hidden: false });

    await answer(t, id, BEN);
    const said = (await thread(t, id)).list[0]!.id;
    for (const secret of [CAM, DEE, ANA]) await t.mutation(api.posts.report, { answer: said, secret });
    expect(await thread(t, id)).toMatchObject({ list: [], answers: 0 });
    await t.mutation(api.posts.unreport, { answer: said, secret: ANA });
    expect(await thread(t, id)).toMatchObject({ list: [{ id: said }], answers: 1 });
  });
});

describe("two AI models", () => {
  test("the second one answers when the first is busy", async () => {
    vi.useRealTimers();
    const used: { model: string; chat_template_kwargs?: unknown }[] = [];
    vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
      used.push(JSON.parse(String(init.body)));
      return used.length === 1 ? new Response("busy", { status: 503 }) : Response.json({ choices: [{ message: { content: JSON.stringify({ verdict: "ok", topic: "work", names: [], title: "Boss texts at night" }) } }] });
    });
    const got = await askAi({ AI_URL: "https://ai.test", AI_MODEL: "small-gemma, big" }, checkTask(ASKED));
    expect(got.verdict).toBe("ok");
    expect(used.map((u) => u.model)).toEqual(["small-gemma", "big"]);
    expect(used.map((u) => u.chat_template_kwargs)).toEqual([{ enable_thinking: false }, undefined]);
  });
});

describe("voice", () => {
  const pass = (t: App, secret = ANA) => t.action(api.voice.pass, { secret });
  test("the browser gets a short pass and never the key", async () => {
    const t = app();
    expect(await t.query(api.voice.ready, {})).toBe(false);
    expect(await pass(t)).toEqual({ why: "busy" });
    vi.stubEnv("ASSEMBLYAI_API_KEY", "very-secret");
    const sent: { url: string; body: string }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      sent.push({ url, body: String(init.body) });
      return Response.json({ token: "short-pass", expires_in_seconds: 15 });
    });
    expect(await t.query(api.voice.ready, {})).toBe(true);
    expect(await pass(t)).toEqual({ token: "short-pass" });
    expect(sent[0]!.url).toContain("eu.assemblyai.com");
    expect(JSON.parse(sent[0]!.body)).toMatchObject({ product: "streaming", max_session_duration_seconds: VOICE_SECONDS });
    for (let i = 1; i < VOICE_PER_MINUTE; i++) await pass(t, secretOf(`v${i}`));
    expect(await pass(t, BEN)).toEqual({ why: "busy" });
    expect(sent).toHaveLength(VOICE_PER_MINUTE);
  });
  test("a refused key says busy", async () => {
    const t = app();
    vi.stubEnv("ASSEMBLYAI_API_KEY", "wrong");
    vi.stubGlobal("fetch", async () => new Response("no", { status: 401 }));
    expect(await pass(t)).toEqual({ why: "busy" });
  });
});

describe("reading out loud", () => {
  const listen = () => {
    vi.stubEnv("ASSEMBLYAI_API_KEY", "very-secret");
    const sent: { url: string; text: string; voice_id: string }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      sent.push({ url, ...JSON.parse(String(init.body)) });
      return new Response(new Uint8Array([1, 2, 3]));
    });
    return sent;
  };

  test("says a public question and answer as they are, in a voice that stays the same", async () => {
    const t = app();
    const post = await posted(t);
    await answer(t, post, BEN);
    const { list, title, text } = await thread(t, post);
    const sent = listen();
    const sound = await t.action(api.voice.say, { secret: CAM, answer: list[0]!.id });
    expect([...new Uint8Array(sound!)]).toEqual([1, 2, 3]);
    await t.action(api.voice.say, { secret: DEE, answer: list[0]!.id });
    await t.action(api.voice.say, { secret: CAM, post });
    expect(sent.map((s) => s.text)).toEqual([list[0]!.text, list[0]!.text, `${title}. ${text}`]);
    expect(sent[0]!.voice_id).toBe(sent[1]!.voice_id);
    // AssemblyAI doesn't train on what goes to its servers in Europe.
    for (const { url } of sent) expect(url).toContain("eu.assemblyai.com");
  });

  test("leaves it to the phone's voice when it isn't public, there's no key, it breaks or they had enough", async () => {
    const t = app();
    const post = await posted(t);
    const say = (secret = CAM) => t.action(api.voice.say, { secret, post });
    expect(await say()).toBeNull();
    const sent = listen();
    await t.run((ctx) => ctx.db.patch("posts", post, { state: "hidden" }));
    expect(await say()).toBeNull();
    expect(sent).toEqual([]);
    await t.run((ctx) => ctx.db.patch("posts", post, { state: "live" }));
    for (let i = 0; i < READS_PER_BROWSER; i++) {
      expect(await say()).not.toBeNull();
      if (i % 30 === 29) vi.advanceTimersByTime(60_000);
    }
    expect(await say()).toBeNull();
    expect(sent).toHaveLength(READS_PER_BROWSER);
    vi.stubGlobal("fetch", async () => new Response("no", { status: 500 }));
    expect(await say(DEE)).toBeNull();
  });
});

describe("venting", () => {
  const shape = (t: App, text = VENT, secret = ANA) => t.action(api.voice.shape, { secret, text });
  const ran = () => asked.map((a) => a.name).sort();

  test("turns a ramble into a post and keeps nothing", async () => {
    const t = app();
    expect(await shape(t)).toEqual({ post: VENTED });
    expect(ran()).toEqual(["check", "true", "vent"]);
    expect(await everything(t)).not.toContain("jacket");
  });
  test("a longer pass for venting", async () => {
    const t = app();
    vi.stubEnv("ASSEMBLYAI_API_KEY", "very-secret");
    let sent = "";
    vi.stubGlobal("fetch", async (_: string, init: RequestInit) => ((sent = String(init.body)), Response.json({ token: "short-pass" })));
    expect(await t.action(api.voice.pass, { secret: ANA, vent: true })).toEqual({ token: "short-pass" });
    expect(JSON.parse(sent)).toMatchObject({ max_session_duration_seconds: VENT_SECONDS });
  });
  test("made up facts and numbers are never handed back", async () => {
    const t = app();
    ai.true = { wrong: ["says she sold it"], all_true: false };
    expect(await shape(t)).toEqual({ why: "unshaped" });
    ai.true = { wrong: [], all_true: true };
    ai.vent = { post: VENTED.replace("3", "9") };
    asked = [];
    expect(await shape(t)).toEqual({ why: "unshaped" });
    expect(ran()).toEqual(["check", "vent", "vent"]);
  });
  test("danger is caught in what they said, before and after the AI sees it", async () => {
    const t = app();
    expect(await shape(t, "I want to kill myself and nobody would even notice it")).toMatchObject({ why: "stop" });
    expect(asked).toEqual([]);
    ai.check = { ...ai.check, verdict: "harmful" };
    expect(await shape(t)).toEqual({ why: "stop", kind: "harmful" });
  });
  test("too short, too many and a broken AI all say so", async () => {
    const t = app();
    expect(await shape(t, "um so yeah")).toEqual({ why: "short" });
    ai.down = true;
    let got: unknown;
    void shape(t).then((r) => (got = r));
    // It waits a moment before its second try, on the pretend clock.
    while (!got) await vi.advanceTimersByTimeAsync(500);
    expect(got).toEqual({ why: "unshaped" });
    ai.down = false;
    for (let i = 1; i < VENTS_PER_BROWSER; i++) await shape(t);
    expect(await shape(t)).toEqual({ why: "limit_you" });
    expect(await shape(t, VENT, BEN)).toEqual({ post: VENTED });
  });
});

describe("yours without an account", () => {
  test("a name finds your thread, and nobody else can take it", async () => {
    const t = app();
    const id = await posted(t);
    expect((await t.query(api.posts.byName, { name: "@Quiet_Otter_42", mature: true })).map((p) => p.id)).toEqual([id]);
    await ask(t, ASKED, BEN, secretOf("other"));
    expect(await t.mutation(api.drafts.publish, { slug: secretOf("other"), secret: BEN, name: NAME, look: PLAIN, title: TITLE, text: PUBLIC })).toBe("name_taken");
    expect(await t.mutation(api.drafts.publish, { slug: secretOf("other"), secret: BEN, name: "no spaces!", look: PLAIN, title: TITLE, text: PUBLIC })).toBe("name_bad");
  });

  test("only the writer can delete it, and the answers and votes go too", async () => {
    const t = app();
    const id = await posted(t);
    await answer(t, id, BEN);
    await t.mutation(api.answers.vote, { id: (await thread(t, id)).list[0]!.id, secret: CAM, helpful: true });
    expect(await t.mutation(api.posts.remove, { id, secret: BEN })).toBe(false);
    expect(await t.mutation(api.posts.remove, { id, secret: ANA })).toBe(true);
    await settle(t);
    expect(await t.run(async (ctx) => [...(await ctx.db.query("posts").collect()), ...(await ctx.db.query("answers").collect()), ...(await ctx.db.query("votes").collect()), ...(await ctx.db.query("vectors").collect())])).toEqual([]);
  });

  test("a private link opens one post to edit or delete, from any browser, and only that one", async () => {
    const t = app();
    const id = await posted(t);
    const key = (await thread(t, id, ANA)).key!;
    expect((await thread(t, id, BEN)).key).toBeNull();
    const asBen = (k: string) => t.query(api.posts.thread, { id, secret: BEN, key: k, mature: true });
    expect(await asBen(key)).toMatchObject({ mine: true, key });
    expect(await asBen("0".repeat(32))).toMatchObject({ mine: false, key: null });
    const other = (await seedOne(t))!;
    expect(await t.mutation(api.posts.remove, { id: other, secret: BEN, key })).toBe(false);
    expect(await t.mutation(api.posts.remove, { id, secret: BEN, key: "0".repeat(32) })).toBe(false);
    expect(await t.mutation(api.posts.remove, { id, secret: BEN, key })).toBe(true);
  });

  test("a change goes up only after the check, and the old words stay until then", async () => {
    const t = app();
    const id = await posted(t);
    const change = (more: object = {}) => t.mutation(api.posts.edit, { id, secret: ANA, title: TITLE, text: `${PUBLIC} again and again`, look: PLAIN, ...more });
    expect(await change({ secret: BEN })).toBe("gone");
    expect(await change({ text: `${PUBLIC} call 407 555 0199` })).toBe("private");
    ai.check = { ...ai.check, verdict: "harmful" };
    expect(await change()).toBe("checking");
    expect(await thread(t, id, ANA)).toMatchObject({ text: PUBLIC, checking: true });
    // Nobody else can tell that something is being changed.
    expect(await thread(t, id, BEN)).toMatchObject({ text: PUBLIC, checking: false, stop: null });
    await settle(t);
    expect(await thread(t, id, ANA)).toMatchObject({ text: PUBLIC, checking: false, stop: "harmful", edited: false });
    ai.check = { ...ai.check, verdict: "adult", topic: "money" };
    await change();
    await settle(t);
    expect(await thread(t, id, ANA)).toMatchObject({ text: `${PUBLIC} again and again`, topic: "money", mature: true, stop: null, edited: true });
    expect(await t.run(async (ctx) => (await ctx.db.query("vectors").collect()).length)).toBe(1);
  });

  test("a new look is saved at once with no AI, and an emptied title gets a new one", async () => {
    const t = app();
    const id = await posted(t);
    const before = asked.length;
    const look = { ...PLAIN, font: "sleek" as const };
    expect(await t.mutation(api.posts.edit, { id, secret: ANA, title: TITLE, text: PUBLIC, look })).toBe("saved");
    expect(await thread(t, id)).toMatchObject({ title: TITLE, look, edited: false });
    expect(asked).toHaveLength(before);
    ai.check = { ...ai.check, title: "Friend empties my gas tank" };
    expect(await t.mutation(api.posts.edit, { id, secret: ANA, title: "", text: PUBLIC, look })).toBe("checking");
    await settle(t);
    expect(await thread(t, id)).toMatchObject({ title: "Friend empties my gas tank", text: PUBLIC });
  });

  test("a question can't be changed into something its answers make unsafe", async () => {
    const t = app();
    const id = await posted(t);
    await answer(t, id, BEN, "Just have sex and it sorts itself out");
    const young = { id, secret: ANA, title: TITLE, text: `I'm 15 and ${PUBLIC}`, look: PLAIN };
    expect(await t.mutation(api.posts.edit, young)).toBe("danger");
    expect((await thread(t, id)).text).toBe(PUBLIC);
  });

  test("someone else's draft can't be read, answered, posted or thrown away", async () => {
    const t = app();
    await seed(t);
    await ask(t);
    expect(await draft(t, SLUG, BEN)).toBeNull();
    expect(await t.mutation(api.drafts.answer, { slug: SLUG, secret: BEN, index: 0, text: "I would do something here" })).toBe("gone");
    expect(await publish(t, { secret: BEN })).toBe("gone");
    await t.mutation(api.drafts.forget, { slug: SLUG, secret: BEN });
    expect(await draft(t)).not.toBeNull();
    await t.mutation(api.drafts.forget, { slug: SLUG, secret: ANA });
    expect(await draft(t)).toBeNull();
  });

  test("the secret and its code never leave the server", async () => {
    const t = app();
    const id = await posted(t);
    await answer(t, id, BEN);
    const owner = await t.run(async (ctx) => (await ctx.db.get("posts", id))!.owner!);
    const out = JSON.stringify([await thread(t, id), await t.query(api.posts.byName, { name: NAME, mature: true }), await t.query(api.posts.mine, { secret: ANA }), await t.query(api.search.instant, { text: "borrowing car", mature: true })]);
    expect(out).not.toContain(owner);
    expect(await everything(t)).not.toContain(ANA);
  });

  test("a draft nobody posts is deleted within a day", async () => {
    const t = app();
    await ask(t);
    vi.advanceTimersByTime(24 * 60 * 60 * 1000);
    await t.mutation(internal.drafts.sweep, {});
    expect(await draft(t)).toBeNull();
  });
});

describe("answers", () => {
  test("one vote per browser, which can change or be taken back, and none on your own", async () => {
    const t = app();
    const post = await posted(t);
    await answer(t, post, BEN);
    const id = (await thread(t, post)).list[0]!.id;
    const vote = async (secret: string, helpful: boolean) => {
      await t.mutation(api.answers.vote, { id, secret, helpful });
      return await t.run(async (ctx) => { const a = (await ctx.db.get("answers", id))!; return [a.helpful, a.notHelpful]; });
    };
    expect(await vote(CAM, true)).toEqual([1, 0]);
    expect(await vote(CAM, false)).toEqual([0, 1]);
    expect(await vote(CAM, false)).toEqual([0, 0]);
    expect(await vote(BEN, true)).toEqual([0, 0]);
  });

  test("a summary comes with the first answer, changes with the next ones, and is made again when one is deleted", async () => {
    const t = app();
    const post = await posted(t);
    for (const [i, who] of [BEN, CAM, DEE].entries()) {
      await answer(t, post, who);
      expect((await thread(t, post)).summary).toEqual({ text: "Say it plainly, and soon.", answers: i + 1 });
    }
    const mine = (await thread(t, post, DEE)).list.find((a) => a.mine)!;
    await t.mutation(api.answers.remove, { id: mine.id, secret: CAM });
    expect((await thread(t, post)).answers).toBe(3);
    await t.mutation(api.answers.remove, { id: mine.id, secret: DEE });
    expect(await thread(t, post)).toMatchObject({ answers: 2, summary: null });
    await settle(t);
    expect((await thread(t, post)).summary).toMatchObject({ answers: 2 });
  });

  test("a summary is dropped when it's unsafe, or when an answer goes while it's being written", async () => {
    const t = app();
    const post = await posted(t);
    ai.summary = { summary: "They say to call 407 555 0199." };
    for (const who of [BEN, CAM, DEE]) await answer(t, post, who);
    const seen = await thread(t, post, DEE);
    expect(seen).toMatchObject({ answers: 3, summary: null });
    const used = seen.list.map((a) => a.id);
    await t.run((ctx) => ctx.db.delete("answers", used[0]!));
    await t.mutation(internal.answers.saveSummary, { post, text: "Old words.", mature: false, used });
    expect((await thread(t, post)).summary).toBeNull();
  });

  test("names in an answer are cut to a letter, and only a celebrity both checks agree on stays", async () => {
    const t = app();
    const post = await posted(t);
    ai.answer = { verdict: "ok", answers: true, names: ["Jordan", "Taylor Swift", "Chris Brownlee"], famous: ["Taylor Swift", "Chris Brownlee"] };
    await answer(t, post, BEN, "Tell Jordan what Taylor Swift would say, and ask Chris Brownlee too");
    expect((await thread(t, post)).list[0]!.text).toBe("Tell J. what Taylor Swift would say, and ask C. B. too");
    expect(await everything(t)).not.toMatch(/Jordan|Brownlee/);
  });

  test("an answer that ignores the question stays private and is deleted within a day", async () => {
    const t = app();
    const post = await posted(t);
    ai.answer = { verdict: "ok", answers: false };
    await t.mutation(api.answers.add, { post, secret: BEN, text: "Bananas are my favourite fruit" });
    vi.advanceTimersByTime(1);
    await t.finishInProgressScheduledFunctions();
    expect(await thread(t, post)).toMatchObject({ list: [], answers: 0, waiting: [{ stop: "off_topic" }] });
    vi.advanceTimersByTime(24 * 60 * 60 * 1000);
    await t.finishInProgressScheduledFunctions();
    expect((await thread(t, post)).waiting).toEqual([]);
  });

  test("three different people reporting hides it, one person three times doesn't", async () => {
    const t = app();
    const post = await posted(t);
    for (let i = 0; i < 3; i++) await t.mutation(api.posts.report, { post, secret: BEN });
    expect(await thread(t, post)).not.toBeNull();
    await t.mutation(api.posts.report, { post, secret: CAM });
    await t.mutation(api.posts.report, { post, secret: DEE });
    expect(await t.query(api.posts.thread, { id: post, secret: BEN, mature: true })).toBeNull();
    expect((await t.query(api.posts.mine, { secret: ANA }))[0]).toMatchObject({ hidden: true });
    // Its writer can still open it, and delete it.
    expect(await thread(t, post, ANA)).toMatchObject({ hidden: true, mine: true });
    expect(await t.mutation(api.posts.remove, { id: post, secret: ANA })).toBe(true);
  });
});

describe("mature content", () => {
  /** Someone who turned it off. */
  const OFF = secretOf("off");
  const lists = async (t: App, mature: boolean) => ({
    feed: (await t.query(api.posts.feed, { mature, paginationOpts: { numItems: 10, cursor: null } })).page.length,
    topic: (await t.query(api.posts.feed, { mature, topic: "friends", paginationOpts: { numItems: 10, cursor: null } })).page.length,
    name: (await t.query(api.posts.byName, { name: NAME, mature })).length,
    instant: (await t.query(api.search.instant, { text: "borrowing car", mature })).length,
    meaning: (await t.action(api.search.meaning, { text: "a friend takes my vehicle", secret: OFF, mature }))!.posts.length,
  });

  test("mature questions go up, and turning them off hides them everywhere", async () => {
    const t = app();
    ai.check = { ...ai.check, verdict: "adult" };
    const id = await posted(t);
    expect(await lists(t, true)).toEqual({ feed: 0, topic: 1, name: 1, instant: 1, meaning: 1 });
    expect(await lists(t, false)).toEqual({ feed: 0, topic: 0, name: 0, instant: 0, meaning: 0 });
    expect(await t.query(api.posts.thread, { id, secret: OFF, mature: false })).toBe("mature");
    expect(await t.action(api.search.like, { id, mature: false })).toEqual([]);
    expect((await thread(t, id)).mature).toBe(true);
    // Whoever wrote it can always open it.
    expect((await thread(t, id, ANA, false)).mine).toBe(true);
  });

  test("a mature question reaches the main page only while enough people like it", async () => {
    const t = app();
    ai.check = { ...ai.check, verdict: "adult" };
    const id = await posted(t);
    const vote = (n: number, up: boolean | null) => t.mutation(api.posts.vote, { id, secret: secretOf(`fan${n}`), up });
    for (let i = 1; i < POPULAR_SCORE; i++) await vote(i, true);
    expect((await lists(t, true)).feed).toBe(0);
    await vote(POPULAR_SCORE, true);
    expect((await lists(t, true)).feed).toBe(1);
    expect((await lists(t, false)).feed).toBe(0);
    await vote(1, false);
    expect((await lists(t, true)).feed).toBe(0);
  });

  test("changing the words by hand doesn't lose the label", async () => {
    const t = app();
    await ask(t);
    ai.check = { ...ai.check, verdict: "adult" };
    await publish(t, { text: `${PUBLIC} Please help me out.` });
    await settle(t);
    expect((await t.query(api.posts.mine, { secret: ANA }))[0]).toMatchObject({ mature: true });
  });

  test("a mature answer, and a summary made from one, are left out when it's off", async () => {
    const t = app();
    const id = await posted(t);
    await answer(t, id, BEN);
    await answer(t, id, CAM);
    ai.answer = { verdict: "adult", answers: true };
    await answer(t, id, DEE, "Have a drink together and talk it out");
    ai.answer = { verdict: "ok", answers: true };
    const old = await thread(t, id, OFF, true);
    expect(old.list).toHaveLength(3);
    expect(old.leftOut).toBe(0);
    const young = await thread(t, id, OFF, false);
    expect(young.list).toHaveLength(2);
    expect(young).toMatchObject({ leftOut: 1, summary: null });
    expect(JSON.stringify(young)).not.toContain("drink");
  });

  test("clear words decide on their own when the AI misses them", async () => {
    const t = app();
    await ask(t, `${ASKED} and we were both drunk when it started`);
    expect(await publish(t, { text: `${PUBLIC} and we were both drunk when it started` })).toBe("posted");
    expect((await t.query(api.posts.mine, { secret: ANA }))[0]).toMatchObject({ mature: true });

    await ask(t, ASKED, BEN, secretOf("other"));
    await t.mutation(api.drafts.publish, { slug: secretOf("other"), secret: BEN, name: "brave_kite_11", look: PLAIN, title: TITLE, text: PUBLIC });
    await settle(t);
    const post = (await t.query(api.posts.mine, { secret: BEN }))[0]!;
    expect(post.mature).toBe(false);
    await answer(t, post.id, CAM, "Smoke some weed with them and relax about it");
    expect(await thread(t, post.id, DEE, false)).toMatchObject({ list: [], leftOut: 1 });
  });

  test("sex and someone under 18 never meet, not in a question and not between a question and its answer", async () => {
    const t = app();
    expect(await ask(t, "I'm 15 and my boyfriend wants to have sex, what should I do")).toEqual({ ok: false, why: "danger", kind: "minor" });
    await ask(t, `I'm 16 now. ${ASKED}`);
    expect(await publish(t, { text: `I'm 16 now. ${PUBLIC}` })).toBe("posted");
    const post = (await t.query(api.posts.mine, { secret: ANA }))[0]!;
    await settle(t);
    const say = (text: string) => t.mutation(api.answers.add, { post: post.id, secret: BEN, text });
    expect(await say("Just have sex and it will sort itself out")).toBe("danger");
    expect(await say("Tell them you need gas money first")).toBeNull();
  });

  test("anyone can ask and answer, and nobody who turned it off is handed a mature question", async () => {
    const t = app();
    ai.check = { ...ai.check, verdict: "adult" };
    const id = await posted(t);
    ai.check = { ...ai.check, verdict: "ok" };
    const offered = async (secret: string, mature: boolean) => {
      const slug = secretOf(`${secret.slice(0, 3)}${mature}`);
      expect(await t.mutation(api.drafts.start, { slug, secret, text: ASKED, mature })).toEqual({ ok: true });
      await settle(t);
      return (await draft(t, slug, secret))!.three;
    };
    // With no disguise at all, even the one about the same thing is better than nothing.
    ai.disguise = {};
    expect(await offered(BEN, true)).toContain(PUBLIC);
    expect(await offered(OFF, false)).not.toContain(PUBLIC);
    expect(await answer(t, id, CAM)).toBeNull();
  });
});

describe("popular ones on top", () => {
  const top = async (t: App) => (await t.query(api.posts.feed, { mature: true, paginationOpts: { numItems: 10, cursor: null } })).page.map((p) => [p.id, p.votes]);
  const vote = (t: App, id: Id<"posts">, secret: string, up: boolean | null) => t.mutation(api.posts.vote, { id, secret, up });

  test("an upvote moves a post up, counts once per browser and can be taken back", async () => {
    const t = app();
    await seed(t, 3);
    const [[newest], , [oldest]] = (await top(t)) as [[Id<"posts">, number], unknown, [Id<"posts">, number]];
    await vote(t, oldest, BEN, true);
    await vote(t, oldest, BEN, true);
    expect((await top(t))[0]).toEqual([oldest, 1]);
    expect((await t.query(api.posts.touched, { secret: BEN })).up).toEqual([oldest]);
    expect((await t.query(api.posts.touched, { secret: CAM })).up).toEqual([]);
    await vote(t, oldest, BEN, null);
    await vote(t, oldest, BEN, null);
    expect((await top(t))[0]).toEqual([newest, 0]);
  });

  test("a downvote sinks a post, and changing your mind counts once", async () => {
    const t = app();
    await seed(t, 2);
    const [newest, oldest] = (await top(t)).map(([id]) => id) as [Id<"posts">, Id<"posts">];
    await vote(t, newest, BEN, false);
    await vote(t, newest, BEN, false);
    expect(await top(t)).toEqual([[oldest, 0], [newest, -1]]);
    expect(await t.query(api.posts.touched, { secret: BEN })).toMatchObject({ up: [], down: [newest] });
    await vote(t, newest, BEN, true);
    expect(await top(t)).toEqual([[newest, 1], [oldest, 0]]);
    await vote(t, newest, BEN, null);
    expect(await top(t)).toEqual([[newest, 0], [oldest, 0]]);
  });

  test("a new post isn't buried under an old favourite forever", async () => {
    const t = app();
    const old = (await seedOne(t))!;
    for (const who of [BEN, CAM, DEE]) await vote(t, old, who, true);
    vi.advanceTimersByTime(3 * 24 * 60 * 60 * 1000);
    const fresh = await posted(t);
    expect((await top(t)).map(([id]) => id)).toEqual([fresh, old]);
  });

  test("you can't vote on your own, and votes go when the post does", async () => {
    const t = app();
    const id = await posted(t);
    await vote(t, id, ANA, true);
    expect((await thread(t, id)).votes).toBe(0);
    await vote(t, id, BEN, true);
    expect((await thread(t, id)).votes).toBe(1);
    await t.mutation(api.posts.remove, { id, secret: ANA });
    await settle(t);
    expect(await t.run((ctx) => ctx.db.query("postVotes").collect())).toEqual([]);
  });
});

describe("one connection with many browsers", () => {
  const IP = "203.0.113.7";
  const at = (t: App, ip = IP) => t.withRequestMetadata({ ip, userAgent: "test" }) as unknown as App;

  test("runs out of questions, and others don't", async () => {
    const t = app();
    const most = QUESTIONS_PER_BROWSER * BROWSERS_PER_CONNECTION;
    for (let i = 0; i < most; i++) {
      expect(await at(t).mutation(api.drafts.start, { slug: secretOf(`s${i}`), secret: secretOf(`b${i}`), text: ASKED, mature: true })).toEqual({ ok: true });
      if (i % 40 === 39) vi.advanceTimersByTime(60_000);
    }
    const next = (ip: string, slug: string) => at(t, ip).mutation(api.drafts.start, { slug: secretOf(slug), secret: secretOf(slug), text: ASKED, mature: true });
    expect(await next(IP, "again")).toEqual({ ok: false, why: "limit_you" });
    expect(await next("198.51.100.4", "other")).toEqual({ ok: true });
  });

  test("can't hide a post alone, and nobody can hide a starter", async () => {
    const t = app();
    const post = await posted(t);
    for (const secret of [BEN, CAM, DEE, secretOf("eve")]) await at(t).mutation(api.posts.report, { post, secret });
    expect(await t.run(async (ctx) => (await ctx.db.get("posts", post))!.reports)).toBe(1);
    await at(t, "198.51.100.4").mutation(api.posts.report, { post, secret: BEN });
    expect((await thread(t, post)).hidden).toBe(false);

    const id = (await seedOne(t))!;
    for (const [i, secret] of [BEN, CAM, DEE, ANA].entries()) await at(t, `198.51.100.${i}`).mutation(api.posts.report, { post: id, secret });
    expect((await thread(t, id)).hidden).toBe(false);
  });

  test("the address is never stored, and the value behind its code is gone the next day", async () => {
    const t = app();
    await at(t).mutation(api.drafts.start, { slug: SLUG, secret: ANA, text: ASKED, mature: true });
    expect(await t.run(async (ctx) => (await ctx.db.query("salts").collect()).length)).toBe(1);
    expect(await everything(t)).not.toContain(IP);
    vi.advanceTimersByTime(24 * 60 * 60 * 1000);
    await t.mutation(internal.drafts.sweep, {});
    expect(await t.run((ctx) => ctx.db.query("salts").collect())).toEqual([]);
  });
});

describe("finding", () => {
  test("a model nobody has measured never claims a match", async () => {
    const t = app();
    vi.stubEnv("AI_EMBEDDER", "some-new-model");
    elsewhere();
    await seed(t);
    expect(await t.action(api.search.meaning, { text: "my friend borrows my things", secret: ANA, mature: true })).toMatchObject({ close: false, posts: [{}, {}, {}] });
    // Asking still gets real ones next to theirs.
    await ask(t);
    expect((await draft(t))!.three.filter((x) => x.startsWith("Starter"))).toHaveLength(2);
  });

  test("words alone still find posts when there's no embedding", async () => {
    const t = app();
    vi.stubEnv("AI_EMBEDDER", "");
    await seed(t, 2);
    expect(await t.query(api.search.instant, { text: "friend borrows", mature: true })).toHaveLength(2);
    await ask(t);
    expect((await draft(t))!.three).toHaveLength(3);
  });

  test("starters keep their credit and are never added twice", async () => {
    const t = app();
    expect(await seed(t)).toBe(4);
    expect(await seed(t)).toBe(0);
    const page = await t.query(api.posts.feed, { mature: true, paginationOpts: { numItems: 10, cursor: null } });
    expect(page.page).toHaveLength(4);
    expect(page.page.every((p) => p.source?.author === "Someone" && p.name === null)).toBe(true);
  });

  test("a starter can be taken down when its author asks", async () => {
    const t = app();
    await seed(t, 2);
    expect(await t.mutation(internal.starters.drop, { url: "https://site.test/q/1" })).toBe(true);
    expect(await t.mutation(internal.starters.drop, { url: "https://site.test/q/1" })).toBe(false);
    await settle(t);
    expect(await t.run(async (ctx) => [(await ctx.db.query("posts").collect()).length, (await ctx.db.query("answers").collect()).length])).toEqual([1, 1]);
  });

  test("your own posts aren't offered back to you as someone else's", async () => {
    const t = app();
    await posted(t);
    await ask(t, ASKED, ANA, secretOf("again"));
    expect((await draft(t, secretOf("again")))!.three).not.toContain(PUBLIC);
  });
});

test("each browser gets a few questions a day, and others aren't affected", async () => {
  // The limit's day starts at a random time, and all these questions take over an hour of pretend time. This starts the day now.
  const random = vi.spyOn(Math, "random").mockReturnValue(0);
  const t = app();
  for (let i = 0; i < QUESTIONS_PER_BROWSER; i++) expect(await ask(t, ASKED, ANA, secretOf(`s${i}`))).toEqual({ ok: true });
  expect(await ask(t, ASKED, ANA, secretOf("more"))).toEqual({ ok: false, why: "limit_you" });
  expect(await ask(t, ASKED, BEN, secretOf("ben1"))).toEqual({ ok: true });
  random.mockRestore();
  // It asks more than twenty times.
}, 20_000);

describe("when the first AI is slow", () => {
  const env = { AI_URL: "https://ai.test", AI_MODEL: "first,second" };
  const task = { name: "x", rules: "", data: "", schema: {}, read: (r: Record<string, unknown>) => (r.by as string) ?? null };
  /** What each model does: seconds until it answers, and with what. Returns who won, when, and who was told to stop. */
  async function race(first: [number, number?], second: [number, number?]) {
    const began = Date.now();
    const started: Record<string, number> = {};
    const stopped: string[] = [];
    vi.stubGlobal("fetch", (_: string, init: RequestInit) => {
      const { model } = JSON.parse(String(init.body)) as { model: "first" | "second" };
      started[model] = (Date.now() - began) / 1000;
      const [seconds, status = 200] = { first, second }[model];
      return new Promise<Response>((done, fail) => {
        const answer = setTimeout(() => done(status === 200 ? Response.json({ choices: [{ message: { content: JSON.stringify({ by: model }) } }] }) : new Response("daily allocation", { status })), seconds * 1000);
        init.signal!.addEventListener("abort", () => (clearTimeout(answer), stopped.push(model), fail(new Error("stopped"))));
      });
    });
    let got: { by: unknown; after: number } | undefined;
    void askAi(env, task).then((by) => (got = { by, after: (Date.now() - began) / 1000 }), (e: { code: string }) => (got = { by: e.code, after: (Date.now() - began) / 1000 }));
    while (!got) await vi.advanceTimersByTimeAsync(100);
    return { ...got, started, stopped: [...new Set(stopped)] };
  }
  test("the second one stays out of it when the first is quick", async () =>
    expect(await race([2], [1])).toMatchObject({ by: "first", after: 2, started: { first: 0 } }));
  test("the first one keeps going, so an answer that's almost done isn't lost", async () =>
    expect(await race([6], [4])).toMatchObject({ by: "first", after: 6, started: { first: 0, second: 5 }, stopped: expect.arrayContaining(["second"]) }));
  test("whoever is done first counts, and the other one is told to stop", async () =>
    expect(await race([20], [2])).toMatchObject({ by: "second", after: 7, stopped: expect.arrayContaining(["first"]) }));
  test("one that breaks doesn't take the other with it", async () => {
    expect(await race([8], [1, 500])).toMatchObject({ by: "first", after: 8 });
    expect(await race([6, 500], [3])).toMatchObject({ by: "second", after: 8 });
  });
  test("when both fail it says why, and nobody asks again once the free AI is used up", async () => {
    expect(await race([6, 429], [2, 500])).toMatchObject({ by: "used_up" });
    expect(await race([1, 429], [1])).toMatchObject({ by: "used_up", started: { first: 0 } });
    expect((await race([1, 429], [1])).started).not.toHaveProperty("second");
  });
});

describe("only disguises that kept everything", () => {
  beforeEach(elsewhere);
  test("when none fits, the AI writes again and is told what was wrong", async () => {
    const t = app();
    await seed(t);
    // The first ones put them on the other side. The ones written after that are fine.
    ai.kinds = (texts) => texts.map((x) => ({ about: MADE.includes(x) ? [] : ["money"], choice: "confront", want: "stop", side: x === DISGUISE ? "me" : "them", real: true }));
    const pretend = globalThis.fetch;
    let sets = 0;
    vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
      if (String(init.body).includes('"name":"disguise"')) ai.disguise = wrote(sets++ < 3 ? DISGUISE : SECOND);
      return pretend(url, init);
    });
    await ask(t);
    const { three } = (await draft(t))!;
    expect(three).toContain(SECOND);
    expect(three).not.toContain(DISGUISE);
    const written = asked.filter((a) => a.name === "disguise").map((a) => JSON.parse(a.data));
    expect(written).toHaveLength(4);
    expect("fix" in written[0]).toBe(false);
    expect(written[3].fix).toEqual([expect.stringContaining("It changed who did what")]);
    expect(written[0].keep).toContain("how much is at stake: money that matters, trust, or a friendship");
  });

  test("and when four more tries are no better, they get three real ones and no reveal", async () => {
    const t = app();
    await seed(t);
    ai.score = () => 3;
    const told = listenIn();
    await ask(t);
    const { three } = (await draft(t))!;
    expect(three.filter((x) => x.startsWith("Starter"))).toHaveLength(3);
    expect(asked.filter((a) => a.name === "disguise")).toHaveLength(5);
    expect(told).toEqual(["disguise_unfit"]);
  });

  test("a real post they just saw comes after the ones they haven't", async () => {
    const t = app();
    await seed(t);
    const posts = await t.run((ctx) => ctx.db.query("posts").collect());
    const seen = posts.slice(0, 3).map((p) => p._id as string);
    await t.mutation(api.drafts.start, { slug: SLUG, secret: ANA, text: ASKED, mature: true, seen: [...seen, "not an id"] });
    await settle(t);
    const { three } = (await draft(t))!;
    expect(three).toContain(posts[3]!.text);
    expect(three.filter((x) => x.startsWith("Starter"))).toHaveLength(2);
    // The list is only needed while the three are picked.
    expect((await t.run((ctx) => ctx.db.query("drafts").first()))!.seen).toBeUndefined();
  });

  test("the next disguise is set somewhere else than the last few", async () => {
    const t = app();
    await seed(t);
    await ask(t);
    const [used] = (await t.run((ctx) => ctx.db.query("recent").first()))!.lives;
    expect(used).toEqual(expect.any(String));
    asked = [];
    await ask(t, ASKED, BEN, secretOf("other"));
    const lives = asked.filter((a) => a.name === "disguise").flatMap((a) => JSON.parse(a.data).parts_of_life as string[]);
    expect(lives.length).toBeGreaterThan(0);
    expect(lives).not.toContain(used);
  });

});

describe("two questions after the reveal", () => {
  const tell = (t: App, about: "coming" | "fits", yes: boolean) => t.mutation(api.drafts.tell, { slug: SLUG, secret: ANA, about, yes });
  const totals = (t: App) => t.run(async (ctx) => (await ctx.db.query("reveals").first()) ?? null);
  test("one tap each, only totals are kept, and nothing shows before ten people answered", async () => {
    const t = app();
    await ask(t);
    // Nothing to answer before the reveal.
    await tell(t, "coming", false);
    expect(await totals(t)).toBeNull();
    await t.mutation(api.drafts.answer, { slug: SLUG, secret: ANA, index: 0, text: "Say it once, clearly and kindly" });
    await tell(t, "coming", false);
    await tell(t, "coming", true);
    await tell(t, "fits", true);
    expect(await totals(t)).toMatchObject({ count: 1, surprised: 1, fit: 1 });
    expect((await totals(t))!.expected).toBeUndefined();
    expect((await draft(t))!.said).toEqual({ coming: false, fits: true });
    expect(await t.mutation(api.drafts.tell, { slug: SLUG, secret: BEN, about: "fits", yes: false })).toBeNull();
    expect((await totals(t))!.unfit).toBeUndefined();
    expect(await t.query(api.live.reveals, {})).toEqual({ count: 1, last: expect.any(Number) });
    await t.run(async (ctx) => ctx.db.patch("reveals", (await ctx.db.query("reveals").first())!._id, { surprised: 7, expected: 3 }));
    expect(await t.query(api.live.reveals, {})).toEqual({ count: 1, last: expect.any(Number), coming: { yes: 3, of: 10 } });
  });
});

describe("worth reading", () => {
  const WEB = [
    { url: "https://www.helpguide.org/relationships/boundaries", title: "Setting healthy boundaries in relationships", description: "x" },
    { url: "https://spam.test/buy", title: "Buy this course on boundaries", description: "x" },
    { url: "https://greatergood.berkeley.edu/article/item/how_to_ask", title: "How to ask for what you need", description: "x" },
  ];
  function firecrawl(status = 200) {
    const [pretend, sent]: [typeof fetch, string[]] = [globalThis.fetch, []];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      if (!url.startsWith("https://api.firecrawl.dev/v2/search")) return pretend(url, init);
      sent.push(String(init.body));
      return Response.json({ success: status === 200, data: { web: WEB } }, { status });
    });
    return sent;
  }
  const reveal = async (t: App, slug = SLUG, secret = ANA) => {
    await ask(t, ASKED, secret, slug);
    await t.mutation(api.drafts.answer, { slug, secret, index: 0, text: "Say it once, clearly and kindly" });
    await settle(t);
    return (await draft(t, slug, secret))!.reveal!;
  };

  test("two links from trusted sites, found with our own words and kept for the next person", async () => {
    vi.stubEnv("FIRECRAWL_API_KEY", "fc-test");
    const sent = firecrawl();
    const t = app();
    expect((await reveal(t)).reading).toEqual([
      { url: "https://www.helpguide.org/relationships/boundaries", title: "Setting healthy boundaries in relationships", site: "helpguide.org" },
      { url: "https://greatergood.berkeley.edu/article/item/how_to_ask", title: "How to ask for what you need", site: "greatergood.berkeley.edu" },
    ]);
    expect(sent).toHaveLength(1);
    expect(JSON.parse(sent[0]!).query).toBe("how to bring up a problem with someone, asking someone to stop");
    for (const word of ["Maya", "Northgate", "car", "gas", "kitchen", "kindly"]) expect(sent[0]).not.toContain(word);
    expect((await reveal(t, secretOf("again"), BEN)).reading).toHaveLength(2);
    expect(sent).toHaveLength(1);
    // After 30 days it's looked up again.
    vi.advanceTimersByTime(31 * 86_400_000);
    expect((await draft(t, secretOf("again"), BEN))?.reveal?.reading ?? []).toEqual([]);
  });

  test("without a key nothing is asked and nothing is shown", async () => {
    const sent = firecrawl();
    const t = app();
    expect((await reveal(t)).reading).toEqual([]);
    vi.stubEnv("FIRECRAWL_API_KEY", "none");
    expect((await reveal(t, secretOf("again"), BEN)).reading).toEqual([]);
    expect(sent).toEqual([]);
  });

  test("when the search fails the reveal is the same without it, and Sentry hears", async () => {
    vi.stubEnv("FIRECRAWL_API_KEY", "fc-test");
    firecrawl(500);
    const told = listenIn();
    const t = app();
    expect(await reveal(t)).toMatchObject({ reading: [], yours: YOURS, swaps: SWAPS });
    expect(told).toEqual(["reading_broke"]);
  });
});

test("what people posted here comes apart from the starters, so it can be shown first", async () => {
  const t = app();
  await seed(t, 2);
  await posted(t);
  const feed = async (starters: boolean) => (await t.query(api.posts.feed, { mature: false, starters, paginationOpts: { numItems: 12, cursor: null } })).page;
  expect((await feed(false)).map((p) => p.source)).toEqual([null]);
  expect((await feed(true)).map((p) => p.text.startsWith("Starter"))).toEqual([true, true]);
});

test("a starter's placeholder summary goes in without AI, and never over one made from a newer answer", async () => {
  const t = app();
  await seed(t, 1);
  const post = (await t.run((ctx) => ctx.db.query("posts").first()))!;
  const place = (text: string) => t.mutation(internal.starters.summaries, { list: [{ url: starter(1).source.url, text, answers: 1 }] });
  const before = asked.length;
  expect(await place("Say no.")).toBe(1);
  expect(await place("Say no.")).toBe(0);
  expect((await thread(t, post._id)).summary).toEqual({ text: "Say no.", answers: 1 });
  expect(asked).toHaveLength(before);
  await answer(t, post._id, BEN);
  expect((await thread(t, post._id)).summary).toEqual({ text: "Say it plainly, and soon.", answers: 2 });
  expect(await place("Say no again.")).toBe(0);
});

test("a starter that's already there gets its new words, and its answers and summary too", async () => {
  const t = app();
  const first = { ...starter(1), text: "Starter my friend Dave borrows my things", summary: "Most say talk to Dave.", answers: [{ ...starter(1).answers[0]!, text: "Tell Dave no." }] };
  await t.action(internal.starters.add, { starters: [first] });
  expect(await t.action(internal.starters.add, { starters: [{ ...first, text: "Starter my friend D. borrows my things", summary: "Most say talk to D.", answers: [{ ...first.answers[0]!, text: "Tell D. no." }] }] })).toBe(0);
  const [post] = await t.run((ctx) => ctx.db.query("posts").collect());
  expect(post).toMatchObject({ text: "Starter my friend D. borrows my things", summary: { text: "Most say talk to D.", answers: 1 } });
  expect((await t.run((ctx) => ctx.db.query("answers").collect())).map((a) => a.text)).toEqual(["Tell D. no."]);
});

test("an older version can be put back: everything newer is taken out of the data, and nothing anyone posted", async () => {
  const t = app();
  elsewhere();
  [ai.disguise, ai.score] = [wrote(DISGUISE), (p) => (p === DISGUISE ? 5 : 2)];
  await seed(t);
  await ask(t);
  const mine = (await draft(t))!.three.indexOf(DISGUISE);
  await t.mutation(api.drafts.answer, { slug: SLUG, secret: ANA, index: (mine + 1) % 3, text: "I would ask them to pay half" });
  await settle(t);
  await t.mutation(api.drafts.answer, { slug: SLUG, secret: ANA, index: mine, text: "Say it once, clearly and kindly" });
  await t.mutation(api.drafts.tell, { slug: SLUG, secret: ANA, about: "coming", yes: false });
  await t.run((ctx) => ctx.db.insert("reading", { key: "confront stop", links: [], at: 1 }));
  const posts = await t.run((ctx) => ctx.db.query("posts").collect());
  expect(await t.mutation(internal.back.strip, {})).toBe(4);
  expect(await t.run((ctx) => ctx.db.query("recent").collect())).toEqual([]);
  const [row, kept] = await t.run(async (ctx) => [await ctx.db.query("reveals").first(), await ctx.db.query("drafts").first()] as const);
  expect(Object.keys(row!).sort()).toEqual(["_creationTime", "_id", "count", "last"]);
  expect(Object.keys(kept!).sort()).toEqual(["_creationTime", "_id", "deleteAt", "owner", "picked", "ready", "second", "slug", "step", "text"]);
  expect(Object.keys(kept!.ready!).sort()).toEqual(["embedding", "mature", "names", "shortened", "text", "three", "title", "topic", "typed"]);
  expect(kept!.ready!.three.filter((x) => "mine" in x)).toEqual([{ mine: DISGUISE }]);
  expect(await t.run((ctx) => ctx.db.query("reading").collect())).toEqual([]);
  expect(await t.run((ctx) => ctx.db.query("posts").collect())).toEqual(posts);
  // And the draft still works with the old code's idea of it.
  expect((await draft(t))!.reveal).toMatchObject({ advice: "Say it once, clearly and kindly", fits: false });
});
