/** What a problem is about on the surface. A disguise can't share any of these with the real one. */
export const ABOUT = {
  gift: "a present, a birthday",
  money: "money owed, lent, split or a tip",
  noise: "noise, sleep",
  romance: "a boyfriend, girlfriend, husband, wife, ex or date of the writer",
  cheating: "someone cheating on their partner",
  wedding: "a wedding or engagement",
  illness: "an illness, dementia, old age",
  death: "someone who died",
  parent: "the writer's mom or dad",
  sibling: "a brother or sister",
  child: "a child",
  roommate: "a roommate",
  neighbor: "a neighbor",
  coworker: "a coworker or boss",
  career: "changing, quitting or getting a job",
  college: "college, classes, studying",
  moving: "moving to another place",
  privacy: "reading texts, spying",
  food: "food, smells",
  friendship: "one friend they lost touch with",
  body: "looks, weight, body",
  sex: "sex",
  drugs: "alcohol, drugs",
} as const;
/** What the writer has to decide. Good advice for one is good advice for another of the same kind. */
export const CHOICES = {
  pick: "which of two or more nice things to pick for someone or a group",
  chance: "go for a new chance, or keep what they have now",
  confront: "say something about how someone acts or what they never did, or let it go",
  truth: "tell someone a truth that will hurt them, or keep it from them",
  return: "get back in touch or say sorry after being gone, or leave it",
  manners: "whether something is rude, normal or expected",
  cope: "how to handle their own feelings or habits",
  other: "anything else",
} as const;
/**
 * What would fix it for the writer. The choice alone is too wide. "Say something or let it go" fits a trip you can't afford
 * and a friend who uses up your supplies, and those need different advice.
 */
export const WANTS = {
  pay_less: "pay less, or not pay for something",
  get_back: "get back money or a thing that is theirs",
  stop: "get someone to stop doing something that bothers the writer",
  share: "get someone to do their part or put in as much as the writer",
  safe: "keep someone from getting hurt",
  out: "get out of something they said yes to or are expected to do",
  better: "take something better, or go back to something, even if there's a catch",
  quit: "help someone else decide to go on or stop",
  honest: "be honest with someone, or hide what they really think",
  own_up: "admit something they did, said or hid",
  fair: "not take the blame, or be fair about who did what",
  mend: "make things right with someone",
  feel: "change their own habit or feeling",
  other: "anything else",
} as const;
/** Who did what to whom. Someone who broke a thing needs other advice than the person whose thing it was. */
export const SIDES = {
  me: "the writer did, said, broke, hid or forgot something, or isn't ready for something they said yes to",
  them: "someone treats the writer badly, uses them, or did something wrong to them",
  kind: "someone means well or loves the writer, and that is what makes it hard",
  nobody: "nobody did anything wrong",
} as const;
/** What makes it hard to just do the obvious thing. A sweater made with love is not the same problem as too much bread. */
export const HARD = {
  love: "the other person means well, is proud or excited, or made or gave something with care",
  need: "the other person has power over the writer, or the writer needs their goodwill: they are new, or the other person decides something for them",
  promise: "the writer already said yes or promised, or people are counting on them",
  spent: "money, time or work is already put in and would be lost",
  close: "they are close, and the writer is afraid to lose or hurt them",
  face: "the writer is afraid of looking cheap, rude, lazy, petty or dumb",
  secret: "someone doesn't know something yet, or it is about to come out",
  money: "it costs money the writer or their family can't easily spare",
  guilt: "the writer feels guilty, or would let down someone who has nobody else",
  favor: "someone is favored, picked or liked more than someone else",
} as const;
/** How much is at stake. A bad rehearsal is not an old man who shouldn't drive anymore. */
export const SIZES = {
  small: "annoying or awkward, and nothing more",
  medium: "money that matters, trust, or a friendship",
  big: "safety, health, a job, a home, a whole family or a relationship",
} as const;
export type About = keyof typeof ABOUT;
export type Hard = keyof typeof HARD;
export type Size = keyof typeof SIZES;
export const isHard = (x: unknown): x is Hard => typeof x === "string" && x in HARD;
export const isSize = (x: unknown): x is Size => typeof x === "string" && x in SIZES;
export type Choice = keyof typeof CHOICES;
export type Want = keyof typeof WANTS;
export type Side = keyof typeof SIDES;
export const isAbout = (x: unknown): x is About => typeof x === "string" && x in ABOUT;
export const isChoice = (x: unknown): x is Choice => typeof x === "string" && x in CHOICES;
export const isWant = (x: unknown): x is Want => typeof x === "string" && x in WANTS;
export const isSide = (x: unknown): x is Side => typeof x === "string" && x in SIDES;

/** `tried` is when the writer already said or did something about it and it didn't help. */
export type Kind = { about: About[]; choice: Choice; want: Want; side: Side; real: boolean; tried: boolean; hard: Hard[]; size: Size };

/** The parts of a problem a disguise has to keep, in the order they're checked. */
export const PARTS = ["decision", "side", "tried", "hard", "size"] as const;
export type Part = (typeof PARTS)[number];
/**
 * The first part of theirs that a made up post lost, or null when it kept them all. Good advice for the post is then good
 * advice for theirs: the same decision for the same reason, from the same side, with what they already tried, what makes
 * it hard and how much is at stake.
 */
export function lost(theirs: Kind, made: Kind): Part | null {
  if (made.choice !== theirs.choice || made.want !== theirs.want) return "decision";
  if (made.side !== theirs.side) return "side";
  if (theirs.tried && !made.tried) return "tried";
  if (theirs.hard.length && !theirs.hard.some((h) => made.hard.includes(h))) return "hard";
  if (made.size !== theirs.size) return "size";
  return null;
}
/** What to tell the AI before it writes again. */
export const FIX: Record<Part, (theirs: Kind) => string> = {
  decision: (t) => `It asked for a different decision. The writer has to decide this: ${CHOICES[t.choice]}. What would fix it: ${WANTS[t.want]}.`,
  side: (t) => `It changed who did what. In every post: ${SIDES[t.side]}.`,
  tried: () => "It left out that the writer already tried something and it didn't help. Every post says what they tried.",
  hard: (t) => (t.hard.length ? `It lost what makes it hard. In every post: ${t.hard.map((h) => HARD[h]).join(", and ")}.` : "It lost what makes it hard for the writer. Keep the thing that stops them from just doing the obvious, such as power, money, guilt or someone being favored."),
  size: (t) => `It was a bigger or smaller thing than theirs. Every post is this big: ${SIZES[t.size]}.`,
};

/** A real post that is like theirs: the same decision, about something they have in common. "Anything else" can't promise that. */
export const isLike = (a: Kind, b: Kind) => a.choice === b.choice && a.choice !== "other" && a.about.some((x) => b.about.includes(x));
export const fits = (theirs: Kind, made: Kind) => lost(theirs, made) === null;
/** Too wide to give anyone away. The AI calls half of all problems one of these, and `echoes` still catches the same words. */
const WIDE: About[] = ["friendship", "privacy", "career"];
/** Nothing in it would remind them of their own problem. */
export const hides = (theirs: Kind, made: Kind) => made.real && !made.about.some((x) => theirs.about.includes(x) && !WIDE.includes(x));
/** Someone who did it needs other advice than someone it was done to. The other sides are too close to call. */
export const flipped = (theirs: Kind, made: Kind) => (theirs.side === "me" && made.side === "them") || (theirs.side === "them" && made.side === "me") || (theirs.side === "kind" && made.side === "them");

const LIVES = ["an office", "a shop or cafe job", "a sports team", "neighbors", "a band", "a group project at school", "a school club or play", "relatives", "a game night with friends", "a group chat", "roommates", "a choir", "a gym or climbing wall", "a volunteer shift", "a carpool", "a shared kitchen at work", "a book club", "a dance or art class", "an online game with a team", "a weekend job", "an apartment building", "a youth team someone coaches", "a running or cycling club", "a student dorm", "a market stall", "a hobby workshop"];
/**
 * Parts of life to set disguises in: three pairs that share none, one for each post. Mixed every time, and without the
 * ones used for the last few people, so the made up ones don't start to look alike.
 */
export function setsOfLives(avoid: readonly string[] = []): string[][] {
  const left = LIVES.filter((life) => !avoid.includes(life));
  const mixed = Array.from({ length: 6 }, () => left.splice(Math.floor(Math.random() * left.length), 1)[0]!);
  return [mixed.slice(0, 2), mixed.slice(2, 4), mixed.slice(4)];
}
