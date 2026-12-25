import { embed } from "../shared/ai";
import { env, type ActionCtx } from "./_generated/server";
import { trouble } from "./report";

/** What a text means, as numbers. Without them search goes by words alone. Nobody would notice that, so Sentry is told. */
export async function numbersFor(ctx: ActionCtx, text: string): Promise<number[] | null> {
  const numbers = (await embed(env, [text]))?.[0] ?? null;
  if (!numbers && env.AI_URL && env.AI_EMBEDDER) await trouble(ctx, "search", null);
  return numbers;
}
