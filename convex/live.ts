import { v } from "convex/values";
import { internalMutation, query, type MutationCtx } from "./_generated/server";

/** A result is only shown once this many people answered. Fewer would say more about them than about the app. */
const ENOUGH_SAID = 10;
const share = v.object({ yes: v.number(), of: v.number() });

/** The number on the home page. It's the same for everyone, so Convex reads it once and sends it to every open page. */
export const reveals = query({
  args: {},
  returns: v.object({ count: v.number(), last: v.union(v.number(), v.null()), coming: v.optional(share), fits: v.optional(share) }),
  handler: async (ctx) => {
    const row = await ctx.db.query("reveals").first();
    const of = (yes = 0, no = 0) => (yes + no >= ENOUGH_SAID ? { yes, of: yes + no } : undefined);
    const [coming, fits] = [of(row?.expected, row?.surprised), of(row?.fit, row?.unfit)];
    return { count: row?.count ?? 0, last: row?.last ?? null, ...(coming ? { coming } : {}), ...(fits ? { fits } : {}) };
  },
});

/** The newest answer from a real person, so an open page can say so the moment it's up. Starters came with the app, so they're never news. */
export const latest = query({
  args: {},
  returns: v.union(v.null(), v.object({ post: v.id("posts"), title: v.string(), at: v.number() })),
  handler: async (ctx) => {
    const answer = await ctx.db.query("answers").withIndex("by_state", (q) => q.eq("state", "live")).order("desc").first();
    if (!answer || answer.source || answer.mature) return null;
    const post = await ctx.db.get("posts", answer.post);
    if (post?.state !== "live" || post.mature) return null;
    return { post: post._id, title: post.title ?? post.text.slice(0, 60), at: answer._creationTime };
  },
});

/** Someone just found out they answered their own problem. Only that it happened is kept, never who or what. */
export async function countReveal(ctx: MutationCtx) {
  const row = await ctx.db.query("reveals").first();
  if (row) await ctx.db.patch("reveals", row._id, { count: row.count + 1, last: Date.now() });
  else await ctx.db.insert("reveals", { count: 1, last: Date.now() });
}

/** One answer to a question after the reveal. Only the total goes up. */
export async function countSaid(ctx: MutationCtx, about: "coming" | "fits", yes: boolean) {
  const row = await ctx.db.query("reveals").first();
  if (!row) return;
  const which = about === "coming" ? (yes ? "expected" : "surprised") : yes ? "fit" : "unfit";
  await ctx.db.patch("reveals", row._id, { [which]: (row[which] ?? 0) + 1 });
}

/** Takes test runs back out, so the number only has real ones. `last` puts back when the last real one was. Run: npx convex run live:uncount '{"tests":10}' */
export const uncount = internalMutation({
  args: { tests: v.number(), last: v.optional(v.number()) },
  returns: v.number(),
  handler: async (ctx, { tests, last }) => {
    const row = await ctx.db.query("reveals").first();
    if (!row) return 0;
    const count = Math.max(0, row.count - tests);
    if (count) await ctx.db.patch("reveals", row._id, { count, last: last ?? row.last });
    else await ctx.db.delete("reveals", row._id);
    return count;
  },
});
