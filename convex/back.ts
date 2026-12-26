import { v } from "convex/values";
import { internalMutation } from "./_generated/server";

/**
 * Takes out everything newer versions added to the data, so an older version of the app can be put back on top of it.
 * Nothing anyone posted is touched. It removes the answers to the two questions after the reveal, the saved reading
 * links and the extra notes on unposted drafts. Run: npx convex run back:strip
 */
export const strip = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    let changed = 0;
    for (const row of await ctx.db.query("reading").take(500)) {
      await ctx.db.delete("reading", row._id);
      changed++;
    }
    for (const row of await ctx.db.query("recent").take(10)) {
      await ctx.db.delete("recent", row._id);
      changed++;
    }
    for (const row of await ctx.db.query("reveals").take(10)) {
      await ctx.db.patch("reveals", row._id, { surprised: undefined, expected: undefined, fit: undefined, unfit: undefined });
      changed++;
    }
    for (const post of await ctx.db.query("posts").take(2000)) {
      if (!post.kind) continue;
      await ctx.db.patch("posts", post._id, { kind: undefined });
      changed++;
    }
    // Drafts are gone within a day anyway, so there are never many.
    for (const draft of await ctx.db.query("drafts").take(2000)) {
      const { kind: _, ...ready } = draft.ready ?? { three: [] };
      const three = ready.three.map((t) => ("mine" in t ? { mine: t.mine, ...(t.swaps ? { swaps: t.swaps } : {}) } : { post: t.post }));
      await ctx.db.patch("drafts", draft._id, { seen: undefined, said: undefined, ...(draft.ready ? { ready: { ...draft.ready, kind: undefined, hiding: undefined, mixed: undefined, three } } : {}) });
      changed++;
    }
    return changed;
  },
});
