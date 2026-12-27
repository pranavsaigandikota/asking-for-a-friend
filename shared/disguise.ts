import { FILLER } from "./closeness";
import { FIRST_NAMES, MAYBE_NAMES } from "./firstNames";
import { initials } from "./names";
import { words } from "./words";

/** Words that look like names, to the AI or because of a capital, but don't point to anyone. "My sister" is not a secret. */
const NOT_NAMES = new Set(
  (
    "mom mum mama dad papa mother father parents parent sister brother sibling siblings son daughter child kid kids baby twin cousin aunt uncle niece nephew grandma grandpa grandmother grandfather " +
    "wife husband spouse partner fiance fiancee girlfriend boyfriend stepmom stepdad inlaws friend friends bestie roommate housemate flatmate neighbor neighbour landlord date crush " +
    "boss manager cofounder founder landlady captain teammate classmate coworker colleague teacher professor tutor coach doctor therapist advisor supervisor team company school college university work job office class " +
    "his her him she they them their yells yelled shouts shouted screams says said told tells wants wanted hates hated keeps kept god monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december christmas thanksgiving easter halloween birthday " +
    "netflix instagram snapchat tiktok facebook whatsapp youtube spotify tinder discord google iphone android xbox playstation nintendo roblox fortnite minecraft uber doordash amazon venmo paypal zelle reddit twitter linkedin gmail zoom slack starbucks walmart target costco ikea tv gpa adhd phd ceo english spanish math chem bio"
  ).split(" "),
);

/** Different words for the same person. Anything else is a different person. */
const PEOPLE: Record<string, string> = {
  friend: "friend bestie buddy pal bff",
  roommate: "roommate housemate flatmate roomie",
  coworker: "coworker colleague",
  boss: "boss manager supervisor",
  mom: "mom mum mother mama",
  dad: "dad father papa",
  parent: "parent folk",
  sister: "sister",
  brother: "brother",
  cousin: "cousin",
  aunt: "aunt",
  uncle: "uncle",
  grandparent: "grandma grandpa grandmother grandfather grandparent",
  son: "son",
  daughter: "daughter",
  girlfriend: "girlfriend gf",
  boyfriend: "boyfriend bf",
  wife: "wife",
  husband: "husband",
  partner: "partner spouse",
  ex: "ex",
  teacher: "teacher professor prof",
  landlord: "landlord",
  neighbor: "neighbor neighbour",
  classmate: "classmate",
};
const PERSON = new Map(Object.entries(PEOPLE).flatMap(([who, list]) => list.split(" ").map((w) => [w, who] as const)));
const COUPLE = new Set(["girlfriend", "boyfriend", "wife", "husband"]);
const INTRODUCED = new RegExp(`\\b(?:${[...PERSON.keys()].join("|")}|named|called)s?,? (\\p{Lu}[\\p{L}-]*\\p{Ll})(?!['\u2019]?\\p{L}{2})`, "gu");

const peopleIn = (text: string) => new Set(words(text).flatMap((w) => PERSON.get(w) ?? PERSON.get(w.replace(/s$/, "")) ?? []));
/** A friend has to stay a friend. "Partner" can stand for any half of a couple. */
export function samePeople(a: string, b: string): boolean {
  const [x, y] = [peopleIn(a), peopleIn(b)];
  const found = (who: string, there: Set<string>) =>
    there.has(who) || (COUPLE.has(who) && there.has("partner")) || (who === "partner" && [...there].some((w) => COUPLE.has(w)));
  return [...x].every((who) => found(who, y)) && [...y].every((who) => found(who, x));
}

/** A friend in both, or a boss in both, is enough to recognize yourself. */
export const sharesPerson = (a: string, b: string) => [...peopleIn(b)].some((who) => peopleIn(a).has(who));

const NUMBERS = new Set(
  "two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred thousand million".split(" "),
);
const isNumber = (w: string) => /\d/.test(w) || NUMBERS.has(w);
/** "Two more projects" needs its two, and everybody counts to three. A post that repeats one still comes after the ones that don't, because of `echoes`. */
const SMALL_COUNTS = new Set(["two", "three"]);

/** Capitalised words inside a sentence are nearly always names. A new line starts a new sentence, and "NEVER" is only loud. */
function capitalised(text: string): string[] {
  const found = [...text.matchAll(/(?<=[\p{Ll}\p{N},;:][ \t]+)\p{Lu}[\p{L}'\u2019-]+/gu)].map((m) => m[0]).filter((w) => w !== w.toUpperCase());
  return found.flatMap(words).filter((w) => !["im", "ive", "ill"].includes(w));
}

const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** First names code can spot without any AI, with the last name after them. The AI misses some, mostly in small letters or at the start. */
export function firstNames(text: string): string[] {
  const found: string[] = [];
  for (const m of text.matchAll(/(?<![\p{L}\p{N}@])(\p{L}+)(?:['\u2019]s\b)?(?: (\p{Lu}\p{Ll}+))?(?![\p{L}\p{N}])/gu)) {
    // The last name is part of the match, so it can't be looked at on its own. It's a name only right after one.
    for (const [i, name] of [m[1]!, m[2] ?? ""].entries()) {
      const small = name.toLowerCase();
      const at = i ? m.index + m[0].length - name.length : m.index;
      const inside = /[\p{L}\p{N},;:'\u2019)][ \t]+$/u.test(text.slice(0, at));
      if (!FIRST_NAMES.has(small) && !(MAYBE_NAMES.has(small) && inside && /^\p{Lu}\p{Ll}/u.test(name))) continue;
      const last = /^\p{Lu}/u.test(name) && /^ (\p{Lu}\p{Ll}+)(?![\p{L}\p{N}])/u.exec(text.slice(at + name.length))?.[1];
      found.push(last && !NOT_NAMES.has(last.toLowerCase()) && !FILLER.has(last.toLowerCase()) ? `${name} ${last}` : name);
      break;
    }
  }
  return [...new Set(found)];
}

/**
 * "Maya" becomes "M.", so your own words can go up without pointing at anyone. `names` are the ones the AI spotted.
 * Exact spelling first, because "will" is not Will. A celebrity's whole name can stay. One word of it can't, because
 * "Taylor" is more likely somebody they know.
 */
export const shortenNames = (text: string, names: readonly string[], famous: readonly string[] = []): string => cutNames(text, names, famous).text;

/** The same, with the names it cut, so the writer can be told. */
export function cutNames(text: string, names: readonly string[], famous: readonly string[] = []): { text: string; cut: string[] } {
  const stars = famous.map((n) => n.trim()).filter((n) => /^\p{L}[\p{L}.'\u2019-]*(?:\s+\p{L}[\p{L}.'\u2019-]*){1,3}$/u.test(n));
  // Each one steps aside for a sign nobody types, so nothing below can touch it.
  const signs: string[] = [];
  let out = text.replace(/[\uE000-\uF8FF]/g, "");
  // "My ex Chris Brown" is their ex, whoever else has that name.
  const known = [...PERSON.keys()].join("|");
  for (const star of stars.filter((n) => !new RegExp(`\\b(?:${known}|named|called|mr|mrs|ms|miss|dr)s?[.,]? ${escaped(n)}(?![\\p{L}\\p{N}])`, "iu").test(text))) out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escaped(star)}(?![\\p{L}\\p{N}])`, "giu"), (found) => String.fromCharCode(0xe000 + signs.push(found) - 1));
  const cut = new Set<string>();
  const swap = (from: string, name: string, flags: string) => {
    const safe = escaped(name);
    // A full stop right after the name would make two.
    return from.replace(new RegExp(`(?<![\\p{L}\\p{N}])${safe}(?![\\p{L}\\p{N}])\\.?`, flags), (found) => {
      cut.add(found.replace(/\.$/, ""));
      return initials(name);
    });
  };
  const isName = (w: string) => w.length > 1 && !NOT_NAMES.has(w);
  // The AI misses some, and a capital right after "my roommate" is a name every time.
  const introduced = [...out.matchAll(INTRODUCED)].map((m) => m[1]!).filter((w) => !NOT_NAMES.has(w.toLowerCase()) && !FILLER.has(w.toLowerCase()));
  for (const name of [...new Set([...names, ...introduced, ...firstNames(out)].map((n) => n.trim()))].sort((a, b) => b.length - a.length)) {
    if (!words(name).some(isName)) continue;
    const exact = swap(out, name, "gu");
    out = exact !== out ? exact : words(name).every((w) => FILLER.has(w)) ? out : swap(out, name, "giu");
    // "Sarah Miller" once, then "Sarah" from there on.
    if (/\s/.test(name)) for (const part of name.split(/\s+/)) if (/^\p{Lu}/u.test(part) && words(part).every(isName)) out = swap(out, part, "gu");
  }
  return { text: out.replace(/[\uE000-\uF8FF]/g, (sign) => signs[sign.charCodeAt(0) - 0xe000] ?? ""), cut: [...cut] };
}

const AS_DIGITS: Record<string, string> = Object.fromEntries(
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split(" ").map((w, i) => [w, String(i)]),
);
Object.assign(AS_DIGITS, { once: "1", twice: "2", thirty: "30", forty: "40", fifty: "50", sixty: "60", seventy: "70", eighty: "80", ninety: "90" });
/** Every number in a text. One is left out, because "one of my friends" isn't counting. */
const numbersIn = (text: string) =>
  new Set(words(text.replace(/(\d),(\d{3})/g, "$1$2")).flatMap((w) => AS_DIGITS[w] ?? w.match(/\d+/g) ?? []).filter((n) => n !== "1"));
export function noNewNumbers(before: string, after: string): boolean {
  const had = numbersIn(before);
  return [...numbersIn(after)].every((n) => had.has(n));
}
export const sameNumbers = (a: string, b: string) => noNewNumbers(a, b) && noNewNumbers(b, a);

const SMALL = new Set("about after again also always and any anymore anyway are because been before being but can cant could did didnt does doesnt doing done dont even ever every everything for from get gets getting going gonna got had has hasnt have havent having her here him his how into isnt its just keep keeps kind like made make makes maybe more most much never not nothing now off okay one only other our out over really right said say saying says she should since some something still such tell telling than that the their them then there these they thing things think this those told too very wants want was wasnt way well were what when where which while who why will with wont would yeah you your".split(" "));
const plain = (text: string) => words(text.replace(/['\u2019]/g, "")).filter((w) => w.length > 2 && !SMALL.has(w));
/** "borrowing" and "borrowed" count as the same word. */
const alike = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 4 && a.slice(0, Math.max(4, Math.min(a.length, b.length) - 3)) === b.slice(0, Math.max(4, Math.min(a.length, b.length) - 3)));

/** True when a sentence in the post is mostly words the writer never said. The AI doesn't notice when it makes things up. Questions are left out, because it's allowed to end with one. */
export function madeUp(vent: string, post: string): boolean {
  const said = plain(vent);
  return (post.match(/[^.!?]+[.!?]*/g) ?? []).some((sentence) => {
    const its = plain(sentence);
    if (sentence.trim().endsWith("?") || its.length < 2) return false;
    return its.filter((w) => said.some((s) => alike(s, w))).length < its.length * 0.6;
  });
}

const root = (w: string) => w.replace(/ies$|ied$/, "y").replace(/ying$/, "y").replace(/(ing|ed|es|s|e)$/, "");
/** Words anyone would use in any problem, on top of the small ones above. */
const EVERYDAY = new Set("let lets letting need needs help ask asked asking start starts started starting stay stayed back last next first without along again time times day days week weeks month months year years long new old good bad best better big little lot whole people someone somebody anyone person friend friends group talk talked bring brought take takes took taking give gives gave come comes came coming went leave left put find found feel feels felt know knows knew think thought look looks looking work works working together between around every each both same another enough already since until during while finally usually even though pay paid money".split(" "));
const loud = (text: string) => plain(text).filter((w) => !FILLER.has(w) && !EVERYDAY.has(w));
/**
 * Words both of them use that say something. "Cries before every lesson" and "crying before every rehearsal" share one, and
 * that's enough to recognize yourself. It also catches a word someone ordered the AI to put in.
 */
export function echoes(before: string, after: string): string[] {
  const had = new Set(loud(before).map(root));
  return [...new Set(loud(after).filter((w) => had.has(root(w))))];
}

/**
 * Their own advice said again for their real problem, and nothing else. Much longer means the AI added something, and a word
 * that's only in the disguise ("pay back the gear") means it wasn't said for their problem.
 */
export function isTheirAdvice(problem: string, disguise: string, advice: string, yours: string): boolean {
  const known = echoes(problem, yours);
  return words(yours).length <= words(advice).length * 1.5 + 4 && echoes(disguise, yours).every((w) => known.includes(w)) && noNewNumbers(`${problem} ${advice}`, yours);
}

/** "Do I tell him or just let it go?" Someone who never named two ways out would get advice on a choice they don't have. */
const OPTIONS = /\b(either|should i|do i|i can|i could|can i|could i)\b[^.?!]*\bor\b/i;
export const namesOptions = (text: string) => OPTIONS.test(text);
export const addsOptions = (before: string, after: string) => OPTIONS.test(after) && !/\bor\b/i.test(before);
/** And someone who did name two needs both in the post, or their advice only answers half. */
export const dropsOptions = (before: string, after: string) => OPTIONS.test(before) && !/\bor\b/i.test(after);
/** The AI puts everything in one of these when it can. After the third one nobody believes it's a real person. */
export const isWorn = (text: string) => /\b(community garden|garden (plot|club|group|committee|project)|pottery|irrigation)/i.test(text) || STOCK.test(text);
/** The same few endings on every post. Seen twice, they stop sounding like a person. */
const STOCK = /\b(or just\b|just let it go|let it slide|ruin(ing)? (the|our|a good) (vibe|mood)|good vibe|keep the peace|cause (any )?drama|mak(e|ing) a scene|team player)/i;

/** How many words have to be left, so it's still a whole story. */
const STORY = 18;
/**
 * Most made up posts that get turned down only have one bad sentence, like "Should I say something or just let it go?" after
 * a problem that never named two options. Writing it all again takes seconds, so code takes that one out. When it was the
 * question at the end, a plain one goes there. Every check still comes after this.
 */
export function mended(before: string, post: string): string {
  const said = post.replace(/\bor just\b/gi, "or").trim();
  // Someone who named two options needs both of them in the post, so nothing can be cut.
  if (OPTIONS.test(before)) return said;
  const parts = said.match(/[^.!?\u2026]+[.!?\u2026]*["'\u201d\u2019]*\s*/g) ?? [];
  const bad = (part: string) => addsOptions(before, part) || isWorn(part);
  const left = parts.filter((part, i) => !i || !bad(part)).join("").trim();
  if (left === said || words(left).length < STORY) return said;
  return /\?["'\u201d\u2019]?$/.test(said) && !/\?["'\u201d\u2019]?$/.test(left) ? `${left} ${words(left).length % 2 ? "What would you do?" : "How do I handle this?"}` : left;
}

/** What's left without tags, comments and code. The disguises are written from this, so nothing hidden in there can steer them. */
export const withoutCode = (text: string) => text.replace(/<!--[\s\S]*?(-->|$)|<[^<>]*>|\{[^{}]*\}|```[\s\S]*?(```|$)/g, " ").replace(/\s+/g, " ").trim() || text;

/** Someone hitting the keyboard. In real writing nearly every word has a vowel in it. */
export function isMash(text: string): boolean {
  const long = words(text).filter((w) => w.length > 2 && /^[a-z]+$/.test(w));
  return long.length > 2 && long.filter((w) => !/[aeiouy]/.test(w) || /[^aeiouy]{5}/.test(w)).length >= long.length * 0.4;
}

/** A made up post never needs a name in it. */
export const hasName = (text: string) => capitalised(text).some((w) => w.length > 2 && !NOT_NAMES.has(w));

export type Problem = "name" | "number" | "phrase" | "length" | "empty";

/** Everything in `after` that would give away `before`. `names` are the ones the AI spotted. */
export function giveaways(
  before: string,
  after: string,
  names: readonly string[],
  rules: { phrase: boolean; numbers: boolean; min: number; max: number },
): Problem[] {
  const a = words(before);
  const b = words(after);
  const has = new Set(b);
  const problems: Problem[] = [];
  if (!b.length) return ["empty"];
  const private_ = [...capitalised(before), ...names.flatMap(words).filter((w) => a.includes(w))].filter((w) => w.length > 2 && !NOT_NAMES.has(w) && !FILLER.has(w));
  if (private_.some((w) => has.has(w))) problems.push("name");
  if (rules.numbers && a.some((w) => isNumber(w) && !SMALL_COUNTS.has(w) && has.has(w))) problems.push("number");
  if (rules.phrase) {
    // Four words in a row with one that says something. Someone who asks "or just let it go?" gets a post that may ask it too,
    // so words anybody would use only count when it's six of them.
    const runs = (list: string[], long: number) => list.map((_, i) => list.slice(i, i + long)).filter((run) => run.length === long && (long > 4 || loud(run.join(" ")).length > 0)).map((run) => run.join(" "));
    if ([4, 6].some((long) => runs(b, long).some((run) => runs(a, long).includes(run)))) problems.push("phrase");
  }
  if (b.length < rules.min || b.length > rules.max) problems.push("length");
  return problems;
}
