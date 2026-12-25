/** `other` is for whatever fits none of them. */
export const TOPICS = [
  "love", "friends", "family", "work", "school", "home", "money", "stress",
  "health", "confidence", "kids", "pets", "neighbors", "events", "travel", "online", "hobbies", "habits", "faith", "other",
] as const;
export type Topic = (typeof TOPICS)[number];
export const TOPIC_NAMES: Record<Topic, string> = {
  love: "Love",
  friends: "Friends",
  family: "Family",
  work: "Work",
  school: "School",
  home: "Home",
  money: "Money",
  stress: "Stress",
  health: "Health",
  confidence: "Confidence",
  kids: "Kids",
  pets: "Pets",
  neighbors: "Neighbors",
  events: "Events",
  travel: "Travel",
  online: "Online",
  hobbies: "Hobbies",
  habits: "Habits",
  faith: "Faith",
  other: "Other",
};
export const isTopic = (x: unknown): x is Topic => TOPICS.includes(x as Topic);

/** The page with everything that isn't trending. */
export const MISC = "misc";
/** How many get their own place on the home page. */
export const TRENDING = 9;
/**
 * The ones on the home page, best first. `heat` is how hot the hottest few posts of a topic are, see hotness() in rank.ts.
 * A topic with nothing in it never gets a place, and neither does "other".
 */
export const trending = (heat: Partial<Record<Topic, readonly number[]>>): Topic[] => {
  const sum = (t: Topic) => (heat[t] ?? []).reduce((a, b) => a + b, 0);
  return TOPICS.filter((t) => t !== "other" && sum(t) > 0).sort((a, b) => sum(b) - sum(a)).slice(0, TRENDING);
};
