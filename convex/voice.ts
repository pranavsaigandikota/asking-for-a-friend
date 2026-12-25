import { v } from "convex/values";
import { again } from "../shared/again";
import { AiError, ask } from "../shared/ai";
import { madeUp, noNewNumbers } from "../shared/disguise";
import { QUESTION_MAX, QUESTION_MIN_WORDS, VENT_SECONDS, VOICE_SECONDS } from "../shared/limits";
import { findDanger, hasContact, type Danger } from "../shared/safety";
import { checkTask, passes, trueTask, ventTask } from "../shared/tasks";
import { tidy, words } from "../shared/words";
import { internal } from "./_generated/api";
import { action, env, internalMutation, query, type ActionCtx } from "./_generated/server";
import { take } from "./limits";
import { ownerOf } from "./people";
import { trouble } from "./report";

/** The page only shows the microphone when there's something to listen. */
export const ready = query({ args: {}, returns: v.boolean(), handler: async () => !!env.ASSEMBLYAI_API_KEY });

export const admit = internalMutation({
  args: { owner: v.string(), what: v.union(v.literal("voice"), v.literal("vents")) },
  handler: async (ctx, { owner, what }) => take(ctx, what, owner),
});

type Allowed = "ok" | "limit_you" | "limit_all" | "busy";
const admitted = async (ctx: ActionCtx, secret: string, what: "voice" | "vents"): Promise<Allowed> => {
  const owner = await ownerOf(secret);
  return await again(() => ctx.runMutation(internal.voice.admit, { owner, what }));
};

type Pass = { token: string } | { why: "limit_you" | "limit_all" | "busy" };

/**
 * Gives the browser a short pass to AssemblyAI. The key never leaves the server, and the sound goes straight from
 * the browser to AssemblyAI, so we never have it.
 */
export const pass = action({
  args: { secret: v.string(), vent: v.optional(v.boolean()) },
  handler: async (ctx, { secret, vent }): Promise<Pass> => {
    const key = env.ASSEMBLYAI_API_KEY;
    if (!key) return { why: "busy" };
    const allowed = await admitted(ctx, secret, "voice");
    if (allowed !== "ok") return { why: allowed };
    const response = await fetch("https://token.eu.assemblyai.com/v1/token", {
      method: "POST",
      headers: { Authorization: key, "Content-Type": "application/json" },
      // A pass can be used until it runs out, so it only lasts long enough to connect, and only for listening.
      body: JSON.stringify({
        product: "streaming",
        expires_in_seconds: 15,
        max_session_duration_seconds: vent ? VENT_SECONDS : VOICE_SECONDS,
        access: Object.fromEntries(["tts", "speech_to_speech", "llm_gateway", "sync", "dictation"].map((product) => [product, { enabled: false }])),
      }),
      signal: AbortSignal.timeout(8000),
    }).catch(() => null);
    const token = response?.ok ? ((await response.json().catch(() => null)) as { token?: unknown } | null)?.token : null;
    if (typeof token === "string") return { token };
    await trouble(ctx, "voice", null);
    return { why: "busy" };
  },
});

type Shaped = { post: string } | { why: "short" | "long" | "private" | "limit_you" | "limit_all" | "busy" | "unshaped" } | { why: "stop"; kind: Danger | "danger" | "harmful" };

/** Turns a vent into a post. Nothing is stored. The writer gets it back to read, and it's checked again when they post it. */
export const shape = action({
  args: { secret: v.string(), text: v.string() },
  handler: async (ctx, args): Promise<Shaped> => {
    const vent = tidy(args.text);
    const kind = findDanger(vent);
    if (kind) return { why: "stop", kind };
    if (words(vent).length < QUESTION_MIN_WORDS) return { why: "short" };
    if (vent.length > QUESTION_MAX) return { why: "long" };
    if (hasContact(vent)) return { why: "private" };
    const allowed = await admitted(ctx, args.secret, "vents");
    if (allowed !== "ok") return { why: allowed };
    try {
      // What they really said is judged too, so tidying it up can't hide that someone needs help.
      const [{ verdict }, first] = await Promise.all([ask(env, checkTask(vent)), ask(env, ventTask(vent))]);
      if (!passes(verdict)) return { why: "stop", kind: verdict };
      for (let said: string | null = first, tries = 0; tries < 2; said = null, tries++) {
        const post = tidy(said ?? (await ask(env, ventTask(vent))));
        const fits = words(post).length >= QUESTION_MIN_WORDS && post.length <= QUESTION_MAX && !hasContact(post) && !findDanger(post) && noNewNumbers(vent, post) && !madeUp(vent, post);
        if (fits && (await ask(env, trueTask(vent, post)))) return { post };
      }
    } catch (e) {
      await trouble(ctx, "vent", e);
      if (!(e instanceof AiError)) throw e;
    }
    return { why: "unshaped" };
  },
});
