export const TOPICS = ["love", "friends", "family", "work", "school", "home", "money", "stress", "misc"] as const;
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
  misc: "Misc",
};
export const isTopic = (x: unknown): x is Topic => TOPICS.includes(x as Topic);
