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
export type About = keyof typeof ABOUT;
export type Choice = keyof typeof CHOICES;
export const isAbout = (x: unknown): x is About => typeof x === "string" && x in ABOUT;
export const isChoice = (x: unknown): x is Choice => typeof x === "string" && x in CHOICES;

export type Kind = { about: About[]; choice: Choice; real: boolean };

/** A real post that is like theirs: the same decision, about something they have in common. "Anything else" can't promise that. */
export const isLike = (a: Kind, b: Kind) => a.choice === b.choice && a.choice !== "other" && a.about.some((x) => b.about.includes(x));
/** Nothing in it would remind them of their own problem. */
export const hides = (theirs: Kind, made: Kind) => made.real && !made.about.some((x) => theirs.about.includes(x));

const LIVES = ["an office", "a shop or cafe job", "a sports team", "neighbors", "a band", "a class", "volunteering", "relatives", "a group trip", "an online game", "a hobby club", "roommates"];
/** Parts of life to set disguises in, in two sets that share none. Mixed every time, so the made up ones don't start to look alike. */
export function setsOfLives(): string[][] {
  const left = [...LIVES];
  const mixed = LIVES.map(() => left.splice(Math.floor(Math.random() * left.length), 1)[0]!);
  return [mixed.slice(0, 6), mixed.slice(6)];
}
