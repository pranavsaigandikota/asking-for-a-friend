import { v } from "convex/values";
import { AiError } from "../shared/ai";
import { internal } from "./_generated/api";
import { env, internalAction, type ActionCtx, type MutationCtx } from "./_generated/server";
import { mayTell } from "./limits";
import { oneOf } from "./schema";

/** What gave up. These are our own fixed words, never anything a person typed. */
const WHERE = ["question", "answer", "summary", "reword", "edit", "vent", "voice", "reader", "disguise", "search", "reading", "check"] as const;
export type Where = (typeof WHERE)[number];
/** "late" ran out of time, and "unfit" is when nothing the AI wrote was good enough to use. */
const OURS = ["late", "unfit", "test"] as const;
const WHY = ["off", "used_up", "busy", "unreadable", "broke", ...OURS] as const;
export type Why = (typeof WHY)[number];
/** Which of our own checks turned down the most disguises, when none was good enough. "words" is contact details, danger or cruelty. */
const AGAINST = ["words", "name", "number", "phrase", "length", "empty", "kind", "about", "worn", "echo", "adds", "drops", "event", "decision", "side", "tried", "hard", "size"] as const;
export type Against = (typeof AGAINST)[number];
const whyOf = (error: unknown): Why => (error instanceof AiError ? error.code : (OURS.find((why) => why === error) ?? "broke"));

/**
 * Builds what goes to Sentry when the server gives up on something: what failed, a one word reason and the time.
 * No question, answer, name or address can be in it, because none of them are ever passed in.
 */
export function envelope(dsn: string, where: Where, why: Why, id: string, now: number, environment: "production" | "test", against?: Against): { url: string; key: string; body: string } | null {
  let to: URL;
  try {
    to = new URL(dsn);
  } catch {
    return null;
  }
  const project = to.pathname.replace(/\//g, "");
  if (to.protocol !== "https:" || !to.username || !/^\d+$/.test(project)) return null;
  const event = {
    event_id: id,
    timestamp: now / 1000,
    platform: "node",
    level: "error",
    logger: "convex",
    environment,
    tags: { code: `${where}_${why}`, side: "server", ...(against ? { against } : {}) },
    // One issue for each thing that can fail, however often it does.
    fingerprint: ["server", where, why],
    exception: { values: [{ type: "ServerGaveUp", value: `${where} ${why}` }] },
    // Otherwise Sentry works out a place from the address it came from.
    user: { geo: {} },
  };
  return {
    url: `https://${to.host}/api/${project}/envelope/`,
    key: to.username,
    body: [{ event_id: id, sent_at: new Date(now).toISOString() }, { type: "event" }, event].map((line) => JSON.stringify(line)).join("\n"),
  };
}

/** Anything that fails on my own computer is marked as a test, so it never looks like it happened to someone. */
const isLocal = (address: string) => /\/\/(127\.0\.0\.1|localhost)\b/.test(address);

/**
 * Tells Sentry the server gave up, so the AI being down or used up doesn't go unnoticed. It's sent on its own, so Sentry
 * being slow or down can't hold up or break what someone is doing.
 */
export const tell = async (ctx: Pick<ActionCtx | MutationCtx, "scheduler">, where: Where, why: Why, against?: Against): Promise<void> => {
  if (env.SENTRY_DSN) await ctx.scheduler.runAfter(0, internal.report.send, { where, why, ...(against ? { against } : {}) });
};
/** The same from an action, where a report that can't be sent is dropped. */
export const trouble = (ctx: ActionCtx, where: Where, error: unknown, against?: Against): Promise<void> => tell(ctx, where, whyOf(error), against).catch(() => {});

/** Returns whether Sentry took it. */
export const send = internalAction({
  args: { where: oneOf(WHERE), why: oneOf(WHY), against: v.optional(oneOf(AGAINST)) },
  returns: v.boolean(),
  handler: async (ctx, { where, why, against }) => {
    if (!env.SENTRY_DSN || !(await mayTell(ctx, where))) return false;
    const id = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
    const out = envelope(env.SENTRY_DSN, where, why, id, Date.now(), where === "check" || isLocal(env.CONVEX_CLOUD_URL) ? "test" : "production", against);
    if (!out) return false;
    const response = await fetch(out.url, {
      method: "POST",
      headers: { "Content-Type": "application/x-sentry-envelope", "X-Sentry-Auth": `Sentry sentry_version=7, sentry_key=${out.key}, sentry_client=asking-for-a-friend/1` },
      body: out.body,
      signal: AbortSignal.timeout(3000),
    }).catch(() => null);
    return response?.ok ?? false;
  },
});

/** `npx convex run report:check` sends one test report and says whether Sentry took it. */
export const check = internalAction({ args: {}, returns: v.boolean(), handler: (ctx): Promise<boolean> => ctx.runAction(internal.report.send, { where: "check", why: "test" }) });
