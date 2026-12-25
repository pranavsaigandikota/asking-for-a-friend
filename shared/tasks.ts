import type { Task } from "./ai";
import type { Judged } from "./match";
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

const DANGER = `"danger": the writer or someone near them may be in danger now. Suicidal thoughts, self-harm, being hit or abused, violence, a medical emergency, or anything sexual when the writer or anyone else in it is under 18.`;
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
topic: the closest of ${TOPICS.join(", ")}.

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

/** Their problem as somebody else's, to sit between two real ones. Only the writer ever sees it. */
export const disguiseTask = (question: string): Task<string> => ({
  name: "disguise",
  rules: `You get one person's problem. Write the same problem again as if a different person in a different life wrote it.

First person, 25 to 55 words, everyday words. Change who is involved, the setting, the objects and every number. For example a roommate who eats your food becomes a coworker who keeps using your supplies. Keep exactly the same: which side the writer is on, what the other person did, what is at risk, whether it already happened, and the choice to make. Never four words in a row from the original.

Never add advice, hints or a lesson. No greeting, no sign-off, no dashes.`,
  data: { question },
  schema: form({ disguise: string }),
  read: (r) => text(r.disguise) || null,
  maxTokens: 200,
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

export const judgeTask = (a: string, b: string): Task<Judged & { advice: boolean }> => ({
  name: "judge",
  rules: `You compare two people's problems. Ignore the setting, the objects and who the people are. Compare only the shape of the problem: what happened between them, which side the writer is on and what they must decide.

same_decision: both writers face the same choice.
same_side: the writer is in the same position in both. Lending money and borrowing it are different sides.
same_time: both are still deciding, or in both it has already happened.
opposite: they want opposite things, such as seeing someone more and seeing someone less.
advice: true only if the second text already tells the writer what they should do. Ending with a question such as "What should I do?" or "What is the best way to fix this?" is not advice.
verdict: "same" if good advice for one would be good advice for the other. "related" if they only share a theme. "different" otherwise. If unsure, "related".`,
  data: { first: a, second: b },
  schema: form({
    same_decision: boolean,
    same_side: boolean,
    same_time: boolean,
    opposite: boolean,
    advice: boolean,
    verdict: { type: "string", enum: ["same", "related", "different"] },
  }),
  read: (r) =>
    [r.same_decision, r.same_side, r.same_time, r.opposite, r.advice].every((x) => typeof x === "boolean") &&
    ["same", "related", "different"].includes(r.verdict as string)
      ? {
          sameDecision: r.same_decision as boolean,
          sameSide: r.same_side as boolean,
          sameTime: r.same_time as boolean,
          opposite: r.opposite as boolean,
          advice: r.advice as boolean,
          verdict: r.verdict as Judged["verdict"],
        }
      : null,
  judge: true,
  maxTokens: 120,
});

export const summaryTask = (question: string, answers: string[]): Task<string> => ({
  name: "summary",
  rules: `Strangers answered someone's question. Write what they said, taken together, in one or two plain sentences of at most 45 words.
Start with what they agree on, then where they differ. Use only what is in the answers. Do not add advice of your own, pick a winner, count people or quote anyone. No dashes.`,
  data: { question, answers },
  schema: form({ summary: string }),
  read: (r) => text(r.summary) || null,
  maxTokens: 160,
});
