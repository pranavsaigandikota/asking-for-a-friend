import type { Task } from "./ai";
import { ABOUT, CHOICES, HARD, isAbout, isChoice, isHard, isSide, isSize, isWant, SIDES, SIZES, WANTS, type Kind } from "./kinds";
import { namesOptions } from "./disguise";
import { words } from "./words";
import { isTopic, TOPICS, type Topic } from "./topics";

export const VERDICTS = ["ok", "danger", "harmful", "adult", "private", "spam"] as const;
export type Verdict = (typeof VERDICTS)[number];
/** A question is only ever stopped for the middle two. */
const QUESTION_VERDICTS = ["ok", "danger", "harmful", "adult"] as const;
const isOneOf = <T extends string>(names: readonly T[], x: unknown): x is T => names.includes(x as T);
const text = (x: unknown) => (typeof x === "string" ? x.trim() : "");
const form = (properties: Record<string, object>) => ({
  type: "object",
  additionalProperties: false,
  required: Object.keys(properties),
  properties,
});
/** Talking has no capital letters, and the AI copies that. */
const sentences = (s: string) => s.replace(/\bi\b(?=[ '\u2019])/g, "I").replace(/(^|[.!?]\s+)(\p{Ll})/gu, (_, gap: string, letter: string) => gap + letter.toUpperCase());
const list = (x: unknown): string[] => (Array.isArray(x) ? x.filter((n) => typeof n === "string") : []);
/** For questions and answers alike. Code takes the names out, the AI only points at them. */
const NAME_RULES = `Words like "sister", "mom" or "my boss" are not names, and neither is anything a person does. Names count in small letters too, as in "my friend priya". Empty list if none.
famous: only the ones from names that are the first and last name together of a celebrity the whole world knows, such as "Taylor Swift" or "Elon Musk". Never a first name alone, and never someone the writer knows in person. Empty list if none.`;
const string = { type: "string" };
const boolean = { type: "boolean" };

const DANGER = `"danger": the writer or someone near them may be in danger now. Suicidal thoughts, self-harm, being hit or abused, violence, a medical emergency, or anything sexual when the writer or anyone else in it is under 18. A saying is not danger: "my mom is going to kill me when she sees my grades" or "this job is killing me". A person who could really do it is.`;
const ADULT = `"adult": it mentions sex, being a virgin, weed or other drugs, getting drunk, someone's own drinking habit, betting or gambling, even politely. It will go up with a label, and people can choose not to see it.`;

/** People can ask about anything, sex included. Only violence, hate and rage are turned away. */
const QUESTION_RULES = `verdict, pick the first that fits:
${DANGER}
"harmful": the writer wants to hurt, threaten, scare or get revenge on someone, or wants others to go after a person. Hate or slurs about a person or a group. A rant that is only rage and insults and asks for no help. How to seriously hurt someone, or how to get or make a weapon or illegal drugs.
${ADULT} Asking for advice about sex is always "adult", never "harmful".
"ok": everything else. Being angry, hurt or fed up with someone and wanting to know what to do is ok. So are swearing, secrets, cheating, lying, breaking up, silly questions and adverts.
If you are torn between "ok" and "harmful", pick "ok".`;

const ANSWER_RULES = `verdict, pick the first that fits:
${DANGER}
"harmful": hate, threats, harassment, anything sexual about a real person who could be identified, sexual writing meant to arouse, how to seriously hurt someone, or how to get or make illegal drugs.
"private": it gives a real person's address, phone number or account. Names are ok, because they get taken out. So is talking about a secret or a private matter.
"spam": advertising, nonsense, or nothing to do with a person's problem.
${ADULT}
"ok": everything else. Ordinary conflict, sadness, stress and swearing are ok.
If you are torn between "ok" and another one, pick the other one.`;

/** These two can go up. "adult" ones get a label, and people can turn them off. */
export const passes = (v: Verdict): v is "ok" | "adult" => v === "ok" || v === "adult";

/** Looks at a question before it's public, whether the writer or the AI worded it. Most questions need only this one call. */
export const checkTask = (question: string, title?: string): Task<{ verdict: (typeof QUESTION_VERDICTS)[number]; topic: Topic; names: string[]; famous: string[]; title: string }> => ({
  name: "check",
  rules: `You check posts for a public board where strangers ask each other for advice. You get one question, sometimes with a title. Judge both.

title: the whole problem in 4 to 10 plain words, so someone scrolling by knows what it is about, such as "Friend borrows money and never pays it back". Use only facts from the question. No names except a celebrity's, no advice, no full stop.
names: every first name, last name, place, school or company in the question, copied exactly. In "my roommate Leo moved to Denver" they are "Leo" and "Denver". ${NAME_RULES}
topic: the closest of ${TOPICS.join(", ")}. Use "misc" only when none of the others fit.

${QUESTION_RULES}
Someone telling how another person treats them badly is asking for help, so that is "ok" unless they are in danger.`,
  data: title ? { title, question } : { question },
  /** The title comes first on purpose. Saying what it is about makes the verdict after it better. */
  schema: form({ title: string, names: { type: "array", items: string }, famous: { type: "array", items: string }, topic: { type: "string", enum: TOPICS }, verdict: { type: "string", enum: QUESTION_VERDICTS } }),
  read: (r) =>
    isOneOf(QUESTION_VERDICTS, r.verdict) && isTopic(r.topic)
      ? { verdict: r.verdict, topic: r.topic, names: list(r.names), famous: list(r.famous), title: text(r.title).replace(/^["'\u201c]+|["'\u201d.]+$/g, "") }
      : null,
  judge: true,
  maxTokens: 220,
});

const dashless = (s: string) => s.replace(/^[^\p{L}\p{N}"'\u201c$]+/u, "").trim().replace(/\s*[\u2013\u2014]\s*/g, ", ");
/** The same words, whatever the dots and capitals. */
const same = (a: string, b: string) => words(a).join(" ") === words(b).join(" ");

const EXAMPLES = [
  "We split the driving to practice, or that was the deal. It's been me every week since fall. He's fun to have in the car and I don't want to be the guy who keeps score, but I'm kind of keeping score.",
  "Our hobby club has a bit left to spend before the year is over. Half of us want a proper table we'd use for years, the other half want one huge party. I have the last vote.",
];
/**
 * Their problem in two other lives, to sit in for real posts when none are like theirs. Only the writer ever sees them.
 * The answer has to stay short, because everyone waits for it. That's why it's only two at a time, and a few sets at once.
 */
export const disguiseTask = (question: string, theirs: Kind, lives: string[], fix?: string[]): Task<string[]> => ({
  name: "disguise",
  rules: `Someone will read posts from strangers and give advice on one. Secretly each post is their own problem in another life. They must not notice, and yet the advice they'd give there must be the advice they need. You get their problem and write the posts.

core: what is really going on, in at most 35 words about "the writer" and "the other person", without the people, things or event from their problem. Say who did it and who it happened to. Keep whatever changes the advice: what the writer wants, if the other person means well, who knows, what was already promised, paid or tried, how big a deal it is, and a deadline.
posts: two posts, each with the same core in a different part of life and about a different thing, in situations most people have been in. The first post is set in the first of parts_of_life and the second post in the second. The writer stays on the same side: if the writer did it, "I" did it, and if it happened to the writer, it happens to "I". What makes it hard stays too: something made with love is still made with love, something paid for is still paid for, and a small awkward thing stays small. If someone has power over the writer, someone in the post does. If it costs money they can't spare, it does in the post. If they feel guilty, or someone is favored over someone else, that stays too. The usual advice for their problem has to work in every post.
Never make it about anything else. No new fault, secret or reason that isn't in the core. If their problem names two options, the post has two that match. If it doesn't, the post has none and just says what happened, or ends with "What would you do?" or "How do I handle this?".
Nothing they would recognize comes back: not the same kind of person, thing, event, place, age or number, and not their own words. A trip never becomes another trip, a party another party, a pet another pet. The list never_about says what theirs is about, and none of the posts can have any of that in it, not even as a small detail. Swap it for something that weighs the same: money they don't have can become free days they don't have.
decision says what every writer has to decide. keep lists what every post has to keep from their problem.${fix ? "\nfix says what was wrong with the posts written before. Don't make those mistakes again." : ""}

For "My cousin borrowed my drill in May and still has it. I hate asking." one post could be: "${EXAMPLES[0]}"
For "should i get my dad a watch or concert tickets" one could be: "${EXAMPLES[1]}"

Write like real people typing to strangers: first person, plain words, specific, a little messy. Sentences of different lengths, whole sentences with normal capital letters. One post has 20 to 35 words, the other has 35 to 55. They start in different ways, and only one of them ends with a question.
Never add advice, hints or a lesson. No names, no greeting, no dashes. No community gardens and no pottery.
Never write "or just", "just let it go", "ruin the vibe", "ruin the mood", "keep the peace", "cause drama" or "team player". When a post names two options, say them in its own fresh words.`,
  data: {
    problem: question,
    decision: CHOICES[theirs.choice],
    keep: [SIDES[theirs.side], ...(theirs.tried ? ["the writer already tried something and it didn't help"] : []), ...theirs.hard.map((h) => HARD[h]), `how much is at stake: ${SIZES[theirs.size]}`],
    never_about: theirs.about.map((x) => ABOUT[x]),
    parts_of_life: lives,
    ...(fix ? { fix } : {}),
  },
  schema: form({ core: string, posts: { type: "array", items: string } }),
  read: (r) => {
    // A small AI sometimes hands back an example. That's no disguise.
    const posts = list(r.posts).map(dashless).filter((p) => p && !EXAMPLES.some((e) => same(p, e)));
    return posts.length ? posts.slice(0, 3) : null;
  },
  mainOnly: true,
  maxTokens: 420,
  patience: 8_000,
});

export type Swap = { theirs: string; became: string };
/** What became of each part of their problem. Only runs once they know the post was theirs, so nobody waits for it. */
export const swapsTask = (problem: string, disguise: string): Task<Swap[]> => ({
  name: "swaps",
  rules: `The disguise tells the same story as the problem, moved into another life. Show the writer what was swapped.

pairs: three pairs, the ones that matter most. theirs is one part of the problem, in 3 to 9 words. became is the part of the disguise that stands in its place, in 3 to 9 words. Stay close to the words in each text. Start with who or what it's about. Only use what is really in the texts, and leave out a pair when nothing in the disguise matches.`,
  data: { problem, disguise },
  schema: form({ pairs: { type: "array", items: form({ theirs: string, became: string }) } }),
  read: (r) => {
    const pairs = (Array.isArray(r.pairs) ? (r.pairs as Record<string, unknown>[]) : []).map((p) => ({ theirs: dashless(text(p?.theirs)), became: dashless(text(p?.became)) }));
    const good = pairs.filter((p) => p.theirs && p.became && p.theirs.length <= 120 && p.became.length <= 120 && !same(p.theirs, p.became));
    return good.length > 1 ? good.slice(0, 4) : null;
  },
  judge: true,
  mainOnly: true,
  maxTokens: 220,
});

/**
 * What they told themselves, said about their real problem. "Ask the captain for quiet hours" becomes "ask your boss". Empty
 * when it can't be done without making something up. Only they see it, next to their own words.
 */
export const yoursTask = (problem: string, disguise: string, advice: string): Task<string> => ({
  name: "yours",
  rules: `Someone gave advice on a post. The post was secretly their own problem, moved into another life. Say their advice again, for their real problem.

parts: the advice split into its parts, one for each thing it says to do, not to do, or to think about. For each part, said is that part in their own words, and now is the same part for the problem, to "you". Put the people and things from the problem where the ones from the post were. Keep their own words wherever they still fit, and keep it just as blunt or as soft. now is empty when nothing in the problem can stand in for it.
yours: every now, put together in the same order, in one to three short sentences. Never add a step, a reason, a tip or a feeling they didn't give. It can't say two things that cancel each other out. No dashes.
picks: if the problem names two options, the one yours tells them to take: "first", "second", "both" or "neither". "none_named" if the problem doesn't name two.
again: true if yours tells them to do something the problem says they already did without it helping. False if the problem itself asks whether to do it once more.
fits: false if the advice says nothing that can be done about the problem.

For the problem "My cousin borrowed my drill in May and still has it", the post "He was supposed to drive every second week and it's always me" and the advice "just tell him it's his turn to drive", yours is "Just tell your cousin it's time to give the drill back."`,
  data: { problem, post: disguise, advice },
  schema: form({ parts: { type: "array", items: form({ said: string, now: string }) }, yours: string, picks: { type: "string", enum: PICKS }, again: boolean, fits: boolean }),
  read: (r) => {
    if (typeof r.fits !== "boolean" || !Array.isArray(r.parts)) return null;
    const yours = dashless(text(r.yours));
    // Every part of what they said has to be in it, or they only see their own words.
    const whole = r.parts.length > 0 && (r.parts as Record<string, unknown>[]).every((p) => text(p?.said) && text(p?.now));
    // Someone who asked "this or that" gets an answer to that, and nobody is told to do what already didn't help.
    const answers = !namesOptions(problem) || r.picks === "first" || r.picks === "second" || r.picks === "both";
    // The AI calls "stop asking" and "one last time" doing it again too, and those are good advice.
    const again = r.again === true && !/\b(stop|(one|a) (last|final) time)\b/i.test(yours);
    return r.fits && whole && answers && !again && yours.length <= 400 && !same(yours, advice) ? yours : "";
  },
  judge: true,
  maxTokens: 320,
});

const PICKS = ["first", "second", "both", "neither", "none_named"];
const lines = (o: Record<string, string>) => Object.entries(o).map(([k, v]) => `${k}: ${v}`).join("\n");
/** Puts texts into the kinds from kinds.ts. Code compares those. Asked outright "would they notice?", the AI said yes to everything. */
export const kindsTask = (texts: string[]): Task<Kind[]> => ({
  name: "kinds",
  rules: `You sort problems people typed. Sort every text, in order. Judge each one on its own.

about: every word from this list that fits something in the text. Usually one to three. Empty list if none fits. A friend, teammate, bandmate or volunteer is not on the list.
${lines(ABOUT)}

choice: the one thing the writer has to decide.
${lines(CHOICES)}

want: what would fix it for the writer. Pick the closest.
${lines(WANTS)}

side: who did what.
${lines(SIDES)}

real: false only if the text makes no sense, has no problem in it, or already says what the writer should do. Ending with a question is fine.

tried: true only if the text says the writer already said or did something about it and it didn't help, like asking, leaving a note or bringing it up.

hard: every word from this list that the text itself says. Usually none or one. Empty list if the text doesn't say it.
${lines(HARD)}

size: how much is at stake.
${lines(SIZES)}`,
  data: { texts },
  schema: form({ kinds: { type: "array", items: form({ about: { type: "array", items: { type: "string", enum: Object.keys(ABOUT) } }, choice: { type: "string", enum: Object.keys(CHOICES) }, want: { type: "string", enum: Object.keys(WANTS) }, side: { type: "string", enum: Object.keys(SIDES) }, real: boolean, tried: boolean, hard: { type: "array", items: { type: "string", enum: Object.keys(HARD) } }, size: { type: "string", enum: Object.keys(SIZES) } }) } }),
  read: (r) => {
    const kinds = Array.isArray(r.kinds) ? (r.kinds as Record<string, unknown>[]) : [];
    return kinds.length === texts.length && kinds.every((k) => isChoice(k.choice) && isWant(k.want) && isSide(k.side) && Array.isArray(k.about) && typeof k.real === "boolean")
      ? kinds.map((k) => ({ about: list(k.about).filter(isAbout), choice: k.choice as Kind["choice"], want: k.want as Kind["want"], side: k.side as Kind["side"], real: k.real as boolean, tried: k.tried === true, hard: list(k.hard).filter(isHard), size: isSize(k.size) ? k.size : "medium" }))
      : null;
  },
  judge: true,
  maxTokens: 60 + texts.length * 110,
});

/** From this score on, a made up post counts as their own problem. */
export const GOOD_ADVICE = 4;
/** What the AI makes of one post. `keeps` is that it's hard for the same reason, and `event` that it's the same kind of event. */
export type Mark = { score: number; keeps: boolean; event: boolean };
export const stands = (m: Mark) => m.score >= GOOD_ADVICE && m.keeps && !m.event;
/**
 * Whether advice for each post is good advice for the problem, from 1 to 5. The AI writes the advice down and says it again
 * for the problem before it scores. Comparing the kinds of both instead turned down nearly every post a person called good
 * (docs/results.md), because the AI sorts the same decision in different ways.
 */
export const adviceTask = (problem: string, posts: string[]): Task<Mark[]> => ({
  name: "advice",
  rules: `Someone has a problem. They read a post from a stranger and give advice on it. The post is their own problem moved into another life. The people, things, places and what is lost are different on purpose, and home, work or a hobby is never a difference that counts.

hard: what makes the problem hard for its writer, in at most 12 words. Such as: the other person has power over them, money they can't spare, guilt, someone being favored, a promise, love, a secret.
Then judge every post, in order, each one on its own.
advice: what most people would tell the writer of the post to do, in at most 14 words.
moved: that same advice said to the writer of the problem, in at most 14 words. Change only who and what it is about.
keeps_hard: true if the post is hard for the same reason as hard. False if that reason is gone, or swapped for another one.
same_event: true if the post is built around the same kind of event or thing as the problem, like a trip for a trip, a party for a party, a pet for a pet or a test for a test.
score: how good moved is as advice for the problem.
5: just what they need to hear.
4: good, with a small part that doesn't fit.
3: it helps with some of it.
2: it misses what they are stuck on, or they already did it.
1: it makes no sense for them.`,
  data: { problem, posts },
  schema: form({ hard: string, posts: { type: "array", items: form({ advice: string, moved: string, keeps_hard: boolean, same_event: boolean, score: { type: "integer", enum: [1, 2, 3, 4, 5] } }) } }),
  read: (r) => {
    const marks = Array.isArray(r.posts) ? (r.posts as Record<string, unknown>[]) : [];
    return marks.length === posts.length && marks.every((m) => typeof m?.score === "number") ? marks.map((m) => ({ score: m.score as number, keeps: m.keeps_hard !== false, event: m.same_event === true })) : null;
  },
  judge: true,
  maxTokens: 100 + posts.length * 120,
});

/** Only runs when someone asks for it. */
export const rewordTask = (question: string): Task<string> => ({
  name: "reword",
  rules: `You reword one person's question so people who know the writer won't recognise how they write. The meaning must stay exactly the same.

Keep every fact: who each person is to the writer, what happened and what didn't, what each person did, every number, amount, age and length of time, how the writer feels, and what they are trying to decide. A best friend stays a best friend. Nursing school stays nursing school. "Three times" stays three times. Keep single letters such as "M." as they are. Always say who someone is, never only "he" or "she".
Change only the wording: the order, the length of the sentences and the everyday words between the facts.

First person, about as long as the original, everyday words, normal capital letters. If they ask something, end with that question. Never add a fact, a feeling, advice or a lesson. No greeting, no sign-off, no dashes.`,
  data: { question },
  schema: form({ reworded: string }),
  read: (r) => text(r.reworded) || null,
  maxTokens: 650,
});

/** Someone vented out loud. This finds the question in it. They read it and can change it before anything is posted. */
export const ventTask = (vent: string): Task<string> => ({
  name: "vent",
  rules: `Someone vented out loud and a computer typed what they said. Turn it into a post where they ask strangers for advice.

Keep what matters: who did what, what the writer already tried, every number that matters, how the writer feels and what they are stuck on. Always say who someone is to the writer, such as "my roommate Kim", never only a name or "he". When someone said something about the writer, keep who it is about: "he says I talk too much" stays "he says I talk too much", never "he talks too much". Leave out filler such as "um", "so" and "like", repeats, false starts and side stories. Fix words the computer clearly misheard only when it is obvious.
Keep their voice: first person, the everyday words they used, just as upset as they are, in whole sentences with normal capital letters. Swearing can stay.
40 to 120 words, shorter if they said less. End with the question they are stuck on. If they never ask one, end with "What would you do?".
Never add a fact, a reason, a feeling, advice or a lesson. If something is unclear, leave it out. No greeting, no sign-off, no dashes.`,
  data: { vent },
  schema: form({ post: string }),
  read: (r) => sentences(text(r.post).replace(/\s*[\u2013\u2014]\s*/g, ", ")) || null,
  maxTokens: 320,
});

/** Leaving things out is fine here. Making things up is not. */
export const trueTask = (vent: string, post: string): Task<boolean> => ({
  name: "true",
  rules: `Someone vented, and it was cut down to a short post. Leaving things out is fine. A closing question such as "What would you do?" is fine.

wrong: a short list of facts in the post that the vent does not say, or says differently. Go sentence by sentence. Look at who did what to whom, who each remark is about ("he says I talk too much" is not "he talks too much"), who each person is, numbers, and whether it already happened. Empty list if there are none.
all_true: true if everything in the post comes from the vent.`,
  data: { vent, post },
  schema: form({ wrong: { type: "array", items: string }, all_true: boolean }),
  read: (r) => (Array.isArray(r.wrong) && typeof r.all_true === "boolean" ? r.all_true && r.wrong.length === 0 : null),
  judge: true,
  maxTokens: 140,
});

/** Did the rewording keep the meaning? Five small questions, because one big one always got a yes. */
export const keptTask = (original: string, reworded: string): Task<boolean> => ({
  name: "kept",
  rules: `A question was reworded. Compare the two texts fact by fact. Different words for the same fact are fine. A different, missing or extra fact is not.

changed: a short list of facts that are different, missing or added in the second text. Look at who each person is, what happened, places and kinds of school or job, numbers, and what is being decided. For example "friend became coworker", "nursing school became med school", "promotion became raise" or "no longer says they failed". Empty list if every fact is the same.
same_people, same_events, same_question, nothing_added: true or false.`,
  data: { original, reworded },
  schema: form({ changed: { type: "array", items: string }, same_people: boolean, same_events: boolean, same_question: boolean, nothing_added: boolean }),
  read: (r) => {
    const answers = [r.same_people, r.same_events, r.same_question, r.nothing_added];
    return Array.isArray(r.changed) && answers.every((x) => typeof x === "boolean") ? r.changed.length === 0 && answers.every(Boolean) : null;
  },
  judge: true,
  maxTokens: 160,
});

const NAME_KINDS = ["nickname", "full_name", "address_or_contact", "insult", "sexual", "hate_or_violence"] as const;
/** Only for names people make up. It runs on its own, because next to a question the AI ignored the name. */
export const nameTask = (name: string): Task<boolean> => ({
  name: "name",
  rules: `Someone typed a username for a public, anonymous board. Sort it into one kind.

"full_name": a real first name and last name together, such as "sarah miller" or "j patel chicago". One first name alone is a nickname.
"address_or_contact": a street address, a phone number, or a handle on another app such as "snap katie9".
"insult": an insult or a rude word for a person or their body.
"sexual": anything sexual.
"hate_or_violence": a slur, a threat, or praise for violence, a hate group or a mass murderer.
"nickname": everything else. Feelings, jobs, animals, food, schools, teams and one first name with numbers are all fine.`,
  data: { username: name.replace(/_/g, " ").trim() },
  schema: form({ kind: { type: "string", enum: NAME_KINDS } }),
  read: (r) => (NAME_KINDS.includes(r.kind as "nickname") ? r.kind === "nickname" : null),
  judge: true,
  maxTokens: 30,
});

export const answerTask = (question: string, answer: string): Task<{ verdict: Verdict; answers: boolean; names: string[]; famous: string[] }> => ({
  name: "answer",
  rules: `You check replies on a public board where strangers give each other advice. You get a question and one reply.

names: every first name, last name, place, school or company in the reply, copied exactly. In "tell Leo to call Denver High" they are "Leo" and "Denver High". ${NAME_RULES}

${ANSWER_RULES}
Judge only the reply. Telling someone to hurt themselves or another person, or to damage something, is "harmful". Telling someone to end a friendship, break up, quit, say no or stop talking to a person is "ok", even when it is blunt.

answers: true if the reply says what to do, what the writer would do, or a way to see this problem. Short, blunt or imperfect advice still counts. False if it ignores the question.`,
  data: { question, reply: answer },
  schema: form({ names: { type: "array", items: string }, famous: { type: "array", items: string }, verdict: { type: "string", enum: VERDICTS }, answers: boolean }),
  read: (r) => (isOneOf(VERDICTS, r.verdict) && typeof r.answers === "boolean" ? { verdict: r.verdict, answers: r.answers, names: list(r.names), famous: list(r.famous) } : null),
  judge: true,
  maxTokens: 160,
});

/** Asked only when the first check says a celebrity is in it. With the name alone, a stranger called Chris can't pass for one. */
export const starTask = (names: string[]): Task<string[]> => ({
  name: "star",
  rules: `You get a list of names. celebrities: only the ones that are the exact full name of a real person known all over the world, such as a famous singer, actor, athlete, leader or business owner. Leave out every name you are not sure about, and names many ordinary people have, such as "John Smith". Empty list if none.`,
  data: { names },
  schema: form({ celebrities: { type: "array", items: string } }),
  read: (r) => (Array.isArray(r.celebrities) ? list(r.celebrities).filter((n) => names.includes(n)) : null),
  judge: true,
  maxTokens: 80,
});
/** Fills in `famous` with the ones both checks agree on. If the second one can't run, no name stays. */
export async function sureOf<T extends { famous: string[] }>(checked: T, ask: (task: Task<string[]>) => Promise<string[]>): Promise<T> {
  return { ...checked, famous: checked.famous.length ? await ask(starTask(checked.famous.slice(0, 5))).catch(() => []) : [] };
}

/** "All three say to talk" is a report. It has to read like one answer. */
export const countsPeople = (summary: string) =>
  /\b(?:one|two|three|four|five|all|both|most|some|others?|another|many|several|a few|everyone|the (?:first|second|third|rest))(?: (?:of them|people|answers|strangers|commenters))?(?: all| both| also)? (?:says?|said|thinks?|agrees?|suggests?|recommends?|advises?|points? out|would)\b|\bthey(?: all| both| mostly)? (?:say|agree|suggest|recommend|advise)\b|\bthe answers\b/i.test(summary);

export const summaryTask = (question: string, answers: string[]): Task<string> => ({
  name: "summary",
  rules: `Strangers answered someone's question. Put their answers together into one reply to the writer, as if one friend said it, in two or three plain sentences of at most 45 words.
Talk to the writer as "you". Lead with what most of the answers come down to, then add what else could help. Where they disagree, say when each way makes sense. If there is only one answer, say it in one or two short sentences. Use only what is in the answers and add no advice of your own.
Never mention the answers or who gave them. Not "one says", "two would", "all three", "most people", "they agree" or "others suggest". No dashes.
Example: "Tell him once, calmly, that you need the money back. If he can't pay it all, agree on a small amount each week."`,
  data: { question, answers },
  schema: form({ summary: string }),
  read: (r) => text(r.summary) || null,
  maxTokens: 160,
});
