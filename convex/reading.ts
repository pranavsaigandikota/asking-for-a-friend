import { v } from "convex/values";
import { isChoice, isWant } from "../shared/kinds";
import { readingKey, readingQuery, TRUSTED, trustedLinks, type Link } from "../shared/reading";
import { isCruel } from "../shared/safety";
import { internal } from "./_generated/api";
import { env, internalMutation, internalQuery, type ActionCtx, type QueryCtx } from "./_generated/server";

const KEEP_MS = 30 * 86_400_000;
/** A search that found nothing is tried again after a day. */
const EMPTY_MS = 86_400_000;
const link = v.object({ url: v.string(), title: v.string(), site: v.string() });
export const labels = v.object({ choice: v.string(), want: v.string(), side: v.optional(v.string()) });

const saved = async (ctx: QueryCtx, key: string) => {
  const row = await ctx.db.query("reading").withIndex("by_key", (q) => q.eq("key", key)).unique();
  return row && Date.now() - row.at < (row.links.length ? KEEP_MS : EMPTY_MS) ? row : null;
};
/** The two links for a kind of problem, if they were looked up in the last 30 days. */
export async function linksFor(ctx: QueryCtx, kind: { choice: string; want: string } | undefined): Promise<Link[]> {
  if (!kind || !isChoice(kind.choice) || !isWant(kind.want)) return [];
  return (await saved(ctx, readingKey(kind.choice, kind.want)))?.links ?? [];
}

export const has = internalQuery({ args: { key: v.string() }, returns: v.boolean(), handler: async (ctx, { key }) => !!(await saved(ctx, key)) });

export const save = internalMutation({
  args: { key: v.string(), links: v.array(link) },
  returns: v.null(),
  handler: async (ctx, { key, links }) => {
    const row = await ctx.db.query("reading").withIndex("by_key", (q) => q.eq("key", key)).unique();
    if (row) await ctx.db.patch("reading", row._id, { links, at: Date.now() });
    else await ctx.db.insert("reading", { key, links, at: Date.now() });
    return null;
  },
});

/**
 * Asks Firecrawl's search for two things worth reading about this kind of problem, once every 30 days for each kind. It
 * only ever gets our own fixed words. Without a key it does nothing, and the page shows nothing.
 */
export async function findReading(ctx: ActionCtx, kind: { choice: string; want: string } | undefined): Promise<void> {
  const key = env.FIRECRAWL_API_KEY;
  if (!kind || !isChoice(kind.choice) || !isWant(kind.want) || !key || key === "none") return;
  const name = readingKey(kind.choice, kind.want);
  if (await ctx.runQuery(internal.reading.has, { key: name })) return;
  const response = await fetch("https://api.firecrawl.dev/v2/search", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ query: readingQuery(kind.choice, kind.want), limit: 8, includeDomains: TRUSTED, sources: ["web"] }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error("reading");
  const body = (await response.json()) as { data?: { web?: unknown } | unknown[] };
  const results = Array.isArray(body.data) ? body.data : body.data?.web;
  await ctx.runMutation(internal.reading.save, { key: name, links: trustedLinks(results).filter((l) => !isCruel(l.title)) });
}
