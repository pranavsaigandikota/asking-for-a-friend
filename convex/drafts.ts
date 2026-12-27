import { v } from "convex/values";
import { ask, AiError, unchecked } from "../shared/ai";
import { closestBackups } from "../shared/backups";
import { closeOnes } from "../shared/closeness";
import { addsOptions, cutNames, dropsOptions, echoes, giveaways, hasName, isMash, isTheirAdvice, isWorn, mended, sameNumbers, samePeople, sharesPerson, withoutCode } from "../shared/disguise";
import { FIX, flipped, hides, lost, setsOfLives, type Kind, type Part } from "../shared/kinds";
import { EDITS_PER_QUESTION, HOLD_MS, KEEP_DRAFT_MS, QUESTION_MAX, QUESTION_MIN_WORDS, REWORDS_PER_QUESTION } from "../shared/limits";
import { cleanName, hasPhone, isName, isSuggested } from "../shared/names";
import { pickSimilar } from "../shared/rank";
import { findDanger, hasContact, isCruel, isMature, mayNeedHelp, type Danger } from "../shared/safety";
import type { Topic } from "../shared/topics";
import { adviceTask, checkTask, disguiseTask, GOOD_ADVICE, stands, type Mark, keptTask, kindsTask, nameTask, passes, rewordTask, sureOf, swapsTask, yoursTask, type Swap } from "../shared/tasks";
import { firstWords, tidy, words } from "../shared/words";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { env, internalAction, internalMutation, internalQuery, mutation, query, type ActionCtx, type MutationCtx, type QueryCtx } from "./_generated/server";
import { addAnswer, type Refused } from "./answers";
import { take } from "./limits";
import { nextTry, watch } from "./late";
import { countReveal, countSaid } from "./live";
import { numbersFor } from "./numbers";
import { checkSecret, ownerOf, today } from "./people";
import { findReading, labels, linksFor } from "./reading";
import { oneLine, saveVector, titleFor, unfit, type Unfit } from "./posts";
import { trouble, type Against } from "./report";
import { look, stop, topic } from "./schema";
import { find, type Found } from "./search";

const bySlug = (ctx: QueryCtx, slug: string) =>
  ctx.db.query("drafts").withIndex("by_slug", (q) => q.eq("slug", slug)).unique();

type StartResult = { ok: true } | { ok: false; why: "short" | "long" | "spam" | "private" | "limit_you" | "limit_all" | "busy" } | { ok: false; why: "danger"; kind: Danger };

export const start = mutation({
  args: { slug: v.string(), secret: v.string(), text: v.string(), mature: v.boolean(), /** The posts on their screen just now. None of these will be among the three. */ seen: v.optional(v.array(v.string())) },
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
    const seen = (args.seen ?? []).slice(0, 80).flatMap((id) => ctx.db.normalizeId("posts", id) ?? []);
    const id = await ctx.db.insert("drafts", { slug: args.slug, owner, text, step: "working", deleteAt: Date.now() + KEEP_DRAFT_MS, ...(args.mature ? {} : { hideMature: true }), ...(seen.length ? { seen } : {}) });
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
    if (!ready) return { step, stop: draft.stop ?? null, posted: draft.posted ?? null, three: [] as string[], choose: [] as number[], own: "none" as const, held: null, unchecked: false, title: "", text: "", topic: null, shortened: false, names: [] as string[], typed: "", last: null, reword: null, next: null, helped: null, reveal: null, said: null };
    const three = await Promise.all(
      ready.three.map(async (t) => {
        if ("mine" in t) return t.mine;
        const post = await ctx.db.get("posts", t.post);
        return post?.state === "live" ? post.text : "This one was just taken down.";
      }),
    );
    const { helped, told, next } = turnOf(draft);
    const chosen = told && ready.three[told.index];
    return {
      step,
      stop: draft.stop ?? null,
      posted: draft.posted ?? null,
      three,
      /** The ones to pick from first. Their own is one of them when it was ready in time, and the page never says so. */
      choose: chooseFrom(ready),
      /** Their own is still being written, is there, or couldn't be hidden. The page never says which one it is. */
      own: ready.hiding ? ("working" as const) : disguisesIn(ready.three).length ? ("ready" as const) : ("none" as const),
      /** The name it goes up under. No AI can check it right now, so it's saved and goes up by itself after the check. */
      held: step === "posting" && draft.tries ? (draft.pending?.name ?? null) : null,
      /** No AI has read it yet, so the title and the tag are only a guess. */
      unchecked: !!ready.unchecked,
      title: ready.title ?? "",
      text: ready.text,
      /** The tag the AI picked. The writer can change it. */
      topic: ready.topic,
      shortened: ready.shortened ?? false,
      /** The names we cut to a letter, and their words as they typed them, in case they want one to stay. */
      names: ready.names ?? [],
      typed: ready.typed ?? "",
      last: draft.last ?? null,
      reword: draft.reword ? { step: draft.reword.step, text: draft.reword.text ?? "" } : null,
      // The one to answer after a real one. The page only says "one more", never why.
      next,
      /** The real question they answered. */
      helped,
      // Nothing says that any of the three is theirs until they've told themselves something.
      reveal: told ? { index: told.index, advice: told.advice, yours: told.yours ?? null, mine: theirsIn(ready.three), swaps: swapsOf(ready.three[told.index]), fits: fitsOf(ready.three[told.index]), backup: !!(chosen && "mine" in chosen && chosen.backup), /** It was someone else's, and the same advice helps with theirs. */ real: !!(chosen && "post" in chosen), /** It was one of the closest real ones, and no AI could say if the same advice helps. */ plain: !!ready.plain && !!chosen && !chosen.fits, /** The AI said the same advice helps with theirs. */ sure: !!(chosen && chosen.fits), /** A letter written ahead of time was next to it. */ letter: !!ready.mixed && ready.three.some((t) => "mine" in t && t.backup), /** It came from Stack Exchange, so whoever wrote it won't see the answer. */ starter: !!helped && !!(await ctx.db.get("posts", helped))?.source, reading: await linksFor(ctx, ready.kind), post: helped ?? ready.closest ?? null } : null,
      /** What they tapped on the two questions after the reveal. */
      said: draft.said ?? null,
    };
  },
});

const swapsOf = (t: Three[number] | undefined) => (t && "mine" in t && t.swaps) || [];
/** True when the disguise kept every part of their problem, so the page may say the decision is the same. */
const fitsOf = (t: Three[number] | undefined) => !!(t && "mine" in t && t.fits);
const disguisesIn = (three: Three) => three.flatMap((t, i) => ("mine" in t ? [i] : []));
/** Without the letters written ahead of time, because those were never about them. */
const theirsIn = (three: Three) => disguisesIn(three).filter((i) => !(three[i] as Own).backup);
/** When their own came too late to be among the three, it can only be the extra one after a real one. */
const chooseFrom = ({ three, mixed }: { three: Three; mixed?: boolean }) => {
  if (mixed) return three.map((_, i) => i);
  const real = three.flatMap((t, i) => ("post" in t ? [i] : []));
  return real.length ? real : three.map((_, i) => i);
};

/**
 * Where someone is with the three. One answer is all it takes when what they picked asks for the same advice as their own,
 * and that's nearly always so. After any other real one they can do one more, their own in disguise, or go straight to posting. `told` is what they said to themselves.
 */
function turnOf({ ready, picked, second }: Doc<"drafts">) {
  const chosen = picked && ready?.three[picked.index];
  const helped = chosen && "post" in chosen ? chosen.post : null;
  // With no AI there's nothing else coming, and the closest ones are close enough to try it on their own.
  // The same when theirs couldn't be hidden. There's nothing more to wait for.
  const more = !!ready && !ready.plain && (ready.hiding || disguisesIn(ready.three).length > 0);
  const told = (chosen && "post" in chosen && !chosen.fits && more ? second : picked) ?? null;
  return { helped, told, next: helped && !told ? (disguisesIn(ready!.three)[0] ?? null) : null };
}

/** None of the three is theirs and no more are coming, so what they told someone else is tried on their own. That takes an AI. */
const nothingMore = (ready: NonNullable<Doc<"drafts">["ready"]>) => !ready.plain && !ready.hiding && !disguisesIn(ready.three).length;

export const answer = mutation({
  args: { slug: v.string(), secret: v.string(), index: v.number(), text: v.string() },
  handler: async (ctx, args): Promise<Refused | null> => {
    const draft = await bySlug(ctx, args.slug);
    const owner = await ownerOf(args.secret);
    const chosen = draft?.ready?.three[args.index];
    if (!draft || !chosen || draft.owner !== owner) return "gone";
    // The second time it can only be the disguise they were shown.
    if (draft.picked ? turnOf(draft).next !== args.index : !chooseFrom(draft.ready!).includes(args.index)) return "gone";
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
      // A letter written ahead of time isn't their own problem, so it doesn't count as one.
      if (!chosen.backup) await countReveal(ctx);
    }
    if ("mine" in chosen || chosen.fits || nothingMore(draft.ready!)) await ctx.scheduler.runAfter(0, internal.drafts.compare, { id: draft._id, index: args.index });
    return null;
  },
});

/** One tap on "Did you see it coming?" or "Does your advice fit?". Only the totals are kept, and each counts once. */
export const tell = mutation({
  args: { slug: v.string(), secret: v.string(), about: v.union(v.literal("coming"), v.literal("fits")), yes: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { slug, secret, about, yes }) => {
    const draft = await bySlug(ctx, slug);
    if (!draft || draft.owner !== (await ownerOf(secret)) || !turnOf(draft).told || draft.said?.[about] !== undefined) return null;
    await ctx.db.patch("drafts", draft._id, { said: { ...draft.said, [about]: yes } });
    await countSaid(ctx, about, yes);
    return null;
  },
});

type PublishResult = "posted" | "checking" | "name_bad" | "name_taken" | "name_refused" | "limit_edits" | Unfit | "gone";

export const publish = mutation({
  args: { slug: v.string(), secret: v.string(), name: v.string(), look, topic: v.optional(topic), title: v.string(), text: v.string(), /** They saw which names we found and want them to stay. */ keep: v.optional(v.boolean()) },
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
    // The same goes for words no AI has read yet. Those are always checked before they go up.
    const sameText = text === draft.ready.text && !draft.ready.unchecked;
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
    await ctx.db.patch("drafts", draft._id, { step: "posting", stop: undefined, tries: undefined, edits, pending: { ...said, name, look: args.look, ...(args.topic ? { topic: args.topic } : {}), ...(args.keep ? { keep: true } : {}), newName } });
    await ctx.scheduler.runAfter(0, internal.drafts.checkEdit, { id: draft._id });
    await watch(ctx, { draft: draft._id, edits });
    return "checking";
  },
});

/** They don't want to wait for the check any more. It's theirs again, and nobody saw it. */
export const takeBack = mutation({
  args: { slug: v.string(), secret: v.string() },
  returns: v.null(),
  handler: async (ctx, { slug, secret }) => {
    const draft = await bySlug(ctx, slug);
    if (draft?.step === "posting" && draft.owner === (await ownerOf(secret))) await ctx.db.patch("drafts", draft._id, { step: "ready", pending: undefined, tries: undefined });
    return null;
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
    ...(draft.ready?.kind ? { kind: draft.ready.kind } : {}),
    state: "held",
    answers: 0,
    ups: 0,
    hot: Date.now(),
    reports: 0,
    ...(await saveVector(ctx, embedding)),
  });
  // Nobody else sees it until release runs. The draft stays until then, holding just what was posted, so it can be undone.
  const { name, look, title, ...said } = rest;
  const ready = { three: [], ...draft.ready, ...said, title, embedding, unchecked: undefined };
  await ctx.db.patch("drafts", draft._id, { step: "posted", posted: id, stop: undefined, pending: undefined, tries: undefined, last: { name, look }, ready });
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
      ? { owner: draft.owner, text: draft.text, step: draft.step, hideMature: draft.hideMature ?? false, seen: draft.seen ?? [], lives: (await ctx.db.query("recent").first())?.lives ?? [], ready: draft.ready?.text ?? null, reword: draft.reword?.step ?? null, pending: draft.pending ?? null, waited: !!draft.tries, unchecked: !!draft.ready?.unchecked, sameWords: !draft.ready?.unchecked && draft.pending?.text === draft.ready?.text && (!draft.pending?.title || draft.pending.title === draft.ready?.title) }
      : null;
  },
});

const DISGUISE = { phrase: true, numbers: true, min: 15, max: 75 };
/** With nothing real to answer first, they wait for theirs. This long after they asked it goes ahead without one. */
const DISGUISE_MS = 18_000;
/** With real posts next to it, theirs has this long from the moment they asked to be one of the three. */
const MIX_MS = 18_000;
/** When nothing can be written, the letter has this long to be checked. The backup AI takes a few seconds for each thing. */
const LETTER_MS = 22_000;
/** After that they get only real ones, and theirs can still come as an extra until this long after they asked. */
const HIDE_MS = 45_000;
/** When some came back and none was good enough, the AI writes again now and doesn't wait for the slow ones. */
const FIRST_MS = 6_000;
/** How many pairs it writes at once. One at a time is often too late, because about every second pair has something wrong with it. */
const PAIRS = 3;
/** How often it may write again with what was wrong, and how many more pairs that may be when there are real posts to show too. */
const [REWRITES, PAIR_REWRITES] = [3, 2];
/** How many real posts the AI is asked about, to find ones where the same advice helps. Code picks the likely ones first, so it stays small. */
const ASK_ABOUT = 4;
/** How many disguises back the next one can't be set in the same place. */
const RECENT = 8;
const isClean = (s: string) => !hasContact(s) && !findDanger(s) && !isCruel(s);

/**
 * One safety check, and the words stay theirs. Then three problems to pick from, and the same advice helps with theirs
 * whichever they pick: at least one is their own in another life, and the others are real ones the AI says it fits, or their
 * own again when there are none. When theirs takes too long all three are real, and theirs is written while they answer.
 */
export const work = internalAction({
  args: { id: v.id("drafts") },
  returns: v.null(),
  handler: async (ctx, { id }): Promise<null> => {
    const asked = Date.now();
    const draft = await ctx.runQuery(internal.drafts.read, { id });
    if (!draft || draft.step !== "working") return null;
    // What kind of problem it is doesn't depend on the safety check, so both run at once and nobody waits for the second.
    const sorting = ask(env, kindsTask([draft.text]));
    const sorted = sorting.then(() => null, () => null);
    let hide: (() => Promise<void>) | undefined;
    try {
      const checked = await sureOf(await ask(env, checkTask(draft.text)), (task) => ask(env, task));
      const { verdict, topic, names, famous } = checked;
      if (!passes(verdict)) {
        await ctx.runMutation(internal.drafts.halt, { id, stop: verdict });
        return await sorted;
      }
      const { text, cut } = cutNames(draft.text, names, famous);
      const vector = await numbersFor(ctx, text);
      const { found, byMeaning } = await find(ctx, text, vector, !draft.hideMature, draft.owner);
      const { posts, other, near, closest } = realOnes(found, byMeaning, new Set<string>(draft.seen), draft.text, topic);
      // Filled in as answers arrive, so whatever is ready when the time is up still counts.
      const made: Made = { mine: new Map(), against: [] };
      let done = false;
      // Real ones where whatever they'd say helps them too.
      const fitting: Id<"posts">[] = [];
      const fitted = posts.length
        ? (async () => {
            const [theirs] = await sorting.catch(() => []);
            const alike = theirs && theirs.want !== "other" ? await ctx.runQuery(internal.posts.alike, { want: theirs.want, mature: !draft.hideMature, ...(draft.owner ? { notBy: draft.owner } : {}) }) : [];
            const ask4 = toAskAbout(alike, other, theirs, draft.text, topic, new Set<string>(draft.seen), new Set(near));
            if (!ask4.length) return;
            const marks = await ask(env, adviceTask(draft.text, ask4.map((c) => c.text)));
            fitting.push(...ask4.filter((_, i) => stands(marks[i]!)).map((c) => c.id));
          })().catch((e: unknown) => {
            if (!(e instanceof AiError)) throw e;
          })
        : undefined;
      const making = disguised(draft.text, text, names, sorting, made, () => 3 - Math.min(2, fitting.length), draft.lives, posts.length > 0, fitted).finally(() => (done = true));
      making.catch(() => {});
      const missing = () => made.failed ?? (done ? "unfit" : "late");
      const kind = () => (made.theirs ? { kind: { choice: made.theirs.choice, want: made.theirs.want, side: made.theirs.side } } : {});
      // With nothing real on the board, their own in a few lives is all there is to answer, so that is waited for longer.
      await Promise.race([making, wait(asked + (posts.length ? MIX_MS : DISGUISE_MS) - Date.now())]);
      // Asked for once, even when it's late and only comes as the extra one.
      let looked: Promise<Own | undefined> | undefined;
      const letter = () => (looked ??= verdict === "adult" || isMature(draft.text) || findDanger(draft.text) ? Promise.resolve(undefined) : backupFor(draft.text, names, made.theirs));
      let ahead: Own | undefined;
      if (posts.length && !made.mine.size && isOut(made.failed)) {
        // The main AI is used up or off, so nothing can be written. A letter written ahead of time takes that place right away.
        const found = Promise.all([letter().then((x) => void (ahead = x), () => undefined), fitted]);
        await Promise.race([found, wait(asked + LETTER_MS - Date.now())]);
      }
      const fits = fitting.map((post) => ({ post, fits: true }));
      const mine = ahead ? [ahead] : ownOf(made).slice(0, 3 - Math.min(2, fits.length));
      const mixed = posts.length > 0 && mine.length > 0;
      // Nothing can be written today, so there's no secret a close one could give away. The ones that fit come first, then the closest.
      const plain = posts.length > 0 && !mine.length && isOut(made.failed);
      const closestOnes = found.filter((c) => !fitting.includes(c.id)).map((c) => ({ post: c.id }));
      const three: Three = plain ? [...fits, ...closestOnes].slice(0, 3) : [...mine, ...fits].slice(0, 3);
      // One alone would be no secret at all, so then it goes between other people's.
      if (three.length < (mixed ? 2 : 3)) three.push(...posts.filter((post) => !fitting.includes(post)).slice(0, 3 - three.length).map((post) => ({ post })));
      if (three.length < 2 && !posts.length) three.length = 0;
      if (mixed) shuffle(three);
      made.over = mixed;
      await ctx.runMutation(internal.drafts.finish, {
        id,
        title: titleFor(text, checked),
        text,
        shortened: text !== draft.text,
        ...(cut.length ? { names: cut, typed: draft.text } : {}),
        topic,
        mature: verdict === "adult" || isMature(draft.text),
        three,
        ...(mixed ? { mixed, ...kind() } : plain ? { plain, ...kind() } : posts.length ? { hiding: true } : kind()),
        ...(vector ? { embedding: vector } : {}),
        ...(closest ? { closest } : {}),
      });
      if (!posts.length) {
        // They can still go on, but without the surprise.
        if (!mine.length) await trouble(ctx, "disguise", missing(), mostAgainst(made));
      } else if (plain) await trouble(ctx, "disguise", missing());
      else if (!mixed)
        hide = async () => {
          await Promise.race([making, wait(asked + HIDE_MS - Date.now())]);
          let own: Own | undefined = ownOf(made)[0];
          if (!own) {
            await trouble(ctx, "disguise", missing(), mostAgainst(made));
            own = await letter();
          }
          await ctx.runMutation(internal.drafts.hidden, { id, ...(own ? { own } : {}), ...kind() });
        };
    } catch (e) {
      if (!(e instanceof AiError && (await goPlain(ctx, id, draft)))) await ctx.runMutation(internal.drafts.halt, { id, stop: unchecked(e) });
      await trouble(ctx, "question", e);
      if (!(e instanceof AiError)) throw e;
    }
    // They already have real posts to answer. Whatever goes wrong from here on only means there's no surprise.
    await hide?.().catch(async (e: unknown) => {
      await ctx.runMutation(internal.drafts.hidden, { id });
      if (!(e instanceof AiError)) throw e;
    });
    return await sorted;
  },
});

/**
 * No AI at all, so nobody could read what they typed. They still get three real people's posts to answer, the closest ones
 * by words and by the kind of problem (shared/alike.ts). Only they see their own words, and those can't go up before a check.
 * False when it could be about someone who needs help, or there's nothing to show.
 */
async function goPlain(ctx: ActionCtx, id: Id<"drafts">, { text, hideMature, owner }: { text: string; hideMature: boolean; owner: string }): Promise<boolean> {
  if (mayNeedHelp(text)) return false;
  const { found } = await find(ctx, text, null, !hideMature, owner);
  if (found.length < 2) return false;
  const three = found.slice(0, 3);
  const { text: said, cut } = cutNames(text, []);
  await ctx.runMutation(internal.drafts.finish, {
    id,
    title: firstWords(said, 60),
    text: said,
    shortened: said !== text,
    ...(cut.length ? { names: cut, typed: text } : {}),
    topic: usualTopic(found.slice(0, 5)),
    mature: isMature(text),
    three: three.map((c) => ({ post: c.id })),
    plain: true,
    unchecked: true,
  });
  return true;
}
/** The tag most of the closest ones have. The AI picks the real one when it checks the post. */
function usualTopic(found: Found[]): Topic {
  const sums = new Map<Topic, number>();
  for (const { topic, score } of found) sums.set(topic, (sums.get(topic) ?? 0) + score);
  return [...sums].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "misc";
}

function shuffle(three: Three): void {
  for (let i = three.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [three[i], three[j]] = [three[j]!, three[i]!];
  }
}
/** It won't work again today, so there's no use in asking once more. */
const isOut = (e: AiError | undefined) => e?.code === "used_up" || e?.code === "off";
type Own = { mine: string; swaps?: Swap[]; fits?: boolean; life?: string; backup?: boolean };
type Three = ({ post: Id<"posts">; fits?: boolean } | Own)[];
const ownOf = (made: Made): Own[] => [...made.mine].map(([mine, life]) => ({ mine, fits: true, life }));
const mostAgainst = ({ against }: Made) => against.toSorted((a, b) => against.filter((x) => x === b).length - against.filter((x) => x === a).length)[0];
/**
 * Up to three real posts to go next to theirs, and the closest question that already has answers. One about the same thing
 * as theirs would give the whole idea away, so those only count when there's nothing else. They get to see it after.
 */
function realOnes(found: Found[], byMeaning: boolean, seen: ReadonlySet<string>, typed: string, about: string): { posts: Id<"posts">[]; other: Found[]; near: string[]; closest: Id<"posts"> | undefined } {
  const near = closeOnes(found, byMeaning ? (env.AI_EMBEDDER ?? null) : null);
  const now = Date.now();
  const pick = (from: Found[], count: number) =>
    pickSimilar(from.map((c) => ({ id: c.id, similarity: c.score, answers: c.answers, ageDays: (now - c.at) / 86_400_000 })), count) as Id<"posts">[];
  const unseen = (from: Found[]) => from.filter((c) => !seen.has(c.id));
  const posts: Id<"posts">[] = [];
  const close = new Set(near.map((c) => c.id));
  const other = found.filter((c) => !close.has(c.id) && !echoes(typed, c.text).length);
  const elsewhere = other.filter((c) => c.topic !== about);
  for (const post of [unseen(elsewhere), elsewhere, unseen(other), other].flatMap((from) => pick(from.slice(0, 8), 3)).concat(...[unseen(found), found].map((from) => from.toReversed().map((c) => c.id)))) if (posts.length < 3 && !posts.includes(post)) posts.push(post);
  return { posts, other: [...unseen(other), ...other.filter((c) => seen.has(c.id))].slice(0, ASK_ABOUT), near: [...close], closest: near.slice(0, 4).find((c) => c.answers > 0)?.id };
}

type Alike = { id: Id<"posts">; text: string; topic: string; choice: string; side: string | null };
/**
 * The real posts worth asking the AI about. First the ones whose writer wants the same thing as they do, has the same
 * choice and is on the same side, in another part of life. Then, if that leaves room, posts that are just not too close.
 * None may be about the same thing as theirs, or they'd know which of the three isn't a stranger's.
 */
function toAskAbout(alike: Alike[], other: Found[], theirs: Kind | undefined, typed: string, about: string, seen: ReadonlySet<string>, near: ReadonlySet<string>): { id: Id<"posts">; text: string }[] {
  const score = (p: Alike) => (p.choice === theirs?.choice ? 2 : 0) + (p.side === theirs?.side ? 2 : 0) + (p.topic !== about ? 1 : 0) + (seen.has(p.id) ? 0 : 1);
  const labeled = alike.filter((p) => !near.has(p.id) && !echoes(typed, p.text).length).toSorted((a, b) => score(b) - score(a));
  const out: { id: Id<"posts">; text: string }[] = [];
  for (const p of [...labeled, ...other]) if (out.length < ASK_ABOUT && !out.some((x) => x.id === p.id)) out.push({ id: p.id as Id<"posts">, text: p.text });
  return out;
}

/**
 * The closest letter written ahead of time, for when the AI wrote nothing that could be used. Only one the AI says the
 * same advice helps with, and nothing in it can give them away. Without one there's no surprise, and the page says so.
 */
async function backupFor(typed: string, names: string[], theirs: Kind | undefined): Promise<Own | undefined> {
  // Never in place of a worry about someone getting hurt. A made up letter could lose what matters most in theirs.
  if (!theirs || theirs.want === "safe") return undefined;
  const close = closestBackups(theirs).filter((b) => !sharesPerson(typed, b.text) && !echoes(typed, b.text).length && !giveaways(typed, b.text, names, DISGUISE).length).slice(0, 4);
  if (!close.length) return undefined;
  const marks = await ask(env, adviceTask(typed, close.map((b) => b.text)));
  const good = close.find((_, i) => stands(marks[i]!));
  return good ? { mine: good.text, backup: true } : undefined;
}

/** Their advice said about their real problem, and the list of what was changed. Both come a moment after the surprise, and it's fine without them. */
export const compare = internalAction({
  args: { id: v.id("drafts"), index: v.number() },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    const both = await ctx.runQuery(internal.drafts.both, args);
    if (!both) return null;
    const { text, disguise, advice, kind, asIs } = both;
    const show = async () => {
      const yours = await ask(env, yoursTask(text, disguise, advice));
      if (yours && isClean(yours) && isTheirAdvice(text, disguise, advice, yours)) await ctx.runMutation(internal.drafts.showYours, { ...args, yours });
    };
    const list = async () => {
      // Nothing was changed in a real post or a letter that was written ahead of time.
      if (asIs) return;
      const swaps = await ask(env, swapsTask(text, disguise));
      if (swaps.every((s) => isClean(s.theirs) && isClean(s.became))) await ctx.runMutation(internal.drafts.showSwaps, { ...args, swaps });
    };
    // One can fail without losing the other.
    // Something to read on the same kind of problem. It's an extra, so when it fails the page just doesn't show it.
    const reading = findReading(ctx, kind).catch(() => trouble(ctx, "reading", null));
    const failed = (await Promise.allSettled([show(), list()])).flatMap((r) => (r.status === "rejected" ? [r.reason as unknown] : []));
    for (const e of failed) await trouble(ctx, "disguise", e);
    await reading;
    const broke = failed.find((e) => !(e instanceof AiError));
    if (broke) throw broke;
    return null;
  },
});

export const both = internalQuery({
  args: { id: v.id("drafts"), index: v.number() },
  returns: v.union(v.null(), v.object({ text: v.string(), disguise: v.string(), advice: v.string(), kind: v.optional(labels), asIs: v.boolean() })),
  handler: async (ctx, { id, index }) => {
    const draft = await ctx.db.get("drafts", id);
    const chosen = draft?.ready?.three[index];
    const told = draft && turnOf(draft).told;
    if (told?.index !== index || !chosen) return null;
    const disguise = "mine" in chosen ? chosen.mine : (await ctx.db.get("posts", chosen.post))?.text;
    return disguise ? { text: draft!.ready!.text, disguise, advice: told.advice, asIs: !("mine" in chosen) || !!chosen.backup, ...(draft!.ready!.kind ? { kind: draft!.ready!.kind } : {}) } : null;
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
/** `mine` are the ones that can stand in for their problem, each with the part of life it's set in. `against` says what was wrong with the others. */
type Made = { mine: Map<string, string>; against: Against[]; theirs?: Kind; failed?: AiError; /** They're answering already, so nothing more needs to be written. */ over?: boolean };
/** What the AI is told before it writes again. */
const WRONG: Record<Exclude<Against, Part>, string> = {
  words: "It had contact details or something unsafe in it.",
  name: "It had a name in it. No names.",
  number: "It used a number from their problem. Use other numbers or none.",
  phrase: "It copied a run of their own words. Use other words.",
  length: "It was too short or too long. 20 to 55 words.",
  empty: "It was empty.",
  kind: "It didn't read like a real problem someone needs advice on.",
  about: "It was about the same thing as theirs. Nothing from never_about can be in a post.",
  worn: "It was set in a community garden or a pottery class, or it used a worn phrase like \"or just\", \"let it go\" or \"ruin the vibe\". Say it in fresh words.",
  adds: "It gave the writer two options they never named. Say what happened, or end with one open question.",
  event: "It was built around the same kind of event or thing as theirs, like a trip for a trip. Use something of another kind.",
  echo: "It used words that stand out from their problem. Use other words for everything.",
  drops: "It left out the two options they named. Every post names two options that match theirs.",
};
/** What code alone can see is wrong with a made up post. These come first, because they cost nothing. */
const looksWrong = (typed: string, post: string): Against | null => (isWorn(post) ? "worn" : echoes(typed, post).length ? "echo" : addsOptions(typed, post) ? "adds" : dropsOptions(typed, post) ? "drops" : null);
/** Why a made up post can't stand in for theirs, or null when it can. */
const wrongWith = (typed: string, post: string, theirs: Kind, kind: Kind, mark: Mark): Against | null => {
  if (!kind.real) return "kind";
  if (!hides(theirs, kind) || sharesPerson(typed, post)) return "about";
  if (mark.event) return "event";
  if (flipped(theirs, kind)) return "side";
  if (!mark.keeps) return "hard";
  // The kinds only say which part to fix. They don't decide.
  return mark.score < GOOD_ADVICE ? (lost(theirs, kind) ?? "decision") : null;
};

/**
 * What the checks make of disguises that are already written. It writes nothing and saves nothing. This is how the checks
 * were tried on the ones a person rated (docs/results.md). Run: npx convex run drafts:judge '{"pairs":[{"problem":"...","disguise":"..."}]}'
 */
export const judge = internalAction({
  args: { pairs: v.array(v.object({ problem: v.string(), disguise: v.string() })) },
  returns: v.array(v.string()),
  handler: async (_, { pairs }): Promise<string[]> => {
    const out: string[] = [];
    for (let i = 0; i < pairs.length; i += 4)
      out.push(
        ...(await Promise.all(
          pairs.slice(i, i + 4).map(async ({ problem, disguise }) => {
            const [[theirs], [kind], [mark]] = await Promise.all([ask(env, kindsTask([problem])), ask(env, kindsTask([disguise])), ask(env, adviceTask(problem, [disguise]))]).catch(() => [[], [], []]);
            if (!theirs || !kind || !mark) return "failed";
            return giveaways(problem, disguise, [], DISGUISE)[0] ?? looksWrong(problem, disguise) ?? wrongWith(problem, disguise, theirs, kind, mark) ?? "kept";
          }),
        )),
      );
    return out;
  },
});

/**
 * Writes their own problem into other people's lives. One of those only counts when the same advice helps, it's hard for
 * the same reason and nothing in it gives them away. When none does, the AI writes again and is told what was wrong.
 * `need` is how many it takes, which can go down while real posts are looked at (`fitted`), and `avoid` is where the last few
 * were set. With a `board` there are other people's posts to show, so it writes fewer again.
 */
async function disguised(typed: string, text: string, names: string[], sorting: Promise<Kind[]>, made: Made, need: () => number, avoid: string[], board: boolean, fitted?: Promise<void>): Promise<void> {
  // It's a nice extra. When the AI can't do a part, the question goes ahead with the rest.
  const skip = (e: unknown) => {
    if (!(e instanceof AiError)) throw e;
    made.failed = e;
  };
  const [theirs] = (await sorting.catch(skip)) ?? [];
  if (!theirs) return;
  made.theirs = theirs;
  const tell = new Set<string>();
  const no = (why: Against) => {
    made.against.push(why);
    tell.add(why in WRONG ? WRONG[why as keyof typeof WRONG] : FIX[why as Part](theirs));
  };
  // A few sets at once, because some don't fit. One can fail or be late without losing the others.
  const write = async (lives: string[], fix?: string[]) => {
    const posts = await ask(env, disguiseTask(withoutCode(text), theirs, lives, fix));
    const clean = posts
      .map((post, i) => ({ post: mended(typed, post), life: lives[i] ?? lives[0]! }))
      .filter(({ post }) => {
        const wrong = !isClean(post) ? "words" : hasName(post) ? "name" : (giveaways(typed, post, names, DISGUISE)[0] ?? looksWrong(typed, post));
        if (wrong) no(wrong);
        return !wrong;
      });
    const said = clean.map((c) => c.post);
    const [kinds, marks] = clean.length ? await Promise.all([ask(env, kindsTask(said)), ask(env, adviceTask(typed, said))]) : [[], []];
    clean.forEach(({ post, life }, i) => {
      const wrong = wrongWith(typed, post, theirs, kinds[i]!, marks[i]!);
      if (wrong) no(wrong);
      else made.mine.set(post, life);
    });
  };
  const enough = () => made.mine.size >= need();
  /** Over when there are enough good ones, or when all of these are back. */
  const until = (jobs: Promise<void>[]) =>
    new Promise<void>((over) => {
      let left = jobs.length;
      for (const job of jobs) void job.then(() => (enough() || --left === 0) && over());
    });
  let jobs = [...setsOfLives(avoid).slice(0, PAIRS).map((lives) => write(lives).catch(skip)), ...(fitted ? [fitted] : [])];
  await Promise.race([until(jobs), wait(FIRST_MS)]);
  // Every pair costs a part of the free AI for the day.
  const most = board ? PAIR_REWRITES : REWRITES;
  let rewrites = 0;
  for (let round = 0; round < most + 2 && !enough(); round++) {
    if (made.over || isOut(made.failed)) return;
    if ((tell.size || board) && rewrites < most) {
      // Two pairs at once when more than one is missing, but never more than `most` in all.
      const more = !board ? 2 : Math.min(need() - made.mine.size > 1 ? 2 : 1, most - rewrites);
      rewrites += board ? more : 1;
      const fix = [...tell].slice(-4);
      jobs = [...jobs, ...setsOfLives(avoid).slice(0, more).map((lives) => write(lives, fix.length ? fix : undefined).catch(skip))];
    }
    await until(jobs);
  }
  // Real posts take the other places, so which ones fit has to be known before theirs fills all three.
  await fitted;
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

const own = v.object({ mine: v.string(), swaps: v.optional(v.array(v.object({ theirs: v.string(), became: v.string() }))), fits: v.optional(v.boolean()), life: v.optional(v.string()), backup: v.optional(v.boolean()) });

/** Their own problem in another life is ready, or there won't be one. It goes after the real ones, so it's the last they answer. */
export const hidden = internalMutation({
  args: { id: v.id("drafts"), own: v.optional(own), kind: v.optional(labels) },
  returns: v.null(),
  handler: async (ctx, { id, own, kind }) => {
    const draft = await ctx.db.get("drafts", id);
    // Posted or deleted in the meantime, so there's nobody left to show it to.
    if (!draft?.ready?.hiding || draft.step === "posted") return null;
    const { hiding: _, ...ready } = draft.ready;
    await ctx.db.patch("drafts", id, { ready: { ...ready, three: own ? [...ready.three, own] : ready.three, ...(kind ? { kind } : {}) } });
    if (own?.life) await remember(ctx, own.life);
    // They answered already and were waiting for theirs.
    if (!own && draft.picked) await ctx.scheduler.runAfter(0, internal.drafts.compare, { id, index: draft.picked.index });
    return null;
  },
});
/** Only where a disguise was set is kept, so the next ones are set somewhere else. */
async function remember(ctx: MutationCtx, life: string): Promise<void> {
  const row = await ctx.db.query("recent").first();
  const lives = [...(row?.lives ?? []).filter((x) => x !== life), life].slice(-RECENT);
  if (row) await ctx.db.patch("recent", row._id, { lives });
  else await ctx.db.insert("recent", { lives });
}

export const finish = internalMutation({
  args: {
    id: v.id("drafts"),
    title: v.optional(v.string()),
    text: v.string(),
    shortened: v.boolean(),
    names: v.optional(v.array(v.string())),
    typed: v.optional(v.string()),
    topic,
    mature: v.boolean(),
    embedding: v.optional(v.array(v.float64())),
    three: v.array(v.union(v.object({ post: v.id("posts"), fits: v.optional(v.boolean()) }), own)),
    hiding: v.optional(v.boolean()),
    mixed: v.optional(v.boolean()),
    plain: v.optional(v.boolean()),
    unchecked: v.optional(v.boolean()),
    closest: v.optional(v.id("posts")),
    kind: v.optional(labels),
  },
  returns: v.null(),
  handler: async (ctx, { id, ...ready }) => {
    const draft = await ctx.db.get("drafts", id);
    if (draft?.step !== "working") return null;
    await ctx.db.patch("drafts", id, { step: "ready", text: "", seen: undefined, ready });
    const own = ready.mixed && ready.three.find((t) => "mine" in t);
    if (own && own.life) await remember(ctx, own.life);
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
      const { title, text, name, newName, keep } = draft.pending;
      // Only what's new is checked, so a new name on checked words is one tiny question for the AI.
      const [first, nameOk, kinds] = await Promise.all([
        draft.sameWords ? null : ask(env, checkTask(text, title)),
        !newName || ask(env, nameTask(name)),
        // Without a label it couldn't be found for someone who needs the same advice.
        draft.unchecked ? ask(env, kindsTask([text])).catch(() => null) : null,
      ]);
      const words = first && (await sureOf(first, (task) => ask(env, task)));
      if (words && !passes(words.verdict)) await ctx.runMutation(internal.drafts.refuseEdit, { id, stop: words.verdict });
      else if (!nameOk) await ctx.runMutation(internal.drafts.refuseEdit, { id, stop: "name_refused" });
      else {
        // Names they typed in later are cut down like the first ones were, unless they said to leave them.
        const cut = (from: string) => (words && !keep ? cutNames(from, words.names, words.famous) : { text: from, cut: [] });
        const [short, top] = [cut(text), cut(title ?? "")];
        const said = words && short.text;
        const headline = words && said && (title ? top.text : titleFor(said, words));
        const vector = said && (await numbersFor(ctx, said));
        const names = [...new Set([...short.cut, ...top.cut])];
        await ctx.runMutation(internal.drafts.postEdit, {
          id,
          ...(words && said && headline ? { checked: { title: headline, text: said, topic: words.topic, mature: words.verdict === "adult" || isMature(`${headline} ${said}`) } } : {}),
          ...(vector ? { embedding: vector } : {}),
          ...(kinds?.[0] ? { kind: { choice: kinds[0].choice, want: kinds[0].want, side: kinds[0].side } } : {}),
          // They see it before anyone else does. When the check came hours late nobody is there to ask, so it goes up without the names.
          ...(names.length && !draft.waited ? { names } : {}),
        });
      }
    } catch (e) {
      if (!(e instanceof AiError)) {
        await ctx.runMutation(internal.drafts.refuseEdit, { id, stop: "unchecked" });
        await trouble(ctx, "edit", e);
        throw e;
      }
      if (await ctx.runMutation(internal.drafts.putOffEdit, { id })) await trouble(ctx, "edit", e);
    }
    return null;
  },
});

/** No AI could check it, so it waits and is tried again by itself. They can close the page or take it back. True the first time. */
export const putOffEdit = internalMutation({
  args: { id: v.id("drafts") },
  returns: v.boolean(),
  handler: async (ctx, { id }) => {
    const draft = await ctx.db.get("drafts", id);
    if (draft?.step !== "posting") return false;
    const tries = (draft.tries ?? 0) + 1;
    const wait = nextTry(tries - 1, draft._creationTime);
    if (wait === null) await ctx.runMutation(internal.drafts.refuseEdit, { id, stop: "unchecked" });
    else {
      await ctx.db.patch("drafts", id, { tries });
      await ctx.scheduler.runAfter(wait, internal.drafts.checkEdit, { id });
      await watch(ctx, { draft: id, ...(draft.edits ? { edits: draft.edits } : {}), tries }, wait);
    }
    return tries === 1;
  },
});

export const refuseEdit = internalMutation({
  args: { id: v.id("drafts"), stop },
  returns: v.null(),
  handler: async (ctx, { id, stop }) => {
    const draft = await ctx.db.get("drafts", id);
    if (draft?.step === "posting") await ctx.db.patch("drafts", id, { step: "ready", stop, pending: undefined, tries: undefined });
    return null;
  },
});

export const postEdit = internalMutation({
  args: { id: v.id("drafts"), checked: v.optional(v.object({ title: v.string(), text: v.string(), topic, mature: v.boolean() })), embedding: v.optional(v.array(v.float64())), kind: v.optional(labels), names: v.optional(v.array(v.string())) },
  returns: v.null(),
  handler: async (ctx, { id, checked, embedding, kind, names }) => {
    const draft = await ctx.db.get("drafts", id);
    if (draft?.step !== "posting" || !draft.pending || !draft.ready) return null;
    if (names && checked) {
      // It passed, but there's a name in it. They get it back with the name cut, and posting that needs no new check.
      const { unchecked: _, ...ready } = draft.ready;
      await ctx.db.patch("drafts", id, { step: "ready", pending: undefined, tries: undefined, ready: { ...ready, ...checked, embedding, shortened: true, names, typed: draft.pending.text, ...(kind ? { kind } : {}) } });
      return null;
    }
    const { newName: _, keep: kept, ...pending } = draft.pending;
    const holder = await holderOf(ctx, pending.name);
    // Someone else can take the name while the AI is looking.
    if (holder && holder !== draft.owner) await ctx.db.patch("drafts", id, { step: "ready", stop: "name_taken", pending: undefined, tries: undefined });
    else {
      const { topic, mature, embedding: first } = draft.ready;
      const found = checked ? { ...checked, embedding } : { topic, mature, embedding: first };
      // A tag they picked themselves stays, whatever the AI would pick for the new words.
      await post(ctx, { ...draft, ready: { ...draft.ready, ...(kind ? { kind } : {}), ...(kept ? { names: undefined, typed: undefined, shortened: false } : {}) } }, { ...pending, ...found, topic: pending.topic ?? found.topic });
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
