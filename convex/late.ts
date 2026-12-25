import { v, type Infer } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { tell, type Where } from "./report";

/** A check gives up by itself long before this, even when the first two AIs hang. */
const LATE_MS = 120_000;

/** What's being checked. The number is which try it was, so a late one never touches the next. */
const job = v.union(
  v.object({ draft: v.id("drafts"), edits: v.optional(v.number()), rewords: v.optional(v.number()) }),
  v.object({ answer: v.id("answers"), again: v.boolean() }),
  v.object({ post: v.id("posts"), at: v.number() }),
);

/**
 * Convex starts a scheduled check once at most, so one that dies halfway would leave someone waiting for ever. This is
 * saved in the same step that starts the check, and it's a mutation, which Convex always runs. Most find nothing to do.
 */
export const watch = (ctx: MutationCtx, about: Infer<typeof job>) => ctx.scheduler.runAfter(LATE_MS, internal.late.free, { about });

export const free = internalMutation({
  args: { about: job },
  returns: v.null(),
  handler: async (ctx, { about }) => {
    const died = await release(ctx, about);
    if (died) await tell(ctx, died, "late");
    return null;
  },
});

/** Lets go of it if it's still waiting, and says what it was. */
async function release(ctx: MutationCtx, about: Infer<typeof job>): Promise<Where | null> {
  if ("answer" in about) {
    if ((await ctx.db.get("answers", about.answer))?.state !== "checking") return null;
    // Its writer may have left by now, so it gets a second try before it's turned down.
    if (about.again) {
      await ctx.scheduler.runAfter(0, internal.answers.check, { id: about.answer });
      await watch(ctx, { ...about, again: false });
    } else await ctx.runMutation(internal.answers.settle, { id: about.answer, stop: "unchecked" });
    return "answer";
  }
  if ("post" in about) {
    if ((await ctx.db.get("posts", about.post))?.pending?.at !== about.at) return null;
    await ctx.runMutation(internal.posts.settleChange, { id: about.post, stop: "unchecked" });
    return "edit";
  }
  const draft = await ctx.db.get("drafts", about.draft);
  if (about.rewords) {
    if (draft?.reword?.step !== "working" || draft.reword.tries !== about.rewords) return null;
    await ctx.runMutation(internal.drafts.reworded, { id: about.draft });
    return "reword";
  }
  if (about.edits) {
    if (draft?.step !== "posting" || draft.edits !== about.edits) return null;
    await ctx.runMutation(internal.drafts.refuseEdit, { id: about.draft, stop: "unchecked" });
    return "edit";
  }
  if (draft?.step !== "working") return null;
  await ctx.runMutation(internal.drafts.halt, { id: about.draft, stop: "unchecked" });
  return "question";
}
