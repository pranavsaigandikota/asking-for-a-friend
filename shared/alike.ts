import type { Want } from "./kinds";
import { words } from "./words";

/**
 * Finds posts about the same thing without any AI. It's the backup for search by meaning, for when the AI is used up or
 * down. It scores each post by the words it shares, and "flatmate" counts as "roommate" here. Rare words count for more
 * than common ones, so "guarantor" says more than "friend". How well it does is in docs/results.md.
 */

/** Words that say nothing about a problem. */
const FILLER = new Set(
  "a an the and or but if so to of in on at for with from by as is am are was were be been being do does did have has had i me my mine we us our you your he him his she her they them their it its this that these those not no dont doesnt didnt cant wont isnt wasnt im ive id ill hes shes theyre were theyve how what when where who why which can could should would will just very really too also about because than then there here up out all any some more most every into over after before get got go going goes went say said thing things something anything everything one two lot much many even still now know think like want way make made keep still well only other same own been lately currently basically actually kind sort bit ask asks asked asking tell told telling need needs feel feels seem seems try tried trying start started people person time times day days week weeks month months year years thing really whether anyone everyone someone everybody somebody nobody getting done let lets sure may might never always else happen happened since around".split(" "),
);

/** Each line is one idea, said in different ways. Anything here matches anything else on its line. */
const SAME = `
roommate flatmate housemate dorm roomie
friend buddy pal mate bestie friendship
boss manager supervisor lead employer
coworker colleague teammate workmate co-worker
employee staff worker
job work career position employment
office workplace desk cubicle
raise salary pay wage underpaid income earn paycheck salaries
money cash dollar buck fund finance euro rupee
borrow lend loan debt owe owed lent iou repay
expensive afford pricey fancy costly cost price budget
guarantor cosign cosigner co-signer signer guarantee
rent lease landlord tenant
bill utility electricity electric wifi internet heating
light lamp power
mom mother mum mama mommy
dad father papa daddy
parent folk
brother sister sibling
son daughter kid child children toddler
baby infant newborn
husband wife spouse
partner boyfriend girlfriend gf bf date dating
fiance fiancee engaged engagement
wedding marry marriage bridal bride groom bridesmaid bridesmaids reception married
grandma grandmother grandpa grandfather grandparent grandchildren grandkid
relative family uncle aunt cousin nephew niece
neighbor neighbour neighbourhood neighborhood driveway
teacher professor lecturer instructor tutor
class lecture course lesson classroom
school college university campus
student classmate pupil
exam test quiz final midterm
grade mark gpa score
study studying homework assignment
thesis dissertation phd chapter
research proof paper
math calculus algebra maths
cheat cheating cheater copied copying plagiarize
lie lied lying dishonest liar
truth honest honestly honesty admit confess
secret hide hiding hidden
blame fault scapegoat
credit steal stole stolen thief theft
lazy slack slacker minimum
tired exhausted exhaustion burnout burn burnt burned overworked overtime drained
weekend saturday sunday
stress anxiety anxious nervous worried panic worry
sad depressed upset unhappy cry crying cried
angry mad furious yell yelled shout scream temper
annoy annoying bother irritate irritating pester nag nagging
hurt offend offended insult insulted insulting mean rude sensitive
joke teasing tease kidding fun mock
apology apologize sorry
guilt guilty ashamed shame
awkward weird shy quiet introvert social
scared afraid fear terrified
fail failed failing failure flop flopped
mistake error wrong mess screwed bug
break pause
stuck progress behind
procrastinate procrastination postpone delay putting
focus concentrate concentration distracted attention
habit addicted addiction compulsive impulse
buy shop purchase spend shopping spending bought spent
restaurant dinner eat lunch meal eating
food cook cooking cooked dish recipe
cake bake baking cookie dessert
drink water coffee tea soda beverage bottle
gift present birthday
party gathering celebration event
invite invited invitation uninvited
host guest hosting visitor visiting visit stay staying
trip vacation holiday travel travelling traveling tourist
drive car driving gas fuel petrol park parking parked vehicle
flight plane airplane seat airline
house home apartment flat place
room bed bedroom
sofa couch furniture chair
clean cleaning chore chores dishes laundry messy
shoe shoes sneaker sneakers boot boots
noise noisy loud
sleep asleep nap awake insomnia
netflix streaming subscription account password hulu spotify
game gaming videogame xbox playstation play player
phone text message texting call texted messaging
meme memes chat
computer laptop tech printer software technical
music instrument guitar piano violin
clothes clothing outfit dress shirt wear wearing appearance
advice solution fix solve
listen hear listening
argue argument debate disagree disagrees opposite fight contradict arguing
decide choose choice pick decision
refuse decline reject refusal
alone space solo myself single
bully bullied bullying bullies
reunion classmates
quit resign quitting resignation leaving
interview interviewing recruiter hiring hunting applying
hug clingy cling attached
overcharge overcharged fair unfair
cute flirt crush
help favor favour
task tasks workload
meeting presentation
strict controlling control overprotective treat
adult grown twenties
approve approval disapprove
question questions
knock knocking unannounced
assistant secretary
ignore ignoring reply respond
crazy sick
`.trim().split("\n");

/** A few words together that mean something else than each word alone. "Broke" is about money here and "break" isn't. */
const PHRASES: [RegExp, string][] = [
  [/\b(im|i am|always|so|totally|completely|were|we are|flat) broke\b/g, " afford money "],
  [/\b(wont|never|doesnt|not) leaves? me alone\b|\bfollows? me\b/g, " clingy "],
  [/\bunder the bus\b/g, " blame "],
  [/\b(turn|turned|turning) (him|her|them|it|this|that)? ?down\b|\b(say|saying|said) no\b|\bno for an answer\b/g, " refuse "],
  [/\bpa(y|ys|id|ying) (me|us|him|her|them|it) back\b|\bpa(y|id|ying) back\b/g, " repay "],
  [/\bjob (hunt|hunting|search|searching)\b/g, " interview job "],
  [/\bfall(s|ing)? apart\b|\bworn out\b/g, " exhausted "],
  [/\b(leave|leaves|leaving|left) (my|the|this|his|her) (job|company|position)\b/g, " quit job "],
  [/\b(earns?|makes?|making|earning) (more|less|way more|a lot more|\w+ times)\b/g, " salary "],
  [/\bchips? in\b/g, " split "],
];

const IRREGULAR: Record<string, string> = Object.fromEntries("paid:pay lent:lend bought:buy gave:give given:give told:tell left:leave kept:keep took:take taken:take spent:spend made:make came:come ate:eat eaten:eat slept:sleep drove:drive wrote:write written:write thought:think felt:feel found:find lost:lose broken:break bugging:annoy stole:steal stolen:steal knew:know spoke:speak children:child wives:wife fought:fight taught:teach wore:wear chose:choose chosen:choose quitting:quit cried:cry cries:cry".split(" ").map((x) => x.split(":") as [string, string]));

/** The word without its ending, so "borrowing" and "borrowed" are both "borrow". */
export function stem(word: string): string {
  const known = IRREGULAR[word];
  if (known) return known;
  let w = word;
  if (w.length > 4 && w.endsWith("ies")) w = `${w.slice(0, -3)}y`;
  else if (w.length > 3 && w.endsWith("s") && !/(ss|us|is)$/.test(w)) w = w.slice(0, -1);
  const cut = w.length > 5 && w.endsWith("ing") ? w.slice(0, -3) : w.length > 4 && w.endsWith("ied") ? `${w.slice(0, -3)}y` : w.length > 4 && w.endsWith("ed") ? w.slice(0, -2) : w;
  // "Stopping" is "stop", not "stopp", and "arguing" is "argu" like "argue".
  if (cut !== w) w = /([bdgmnprt])\1$/.test(cut) ? cut.slice(0, -1) : cut;
  return w.length > 4 && w.endsWith("e") ? w.slice(0, -1) : w;
}

const IDEAS = new Map<string, number[]>();
SAME.forEach((line, i) => {
  for (const word of new Set(words(line.replace(/-/g, "")).map(stem))) IDEAS.set(word, [...(IDEAS.get(word) ?? []), i]);
});

type Bag = Map<string, number>;
const said = (text: string) => {
  let flat = words(text.replace(/\bco-/gi, "co")).join(" ");
  for (const [phrase, meant] of PHRASES) flat = flat.replace(phrase, meant);
  return flat.split(" ").filter((w) => w && !FILLER.has(w)).map(stem);
};
/** The words that say the most, for Convex's word search, which only looks at the first 16. */
export const tellingWords = (text: string) => [...new Set(words(text).filter((w) => !FILLER.has(w)))].slice(0, 16).join(" ");
/** Every word, and every idea it stands for. */
function bagOf(text: string, times = 1, into: Bag = new Map()): Bag {
  for (const word of said(text)) for (const key of [word, ...(IDEAS.get(word) ?? []).map((i) => `#${i}`)]) into.set(key, (into.get(key) ?? 0) + times);
  return into;
}

/**
 * What gives away the kind of problem, whatever it's about. Someone who can't get their charger back and someone who can't
 * get their money back need the same advice. Checked against our own labels on the starters.
 */
const CLUES: [Want, RegExp][] = [
  ["get_back", /\b(pa(y|id|ying) (me|us|it|her|him|them) back|pay back|paid back|owes? (me|us|him|her)|owed? (me|us)|(give|gave|given|get|getting) (it|them|my \w+|the money|our money) back|(borrowed|lent|loaned)\b)/g],
  ["pay_less", /\b(cant (really |even )?afford|afford|(too|so|very|really|more) expensive|expensive|overcharg\w+|(pay|paying|paid) (for|more|most|almost|half|extra|rent|him|her|them)|(want|wants|wanted|asks?|asked|asking) (me )?(for|to pay)? ?(money|rent|cash)|costs?)\b/g],
  ["stop", /\b(keeps?|kept|constantly|always|every (single )?(time|day|morning|night|week|weekend)|all the time|(wont|doesnt|didnt|never) (stop|listen|care)|make (him|her|them|it) stop|get (him|her|them) to stop|(times|days) a week|over and over|without asking|annoy\w*|drives? me)\b/g],
  ["share", /\b(never (helps?|pays?|picks?|does|offers?|chips?)|(does|do|doing) (nothing|the minimum|all the|most of)|pull(ing)? (his|her|their) weight|chips? in|by myself|split(ting)?|fair share|share of|(left|leaves|leaving) (me|it all|everything) (to|with)|lazy|slack\w*)\b/g],
  ["safe", /\b(dangerous|unsafe|(get|getting|gets|be) hurt|hurt (himself|herself|themselves)|get fired|(shouldnt|should not) (be )?driv\w+|warn)\b/g],
  ["out", /\b((say|saying|said) no|turn(ed|ing)? (him|her|them|it) down|(already )?said yes|(i )?(agreed|promised|signed up)|get out of|back(ed|ing)? out|(dont|do not|didnt) (really )?want (to (go|do|be|come|host|stay)|one|it)|(wants?|expects?|expected|asked|asks) (me|us) to|co ?sign\w*)\b/g],
  ["better", /\b(better (job|offer|program|school|place|one|deal|pay)|(got|have|had) (an|another|a new) offer|raise|underpaid|more money|dream (job|school)|other offer|new job)\b/g],
  ["quit", /\b((wants?|trying) to quit|give up|giving up|keep going|let (her|him|them) (study|quit|continue|drop))\b/g],
  ["own_up", /\b(i (accidentally )?(broke|dropped|lied|cheated|forgot|lost|copied|crashed|ruined|damaged|messed up|failed|hid|spilled|missed)|(nobody|no one|she doesnt|he doesnt|they dont) knows?|got caught|own up|come clean|admit|confess|it was me|my fault|havent told|im (failing|lost))\b/g],
  ["honest", /\b((tell|telling|told) (her|him|them|my \w+|the truth)|(be|being) honest|honest\w*|truth|(hurt|hurting) (her|his|their|my \w+s?) feelings|without hurting|should i (say|tell|mention)|how (do|should|can) i (tell|say)|lie|lying)\b/g],
  ["fair", /\b(blam\w+|unfair|not fair|(his|her|their) (fault|mistake)|(took|take|takes|taking|get|gets) (the |all the )?credit|favou?rit\w*|threw me under)\b/g],
  ["mend", /\b(im sorry|sorry|apologi\w+|make (it|things) (up|right)|(hasnt|havent|not) (texted|talked|spoken|called|spoke)|stopped (talking|texting)|fix (things|it|our)|(i )?(hurt|upset) (her|him|them|my))\b/g],
  ["feel", /\b(i (feel|felt|keep|cant (focus|stop|sleep|concentrate|relax|make myself|get myself|bring myself))|makes? me (feel|sick|sad|anxious|angry)|anxi\w+|stress\w*|guilty|burn(ed|t)? ?out|motivat\w+|procrastinat\w+|habit|overthink\w*|exhaust\w+|stuck|my (mood|focus|confidence))\b/g],
];
/** What would fix it for the writer, as far as the words show. The likeliest first, and nothing when there's no clue. */
export function wantsOf(text: string): Want[] {
  const flat = words(text).join(" ");
  return CLUES.map(([want, clue]) => ({ want, times: new Set([...flat.matchAll(clue)].map((m) => m[0])).size }))
    .filter((c) => c.times)
    .sort((a, b) => b.times - a.times)
    .map((c) => c.want);
}

export type Post = { title: string; text: string; want?: string | undefined };
export const OPTIONS = { title: 2, idea: 1, word: 0.4, k: 1.2, b: 0.4, want: 0.05 };

/** How close each post is to what was asked, from 0 to 1. The same order as the posts. */
export function alikeness(asked: string, posts: readonly Post[], o = OPTIONS): number[] {
  const bags = posts.map((p) => bagOf(p.text, 1, bagOf(p.title, o.title)));
  const sizes = bags.map((b) => [...b].reduce((n, [key, times]) => n + (key[0] === "#" ? 0 : times), 0));
  const usual = sizes.reduce((a, b) => a + b, 0) / Math.max(1, sizes.length);
  const query = bagOf(asked);
  const weight = (key: string) => {
    const having = bags.filter((b) => b.has(key)).length;
    return Math.log(1 + (posts.length - having + 0.5) / (having + 0.5)) * (key[0] === "#" ? o.idea : o.word);
  };
  const weights = [...query.keys()].map((key) => [key, weight(key)] as const);
  const most = weights.reduce((n, [, w]) => n + w * (o.k + 1), 0);
  const wants = wantsOf(asked).slice(0, 3);
  return bags.map((bag, i) => {
    let score = 0;
    for (const [key, w] of weights) {
      const times = bag.get(key) ?? 0;
      if (times) score += (w * times * (o.k + 1)) / (times + o.k * (1 - o.b + (o.b * sizes[i]!) / usual));
    }
    const at = wants.indexOf(posts[i]!.want as Want);
    return (most ? score / most : 0) + (at < 0 ? 0 : o.want / (at + 1));
  });
}
