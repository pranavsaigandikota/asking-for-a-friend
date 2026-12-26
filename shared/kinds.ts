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
export type About = keyof typeof ABOUT;
export type Choice = keyof typeof CHOICES;
export type Want = keyof typeof WANTS;
export type Side = keyof typeof SIDES;
export const isAbout = (x: unknown): x is About => typeof x === "string" && x in ABOUT;
export const isChoice = (x: unknown): x is Choice => typeof x === "string" && x in CHOICES;
export const isWant = (x: unknown): x is Want => typeof x === "string" && x in WANTS;
export const isSide = (x: unknown): x is Side => typeof x === "string" && x in SIDES;

export type Kind = { about: About[]; choice: Choice; want: Want; side: Side; real: boolean };

/** A real post that is like theirs: the same decision, about something they have in common. "Anything else" can't promise that. */
export const isLike = (a: Kind, b: Kind) => a.choice === b.choice && a.choice !== "other" && a.about.some((x) => b.about.includes(x));
/** The same decision for the same reason, from the same side, so the advice for one fits the other. */
export const fits = (theirs: Kind, made: Kind) => made.choice === theirs.choice && made.want === theirs.want && made.side === theirs.side;
/** Nothing in it would remind them of their own problem. */
export const hides = (theirs: Kind, made: Kind) => made.real && !made.about.some((x) => theirs.about.includes(x));

const LIVES = ["an office", "a shop or cafe job", "a sports team", "neighbors", "a band", "a group project at school", "a school club or play", "relatives", "a trip with friends", "a game night with friends", "a group chat", "roommates"];
/** Parts of life to set disguises in, in three sets that share none. Mixed every time, so the made up ones don't start to look alike. */
export function setsOfLives(): string[][] {
  const left = [...LIVES];
  const mixed = LIVES.map(() => left.splice(Math.floor(Math.random() * left.length), 1)[0]!);
  return [mixed.slice(0, 4), mixed.slice(4, 8), mixed.slice(8)];
}
