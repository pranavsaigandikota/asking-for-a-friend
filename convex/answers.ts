import { v } from "convex/values";
import { AiError, ask } from "../shared/ai";
import { shortenNames } from "../shared/disguise";
import { ANSWER_MAX, ANSWER_MIN_WORDS, ANSWERS_FOR_SUMMARY, ANSWERS_IN_SUMMARY, KEEP_DRAFT_MS } from "../shared/limits";
import { rankAnswers, summaryDue } from "../shared/rank";
import { findDanger, hasContact, isCruel, isMature } from "../shared/safety";
import { answerTask, countsPeople, passes, summaryTask, sureOf } from "../shared/tasks";
import { tidy, words } from "../shared/words";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { env, internalAction, internalMutation, internalQuery, mutation, type MutationCtx } from "./_generated/server";
import { nextTry, watch } from "./late";
import { take } from "./limits";
import { ownerOf } from "./people";
import { countAnswers, lostAnswer } from "./posts";
import { trouble } from "./report";
import { stop } from "./schema";

export type Refused = "short" | "long" | "danger" | "harmful" | "private" | "gone" | "limit_you" | "limit_all" | "busy";

/** Checks in code first. The AI check runs right after, and nothing is public until it passes. */
export async function addAnswer(ctx: MutationCtx, post: Id<"posts">, owner: string, raw: string): Promise<Refused | null> {
  const text = tidy(raw);
  if (findDanger(text)) return "danger";
  if (isCruel(text)) return "harmful";
  if (words(text).length < ANSWER_MIN_WORDS) return "short";
  if (text.length > ANSWER_MAX) return "long";
  if (hasContact(text)) return "private";
  const question = await ctx.db.get("posts", post);
  if (question?.state !== "live") return "gone";
  // Read together: a question from someone who is 15 and an answer about sex are each fine alone.
  if (findDanger(`${question.title ?? ""} ${question.text} ${text}`)) return "danger";
  const limit = await take(ctx, "answers", owner);
  if (limit !== "ok") return limit;
  const id = await ctx.db.insert("answers", { post, text, owner, state: "checking", mature: false, helpful: 0, notHelpful: 0, reports: 0 });
  // Only the id is passed on. The scheduler keeps its arguments for days, so text must not go in them.
  await ctx.scheduler.runAfter(0, internal.answers.check, { id });
  await watch(ctx, { answer: id, again: true });
  return null;
}

export const add = mutation({
  args: { post: v.id("posts"), secret: v.string(), text: v.string() },
  handler: async (ctx, args): Promise<Refused | null> => addAnswer(ctx, args.post, await ownerOf(args.secret), args.text),
});

export const remove = mutation({
  args: { id: v.id("answers"), secret: v.string() },
  returns: v.null(),
  handler: async (ctx, { id, secret }) => {
    const answer = await ctx.db.get("answers", id);
    if (!answer?.owner || answer.owner !== (await ownerOf(secret))) return null;
    await ctx.db.delete("answers", id);
    if (answer.state === "live") await lostAnswer(ctx, answer.post);
    return null;
  },
});

/** One vote per browser. Pressing the same one again takes it back. */
export const vote = mutation({
  args: { id: v.id("answers"), secret: v.string(), helpful: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { id, secret, helpful }) => {
    const answer = await ctx.db.get("answers", id);
    const voter = await ownerOf(secret);
    if (!answer || answer.state !== "live" || answer.owner === voter || (await take(ctx, "votes", voter)) !== "ok") return null;
    const before = await ctx.db
      .query("votes")
      .withIndex("by_answer_and_voter", (q) => q.eq("answer", id).eq("voter", voter))
      .unique();
    const count = { helpful: answer.helpful, notHelpful: answer.notHelpful };
    if (before) {
      count[before.helpful ? "helpful" : "notHelpful"] -= 1;
      await ctx.db.delete("votes", before._id);
    }
    if (before?.helpful !== helpful) {
      count[helpful ? "helpful" : "notHelpful"] += 1;
      await ctx.db.insert("votes", { answer: id, voter, helpful });
    }
    await ctx.db.patch("answers", id, count);
    return null;
  },
});

export const toCheck = internalQuery({
  args: { id: v.id("answers") },
  handler: async (ctx, { id }) => {
    const answer = await ctx.db.get("answers", id);
    const post = answer?.state === "checking" ? await ctx.db.get("posts", answer.post) : null;
    return answer && post ? { question: post.text, answer: answer.text } : null;
  },
});

export const check = internalAction({
  args: { id: v.id("answers") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const text = await ctx.runQuery(internal.answers.toCheck, { id });
    if (!text) return null;
    try {
      const { verdict, answers, names, famous } = await sureOf(await ask(env, answerTask(text.question, text.answer)), (task) => ask(env, task));
      await ctx.runMutation(internal.answers.settle, {
        id,
        text: shortenNames(text.answer, names, famous),
        mature: verdict === "adult" || isMature(text.answer),
        ...(!passes(verdict) ? { stop: verdict } : answers ? {} : { stop: "off_topic" as const }),
      });
    } catch (e) {
      if (!(e instanceof AiError)) {
        await ctx.runMutation(internal.answers.settle, { id, stop: "unchecked" });
        await trouble(ctx, "answer", e);
        throw e;
      }
      // Sentry hears about the first try and not about every one after it.
      if (await ctx.runMutation(internal.answers.putOff, { id })) await trouble(ctx, "answer", e);
    }
    return null;
  },
});

/** No AI could check it, so it waits and is tried again by itself. Nobody else sees it before it passes. True the first time. */
export const putOff = internalMutation({
  args: { id: v.id("answers") },
  returns: v.boolean(),
  handler: async (ctx, { id }) => {
    const answer = await ctx.db.get("answers", id);
    if (answer?.state !== "checking") return false;
    const tries = (answer.tries ?? 0) + 1;
    const wait = nextTry(tries - 1, answer._creationTime);
    if (wait === null) await ctx.runMutation(internal.answers.settle, { id, stop: "unchecked" });
    else {
      await ctx.db.patch("answers", id, { tries });
      await ctx.scheduler.runAfter(wait, internal.answers.check, { id });
      await watch(ctx, { answer: id, again: true, tries }, wait);
    }
    return tries === 1;
  },
});

export const settle = internalMutation({
  args: { id: v.id("answers"), text: v.optional(v.string()), mature: v.optional(v.boolean()), stop: v.optional(stop) },
  returns: v.null(),
  handler: async (ctx, { id, text, mature = false, stop }) => {
    const answer = await ctx.db.get("answers", id);
    if (answer?.state !== "checking") return null;
    if (stop) {
      await ctx.db.patch("answers", id, { state: "stopped", stop });
      // Within a day of when they wrote it, however long it waited for a check.
      await ctx.scheduler.runAfter(Math.max(60 * 60_000, KEEP_DRAFT_MS - (Date.now() - answer._creationTime)), internal.answers.drop, { id });
      return null;
    }
    await ctx.db.patch("answers", id, { state: "live", mature, ...(text ? { text } : {}) });
    const total = await countAnswers(ctx, answer.post, 1);
    const post = await ctx.db.get("posts", answer.post);
    if (post && summaryDue(total, post.summary?.answers ?? 0, ANSWERS_FOR_SUMMARY))
      await ctx.scheduler.runAfter(0, internal.answers.summarise, { post: answer.post });
    return null;
  },
});

/** An answer that didn't pass is kept for its writer to see, then deleted within a day like any other unposted words. */
export const drop = internalMutation({
  args: { id: v.id("answers") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    if ((await ctx.db.get("answers", id))?.state === "stopped") await ctx.db.delete("answers", id);
    return null;
  },
});

export const toSummarise = internalQuery({
  args: { post: v.id("posts") },
  handler: async (ctx, { post }) => {
    const question = await ctx.db.get("posts", post);
    // Another try made it already.
    if (question?.state !== "live" || question.summary?.answers === question.answers) return null;
    const live = await ctx.db
      .query("answers")
      .withIndex("by_post_and_state", (q) => q.eq("post", post).eq("state", "live"))
      .take(200);
    // Three answers from one person aren't what "people" say.
    if (new Set(live.map((a) => a.owner ?? a._id)).size < ANSWERS_FOR_SUMMARY) return null;
    const best = rankAnswers(live.map((a) => ({ ...a, at: a._creationTime, ...(a.source ? { elsewhere: a.source.votes } : {}) })));
    return { question: question.text, answers: best.slice(0, ANSWERS_IN_SUMMARY).map((a) => ({ id: a._id, text: a.text })) };
  },
});

export const summarise = internalAction({
  args: { post: v.id("posts"), tries: v.optional(v.number()) },
  returns: v.null(),
  handler: async (ctx, { post, tries = 0 }) => {
    const found = await ctx.runQuery(internal.answers.toSummarise, { post });
    if (!found) return null;
    try {
      const write = () => ask(env, summaryTask(found.question, found.answers.map((a) => a.text)));
      let text = await write();
      if (countsPeople(text)) text = await write();
      if (countsPeople(text) || findDanger(`${found.question} ${text}`) || hasContact(text) || words(text).length > 70) return null;
      // It was made from strangers' words, so it's checked the same way their answers were.
      const { verdict } = await ask(env, answerTask(found.question, text));
      if (passes(verdict)) await ctx.runMutation(internal.answers.saveSummary, { post, text, mature: verdict === "adult" || isMature(text), used: found.answers.map((a) => a.id) });
    } catch (e) {
      // The old summary stays. The answers it's made from are on the page anyway, so an hour is soon enough.
      if (!tries) await trouble(ctx, "summary", e);
      if (!(e instanceof AiError)) throw e;
      if (tries < 24) await ctx.scheduler.runAfter(60 * 60_000, internal.answers.summarise, { post, tries: tries + 1 });
    }
    return null;
  },
});

export const saveSummary = internalMutation({
  args: { post: v.id("posts"), text: v.string(), mature: v.boolean(), used: v.array(v.id("answers")) },
  returns: v.null(),
  handler: async (ctx, { post, text, mature, used }) => {
    const question = await ctx.db.get("posts", post);
    const answers = await Promise.all(used.map((id) => ctx.db.get("answers", id)));
    // If one was deleted while the AI was writing, this would bring its words back. Deleting it already asked for a new summary.
    // A summary of mature answers is mature too.
    if (question && answers.every((a) => a?.state === "live"))
      await ctx.db.patch("posts", post, { summary: { text, answers: question.answers, mature: mature || answers.some((a) => a?.mature) } });
    return null;
  },
});
