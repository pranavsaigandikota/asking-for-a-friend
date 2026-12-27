import { paginationOptsValidator } from "convex/server";
import { v } from "convex/values";
import { ask, AiError } from "../shared/ai";
import { alikeness, tellingWords } from "../shared/alike";
import { ANSWERS_FOR_SUMMARY, POPULAR_SCORE, QUESTION_MAX, QUESTION_MIN_WORDS, REPORTS_TO_HIDE, TITLE_MAX } from "../shared/limits";
import { cleanName } from "../shared/names";
import { hotness, rankAnswers } from "../shared/rank";
import { findDanger, hasContact, isMature } from "../shared/safety";
import { isMash, noNewNumbers, shortenNames } from "../shared/disguise";
import { checkTask, passes, sureOf } from "../shared/tasks";
import { firstWords, tidy, words } from "../shared/words";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { env, internalAction, internalMutation, internalQuery, mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { nextTry, watch } from "./late";
import { take } from "./limits";
import { numbersFor } from "./numbers";
import { connectionOf, ownerOf, postKey } from "./people";
import { trouble } from "./report";
import { look, stop, topic } from "./schema";

/** What a browser may see. Owner codes, embeddings and report counts stay on the server. */
export const card = (p: Doc<"posts">) => ({
  id: p._id,
  title: p.title ?? null,
  text: p.text,
  topic: p.topic,
  look: p.look,
  name: p.name ?? null,
  source: p.source ?? null,
  answers: p.answers,
  /** Upvotes minus downvotes. */
  votes: p.ups - (p.downs ?? 0),
  mature: p.mature,
  popular: p.popular ?? false,
  edited: p.edited ?? false,
  at: p._creationTime,
});
export type Card = ReturnType<typeof card>;

/**
 * Popular ones on top. It's the same for everyone, so Convex reads it once and shares it.
 * The main page only has a mature post once plenty of people liked it. Its topic and search always have it.
 */
export const feed = query({
  args: { topic: v.optional(topic), mature: v.boolean(), /** True for only the starters that came with the app, false for only what people posted here. */ starters: v.optional(v.boolean()), paginationOpts: paginationOptsValidator },
  handler: async (ctx, { topic, mature, starters, paginationOpts }) => {
    const posts = topic
      ? ctx.db.query("posts").withIndex("by_state_and_topic_and_hot", (q) => q.eq("state", "live").eq("topic", topic))
      : ctx.db.query("posts").withIndex("by_state_and_hot", (q) => q.eq("state", "live"));
    const fine = mature && topic ? posts : posts.filter((q) => q.or(q.eq(q.field("mature"), false), mature && q.eq(q.field("popular"), true)));
    const shown = starters === undefined ? fine : fine.filter((q) => (starters ? q.neq(q.field("source"), undefined) : q.eq(q.field("source"), undefined)));
    const page = await shown.order("desc").paginate({ ...paginationOpts, numItems: Math.min(paginationOpts.numItems, 24) });
    return { ...page, page: page.page.map(card) };
  },
});

export const byName = query({
  args: { name: v.string(), mature: v.boolean() },
  handler: async (ctx, { name, mature }) => {
    const posts = await ctx.db
      .query("posts")
      .withIndex("by_name", (q) => q.eq("name", cleanName(name)).eq("state", "live"))
      .order("desc")
      .take(50);
    return posts.filter((p) => mature || !p.mature).map(card);
  },
});

/** Everything this browser posted, including anything that was hidden after reports. */
export const mine = query({
  args: { secret: v.string() },
  handler: async (ctx, { secret }) => {
    const me = await ownerOf(secret);
    const posts = await ctx.db.query("posts").withIndex("by_owner", (q) => q.eq("owner", me)).order("desc").take(50);
    return posts.map((p) => ({ ...card(p), hidden: p.state === "hidden" }));
  },
});

/** How this browser voted and which posts it wrote. Kept out of the feed so the feed can be shared. */
export const touched = query({
  args: { secret: v.string() },
  handler: async (ctx, { secret }) => {
    const me = await ownerOf(secret);
    const [votes, own] = await Promise.all([
      ctx.db.query("postVotes").withIndex("by_voter", (q) => q.eq("voter", me)).order("desc").take(300),
      ctx.db.query("posts").withIndex("by_owner", (q) => q.eq("owner", me)).order("desc").take(50),
    ]);
    return { up: votes.flatMap((x) => (x.up ? x.post : [])), down: votes.flatMap((x) => (x.up ? [] : x.post)), own: own.map((p) => p._id) };
  },
});

/** One vote per browser, up or down, and none on your own. Null takes it back. */
export const vote = mutation({
  args: { id: v.id("posts"), secret: v.string(), up: v.union(v.boolean(), v.null()) },
  returns: v.null(),
  handler: async (ctx, { id, secret, up }) => {
    const post = await ctx.db.get("posts", id);
    const voter = await ownerOf(secret);
    if (post?.state !== "live" || post.owner === voter) return null;
    const before = await ctx.db.query("postVotes").withIndex("by_post_and_voter", (q) => q.eq("post", id).eq("voter", voter)).unique();
    if ((before?.up ?? null) === up || (await take(ctx, "votes", voter)) !== "ok") return null;
    if (before) await ctx.db.delete("postVotes", before._id);
    if (up !== null) await ctx.db.insert("postVotes", { post: id, voter, up });
    const count = (was: number, which: boolean) => Math.max(0, was + Number(up === which) - Number(before?.up === which));
    const [ups, downs] = [count(post.ups, true), count(post.downs ?? 0, false)];
    await ctx.db.patch("posts", id, { ups, downs, popular: ups - downs >= POPULAR_SCORE, hot: hotness(post._creationTime, ups - downs) });
    return null;
  },
});

export const thread = query({
  args: { id: v.string(), secret: v.string(), key: v.optional(v.string()), mature: v.boolean() },
  handler: async (ctx, args) => {
    const id = ctx.db.normalizeId("posts", args.id);
    const post = id && (await ctx.db.get("posts", id));
    const me = await ownerOf(args.secret);
    const mine = !!post && (await isTheirs(post, args.secret, args.key));
    // A hidden post still opens for its writer, so they can delete it.
    if (!post || (post.state !== "live" && !mine)) return null;
    if (post.mature && !args.mature && !mine) return "mature" as const;
    const live = await ctx.db
      .query("answers")
      .withIndex("by_post_and_state", (q) => q.eq("post", post._id).eq("state", "live"))
      .take(200);
    const own = await ctx.db
      .query("answers")
      .withIndex("by_post_and_owner", (q) => q.eq("post", post._id).eq("owner", me))
      .order("desc")
      .take(3);
    const allowed = live.filter((a) => args.mature || !a.mature || a.owner === me);
    const ranked = rankAnswers(
      allowed.map((a) => ({ ...a, at: a._creationTime, ...(a.source ? { elsewhere: a.source.votes } : {}) })),
    ).slice(0, 50);
    const answers = await Promise.all(
      ranked.map(async (a) => {
        const vote = await ctx.db
          .query("votes")
          .withIndex("by_answer_and_voter", (q) => q.eq("answer", a._id).eq("voter", me))
          .unique();
        return {
          id: a._id,
          text: a.text,
          source: a.source ?? null,
          helpful: a.helpful,
          mine: a.owner === me,
          mature: a.mature,
          vote: vote ? (vote.helpful ? "up" : "down") : null,
          at: a._creationTime,
        } as const;
      }),
    );
    return {
      ...card(post),
      mine,
      /** For the private link. Only its writer gets it. */
      key: mine ? await postKey(post.owner!, post._id) : null,
      checking: mine && post.pending !== undefined,
      /** No AI can check the change right now, so it goes up later by itself. */
      late: mine && !!post.pending?.tries,
      stop: mine ? (post.stop ?? null) : null,
      hidden: post.state === "hidden",
      /** Not up yet, because it can still be undone. */
      held: post.state === "held",
      summary: post.summary && (args.mature || !post.summary.mature) ? { text: post.summary.text, answers: post.summary.answers } : null,
      /** How many answers aren't shown because mature ones are turned off. */
      leftOut: live.length - allowed.length,
      list: answers,
      /** This browser's answers that aren't public: still being checked, or stopped. */
      waiting: own
        .filter((a) => a.state === "checking" || a.state === "stopped")
        .map((a) => ({ id: a._id, text: a.text, stop: a.state === "stopped" ? (a.stop ?? "unchecked") : null, late: !!a.tries })),
    };
  },
});

export const report = mutation({
  args: { post: v.optional(v.id("posts")), answer: v.optional(v.id("answers")), secret: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const about = args.answer ?? args.post;
    if (!about) return null;
    const reporter = await ownerOf(args.secret);
    const before = await ctx.db
      .query("reports")
      .withIndex("by_about_and_reporter", (q) => q.eq("about", about).eq("reporter", reporter))
      .unique();
    // One person can have many browsers, so each report has to come from a different connection as well.
    const from = await connectionOf(ctx);
    const sameFrom = from
      ? await ctx.db.query("reports").withIndex("by_about_and_from", (q) => q.eq("about", about).eq("from", from)).first()
      : null;
    if (before || sameFrom || (await take(ctx, "reports", reporter)) !== "ok") return null;
    if (args.answer) {
      const answer = await ctx.db.get("answers", args.answer);
      if (!answer || answer.state !== "live") return null;
      // Starters were read by a person before they went in, so reports are counted but don't hide them.
      const hide = !answer.source && answer.reports + 1 >= REPORTS_TO_HIDE;
      await ctx.db.patch("answers", answer._id, { reports: answer.reports + 1, ...(hide ? { state: "hidden" as const } : {}) });
      if (hide) await lostAnswer(ctx, answer.post);
    } else if (args.post) {
      const post = await ctx.db.get("posts", args.post);
      if (!post || post.state !== "live") return null;
      const hide = !post.source && post.reports + 1 >= REPORTS_TO_HIDE;
      await ctx.db.patch("posts", post._id, { reports: post.reports + 1, ...(hide ? { state: "hidden" as const } : {}) });
    }
    await ctx.db.insert("reports", { about, reporter, ...(from ? { from } : {}) });
    return null;
  },
});

/** For when they didn't mean to. If their report is what hid it, it comes back. */
export const unreport = mutation({
  args: { post: v.optional(v.id("posts")), answer: v.optional(v.id("answers")), secret: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const about = args.answer ?? args.post;
    if (!about) return null;
    const reporter = await ownerOf(args.secret);
    const report = await ctx.db
      .query("reports")
      .withIndex("by_about_and_reporter", (q) => q.eq("about", about).eq("reporter", reporter))
      .unique();
    if (!report) return null;
    await ctx.db.delete("reports", report._id);
    if (args.answer) {
      const answer = await ctx.db.get("answers", args.answer);
      if (!answer) return null;
      const back = answer.state === "hidden" && answer.reports === REPORTS_TO_HIDE;
      await ctx.db.patch("answers", answer._id, { reports: Math.max(0, answer.reports - 1), ...(back ? { state: "live" as const } : {}) });
      if (back && (await countAnswers(ctx, answer.post, 1)) >= ANSWERS_FOR_SUMMARY) await ctx.scheduler.runAfter(0, internal.answers.summarise, { post: answer.post });
    } else if (args.post) {
      const post = await ctx.db.get("posts", args.post);
      if (!post) return null;
      const back = post.state === "hidden" && post.reports === REPORTS_TO_HIDE;
      await ctx.db.patch("posts", post._id, { reports: Math.max(0, post.reports - 1), ...(back ? { state: "live" as const } : {}) });
    }
    return null;
  },
});

export async function countAnswers(ctx: MutationCtx, id: Id<"posts">, change: 1 | -1) {
  const post = await ctx.db.get("posts", id);
  if (post) await ctx.db.patch("posts", id, { answers: Math.max(0, post.answers + change) });
  return post ? post.answers + change : 0;
}

/** When an answer goes away, a summary that used it goes too, and a new one is made if enough answers are left. */
export async function lostAnswer(ctx: MutationCtx, id: Id<"posts">) {
  const left = await countAnswers(ctx, id, -1);
  await ctx.db.patch("posts", id, { summary: undefined });
  if (left >= ANSWERS_FOR_SUMMARY) await ctx.scheduler.runAfter(0, internal.answers.summarise, { post: id });
}

/** Written in this browser, or opened with its private link. */
const isTheirs = async (post: Doc<"posts">, secret: string, key: string | undefined) =>
  !!post.owner && (post.owner === (await ownerOf(secret)) || (key !== undefined && key === (await postKey(post.owner, post._id))));

export const oneLine = (s: string) => tidy(s).replace(/\s+/g, " ");
/** The AI's title if it's clean, short and true to the numbers. Otherwise the start of what they wrote. */
export function titleFor(text: string, { title, names, famous }: { title: string; names: string[]; famous: string[] }): string {
  const said = oneLine(shortenNames(title, names, famous));
  return said && said.length <= TITLE_MAX && !findDanger(said) && !hasContact(said) && noNewNumbers(text, said) ? said : firstWords(text, 60);
}
export type Unfit = "short" | "long" | "spam" | "danger" | "private";
/** What code can tell about a question before the AI sees it. */
export function unfit(title: string, text: string): Unfit | null {
  if (findDanger(`${title} ${text}`)) return "danger";
  if (hasContact(text) || hasContact(title)) return "private";
  if (words(text).length < QUESTION_MIN_WORDS) return "short";
  if (isMash(text)) return "spam";
  return text.length > QUESTION_MAX || title.length > TITLE_MAX ? "long" : null;
}
/** A new question and an old answer can be fine alone and not together, such as an age and an answer about sex. */
async function clashes(ctx: QueryCtx, id: Id<"posts">, title: string, text: string) {
  const answers = await ctx.db.query("answers").withIndex("by_post_and_state", (q) => q.eq("post", id)).take(500);
  return answers.some((a) => a.state !== "stopped" && findDanger(`${title} ${text} ${a.text}`));
}

/** The old words stay up until the new ones pass. A new look or tag needs no check. An empty title gets one from the AI. */
export const edit = mutation({
  args: { id: v.id("posts"), secret: v.string(), key: v.optional(v.string()), title: v.string(), text: v.string(), look, topic: v.optional(topic) },
  handler: async (ctx, args): Promise<"saved" | "checking" | "gone" | Unfit | "limit_you" | "limit_all" | "busy"> => {
    const post = await ctx.db.get("posts", args.id);
    if (!post || post.state !== "live" || !(await isTheirs(post, args.secret, args.key))) return "gone";
    if (post.pending) return "busy";
    const [title, text] = [oneLine(args.title), tidy(args.text)];
    if (text === post.text && title === (post.title ?? "")) {
      await ctx.db.patch("posts", post._id, { look: args.look, topic: args.topic ?? post.topic, stop: undefined });
      return "saved";
    }
    const problem = unfit(title, text) ?? ((await clashes(ctx, post._id, title, text)) ? "danger" : null);
    if (problem) return problem;
    // It costs the same AI as asking, so it counts as one.
    const limit = await take(ctx, "questions", post.owner!);
    if (limit !== "ok") return limit;
    await ctx.db.patch("posts", post._id, { stop: undefined, pending: { ...(title ? { title } : {}), text, look: args.look, ...(args.topic ? { topic: args.topic } : {}), at: Date.now() } });
    await ctx.scheduler.runAfter(0, internal.posts.checkChange, { id: post._id });
    await watch(ctx, { post: post._id, at: Date.now() });
    return "checking";
  },
});

export const pendingOf = internalQuery({
  args: { id: v.id("posts") },
  handler: async (ctx, { id }) => (await ctx.db.get("posts", id))?.pending ?? null,
});

export const checkChange = internalAction({
  args: { id: v.id("posts") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const change = await ctx.runQuery(internal.posts.pendingOf, { id });
    if (!change) return null;
    try {
      const checked = await sureOf(await ask(env, checkTask(change.text, change.title)), (task) => ask(env, task));
      const { verdict, topic, names, famous } = checked;
      if (!passes(verdict)) {
        await ctx.runMutation(internal.posts.settleChange, { id, stop: verdict });
        return null;
      }
      const text = shortenNames(change.text, names, famous);
      const title = change.title ? shortenNames(change.title, names, famous) : titleFor(text, checked);
      const vector = (await numbersFor(ctx, text)) ?? undefined;
      const mature = verdict === "adult" || isMature(`${title} ${text}`);
      await ctx.runMutation(internal.posts.settleChange, { id, passed: { title, text, topic, mature, ...(vector ? { embedding: vector } : {}) } });
    } catch (e) {
      if (!(e instanceof AiError)) {
        await ctx.runMutation(internal.posts.settleChange, { id, stop: "unchecked" });
        await trouble(ctx, "edit", e);
        throw e;
      }
      if (await ctx.runMutation(internal.posts.putOffChange, { id })) await trouble(ctx, "edit", e);
    }
    return null;
  },
});

/** No AI could check the new words, so the old ones stay up and it's tried again by itself. True the first time. */
export const putOffChange = internalMutation({
  args: { id: v.id("posts") },
  returns: v.boolean(),
  handler: async (ctx, { id }) => {
    const pending = (await ctx.db.get("posts", id))?.pending;
    if (!pending) return false;
    const { at = Date.now() } = pending;
    const tries = (pending.tries ?? 0) + 1;
    const wait = nextTry(tries - 1, at);
    if (wait === null) await ctx.runMutation(internal.posts.settleChange, { id, stop: "unchecked" });
    else {
      await ctx.db.patch("posts", id, { pending: { ...pending, at, tries } });
      await ctx.scheduler.runAfter(wait, internal.posts.checkChange, { id });
      await watch(ctx, { post: id, at, tries }, wait);
    }
    return tries === 1;
  },
});

export const settleChange = internalMutation({
  args: { id: v.id("posts"), stop: v.optional(stop), passed: v.optional(v.object({ title: v.string(), text: v.string(), topic, mature: v.boolean(), embedding: v.optional(v.array(v.float64())) })) },
  returns: v.null(),
  handler: async (ctx, { id, stop, passed }) => {
    const post = await ctx.db.get("posts", id);
    if (!post?.pending) return null;
    const { look, topic } = post.pending;
    const { title, text } = passed ?? post.pending;
    // Someone may have answered while the AI was looking.
    const refused = stop ?? (!passed ? "unchecked" : (await clashes(ctx, id, title ?? "", text)) ? "danger" : null);
    if (refused || !passed) {
      await ctx.db.patch("posts", id, { pending: undefined, stop: refused ?? "unchecked" });
      return null;
    }
    if (post.vector) await ctx.db.delete("vectors", post.vector);
    const { vector } = await saveVector(ctx, passed.embedding);
    await ctx.db.patch("posts", id, { title, text, look, topic: topic ?? passed.topic, mature: passed.mature, vector, edited: true, pending: undefined, stop: undefined });
    return null;
  },
});

/** Only its writer can delete it. The answers go too. */
export const remove = mutation({
  args: { id: v.id("posts"), secret: v.string(), key: v.optional(v.string()) },
  returns: v.boolean(),
  handler: async (ctx, { id, secret, key }) => {
    const post = await ctx.db.get("posts", id);
    if (!post || !(await isTheirs(post, secret, key))) return false;
    await ctx.db.delete("posts", id);
    if (post.vector) await ctx.db.delete("vectors", post.vector);
    await ctx.scheduler.runAfter(0, internal.posts.clearAnswers, { id });
    return true;
  },
});

export const clearAnswers = internalMutation({
  args: { id: v.id("posts") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const answers = await ctx.db.query("answers").withIndex("by_post_and_state", (q) => q.eq("post", id)).take(20);
    for (const a of answers) {
      const votes = await ctx.db.query("votes").withIndex("by_answer_and_voter", (q) => q.eq("answer", a._id)).take(200);
      for (const vote of votes) await ctx.db.delete("votes", vote._id);
      if (votes.length < 200) await ctx.db.delete("answers", a._id);
    }
    const onPost = await ctx.db.query("postVotes").withIndex("by_post_and_voter", (q) => q.eq("post", id)).take(200);
    for (const vote of onPost) await ctx.db.delete("postVotes", vote._id);
    if (answers.length || onPost.length) await ctx.scheduler.runAfter(0, internal.posts.clearAnswers, { id });
    return null;
  },
});

export const wordMatches = (ctx: QueryCtx, text: string, count: number, mature: boolean) =>
  ctx.db
    .query("posts")
    .withSearchIndex("words", (q) => {
      const live = q.search("text", text).eq("state", "live");
      return mature ? live : live.eq("mature", false);
    })
    .take(count);

/** Live posts that share words with `text` or belong to one of `vectors`, leaving out anything written by `notBy`. */
export const load = internalQuery({
  args: { text: v.string(), vectors: v.array(v.id("vectors")), mature: v.boolean(), notBy: v.optional(v.string()) },
  handler: async (ctx, { text, vectors, mature, notBy }) => {
    const [byWords, near] = await Promise.all([
      wordMatches(ctx, text, 16, mature),
      Promise.all(vectors.map((vector) => ctx.db.query("posts").withIndex("by_vector", (q) => q.eq("vector", vector)).first())),
    ]);
    const posts = new Map([...near, ...byWords].filter((p) => p !== null).map((p) => [p._id, p]));
    return [...posts.values()].filter((p) => p.state === "live" && (mature || !p.mature) && (!notBy || p.owner !== notBy)).map((p) => ({ vector: p.vector ?? null, card: card(p) }));
  },
});

/** How many live posts are read to find the closest ones by words. */
const READ = 200;
/** The live posts most like `text`, closest first, found without any AI (shared/alike.ts). It's the backup for search by meaning. */
export const closest = internalQuery({
  args: { text: v.string(), mature: v.boolean(), notBy: v.optional(v.string()) },
  handler: async (ctx, { text, mature, notBy }) => {
    const [top, byWords] = await Promise.all([
      ctx.db.query("posts").withIndex("by_state_and_hot", (q) => q.eq("state", "live")).order("desc").take(READ),
      wordMatches(ctx, tellingWords(text), 50, mature),
    ]);
    const posts = [...new Map([...top, ...byWords].map((p) => [p._id, p])).values()].filter((p) => (mature || !p.mature) && (!notBy || p.owner !== notBy));
    const scores = alikeness(text, posts.map((p) => ({ title: p.title ?? "", text: p.text, want: p.kind?.want })));
    return posts
      .map((p, i) => ({ score: scores[i]!, card: card(p) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 24);
  },
});

/**
 * Live posts whose writer wants the same thing, newest first. These are the ones where the same advice is likely to help,
 * whatever they're about, and finding them costs no AI.
 */
export const alike = internalQuery({
  args: { want: v.string(), mature: v.boolean(), notBy: v.optional(v.string()) },
  handler: async (ctx, { want, mature, notBy }) => {
    const posts = await ctx.db.query("posts").withIndex("by_state_and_want", (q) => q.eq("state", "live").eq("kind.want", want)).order("desc").take(80);
    return posts.filter((p) => (mature || !p.mature) && (!notBy || p.owner !== notBy)).map((p) => ({ id: p._id, text: p.text, topic: p.topic, choice: p.kind!.choice, side: p.kind!.side ?? null }));
  },
});

export const vectorOf = internalQuery({
  args: { id: v.id("posts") },
  handler: async (ctx, { id }) => {
    const post = await ctx.db.get("posts", id);
    if (post?.state !== "live") return null;
    const saved = post.vector && (await ctx.db.get("vectors", post.vector));
    return { text: post.text, mature: post.mature, embedding: saved && saved.embedder === env.AI_EMBEDDER ? saved.embedding : null };
  },
});

/** Returns the part to put on the post, or nothing when there's no model for it. */
export async function saveVector(ctx: MutationCtx, embedding: number[] | undefined): Promise<{ vector?: Id<"vectors"> }> {
  return embedding && env.AI_EMBEDDER ? { vector: await ctx.db.insert("vectors", { embedding, embedder: env.AI_EMBEDDER }) } : {};
}

/** For the owner of the app, from the Convex dashboard: hide something or bring it back. */
export const setHidden = internalMutation({
  args: { id: v.id("posts"), hidden: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { id, hidden }) => {
    await ctx.db.patch("posts", id, hidden ? { state: "hidden" } : { state: "live", reports: 0 });
    return null;
  },
});
