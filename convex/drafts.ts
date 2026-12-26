import { v } from "convex/values";
import { ask, AiError, unchecked } from "../shared/ai";
import { closeOnes } from "../shared/closeness";
import { addsOptions, echoes, giveaways, hasName, isMash, isTheirAdvice, isWorn, sameNumbers, samePeople, shortenNames, withoutCode } from "../shared/disguise";
import { fits, hides, isLike, setsOfLives, type Kind } from "../shared/kinds";
import { EDITS_PER_QUESTION, HOLD_MS, KEEP_DRAFT_MS, QUESTION_MAX, QUESTION_MIN_WORDS, REWORDS_PER_QUESTION } from "../shared/limits";
import { cleanName, hasPhone, isName, isSuggested } from "../shared/names";
import { pickSimilar } from "../shared/rank";
import { findDanger, hasContact, isCruel, isMature, type Danger } from "../shared/safety";
import { checkTask, disguiseTask, keptTask, kindsTask, nameTask, passes, rewordTask, sureOf, swapsTask, yoursTask, type Swap } from "../shared/tasks";
import { tidy, words } from "../shared/words";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { env, internalAction, internalMutation, internalQuery, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { addAnswer, type Refused } from "./answers";
import { take } from "./limits";
import { watch } from "./late";
import { countReveal } from "./live";
import { numbersFor } from "./numbers";
import { checkSecret, ownerOf, today } from "./people";
import { oneLine, saveVector, titleFor, unfit, type Unfit } from "./posts";
import { trouble, type Against, type Why } from "./report";
import { look, stop, topic } from "./schema";
import { find, type Found } from "./search";

const bySlug = (ctx: QueryCtx, slug: string) =>
  ctx.db.query("drafts").withIndex("by_slug", (q) => q.eq("slug", slug)).unique();

type StartResult = { ok: true } | { ok: false; why: "short" | "long" | "spam" | "private" | "limit_you" | "limit_all" | "busy" } | { ok: false; why: "danger"; kind: Danger };

export const start = mutation({
  args: { slug: v.string(), secret: v.string(), text: v.string(), mature: v.boolean() },
  handler: async (ctx, args): Promise<StartResult> => {
    checkSecret(args.slug);
    const owner = await ownerOf(args.secret);
    const text = tidy(args.text);
    // Danger comes before everything, even the length check. Nothing is stored.
    const kind = findDanger(text);
    if (kind) return { ok: false, why: "danger", kind };
    if (words(text).length < QUESTION_MIN_WORDS) return { ok: false, why: "short" };
    if (text.length > QUESTION_MAX) return { ok: false, why: "long" };
    if (isMash(text)) return { ok: false, why: "spam" };
    if (hasContact(text)) return { ok: false, why: "private" };
    if (await bySlug(ctx, args.slug)) throw new Error("bad id");
    const limit = await take(ctx, "questions", owner);
    if (limit !== "ok") return { ok: false, why: limit };
    const id = await ctx.db.insert("drafts", { slug: args.slug, owner, text, step: "working", deleteAt: Date.now() + KEEP_DRAFT_MS, ...(args.mature ? {} : { hideMature: true }) });
    await ctx.scheduler.runAfter(0, internal.drafts.work, { id });
    await watch(ctx, { draft: id });
    return { ok: true };
  },
});

export const get = query({
  args: { slug: v.string(), secret: v.string() },
  handler: async (ctx, { slug, secret }) => {
    const draft = await bySlug(ctx, slug);
    if (!draft || draft.owner !== (await ownerOf(secret))) return null;
    const { step, ready } = draft;
    if (!ready) return { step, stop: draft.stop ?? null, posted: draft.posted ?? null, three: [] as string[], title: "", text: "", topic: null, shortened: false, last: null, reword: null, next: null, helped: null, reveal: null };
    const three = await Promise.all(
      ready.three.map(async (t) => {
        if ("mine" in t) return t.mine;
        const post = await ctx.db.get("posts", t.post);
        return post?.state === "live" ? post.text : "This one was just taken down.";
      }),
    );
    const { helped, told, next } = turnOf(draft);
    return {
      step,
      stop: draft.stop ?? null,
      posted: draft.posted ?? null,
      three,
      title: ready.title ?? "",
      text: ready.text,
      /** The tag the AI picked. The writer can change it. */
      topic: ready.topic,
      shortened: ready.shortened ?? false,
      last: draft.last ?? null,
      reword: draft.reword ? { step: draft.reword.step, text: draft.reword.text ?? "" } : null,
      // The one to answer after a real one. The page only says "one more", never why.
      next,
      /** The real question they answered. */
      helped,
      // Nothing says that any of the three is theirs until they've told themselves something.
      reveal: told ? { index: told.index, advice: told.advice, yours: told.yours ?? null, mine: disguisesIn(ready.three), swaps: swapsOf(ready.three[told.index]), post: helped ?? ready.closest ?? null } : null,
    };
  },
});

const swapsOf = (t: Three[number] | undefined) => (t && "mine" in t && t.swaps) || [];
const disguisesIn = (three: Three) => three.flatMap((t, i) => ("mine" in t ? [i] : []));

/**
 * Where someone is with the three. Everyone who answers also answers a disguise of their own problem, so after a real
 * person's there's one more. `told` is what they said to themselves. Without any disguise there's no `next` and no `told`.
 */
function turnOf({ ready, picked, second }: Doc<"drafts">) {
  const chosen = picked && ready?.three[picked.index];
  const helped = chosen && "post" in chosen ? chosen.post : null;
  const told = (helped ? second : picked) ?? null;
  return { helped, told, next: helped && !told ? (disguisesIn(ready!.three)[0] ?? null) : null };
}

export const answer = mutation({
  args: { slug: v.string(), secret: v.string(), index: v.number(), text: v.string() },
  handler: async (ctx, args): Promise<Refused | null> => {
    const draft = await bySlug(ctx, args.slug);
    const owner = await ownerOf(args.secret);
    const chosen = draft?.ready?.three[args.index];
    if (!draft || !chosen || draft.owner !== owner) return "gone";
    // The second time it can only be the disguise they were shown.
    if (draft.picked && turnOf(draft).next !== args.index) return "gone";
    const advice = tidy(args.text);
    if ("post" in chosen) {
      const refused = await addAnswer(ctx, chosen.post, owner, advice);
      if (refused) return refused;
    } else {
      // Advice to themselves stays in the draft. It's never public.
      if (words(advice).length < 4) return "short";
      if (advice.length > 600) return "long";
      if (findDanger(advice)) return "danger";
      // No AI reads this one first, and in a moment they'd see it as what they told themselves.
      if (isCruel(advice)) return "harmful";
    }
    await ctx.db.patch("drafts", draft._id, { [draft.picked ? "second" : "picked"]: { index: args.index, advice } });
    if ("mine" in chosen) {
      await countReveal(ctx);
      await ctx.scheduler.runAfter(0, internal.drafts.compare, { id: draft._id, index: args.index });
    }
    return null;
  },
});

type PublishResult = "posted" | "checking" | "name_bad" | "name_taken" | "name_refused" | "limit_edits" | Unfit | "gone";

export const publish = mutation({
  args: { slug: v.string(), secret: v.string(), name: v.string(), look, topic: v.optional(topic), title: v.string(), text: v.string() },
  handler: async (ctx, args): Promise<PublishResult> => {
    const draft = await bySlug(ctx, args.slug);
    const owner = await ownerOf(args.secret);
    if (!draft?.ready || draft.owner !== owner || draft.step !== "ready") return "gone";
    const name = cleanName(args.name);
    if (!isName(name)) return "name_bad";
    if (hasPhone(name) || findDanger(name.replace(/_/g, " "))) return "name_refused";
    const holder = await holderOf(ctx, name);
    if (holder && holder !== owner) return "name_taken";

    const text = tidy(args.text);
    const typed = oneLine(args.title);
    const problem = unfit(typed, text);
    if (problem) return problem;
    // An empty title gets the AI's. Its old one doesn't fit new words, so then it writes another during the check.
    const sameText = text === draft.ready.text;
    const title = sameText ? typed || draft.ready.title : typed === draft.ready.title ? "" : typed;
    const said = { ...(title ? { title } : {}), text };
    const newName = !holder && !isSuggested(name);
    if (sameText && title === draft.ready.title && !newName) {
      await post(ctx, draft, { ...said, name, look: args.look, topic: args.topic ?? draft.ready.topic, mature: draft.ready.mature, embedding: draft.ready.embedding });
      return "posted";
    }
    // They wrote these words or this name themselves, so the AI has to look before anyone else does.
    const edits = (draft.edits ?? 0) + 1;
    if (edits > EDITS_PER_QUESTION) return "limit_edits";
    await ctx.db.patch("drafts", draft._id, { step: "posting", stop: undefined, edits, pending: { ...said, name, look: args.look, ...(args.topic ? { topic: args.topic } : {}), newName } });
    await ctx.scheduler.runAfter(0, internal.drafts.checkEdit, { id: draft._id });
    await watch(ctx, { draft: draft._id, edits });
    return "checking";
  },
});

const holderOf = async (ctx: QueryCtx, name: string) =>
  (await ctx.db.query("names").withIndex("by_name", (q) => q.eq("name", name)).unique())?.owner ?? null;

type New = Pick<Doc<"posts">, "title" | "text" | "look" | "topic" | "mature"> & { name: string; embedding?: number[] | undefined };
async function post(ctx: MutationCtx, draft: Doc<"drafts">, { embedding, ...rest }: New) {
  // A name is only taken once something is posted under it.
  if (!(await holderOf(ctx, rest.name))) await ctx.db.insert("names", { name: rest.name, owner: draft.owner });
  const id = await ctx.db.insert("posts", {
    ...rest,
    owner: draft.owner,
    state: "held",
    answers: 0,
    ups: 0,
    hot: Date.now(),
    reports: 0,
    ...(await saveVector(ctx, embedding)),
  });
  // Nobody else sees it until release runs. The draft stays until then, holding just what was posted, so it can be undone.
  const { name, look, title, ...said } = rest;
  const ready = { three: [], ...draft.ready, ...said, title, embedding };
  await ctx.db.patch("drafts", draft._id, { step: "posted", posted: id, stop: undefined, pending: undefined, last: { name, look }, ready });
  await ctx.scheduler.runAfter(HOLD_MS, internal.drafts.release, { id: draft._id, post: id });
}

export const release = internalMutation({
  args: { id: v.id("drafts"), post: v.id("posts") },
  returns: v.null(),
  handler: async (ctx, { id, post }) => {
    if ((await ctx.db.get("posts", post))?.state === "held") await ctx.db.patch("posts", post, { state: "live", hot: Date.now() });
    const draft = await ctx.db.get("drafts", id);
    // The draft is gone from here on. Only the link to the new post is left for the page to follow.
    if (draft?.posted === post) await ctx.db.replace("drafts", id, { slug: draft.slug, owner: draft.owner, text: "", step: "posted", posted: post, deleteAt: Date.now() + 60_000 });
    return null;
  },
});

/** Takes a post back before anyone saw it, and opens the draft again as it was. False when it's already up. */
export const undo = mutation({
  args: { slug: v.string(), secret: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { slug, secret }) => {
    const draft = await bySlug(ctx, slug);
    if (!draft?.posted || !draft.ready || draft.owner !== (await ownerOf(secret))) return false;
    const post = await ctx.db.get("posts", draft.posted);
    if (post?.state !== "held") return false;
    await ctx.db.delete("posts", post._id);
    if (post.vector) await ctx.db.delete("vectors", post.vector);
    const name = post.name ?? "";
    // Free the name too, unless another post of theirs uses it.
    if (!(await ctx.db.query("posts").withIndex("by_name", (q) => q.eq("name", name)).first())) {
      const taken = await ctx.db.query("names").withIndex("by_name", (q) => q.eq("name", name)).unique();
      if (taken) await ctx.db.delete("names", taken._id);
    }
    await ctx.db.patch("drafts", draft._id, { step: "ready", posted: undefined });
    return true;
  },
});

export const forget = mutation({
  args: { slug: v.string(), secret: v.string() },
  returns: v.null(),
  handler: async (ctx, { slug, secret }) => {
    const draft = await bySlug(ctx, slug);
    if (draft && draft.owner === (await ownerOf(secret))) await ctx.db.delete("drafts", draft._id);
    return null;
  },
});

export const read = internalQuery({
  args: { id: v.id("drafts") },
  handler: async (ctx, { id }) => {
    const draft = await ctx.db.get("drafts", id);
    return draft
      ? { owner: draft.owner, text: draft.text, step: draft.step, hideMature: draft.hideMature ?? false, ready: draft.ready?.text ?? null, reword: draft.reword?.step ?? null, pending: draft.pending ?? null, sameWords: draft.pending?.text === draft.ready?.text && (!draft.pending?.title || draft.pending.title === draft.ready?.title) }
      : null;
  },
});

const DISGUISE = { phrase: true, numbers: true, min: 15, max: 75 };
/** They are waiting. After this it goes ahead with what's there. */
const DISGUISE_MS = 15_000;
/** Finding out it was theirs is the point of the app, so when there's no disguise at all yet, a bit more waiting is worth it. */
const LONGER_MS = 12_000;
const ENOUGH_MS = 8_000;
const isClean = (s: string) => !hasContact(s) && !findDanger(s) && !isCruel(s);

/** One safety check, and the words stay theirs. Then up to two posts with the same decision to make, and their own problem in other lives for the rest. */
export const work = internalAction({
  args: { id: v.id("drafts") },
  returns: v.null(),
  handler: async (ctx, { id }): Promise<null> => {
    const draft = await ctx.runQuery(internal.drafts.read, { id });
    if (!draft || draft.step !== "working") return null;
    // What kind of problem it is doesn't depend on the safety check, so both run at once and nobody waits for the second.
    const sorting = ask(env, kindsTask([draft.text]));
    const sorted = sorting.then(() => null, () => null);
    try {
      const checked = await sureOf(await ask(env, checkTask(draft.text)), (task) => ask(env, task));
      const { verdict, topic, names, famous } = checked;
      if (!passes(verdict)) {
        await ctx.runMutation(internal.drafts.halt, { id, stop: verdict });
        return await sorted;
      }
      const text = shortenNames(draft.text, names, famous);
      const vector = await numbersFor(ctx, text);
      const { found, byMeaning } = await find(ctx, text, vector, !draft.hideMature, draft.owner);
      const { three, closest, missing, against } = await pickThree(draft.text, text, names, found, byMeaning, sorting);
      await ctx.runMutation(internal.drafts.finish, {
        id,
        title: titleFor(text, checked),
        text,
        shortened: text !== draft.text,
        topic,
        mature: verdict === "adult" || isMature(draft.text),
        three,
        ...(vector ? { embedding: vector } : {}),
        ...(closest ? { closest } : {}),
      });
      // They can still go on, but without the surprise.
      if (missing) await trouble(ctx, "disguise", missing, against);
    } catch (e) {
      await ctx.runMutation(internal.drafts.halt, { id, stop: unchecked(e) });
      await trouble(ctx, "question", e);
      if (!(e instanceof AiError)) throw e;
    }
    return await sorted;
  },
});

type Three = ({ post: Id<"posts"> } | { mine: string; swaps?: Swap[] })[];
/** The three to pick from, and the closest question that already has answers. */
async function pickThree(typed: string, text: string, names: string[], found: Found[], byMeaning: boolean, sorting: Promise<Kind[]>): Promise<{ three: Three; closest: Id<"posts"> | undefined; missing?: AiError | Why; against?: Against }> {
  const near = closeOnes(found, byMeaning ? (env.AI_EMBEDDER ?? null) : null).slice(0, 4);
  // Filled in as answers arrive, so whatever is ready when the time is up still counts.
  const made: Made = { like: near, mine: new Set(), spare: new Set(), last: new Set(), against: [] };
  let done = false;
  const making = disguised(typed, text, names, near, sorting, made).finally(() => (done = true));
  await Promise.race([making, wait(DISGUISE_MS)]);
  const until = Date.now() + LONGER_MS;
  while (!done && !made.mine.size && !made.spare.size && Date.now() < until) await Promise.race([making, wait(250)]);
  const good = [...made.mine, ...made.spare];
  const mine = good.length ? good : [...made.last];
  const now = Date.now();
  const pick = (from: Found[], count: number) =>
    pickSimilar(from.map((c) => ({ id: c.id, similarity: c.score, answers: c.answers, ageDays: (now - c.at) / 86_400_000 })), count) as Id<"posts">[];
  const closest = made.like.find((c) => c.answers > 0)?.id;
  if (mine.length) {
    const posts = pick(made.like, 2);
    // A real one that isn't much like theirs is only there when too few disguises were good enough.
    const rest = pick(found.filter((c) => !posts.includes(c.id)).slice(0, 6), Math.max(0, 3 - posts.length - mine.length));
    const three: Three = [...posts, ...rest].map((post) => ({ post }));
    // One at a time into a random place, so nothing about the order gives them away.
    for (const one of mine.slice(0, 3 - three.length)) three.splice(Math.floor(Math.random() * (three.length + 1)), 0, { mine: one });
    // One alone would be no secret at all. Two still are, on a board with nothing else on it.
    if (three.length > 1) return { three, closest };
  }
  const missing = made.failed ?? (done ? "unfit" : "late");
  const [against] = missing === "unfit" ? made.against.toSorted((a, b) => made.against.filter((x) => x === b).length - made.against.filter((x) => x === a).length) : [];
  return { three: pick(found.slice(0, 6), 3).map((post) => ({ post })), closest, missing, ...(against ? { against } : {}) };
}

/** Their advice said about their real problem, and the list of what was changed. Both come a moment after the surprise, and it's fine without them. */
export const compare = internalAction({
  args: { id: v.id("drafts"), index: v.number() },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    const both = await ctx.runQuery(internal.drafts.both, args);
    if (!both) return null;
    const { text, disguise, advice } = both;
    const show = async () => {
      const yours = await ask(env, yoursTask(text, disguise, advice));
      if (yours && isClean(yours) && isTheirAdvice(text, disguise, advice, yours)) await ctx.runMutation(internal.drafts.showYours, { ...args, yours });
    };
    const list = async () => {
      const swaps = await ask(env, swapsTask(text, disguise));
      if (swaps.every((s) => isClean(s.theirs) && isClean(s.became))) await ctx.runMutation(internal.drafts.showSwaps, { ...args, swaps });
    };
    // One can fail without losing the other.
    const failed = (await Promise.allSettled([show(), list()])).flatMap((r) => (r.status === "rejected" ? [r.reason as unknown] : []));
    for (const e of failed) await trouble(ctx, "disguise", e);
    const broke = failed.find((e) => !(e instanceof AiError));
    if (broke) throw broke;
    return null;
  },
});

export const both = internalQuery({
  args: { id: v.id("drafts"), index: v.number() },
  returns: v.union(v.null(), v.object({ text: v.string(), disguise: v.string(), advice: v.string() })),
  handler: async (ctx, { id, index }) => {
    const draft = await ctx.db.get("drafts", id);
    const chosen = draft?.ready?.three[index];
    const told = draft && turnOf(draft).told;
    return told?.index === index && chosen && "mine" in chosen ? { text: draft!.ready!.text, disguise: chosen.mine, advice: told.advice } : null;
  },
});

export const showYours = internalMutation({
  args: { id: v.id("drafts"), index: v.number(), yours: v.string() },
  returns: v.null(),
  handler: async (ctx, { id, index, yours }) => {
    const draft = await ctx.db.get("drafts", id);
    const which = draft?.second ? "second" : "picked";
    const told = draft?.[which];
    // Posted or deleted in the meantime, so there's nothing left to show it on.
    if (told?.index === index) await ctx.db.patch("drafts", id, { [which]: { ...told, yours } });
    return null;
  },
});

export const showSwaps = internalMutation({
  args: { id: v.id("drafts"), index: v.number(), swaps: v.array(v.object({ theirs: v.string(), became: v.string() })) },
  returns: v.null(),
  handler: async (ctx, { id, index, swaps }) => {
    const ready = (await ctx.db.get("drafts", id))?.ready;
    // Posted or deleted in the meantime, so there's nothing left to show it on.
    if (ready) await ctx.db.patch("drafts", id, { ready: { ...ready, three: ready.three.map((t, i) => (i === index && "mine" in t ? { ...t, swaps } : t)) } });
    return null;
  },
});

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
/**
 * `spare` hides their problem too, but may need slightly different advice, or it repeats a word of theirs. Still closer than
 * a post about something else. `last` is about the same thing as theirs, so it's easier to spot. It's only used when there's
 * nothing better. `against` says what was wrong with the others.
 */
type Made = { like: Found[]; mine: Set<string>; spare: Set<string>; last: Set<string>; against: Against[]; failed?: AiError };
/**
 * Finds the real posts with the same decision in them, and writes their own problem into other people's lives. One of
 * those is only used when nothing in it gives them away, and the ones that ask for the same decision go first.
 */
async function disguised(typed: string, text: string, names: string[], near: Found[], sorting: Promise<Kind[]>, made: Made): Promise<void> {
  // It's a nice extra. When the AI can't do a part, the question goes ahead with the rest.
  const skip = (e: unknown) => {
    if (!(e instanceof AiError)) throw e;
    made.failed = e;
  };
  const alike = near.length ? ask(env, kindsTask(near.map((c) => c.text))).catch(skip) : undefined;
  const [theirs] = (await sorting.catch(skip)) ?? [];
  if (!theirs) return;
  // From here on a real post has to be called alike before it counts.
  made.like = [];
  const compare = async () => {
    const kinds = await alike;
    if (kinds) made.like = near.filter((_, i) => isLike(theirs, kinds[i]!));
  };
  // A few sets at once, because some don't fit. One can fail or be late without losing the others.
  const write = async (lives: string[]) => {
    const posts = await ask(env, disguiseTask(withoutCode(text), theirs, lives));
    const clean = posts.filter((p) => {
      const wrong = !isClean(p) ? "words" : hasName(p) ? "name" : giveaways(typed, p, names, DISGUISE)[0];
      if (wrong) made.against.push(wrong);
      return !wrong;
    });
    const kinds = clean.length ? await ask(env, kindsTask(clean)) : [];
    clean.forEach((post, i) => {
      const good = fits(theirs, kinds[i]!) && !echoes(typed, post).length && !addsOptions(typed, post);
      if (hides(theirs, kinds[i]!) && !isWorn(post)) (good ? made.mine : made.spare).add(post);
      else if (kinds[i]!.real) made.last.add(post);
      else made.against.push("kind");
    });
  };
  const began = Date.now();
  const sets = setsOfLives().map((lives) => write(lives).catch(skip));
  const compared = compare();
  const all = async () => void (await Promise.all([compared, ...sets]));
  // Real posts fill up to two of the three places. After a while disguises that fit a little less will do.
  const isFull = () => made.mine.size + (Date.now() - began >= ENOUGH_MS ? made.spare.size : 0) + Math.min(2, made.like.length) >= 3;
  await Promise.race([
    // It doesn't matter which set they come from. The real posts get a moment longer, not more.
    ...sets.map(async (set) => {
      await set;
      if (made.mine.size >= 3) await Promise.race([compared, wait(1200)]);
      else if (!isFull()) await all();
    }),
    ...[compared, wait(ENOUGH_MS)].map((it) => it.then(() => (isFull() ? undefined : all()))),
  ]);
}

/** Off unless they ask for it. The page keeps showing their own words until this is done. */
export const reword = mutation({
  args: { slug: v.string(), secret: v.string() },
  returns: v.null(),
  handler: async (ctx, { slug, secret }) => {
    const draft = await bySlug(ctx, slug);
    if (!draft?.ready || draft.owner !== (await ownerOf(secret)) || draft.step !== "ready") return null;
    const tries = draft.reword?.tries ?? 0;
    if ((draft.reword && draft.reword.step !== "failed") || tries >= REWORDS_PER_QUESTION) return null;
    await ctx.db.patch("drafts", draft._id, { reword: { step: "working", tries: tries + 1 } });
    await ctx.scheduler.runAfter(0, internal.drafts.rewordNow, { id: draft._id });
    await watch(ctx, { draft: draft._id, rewords: tries + 1 });
    return null;
  },
});

/** Two tries to say it in other words without changing a fact. If neither does, they keep their own. */
export const rewordNow = internalAction({
  args: { id: v.id("drafts") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const draft = await ctx.runQuery(internal.drafts.read, { id });
    if (!draft?.ready || draft.reword !== "working") return null;
    let good: string | undefined;
    try {
      for (let attempt = 0; attempt < 2 && !good; attempt++) {
        const said = tidy(await ask(env, rewordTask(draft.ready)));
        if (!isClean(said) || said.length > QUESTION_MAX || !sameNumbers(draft.ready, said) || !samePeople(draft.ready, said)) continue;
        if (await ask(env, keptTask(draft.ready, said))) good = said;
      }
    } catch (e) {
      await trouble(ctx, "reword", e);
      if (!(e instanceof AiError)) throw e;
    } finally {
      await ctx.runMutation(internal.drafts.reworded, { id, ...(good ? { text: good } : {}) });
    }
    return null;
  },
});

export const reworded = internalMutation({
  args: { id: v.id("drafts"), text: v.optional(v.string()) },
  returns: v.null(),
  handler: async (ctx, { id, text }) => {
    const draft = await ctx.db.get("drafts", id);
    if (draft?.reword?.step === "working")
      await ctx.db.patch("drafts", id, { reword: { step: text ? "done" : "failed", tries: draft.reword.tries, ...(text ? { text } : {}) } });
    return null;
  },
});

export const finish = internalMutation({
  args: {
    id: v.id("drafts"),
    title: v.optional(v.string()),
    text: v.string(),
    shortened: v.boolean(),
    topic,
    mature: v.boolean(),
    embedding: v.optional(v.array(v.float64())),
    three: v.array(v.union(v.object({ post: v.id("posts") }), v.object({ mine: v.string(), swaps: v.optional(v.array(v.object({ theirs: v.string(), became: v.string() }))) }))),
    closest: v.optional(v.id("posts")),
  },
  returns: v.null(),
  handler: async (ctx, { id, ...ready }) => {
    const draft = await ctx.db.get("drafts", id);
    // Only the version without names is kept from here on.
    if (draft?.step === "working") await ctx.db.patch("drafts", id, { step: "ready", text: "", ready });
    return null;
  },
});

/** Stops a draft and throws away what they typed. The page still has it, so nothing is lost for them. */
export const halt = internalMutation({
  args: { id: v.id("drafts"), stop },
  returns: v.null(),
  handler: async (ctx, { id, stop }) => {
    if ((await ctx.db.get("drafts", id))?.step === "working") await ctx.db.patch("drafts", id, { step: "stopped", stop, text: "" });
    return null;
  },
});

export const checkEdit = internalAction({
  args: { id: v.id("drafts") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const draft = await ctx.runQuery(internal.drafts.read, { id });
    if (!draft?.pending || draft.step !== "posting") return null;
    try {
      const { title, text, name, newName } = draft.pending;
      // Only what's new is checked, so a new name on checked words is one tiny question for the AI.
      const [first, nameOk] = await Promise.all([draft.sameWords ? null : ask(env, checkTask(text, title)), !newName || ask(env, nameTask(name))]);
      const words = first && (await sureOf(first, (task) => ask(env, task)));
      if (words && !passes(words.verdict)) await ctx.runMutation(internal.drafts.refuseEdit, { id, stop: words.verdict });
      else if (!nameOk) await ctx.runMutation(internal.drafts.refuseEdit, { id, stop: "name_refused" });
      else {
        // Names they typed in later are cut down like the first ones were.
        const said = words && shortenNames(text, words.names, words.famous);
        const headline = words && said && (title ? shortenNames(title, words.names, words.famous) : titleFor(said, words));
        const vector = said && (await numbersFor(ctx, said));
        await ctx.runMutation(internal.drafts.postEdit, { id, ...(words && said && headline ? { checked: { title: headline, text: said, topic: words.topic, mature: words.verdict === "adult" || isMature(`${headline} ${said}`) } } : {}), ...(vector ? { embedding: vector } : {}) });
      }
    } catch (e) {
      await ctx.runMutation(internal.drafts.refuseEdit, { id, stop: unchecked(e) });
      await trouble(ctx, "edit", e);
      if (!(e instanceof AiError)) throw e;
    }
    return null;
  },
});

export const refuseEdit = internalMutation({
  args: { id: v.id("drafts"), stop },
  returns: v.null(),
  handler: async (ctx, { id, stop }) => {
    const draft = await ctx.db.get("drafts", id);
    if (draft?.step === "posting") await ctx.db.patch("drafts", id, { step: "ready", stop, pending: undefined });
    return null;
  },
});

export const postEdit = internalMutation({
  args: { id: v.id("drafts"), checked: v.optional(v.object({ title: v.string(), text: v.string(), topic, mature: v.boolean() })), embedding: v.optional(v.array(v.float64())) },
  returns: v.null(),
  handler: async (ctx, { id, checked, embedding }) => {
    const draft = await ctx.db.get("drafts", id);
    if (draft?.step !== "posting" || !draft.pending || !draft.ready) return null;
    const { newName: _, ...pending } = draft.pending;
    const holder = await holderOf(ctx, pending.name);
    // Someone else can take the name while the AI is looking.
    if (holder && holder !== draft.owner) await ctx.db.patch("drafts", id, { step: "ready", stop: "name_taken", pending: undefined });
    else {
      const { topic, mature, embedding: first } = draft.ready;
      const found = checked ? { ...checked, embedding } : { topic, mature, embedding: first };
      // A tag they picked themselves stays, whatever the AI would pick for the new words.
      await post(ctx, draft, { ...pending, ...found, topic: pending.topic ?? found.topic });
    }
    return null;
  },
});

export const sweep = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const old = await ctx.db.query("drafts").withIndex("by_deleteAt", (q) => q.lt("deleteAt", Date.now())).take(200);
    for (const draft of old) await ctx.db.delete("drafts", draft._id);
    if (old.length === 200) await ctx.scheduler.runAfter(0, internal.drafts.sweep, {});
    const salts = await ctx.db.query("salts").withIndex("by_day", (q) => q.lt("day", today())).take(10);
    for (const salt of salts) await ctx.db.delete("salts", salt._id);
    return null;
  },
});
