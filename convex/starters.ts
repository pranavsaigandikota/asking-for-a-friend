import { v } from "convex/values";
import { embed } from "../shared/ai";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { env, internalAction, internalMutation, type MutationCtx } from "./_generated/server";
import { saveVector } from "./posts";
import { look, source, topic } from "./schema";

const starter = v.object({
  title: v.string(),
  text: v.string(),
  topic,
  look,
  source,
  summary: v.optional(v.string()),
  kind: v.optional(v.object({ choice: v.string(), want: v.string(), side: v.optional(v.string()) })),
  answers: v.array(v.object({ text: v.string(), source })),
});

/** Adds real questions from Stack Exchange, each with a link and credit. Running it twice adds nothing twice, and brings the words of the ones already there up to date. */
export const add = internalAction({
  args: { starters: v.array(starter) },
  returns: v.number(),
  handler: async (ctx, { starters }): Promise<number> => {
    const vectors = await embed(env, starters.map((s) => s.text));
    let added = 0;
    for (const [i, s] of starters.entries())
      added += await ctx.runMutation(internal.starters.save, { starter: s, ...(vectors ? { embedding: vectors[i]! } : {}) });
    return added;
  },
});

/** Ours is only there until someone adds an answer. After that the AI's, made from everyone's, stays. */
async function place(ctx: MutationCtx, post: Doc<"posts">, text: string, answers: number): Promise<boolean> {
  if (post.answers !== answers || (post.summary && (post.summary.answers !== answers || post.summary.text === text))) return false;
  await ctx.db.patch("posts", post._id, { summary: { text, answers, mature: false } });
  return true;
}
/** Puts in only the summaries of starters that are already there. It needs no AI. */
export const summaries = internalMutation({
  args: { list: v.array(v.object({ url: v.string(), text: v.string(), answers: v.number() })) },
  returns: v.number(),
  handler: async (ctx, { list }) => {
    let placed = 0;
    for (const { url, text, answers } of list) {
      const post = await ctx.db.query("posts").withIndex("by_source_url", (q) => q.eq("source.url", url)).first();
      if (post && (await place(ctx, post, text, answers))) placed++;
    }
    return placed;
  },
});

export const save = internalMutation({
  args: { starter, embedding: v.optional(v.array(v.float64())) },
  returns: v.number(),
  handler: async (ctx, { starter: { answers, summary, ...post }, embedding }) => {
    const before = await ctx.db.query("posts").withIndex("by_source_url", (q) => q.eq("source.url", post.source.url)).first();
    if (before) {
      const { title, look, text, kind } = post;
      if (kind && JSON.stringify(before.kind) !== JSON.stringify(kind)) await ctx.db.patch("posts", before._id, { kind });
      if (before.title !== title || before.text !== text || JSON.stringify(before.look) !== JSON.stringify(look)) await ctx.db.patch("posts", before._id, { title, look, text });
      if (summary) await place(ctx, before, summary, answers.length);
      const there = await ctx.db.query("answers").withIndex("by_post_and_state", (q) => q.eq("post", before._id).eq("state", "live")).take(50);
      for (const a of answers) {
        const old = there.find((x) => x.source?.url === a.source.url);
        if (old && old.text !== a.text) await ctx.db.patch("answers", old._id, { text: a.text });
      }
      const saved = before.vector && (await ctx.db.get("vectors", before.vector));
      if (embedding && saved?.embedder !== env.AI_EMBEDDER) {
        if (saved) await ctx.db.delete("vectors", saved._id);
        await ctx.db.patch("posts", before._id, await saveVector(ctx, embedding));
      }
      return 0;
    }
    const id = await ctx.db.insert("posts", {
      ...post,
      state: "live",
      answers: answers.length,
      ups: 0,
      mature: false,
      hot: Date.now(),
      reports: 0,
      ...(summary ? { summary: { text: summary, answers: answers.length, mature: false } } : {}),
      ...(await saveVector(ctx, embedding)),
    });
    for (const a of answers) await ctx.db.insert("answers", { ...a, post: id, mature: false, state: "live", helpful: 0, notHelpful: 0, reports: 0 });
    return 1;
  },
});

/** Takes one starter down, for when its author asks. */
export const drop = internalMutation({
  args: { url: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { url }) => {
    const post = await ctx.db.query("posts").withIndex("by_source_url", (q) => q.eq("source.url", url)).first();
    if (!post) return false;
    await ctx.db.delete("posts", post._id);
    if (post.vector) await ctx.db.delete("vectors", post.vector);
    await ctx.scheduler.runAfter(0, internal.posts.clearAnswers, { id: post._id });
    return true;
  },
});
