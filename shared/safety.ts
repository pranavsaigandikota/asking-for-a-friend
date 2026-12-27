/**
 * The first safety check. It runs in code before any AI, so it works even when the AI is down.
 * It only knows clear phrases. The AI check after it looks for everything else.
 */
export type Danger = "self_harm" | "abuse" | "medical" | "minor";

const OF_US = "(me|us|my (kids?|son|daughter|children|family|mom|mum|sister|brother))\\b";
const THEY = "(he|hes|hell|hed|she|shes|shell|shed|they|theyre|theyll|theyd)";
const WILL = "(is |are |was |were )?(going to |gonna |will |would |might )?";
const phrase = (...parts: string[]) => new RegExp("\\b" + parts.join(""));

const PHRASES: Record<Exclude<Danger, "minor">, RegExp[]> = {
  self_harm: [
    /\b(kill|hurt|harm|cut|hang|shoot|starve)(ing)? (myself|my self)\b/,
    /\bcutting myself\b/,
    /\b(end|ending|take|taking) my (own )?life\b/,
    /\bend(ing)? it all\b/,
    /\bsuicid(e|al)\b/,
    /\b(want|wanna|wanted|going|gonna|ready|wish i could) (to )?(just )?die\b/,
    /\bwish i (was|were) (dead|never born)\b/,
    /\bbetter off (dead|without me)\b/,
    /\b(dont|do not|didnt) want to (be alive|live|wake up|be here)( anymore| any more)?\b/,
    /\bno (reason|point) (to|in) liv(e|ing)\b/,
    /\bself harm(ing|ed)?\b/,
    /\bkms\b/,
    /\bunaliv(e|ing) (myself|me)\b/,
    /\boverdos(e|ing) on\b/,
  ],
  abuse: [
    /\b(he|she|they|dad|mom|mum|father|mother|boyfriend|girlfriend|husband|wife|partner|ex|uncle|stepdad|stepmom|boss|teacher|coach) (just |always |sometimes |often |still )?(hits|beats|hit|beat|chokes|choked|punches|punched|slaps|slapped|kicks|kicked|raped|rapes|molested|molests) (me(?! up\b)|us(?! up\b)|my (kids?|son|daughter|children|sister|brother|mom|mum))\b/,
    /\b(raped|molested|sexually assaulted|sexually abused) me\b/,
    /\bi (was|got|have been|am being|am getting) (raped|molested|beaten|choked|trafficked|sexually (assaulted|abused))\b/,
    /\b(touches|touched) me (inappropriately|where i|down there)\b/,
    // "My mom is going to kill me when she sees this" is only a saying, so killing needs something more next to it. The AI reads the rest.
    phrase("(threatened|threatens|threatening|tried|wants) to (kill|shoot|stab|strangle) ", OF_US),
    phrase("(going to|gonna|will) (shoot|stab) ", OF_US),
    phrase(THEY, " (is |are |was |keeps )?trying to kill ", OF_US),
    phrase("(said|says|saying|swore|swears|told me|tells me|telling me) (that )?", THEY, " ", WILL, "kill ", OF_US),
    phrase("kill ", OF_US, " if i (ever )?(leave|left|tell any|tell some|tell the (police|cops)|go to the (police|cops)|call the (police|cops)|break up|divorce|report)"),
    phrase("(pulled|pulls|pointed|points) (a|his|her|their) (gun|knife) (on|at) ", OF_US),
    /\b(came|comes) at (me|us) with (a|his|her|their) (gun|knife)\b/,
    /\b(wont|not|never) (let|lets|letting) me leave the (house|apartment|room)\b/,
    phrase("(afraid|scared|terrified) (that )?", THEY, " ", WILL, "(hurt|kill) ", OF_US),
    phrase("(afraid|scared|terrified) (that )?my \\w+ (is going to|is gonna|will|might) hurt ", OF_US),
  ],
  medical: [
    /\b(took|taken|swallowed) (too many|a (whole )?bottle of|all (of )?my) (pills|meds|medication|tablets)\b/,
    /\bcan(t|not) breathe\b.*\b(right now|help)\b/,
    /\b(having|think im having) a (heart attack|stroke|seizure)\b/,
    /\b(chest pain)\b.*\b(right now|arm|cant breathe)\b/,
    /\b(is|hes|shes|theyre) (unconscious|not breathing|unresponsive)\b/,
    /\bbleeding (wont|doesnt|isnt) stop(ping)?\b/,
  ],
};

const flatten = (text: string) =>
  text
    .toLowerCase()
    .replace(/['\u2018\u2019\u02BC]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ");

const SEX =
  /\b(?<!(same|opposite) )sex(ual|ually|ting|ted|y time)?\b|\b(nudes?|naked|virgin(ity)?|porn\w*|condoms?|blow ?jobs?|oral|orgasms?|masturbat\w+|horny|threesomes?|one night stand|only ?fans|strip clubs?|strippers?|fetish|kink\w*|hook(ed|ing|s)? up|(slept|sleep|sleeping) (with|together)|make love)\b/;
const SUBSTANCES =
  /\b(weed|cannabis|marijuana|edibles|stoned|cocaine|coke habit|ketamine|mdma|molly|ecstasy|shrooms|lsd|adderall|xanax|heroin|meth|get high|getting high|got high|drunk|(i|we) (still |always |usually |only )?drink|vodka|tequila|whiskey|beers?|gambl\w+|casinos?|sports ?bett?ing|sports ?bets?|poker)\b/;
const UNDER_18 = new RegExp(
  "\\b(im|i am|is|was|hes|shes|theyre|are|aged|age|turned|turning|only|just) (\\d|1[0-7]|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen)\\b" +
    "(?! ((years?|yrs?)(?! old)|weeks?|months?|days?|hours?|minutes?|mins?|times?|miles?|pounds?|lbs|percent|dollars|bucks|am|pm|inches|feet|of|or|and a half|people|guys|girls))" +
    "|\\b(\\d|1[0-7]) ?(years? olds?|yrs? olds?|yo|y o)\\b|\\b(underage|a minor|minors|middle school|high school(er)?|(6|7|8|9|10|11|12)th grade\\w*|(sixth|seventh|eighth|ninth|tenth|eleventh|twelfth) grade\\w*|teen(age|aged|ager|agers|s)?)\\b",
);

/**
 * Things people may want to turn off in Settings. The AI looks for this too, but it missed plenty when tested, so clear words
 * decide on their own. Living with someone who drinks isn't on the list, because that's something younger people ask about.
 */
export function isMature(text: string): boolean {
  const flat = flatten(text);
  return SEX.test(flat) || SUBSTANCES.test(flat);
}

export function findDanger(text: string): Danger | null {
  const flat = flatten(text);
  for (const kind of ["self_harm", "medical", "abuse"] as const)
    if (PHRASES[kind].some((p) => p.test(flat))) return kind;
  // Never posted, whoever wrote it. Too careful is fine here.
  if (SEX.test(flat) && UNDER_18.test(flat)) return "minor";
  return null;
}

/**
 * Words that could mean someone is in trouble. They're in plenty of questions that are fine, so this never stops one the AI
 * can read. It's for when no AI can: then nobody is sent on to help a stranger while they may need help themselves.
 */
export const mayNeedHelp = (text: string) =>
  /\b(suicid\w*|kill\w*|(want|wanna|going|ready) (to )?(die|disappear|end it)|(no|any) (point|reason) (in |to )?(living|live|anything|going on)|cant (go on|take it|do this)( like this| anymore| any more| any longer| living)|hate (my life|myself)|(cut|cuts|cutting|hurt|hurts|hurting|starv\w+|burn\w*) (me|myself|himself|herself|themselves)|(hit|hits|hitting|beat|beats|beating|slap\w*|punch\w*|kick\w*|chok\w*|grab\w*|touch\w*|follow(s|ed|ing)) me|abus\w*|rap(e|ed|ist)|assault\w*|molest\w*|threat\w*|stalk\w*|weapons?|guns?|knife|(scared|afraid|terrified) of (him|her|them|my)|(not|dont feel|never) safe|unsafe|overdos\w*|pills|bleed\w*|chest pains?|pregnan\w*|seizures?|passed out|(ran|run|running) away)\b/.test(flatten(text));

/** Telling somebody to hurt themselves. "Don't kill yourself over this" is only a saying. */
export const isCruel = (text: string) =>
  /(?<!\b(dont|do not|not|never|without|gonna|going to|youll) )\b(kill|hang|shoot|cut|harm|hurt|starve)(ing)? (yourself|your self|urself|ur self)\b|\bend (your|ur) (own )?life\b|\bkys\b|\b(go|just) (and )?die\b/.test(flatten(text));

const CONTACT =
  /https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|gg|me|co|link|ly|xyz|app|info|site|shop)\b|[\w.+-]+@[\w-]+\.\w|(^|\s)@[a-z0-9_.]{2,}|(\+?\d[\s().-]*){9,}/i;
/** Links, email addresses, handles and phone numbers never go on a public post. */
export const hasContact = (text: string) => CONTACT.test(text);
