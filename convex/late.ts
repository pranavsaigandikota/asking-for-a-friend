import { v, type Infer } from "convex/values";
import { KEEP_DRAFT_MS } from "../shared/limits";
import { internal } from "./_generated/api";
import { internalMutation, type MutationCtx } from "./_generated/server";
import { tell, type Where } from "./report";

/** A check gives up by itself long before this, even when the first two AIs hang. */
const LATE_MS = 120_000;

const MINUTE = 60_000;
const SOON = [1, 3, 10, 20];
/**
 * How long until something no AI could check is tried again, or null when it has waited for most of a day. The free AI
 * starts over once a day, so nearly everything gets through before that. Until then only its writer sees it.
 */
export function nextTry(tries: number, since: number): number | null {
  const wait = (SOON[tries] ?? 30) * MINUTE;
  return Date.now() + wait > since + KEEP_DRAFT_MS - 60 * MINUTE ? null : wait;
}

/** What's being checked. The numbers are which try it was, so a late one never touches the next. */
const tries = v.optional(v.number());
const job = v.union(
  v.object({ draft: v.id("drafts"), edits: v.optional(v.number()), rewords: v.optional(v.number()), tries }),
  v.object({ answer: v.id("answers"), again: v.boolean(), tries }),
  v.object({ post: v.id("posts"), at: v.number(), tries }),
);

/**
 * Convex starts a scheduled check once at most, so one that dies halfway would leave someone waiting for ever. This is
 * saved in the same step that starts the check, and it's a mutation, which Convex always runs. Most find nothing to do.
 */
export const watch = (ctx: MutationCtx, about: Infer<typeof job>, startsIn = 0) => ctx.scheduler.runAfter(startsIn + LATE_MS, internal.late.free, { about });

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
  /** It was put off since, and the next try has its own watch. */
  const isOlder = (now: { tries?: number } | null | undefined) => (now?.tries ?? 0) !== (about.tries ?? 0);
  if ("answer" in about) {
    const answer = await ctx.db.get("answers", about.answer);
    if (answer?.state !== "checking" || isOlder(answer)) return null;
    // Its writer may have left by now, so it gets a second try before it's turned down.
    if (about.again) {
      await ctx.scheduler.runAfter(0, internal.answers.check, { id: about.answer });
      await watch(ctx, { ...about, again: false });
    } else await ctx.runMutation(internal.answers.settle, { id: about.answer, stop: "unchecked" });
    return "answer";
  }
  if ("post" in about) {
    const pending = (await ctx.db.get("posts", about.post))?.pending;
    if (pending?.at !== about.at || isOlder(pending)) return null;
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
    if (draft?.step !== "posting" || draft.edits !== about.edits || isOlder(draft)) return null;
    await ctx.runMutation(internal.drafts.refuseEdit, { id: about.draft, stop: "unchecked" });
    return "edit";
  }
  if (draft?.step !== "working") return null;
  await ctx.runMutation(internal.drafts.halt, { id: about.draft, stop: "unchecked" });
  return "question";
}
