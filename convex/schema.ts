import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { EMBEDDING_SIZE } from "../shared/limits";
import { COLORS, FLOWS, FONTS } from "../shared/style";
import { TOPICS } from "../shared/topics";

export const oneOf = <T extends string>(names: readonly T[]) => v.union(...names.map((n) => v.literal(n)));
export const topic = oneOf(TOPICS);
/** `yours` is the same advice said about their real problem. It comes a moment after the surprise. */
const told = v.object({ index: v.number(), advice: v.string(), yours: v.optional(v.string()) });
export const look = v.object({ color: oneOf(COLORS), flow: oneOf(FLOWS), font: oneOf(FONTS) });
/** Where a starter question or answer came from. The license asks for all of this. */
export const source = v.object({
  site: v.string(),
  url: v.string(),
  author: v.string(),
  authorUrl: v.optional(v.string()),
  license: v.string(),
  votes: v.number(),
});
export const stop = v.union(
  v.literal("danger"),
  v.literal("harmful"),
  v.literal("private"),
  v.literal("spam"),
  v.literal("off_topic"),
  v.literal("unchecked"),
  v.literal("limit_all"),
  v.literal("name_taken"),
  v.literal("name_refused"),
);

export default defineSchema({
  posts: defineTable({
    /** The problem in a few words. The AI suggests it and the writer can change or empty it. */
    title: v.optional(v.string()),
    text: v.string(),
    topic,
    look,
    name: v.optional(v.string()),
    /** A one-way code made from a secret kept in the writer's browser. Missing on starters. */
    owner: v.optional(v.string()),
    source: v.optional(source),
    /** "held" is the few seconds after posting when it can still be undone. Only its writer can see it then. */
    state: v.union(v.literal("held"), v.literal("live"), v.literal("hidden")),
    answers: v.number(),
    ups: v.number(),
    downs: v.optional(v.number()),
    /** Mentions things like sex, drugs, drinking or gambling. People can turn these off. */
    mature: v.boolean(),
    /** Liked enough for a mature one to be on the main page too. */
    popular: v.optional(v.boolean()),
    /** Newer and more upvoted is higher. See hotness() in shared/rank.ts. */
    hot: v.number(),
    reports: v.number(),
    summary: v.optional(v.object({ text: v.string(), answers: v.number(), mature: v.boolean() })),
    vector: v.optional(v.id("vectors")),
    edited: v.optional(v.boolean()),
    /** New words waiting for the check. The old ones stay up until then. */
    pending: v.optional(v.object({ title: v.optional(v.string()), text: v.string(), look, topic: v.optional(topic), at: v.optional(v.number()), /** How often it was put off because no AI could check it. */ tries: v.optional(v.number()) })),
    /** Why the last change didn't go through. */
    stop: v.optional(stop),
    /** Our own labels for the kind of problem: what the writer has to decide, what would fix it, and who did what. They find posts that need the same advice without asking the AI about every one. */
    kind: v.optional(v.object({ choice: v.string(), want: v.string(), side: v.optional(v.string()) })),
  })
    .index("by_state_and_want", ["state", "kind.want"])
    .index("by_state_and_hot", ["state", "hot"])
    .index("by_state_and_topic_and_hot", ["state", "topic", "hot"])
    .index("by_name", ["name", "state"])
    .index("by_owner", ["owner"])
    .index("by_source_url", ["source.url"])
    .index("by_vector", ["vector"])
    .searchIndex("words", { searchField: "text", filterFields: ["state", "mature"] }),

  /** What a post means, as numbers. Kept apart because they're six times the size of the post, and only search needs them. */
  vectors: defineTable({ embedding: v.array(v.float64()), embedder: v.string() })
    .vectorIndex("meaning", { vectorField: "embedding", dimensions: EMBEDDING_SIZE, filterFields: ["embedder"] }),

  answers: defineTable({
    post: v.id("posts"),
    text: v.string(),
    owner: v.optional(v.string()),
    source: v.optional(source),
    state: v.union(v.literal("checking"), v.literal("live"), v.literal("hidden"), v.literal("stopped")),
    stop: v.optional(stop),
    /** How often its check was put off because no AI could do it. It's tried again by itself. */
    tries: v.optional(v.number()),
    mature: v.boolean(),
    helpful: v.number(),
    notHelpful: v.number(),
    reports: v.number(),
  })
    .index("by_post_and_state", ["post", "state"])
    .index("by_post_and_owner", ["post", "owner"])
    .index("by_state", ["state"]),

  votes: defineTable({ answer: v.id("answers"), voter: v.string(), helpful: v.boolean() })
    .index("by_answer_and_voter", ["answer", "voter"]),

  postVotes: defineTable({ post: v.id("posts"), voter: v.string(), up: v.boolean() })
    .index("by_post_and_voter", ["post", "voter"])
    .index("by_voter", ["voter"]),

  reports: defineTable({ about: v.union(v.id("posts"), v.id("answers")), reporter: v.string(), from: v.optional(v.string()) })
    .index("by_about_and_reporter", ["about", "reporter"])
    .index("by_about_and_from", ["about", "from"]),

  /** One random value a day, for the codes in people.ts. Yesterday's is deleted. */
  salts: defineTable({ day: v.number(), value: v.string() }).index("by_day", ["day"]),

  /** One row for the live number on the home page. How many reveals there were and when the last one was, nothing else. */
  reveals: defineTable({
    count: v.number(),
    last: v.number(),
    /** Answers to the two questions after the reveal. Only how many said what. */
    surprised: v.optional(v.number()),
    expected: v.optional(v.number()),
    fit: v.optional(v.number()),
    unfit: v.optional(v.number()),
  }),

  /** Two links worth reading for each kind of problem, looked up with Firecrawl from our own fixed words and kept for 30 days. */
  reading: defineTable({ key: v.string(), links: v.array(v.object({ url: v.string(), title: v.string(), site: v.string() })), at: v.number() }).index("by_key", ["key"]),

  names: defineTable({ name: v.string(), owner: v.string() }).index("by_name", ["name"]),

  /** What someone typed before it's public. Only the browser with the secret slug can read it. Deleted within a day. */
  drafts: defineTable({
    slug: v.string(),
    owner: v.string(),
    text: v.string(),
    step: v.union(v.literal("working"), v.literal("ready"), v.literal("posting"), v.literal("posted"), v.literal("stopped")),
    stop: v.optional(stop),
    ready: v.optional(
      v.object({
        title: v.optional(v.string()),
        text: v.string(),
        /** Set when names in it were cut down to a letter. */
        shortened: v.optional(v.boolean()),
        /** Those names, and their words with them still in. Only the writer sees these, so they can keep a name. */
        names: v.optional(v.array(v.string())),
        typed: v.optional(v.string()),
        topic,
        mature: v.boolean(),
        embedding: v.optional(v.array(v.float64())),
        /** The three questions to pick from. At least one is this person's own in disguise unless none was good enough, and all of them when nobody asked anything like it. */
        three: v.array(v.union(v.object({ post: v.id("posts"), /** The AI says the same advice helps with theirs. */ fits: v.optional(v.boolean()) }), v.object({ mine: v.string(), swaps: v.optional(v.array(v.object({ theirs: v.string(), became: v.string() }))), fits: v.optional(v.boolean()), /** The part of life it was set in. */ life: v.optional(v.string()), /** Written ahead of time, not for them. */ backup: v.optional(v.boolean()) }))),
        /** Their own is still being written while they answer someone else. */
        hiding: v.optional(v.boolean()),
        /** Their own was ready in time and is one of the three. */
        mixed: v.optional(v.boolean()),
        closest: v.optional(v.id("posts")),
        /** Our own labels for the kind of problem. They pick the "Worth reading" links. */
        kind: v.optional(v.object({ choice: v.string(), want: v.string(), side: v.optional(v.string()) })),
        /** Nothing could be written for them, so all three are real: any where the same advice helps, then the closest ones. */
        plain: v.optional(v.boolean()),
        /** No AI has read their words yet. They can't go up before one has. */
        unchecked: v.optional(v.boolean()),
      }),
    ),
    /** Set when the writer has mature posts turned off, so none are offered. */
    hideMature: v.optional(v.boolean()),
    /** The posts that were on their screen when they asked. Only kept while the three are picked. */
    seen: v.optional(v.array(v.id("posts"))),
    /** The one they chose to answer, and what they said. */
    picked: v.optional(told),
    /** When that was a real person's problem, their answer to one of their own disguises after it. */
    second: v.optional(told),
    /** What they tapped on the two questions after the reveal, so nobody counts twice. Gone with the draft. */
    said: v.optional(v.object({ coming: v.optional(v.boolean()), fits: v.optional(v.boolean()) })),
    /** The words and look waiting for one more check, when the writer edited them. */
    pending: v.optional(v.object({ title: v.optional(v.string()), text: v.string(), name: v.string(), look, topic: v.optional(topic), newName: v.boolean(), /** They were told about a name and want it to stay. */ keep: v.optional(v.boolean()) })),
    edits: v.optional(v.number()),
    /** How often posting it was put off because no AI could check it. It's tried again by itself. */
    tries: v.optional(v.number()),
    /** The AI's wording, only when they asked for it. "failed" means it couldn't keep the meaning. */
    reword: v.optional(v.object({ step: v.union(v.literal("working"), v.literal("done"), v.literal("failed")), tries: v.number(), text: v.optional(v.string()) })),
    posted: v.optional(v.id("posts")),
    /** What they posted it with, so undoing brings it all back. */
    last: v.optional(v.object({ name: v.string(), look })),
    deleteAt: v.number(),
  })
    .index("by_slug", ["slug"])
    .index("by_deleteAt", ["deleteAt"]),

  /** One row: where the last few disguises were set, so the next ones are set somewhere else. No words from anyone. */
  recent: defineTable({ lives: v.array(v.string()) }),
});
