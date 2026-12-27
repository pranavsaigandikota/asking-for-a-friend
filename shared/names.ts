const FIRST = "quiet amber sleepy brave mellow lucky misty gentle curious sunny velvet drifting honest tiny silver warm".split(" ");
const SECOND = "otter comet river teapot pebble lantern heron acorn harbor pancake willow kite beetle cloud mitten ferry".split(" ");
const pick = <T,>(list: readonly T[], n: number) => list[n % list.length]!;

/** Suggested so nobody has to use a real name. */
export function suggestName(): string {
  const [a, b, c] = crypto.getRandomValues(new Uint32Array(3));
  return `${pick(FIRST, a!)}_${pick(SECOND, b!)}_${10 + (c! % 90)}`;
}
/** One of ours, so there's nothing to check. */
export const isSuggested = (name: string) => {
  const [a = "", b = "", c = "", ...more] = name.split("_");
  return FIRST.includes(a) && SECOND.includes(b) && /^\d\d$/.test(c) && !more.length;
};
/** What a name is cut down to. "Sarah Miller" becomes "S. M." */
export const initials = (name: string) => name.trim().split(/\s+/).map((w) => `${[...w][0]!.toUpperCase()}.`).join(" ");
/** Seven digits or more is somebody's phone number. */
export const hasPhone = (name: string) => name.replace(/\D/g, "").length > 6;
export const cleanName = (name: string) => name.trim().replace(/^@/, "").toLowerCase();
export const isName = (name: string) => /^[a-z0-9_]{3,24}$/.test(name);
