import { v } from "convex/values";
import { ask, AiError, cosine, embed } from "../shared/ai";
import { closeOnes } from "../shared/closeness";
import { giveaways, sameNumbers, samePeople, shortenNames } from "../shared/disguise";
import { EDITS_PER_QUESTION, HOLD_MS, KEEP_DRAFT_MS, QUESTION_MAX, QUESTION_MIN_WORDS, REWORDS_PER_QUESTION } from "../shared/limits";
import { canMatch, decide } from "../shared/match";
import { cleanName, hasPhone, isName, isSuggested } from "../shared/names";
import { pickSimilar } from "../shared/rank";
import { findDanger, hasContact, isMature, type Danger } from "../shared/safety";
import { checkTask, disguiseTask, judgeTask, keptTask, nameTask, passes, rewordTask, sureOf } from "../shared/tasks";
import { tidy, words } from "../shared/words";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { env, internalAction, internalMutation, internalQuery, mutation, query, type ActionCtx, type MutationCtx, type QueryCtx } from "./_generated/server";
import { addAnswer, type Refused } from "./answers";
import { take } from "./limits";
import { checkSecret, ownerOf, today } from "./people";
import { oneLine, saveVector, titleFor, unfit, type Unfit } from "./posts";
import { look, stop, topic } from "./schema";
import { find } from "./search";

const bySlug = (ctx: QueryCtx, slug: string) =>
  ctx.db.query("drafts").withIndex("by_slug", (q) => q.eq("slug", slug)).unique();

type StartResult = { ok: true } | { ok: false; why: "short" | "long" | "private" | "limit_you" | "limit_all" | "busy" } | { ok: false; why: "danger"; kind: Danger };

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
    if (hasContact(text)) return { ok: false, why: "private" };
    if (await bySlug(ctx, args.slug)) throw new Error("bad id");
    const limit = await take(ctx, "questions", owner);
    if (limit !== "ok") return { ok: false, why: limit };
    const id = await ctx.db.insert("drafts", { slug: args.slug, owner, text, step: "working", deleteAt: Date.now() + KEEP_DRAFT_MS, ...(args.mature ? {} : { hideMature: true }) });
    await ctx.scheduler.runAfter(0, internal.drafts.work, { id });
    return { ok: true };
  },
});

export const get = query({
  args: { slug: v.string(), secret: v.string() },
  handler: async (ctx, { slug, secret }) => {
    const draft = await bySlug(ctx, slug);
    if (!draft || draft.owner !== (await ownerOf(secret))) return null;
    const { step, ready, picked } = draft;
    if (!ready) return { step, stop: draft.stop ?? null, posted: draft.posted ?? null, three: [], title: "", text: "", shortened: false, last: null, reword: null, reveal: null };
    const three = await Promise.all(
      ready.three.map(async (t) => {
        if ("mine" in t) return t.mine;
        const post = await ctx.db.get("posts", t.post);
        return post?.state === "live" ? post.text : "This one was just taken down.";
      }),
    );
    // Until they've answered, nothing here says that one of the three is theirs.
    const mine = ready.three.findIndex((t) => "mine" in t);
    const chosen = picked && ready.three[picked.index];
    return {
      step,
      stop: draft.stop ?? null,
      posted: draft.posted ?? null,
      three,
      title: ready.title ?? "",
      text: ready.text,
      shortened: ready.shortened ?? false,
      last: draft.last ?? null,
      reword: draft.reword ? { step: draft.reword.step, text: draft.reword.text ?? "" } : null,
      reveal: picked
        ? {
            index: picked.index,
            advice: picked.advice,
            mine: mine < 0 ? null : mine,
            post: (chosen && "post" in chosen ? chosen.post : ready.closest) ?? null,
          }
        : null,
    };
  },
});

export const answer = mutation({
  args: { slug: v.string(), secret: v.string(), index: v.number(), text: v.string() },
  handler: async (ctx, args): Promise<Refused | null> => {
    const draft = await bySlug(ctx, args.slug);
    const owner = await ownerOf(args.secret);
    const chosen = draft?.ready?.three[args.index];
    if (!draft || !chosen || draft.owner !== owner || draft.picked) return "gone";
    const advice = tidy(args.text);
    if ("post" in chosen) {
      const refused = await addAnswer(ctx, chosen.post, owner, advice);
      if (refused) return refused;
    } else {
      // Advice to themselves stays in the draft. It's never public.
      if (words(advice).length < 4) return "short";
      if (advice.length > 600) return "long";
      if (findDanger(advice)) return "danger";
    }
    await ctx.db.patch("drafts", draft._id, { picked: { index: args.index, advice } });
    return null;
  },
});

type PublishResult = "posted" | "checking" | "name_bad" | "name_taken" | "name_refused" | "limit_edits" | Unfit | "gone";

export const publish = mutation({
  args: { slug: v.string(), secret: v.string(), name: v.string(), look, title: v.string(), text: v.string() },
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
      await post(ctx, draft, { ...said, name, look: args.look, topic: draft.ready.topic, mature: draft.ready.mature, embedding: draft.ready.embedding });
      return "posted";
    }
    // They wrote these words or this name themselves, so the AI has to look before anyone else does.
    const edits = (draft.edits ?? 0) + 1;
    if (edits > EDITS_PER_QUESTION) return "limit_edits";
    await ctx.db.patch("drafts", draft._id, { step: "posting", stop: undefined, edits, pending: { ...said, name, look: args.look, newName } });
    await ctx.scheduler.runAfter(0, internal.drafts.checkEdit, { id: draft._id });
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

const DISGUISE = { phrase: true, numbers: true, min: 15, max: 70 };
const isClean = (s: string) => !hasContact(s) && !findDanger(s);

/** One safety check, and the words stay theirs. The disguise costs two more calls, so it's only made when it can be used. */
export const work = internalAction({
  args: { id: v.id("drafts") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const draft = await ctx.runQuery(internal.drafts.read, { id });
    if (!draft || draft.step !== "working") return null;
    try {
      const checked = await sureOf(await ask(env, checkTask(draft.text)), (task) => ask(env, task));
      const { verdict, topic, names, famous } = checked;
      if (!passes(verdict)) {
        await ctx.runMutation(internal.drafts.halt, { id, stop: verdict });
        return null;
      }
      const text = shortenNames(draft.text, names, famous);
      const vector = (await embed(env, [text]))?.[0] ?? null;
      const found = await similar(ctx, text, vector, !draft.hideMature, draft.owner);
      // With nobody else's question to sit beside, hiding theirs would be no secret at all.
      const mine = vector && found.three.length >= 2 ? await disguised(draft.text, text, names, vector) : null;
      const three: ({ post: Id<"posts"> } | { mine: string })[] = found.three.slice(0, mine ? 2 : 3).map((post) => ({ post }));
      if (mine) three.splice(Math.floor(Math.random() * 3), 0, { mine });
      await ctx.runMutation(internal.drafts.finish, {
        id,
        title: titleFor(text, checked),
        text,
        shortened: text !== draft.text,
        topic,
        mature: verdict === "adult" || isMature(draft.text),
        three,
        ...(vector ? { embedding: vector } : {}),
        ...(found.closest ? { closest: found.closest } : {}),
      });
    } catch (e) {
      await ctx.runMutation(internal.drafts.halt, { id, stop: "unchecked" });
      if (!(e instanceof AiError)) throw e;
    }
    return null;
  },
});

/**
 * Their problem in someone else's life, or null. It's only used when nothing in it gives them away,
 * and the judge and the similarity score both call it the same problem.
 */
async function disguised(typed: string, text: string, names: string[], vector: number[]): Promise<string | null> {
  if (!canMatch(env.AI_EMBEDDER ?? "")) return null;
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      const disguise = await ask(env, disguiseTask(text));
      if (!isClean(disguise) || giveaways(typed, disguise, names, DISGUISE).length) continue;
      const [judged, other] = await Promise.all([ask(env, judgeTask(text, disguise)), embed(env, [disguise])]);
      return !judged.advice && other && decide(judged, cosine(vector, other[0]!), env.AI_EMBEDDER ?? "") === "same" ? disguise : null;
    }
    return null;
  } catch (e) {
    // It's a nice extra. The question still goes ahead without it.
    if (e instanceof AiError) return null;
    throw e;
  }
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

/** Three that are close and could use an answer, and the closest one that already has some. */
async function similar(ctx: ActionCtx, text: string, vector: number[] | null, mature: boolean, owner: string): Promise<{ three: Id<"posts">[]; closest: Id<"posts"> | undefined }> {
  const found = await find(ctx, text, vector, mature, owner);
  const now = Date.now();
  const three = pickSimilar(
    found.slice(0, 6).map((c) => ({ id: c.id, similarity: c.score, answers: c.answers, ageDays: (now - c.at) / 86_400_000 })),
    3,
  ) as Id<"posts">[];
  return { three, closest: closeOnes(found, vector ? (env.AI_EMBEDDER ?? null) : null).find((c) => c.answers > 0)?.id };
}

export const finish = internalMutation({
  args: {
    id: v.id("drafts"),
    title: v.optional(v.string()),
    text: v.string(),
    shortened: v.boolean(),
    topic,
    mature: v.boolean(),
    embedding: v.optional(v.array(v.float64())),
    three: v.array(v.union(v.object({ post: v.id("posts") }), v.object({ mine: v.string() }))),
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
    if (await ctx.db.get("drafts", id)) await ctx.db.patch("drafts", id, { step: "stopped", stop, text: "" });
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
        const vector = said && (await embed(env, [said]))?.[0];
        await ctx.runMutation(internal.drafts.postEdit, { id, ...(words && said && headline ? { checked: { title: headline, text: said, topic: words.topic, mature: words.verdict === "adult" || isMature(`${headline} ${said}`) } } : {}), ...(vector ? { embedding: vector } : {}) });
      }
    } catch (e) {
      await ctx.runMutation(internal.drafts.refuseEdit, { id, stop: "unchecked" });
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
      await post(ctx, draft, { ...pending, ...(checked ? { ...checked, embedding } : { topic, mature, embedding: first }) });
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
