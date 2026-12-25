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
 * Meaning decides, shared words nudge. On 42 practice searches (starters/practice.json) this put the right question
 * first 40 times. Giving meaning and words an equal say got 21 of the 32 longer ones.
 */
const NUDGE = 0.12;
export const closeness = (similarity: number, asked: string, text: string) => similarity + NUDGE * overlap(asked, text);

/**
 * Each embedding model scores on its own scale, so these come from practice searches with that model.
 * same: the least for "the same problem". close: the least to be worth showing as "something like this".
 */
export const MODELS: Record<string, { same: number; close: number }> = {
  "nomic-embed-text": { same: 0.62, close: 0.66 },
  // Right one first on 37 of 40 practice searches and 15 of 19 fresh ones.
  "@cf/baai/bge-base-en-v1.5": { same: 0.62, close: 0.66 },
};
/** The ones about the same thing, or none if even the first isn't. Without an embedding, a quarter of the words have to match. */
export function closeOnes<T extends { score: number }>(sorted: readonly T[], embedder: string | null): T[] {
  // A model nobody has measured gets no claims at all. The nearest posts still show, as "these come closest".
  const least = embedder ? (MODELS[embedder]?.close ?? Infinity) : NUDGE / 4;
  const top = sorted[0]?.score ?? 0;
  return top >= least ? sorted.filter((x) => x.score >= top - 0.14) : [];
}
