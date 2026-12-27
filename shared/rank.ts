/** Lower end of the 95% range for the share of "helpful" votes. One lucky vote can't beat many good ones. */
export function wilson(helpful: number, total: number): number {
  if (!total) return 0;
  const z = 1.96;
  const p = helpful / total;
  return (p + (z * z) / (2 * total) - z * Math.sqrt((p * (1 - p) + (z * z) / (4 * total)) / total)) / (1 + (z * z) / total);
}

type Rankable = { helpful: number; notHelpful: number; at: number; elsewhere?: number };

/** Best first. The newest unvoted answer from a visitor gets the second place, so new ones are seen. */
export function rankAnswers<T extends Rankable>(answers: readonly T[]): T[] {
  const score = (a: T) => wilson(a.helpful, a.helpful + a.notHelpful);
  const sorted = [...answers].sort(
    (a, b) => score(b) - score(a) || a.notHelpful - b.notHelpful || (b.elsewhere ?? 0) - (a.elsewhere ?? 0) || b.at - a.at,
  );
  const fresh = sorted
    .filter((a) => a.elsewhere === undefined && a.helpful + a.notHelpful === 0)
    .reduce<T | null>((newest, a) => (!newest || a.at > newest.at ? a : newest), null);
  if (!fresh || sorted.indexOf(fresh) < 2) return sorted;
  const rest = sorted.filter((a) => a !== fresh);
  return [rest[0]!, fresh, ...rest.slice(1)];
}

/**
 * What puts popular posts on top. Each time a post's score (upvotes minus downvotes) doubles it moves up as if it were a
 * day newer, so a good one stays up for days and a new one still gets seen. Below zero it sinks the same way.
 * It only changes when someone votes, so the database can sort by it.
 */
export const hotness = (at: number, score: number) => at + Math.sign(score) * 86_400_000 * Math.log2(1 + Math.abs(score));

/** Keeps cards where they are while votes come in, so nothing moves under a finger. New ones go in after the card they follow. */
export function steady(shown: readonly string[], latest: readonly string[]): string[] {
  const now = new Set(latest);
  const out = shown.filter((id) => now.has(id));
  const had = new Set(out);
  latest.forEach((id, i) => {
    if (!had.has(id)) out.splice(i ? out.indexOf(latest[i - 1]!) + 1 : 0, 0, id);
    had.add(id);
  });
  return out;
}

export type Candidate = { id: string; similarity: number; answers: number; ageDays: number };

/** Which similar questions to hand someone. Mostly how close, then who is still waiting, then how new. */
export function pickSimilar(candidates: readonly Candidate[], count: number): string[] {
  const top = Math.max(...candidates.map((c) => c.similarity));
  // Scores sit close together, so they're spread out first: the closest is 1, and 0.15 behind it or more is 0.
  const near = (c: Candidate) => Math.max(0, 1 - (top - c.similarity) / 0.15);
  const score = (c: Candidate) =>
    0.5 * near(c) + 0.3 * (1 / (1 + c.answers)) + 0.2 * Math.exp(-Math.max(0, c.ageDays) / 7);
  return [...candidates]
    .sort((a, b) => score(b) - score(a))
    .slice(0, count)
    .map((c) => c.id);
}

/** Written again for every new answer up to five, then each time there are about a quarter more. */
export const summaryDue = (answers: number, summarisedAt: number, least: number) =>
  answers >= least && answers >= Math.max(least, Math.ceil(summarisedAt * 1.25));
