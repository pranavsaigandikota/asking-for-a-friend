/** Lowercase words without punctuation. "Don't" becomes "dont", so both ways of typing it match. */
export const words = (text: string): string[] =>
  text
    .toLowerCase()
    .replace(/['\u2018\u2019\u02BC]/g, "")
    .match(/[\p{L}\p{N}]+/gu) ?? [];

export const tidy = (text: string): string =>
  text
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/** The start of a text, cut between words. */
export function firstWords(text: string, most: number): string {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length <= most ? line : `${line.slice(0, most - 2).replace(/\s+\S*$/, "")}...`;
}
