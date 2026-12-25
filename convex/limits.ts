import { DAY, HOUR, MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import { v } from "convex/values";
import * as max from "../shared/limits";
import { components } from "./_generated/api";
import { internalMutation, type ActionCtx, type MutationCtx } from "./_generated/server";
import { connectionOf } from "./people";

const daily = (rate: number) => ({ kind: "fixed window", rate, period: DAY }) as const;
const minutely = (rate: number) => ({ kind: "fixed window", rate, period: MINUTE }) as const;
/** Everyone searching shares these two counters, so each is split in 10. That way a crowd typing at once doesn't wait for the same row. */
const SPLIT = { shards: 10 } as const;
const RATES = {
  questionsEach: daily(max.QUESTIONS_PER_BROWSER),
  answersEach: daily(max.ANSWERS_PER_BROWSER),
  searchesEach: daily(max.SEARCHES_PER_BROWSER),
  votesEach: daily(max.VOTES_PER_BROWSER),
  reportsEach: daily(max.REPORTS_PER_BROWSER),
  voiceEach: daily(max.VOICE_PER_BROWSER),
  ventsEach: daily(max.VENTS_PER_BROWSER),
  readsEach: daily(max.READS_PER_BROWSER),
  questionsFrom: daily(max.QUESTIONS_PER_BROWSER * max.BROWSERS_PER_CONNECTION),
  answersFrom: daily(max.ANSWERS_PER_BROWSER * max.BROWSERS_PER_CONNECTION),
  searchesFrom: daily(max.SEARCHES_PER_BROWSER * max.BROWSERS_PER_CONNECTION),
  votesFrom: daily(max.VOTES_PER_BROWSER * max.BROWSERS_PER_CONNECTION),
  reportsFrom: daily(max.REPORTS_PER_BROWSER * max.BROWSERS_PER_CONNECTION),
  voiceFrom: daily(max.VOICE_PER_BROWSER * max.BROWSERS_PER_CONNECTION),
  ventsFrom: daily(max.VENTS_PER_BROWSER * max.BROWSERS_PER_CONNECTION),
  readsFrom: daily(max.READS_PER_BROWSER * max.BROWSERS_PER_CONNECTION),
  questions: daily(max.QUESTIONS_PER_DAY),
  answers: daily(max.ANSWERS_PER_DAY),
  searches: { ...daily(max.SEARCHES_PER_DAY), ...SPLIT },
  voice: daily(max.VOICE_PER_DAY),
  vents: daily(max.VENTS_PER_DAY),
  reads: daily(max.READS_PER_DAY),
  jobs: minutely(max.AI_JOBS_PER_MINUTE),
  // Searches have their own, so people typing can't stop people asking.
  lookups: { ...minutely(max.SEARCHES_PER_MINUTE), ...SPLIT },
  talks: minutely(max.VOICE_PER_MINUTE),
  readings: minutely(max.READS_PER_MINUTE),
  troubles: { kind: "fixed window", rate: max.TROUBLES_PER_HOUR, period: HOUR },
} as const;
const limits = new RateLimiter(components.rateLimiter, RATES);
type Kind = "questions" | "answers" | "searches" | "votes" | "reports" | "voice" | "vents" | "reads";
/** The limit that keeps one minute from getting too busy. The rest share one, because they all use the main AI. */
const BUSY: Partial<Record<Kind, keyof typeof RATES>> = { searches: "lookups", voice: "talks", reads: "readings" };
type Limit = { name: keyof typeof RATES; key?: string; why: "limit_you" | "limit_all" | "busy" };

/**
 * Looks at every limit first, so being stopped by one never uses up another. A browser can make itself a new
 * secret, so each internet connection has a limit too. It's higher, because a whole dorm can share one.
 */
export async function take(ctx: MutationCtx, kind: Kind, owner: string): Promise<"ok" | Limit["why"]> {
  const from = await connectionOf(ctx);
  const each: Limit[] = [{ name: `${kind}Each`, key: owner, why: "limit_you" }];
  if (from) each.push({ name: `${kind}From`, key: from, why: "limit_you" });
  const all: Limit[] =
    kind === "votes" || kind === "reports" ? [] : [{ name: BUSY[kind] ?? "jobs", why: "busy" }, { name: kind, why: "limit_all" }];
  for (const { name, key, why } of [...each, ...all]) if (!(await limits.check(ctx, name, key ? { key } : {})).ok) return why;
  // A split counter looks at two random parts, so one that's nearly full can still say no here.
  for (const { name, key, why } of [...each, ...all]) if (!(await limits.limit(ctx, name, key ? { key } : {})).ok) return why;
  return "ok";
}

/** Whether one more error report may go out this hour. Each kind has its own few, so one that keeps failing can't hide the others. */
export const mayTell = async (ctx: ActionCtx, kind: string): Promise<boolean> => (await limits.limit(ctx, "troubles", { key: kind })).ok;

export const takeSearch = internalMutation({
  args: { owner: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { owner }) => (await take(ctx, "searches", owner)) === "ok",
});
