import { words } from "./words";

/** Words that say nothing about a problem. Without them, "my friend and I" would match almost everything. */
export const FILLER = new Set(
  "a an the and or but if so to of in on at for with from by as is am are was were be been being do does did have has had i me my mine we us our you your he him his she her they them their it its this that these those not no dont cant wont im ive id ill how what when where who why which can could should would will just very really too also about because than then there here up out all any some more most every into over after before".split(" "),
);
const keywords = (text: string) => new Set(words(text).filter((w) => !FILLER.has(w)).map((w) => w.replace(/(ing|ed|es|s)$/, "")));

/** How much of what was asked also appears in the other text, from 0 to 1. */
export function overlap(asked: string, text: string): number {
  const a = keywords(asked);
  const b = keywords(text);
  return a.size ? [...a].filter((w) => b.has(w)).length / a.size : 0;
}

/**
 * Meaning decides, shared words nudge. Giving both an equal say did much worse on the practice searches
 * (starters/practice.json).
 */
const NUDGE = 0.12;
export const closeness = (similarity: number, asked: string, text: string) => similarity + NUDGE * overlap(asked, text);

/**
 * Each embedding model scores on its own scale, so these come from practice searches with that model.
 * They are the least a post needs to be worth showing as "something like this".
 */
export const MODELS: Record<string, number> = {
  "nomic-embed-text": 0.66,
  // Right one first on 37 of 42 practice searches and 16 of 20 fresh ones. All of them are in docs/results.md.
  "@cf/baai/bge-base-en-v1.5": 0.66,
};
/** The same for a search by words alone (alike.ts). At this score 41 of 48 first ones were right. */
const BY_WORDS = 0.4;
/** The ones about the same thing, or none if even the first isn't. */
export function closeOnes<T extends { score: number }>(sorted: readonly T[], embedder: string | null): T[] {
  // A model nobody has measured gets no claims at all. The nearest posts still show, as "these come closest".
  const least = embedder ? (MODELS[embedder] ?? Infinity) : BY_WORDS;
  const top = sorted[0]?.score ?? 0;
  // Near the best one isn't enough. Each has to be close on its own, or a wedding shows up next to a cofounder.
  return top >= least ? sorted.filter((x) => x.score >= Math.max(least, top - 0.14)) : [];
}
