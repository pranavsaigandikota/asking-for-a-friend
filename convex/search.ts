import { v } from "convex/values";
import { again } from "../shared/again";
import { closeness, closeOnes } from "../shared/closeness";
import { tidy } from "../shared/words";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { action, env, query, type ActionCtx } from "./_generated/server";
import { numbersFor } from "./numbers";
import { ownerOf } from "./people";
import { card, wordMatches, type Card } from "./posts";
import { trouble } from "./report";

export type Found = Card & { score: number };

/** Top 24 by meaning and top 16 by words, closest first. When there's no embedding or searching by meaning is down, it goes by words and clues alone, without any AI. */
export async function find(ctx: ActionCtx, text: string, vector: number[] | null, mature: boolean, notBy?: string): Promise<{ found: Found[]; byMeaning: boolean }> {
  const nearest = vector && (await ctx.vectorSearch("vectors", "meaning", { vector, limit: 24, filter: (q) => q.eq("embedder", env.AI_EMBEDDER ?? "") }).catch(() => null));
  if (vector && !nearest) await trouble(ctx, "search", null);
  if (!nearest) {
    const found: { score: number; card: Card }[] = await ctx.runQuery(internal.posts.closest, { text, mature, ...(notBy ? { notBy } : {}) });
    return { found: found.map(({ score, card }) => ({ ...card, score })), byMeaning: false };
  }
  const byMeaning = nearest;
  const near = new Map<string | null, number>(byMeaning.map((m) => [m._id, m._score]));
  // A word match that isn't among the nearest can't be nearer than the last of them.
  const last = byMeaning.at(-1)?._score ?? 0;
  const found: { vector: Id<"vectors"> | null; card: Card }[] = await ctx.runQuery(internal.posts.load, {
    text,
    vectors: byMeaning.map((m) => m._id),
    mature,
    ...(notBy ? { notBy } : {}),
  });
  const scored = found.map(({ vector, card }) => ({ ...card, score: closeness(near.get(vector) ?? last, text, card.text) })).sort((a, b) => b.score - a.score);
  return { found: scored, byMeaning: true };
}
const bare = ({ score: _, ...card }: Found): Card => card;
const close = (found: Found[], byMeaning: boolean) => closeOnes(found, byMeaning ? (env.AI_EMBEDDER ?? null) : null);

/** `close` is false when nobody has asked this yet, and then the posts are only the nearest there are. */
export type Results = { close: boolean; posts: Card[]; /** Found without any AI, which can't tell whether somebody asked the same thing. */ byWords?: boolean };

/** Runs as you type. Words only, so it costs nothing and is instant. */
export const instant = query({
  args: { text: v.string(), mature: v.boolean() },
  handler: async (ctx, args): Promise<Card[]> => {
    const text = tidy(args.text).slice(0, 300);
    return text.length < 3 ? [] : (await wordMatches(ctx, text, 8, args.mature)).map(card);
  },
});

/** Runs when you pause. Finds the same problem in different words, even when there's no AI. */
export const meaning = action({
  args: { text: v.string(), secret: v.string(), mature: v.boolean() },
  handler: async (ctx, args): Promise<Results | null> => {
    const text = tidy(args.text).slice(0, 300);
    const owner = await ownerOf(args.secret);
    if (!text || !(await again(() => ctx.runMutation(internal.limits.takeSearch, { owner })))) return null;
    const { found, byMeaning } = await find(ctx, text, await numbersFor(ctx, text), args.mature);
    if (!byMeaning) return { close: false, byWords: true, posts: found.slice(0, 3).map(bare) };
    const same = close(found, byMeaning);
    return { close: same.length > 0, posts: (same.length ? same.slice(0, 9) : found.slice(0, 3)).map(bare) };
  },
});

/** "More like this" under a thread. Uses the numbers saved with the post, so no AI runs. */
export const like = action({
  args: { id: v.id("posts"), mature: v.boolean() },
  handler: async (ctx, { id, mature }): Promise<Card[]> => {
    const post = await ctx.runQuery(internal.posts.vectorOf, { id });
    if (!post || (post.mature && !mature)) return [];
    const { found, byMeaning } = await find(ctx, post.text, post.embedding, mature);
    return close(found.filter((f) => f.id !== id), byMeaning).slice(0, 4).map(bare);
  },
});
