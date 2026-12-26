import type { Choice, Want } from "./kinds";

/** The only sites "Worth reading" links may come from. */
export const TRUSTED = ["greatergood.berkeley.edu", "helpguide.org", "apa.org", "nhs.uk", "psyche.co"] as const;

const CHOICE_WORDS: Record<Choice, string> = {
  pick: "how to choose between two good options",
  chance: "how to decide whether to take a new chance",
  confront: "how to bring up a problem with someone",
  truth: "how to tell someone a hard truth",
  return: "how to get back in touch or say sorry after a long time",
  manners: "what is polite and what is rude",
  cope: "how to handle a hard feeling or habit",
  other: "how to make a hard decision",
};
const WANT_WORDS: Record<Want, string> = {
  pay_less: "saying no to a cost you can't afford",
  get_back: "asking for something back",
  stop: "asking someone to stop",
  share: "getting someone to do their fair share",
  safe: "worrying about someone's safety",
  out: "backing out of something you agreed to",
  better: "weighing a better offer",
  quit: "helping someone decide to keep going or stop",
  honest: "giving honest feedback kindly",
  own_up: "admitting a mistake",
  fair: "being treated fairly",
  mend: "repairing a relationship",
  feel: "changing your own habits",
  other: "",
};
/**
 * What we search for. It's made only from our own fixed labels for the kind of problem, never from anything a person
 * typed, so the search can't carry their words anywhere.
 */
export const readingQuery = (choice: Choice, want: Want) => `${CHOICE_WORDS[choice]}, ${WANT_WORDS[want] || "advice"}`;
export const readingKey = (choice: Choice, want: Want) => `${choice} ${want}`;

export type Link = { url: string; title: string; site: string };
/** The sites are about health, so a search for "asking someone to stop" finds pages on addiction. Nobody asked about that. */
const HEAVY = /addict|alcohol|drink|drug|substance|suicid|self-harm|abus|violen|disorder|depress|dementia|cancer|gambl|eating|grief/i;
/** Papers behind a paywall aren't worth reading for anyone here. */
const PAPERS = "psycnet.apa.org";
/** Keeps only links to the trusted sites, with a plain title. Anything else in the answer is thrown away. */
export function trustedLinks(results: unknown, most = 2): Link[] {
  const out: Link[] = [];
  for (const r of Array.isArray(results) ? (results as Record<string, unknown>[]) : []) {
    const title = typeof r?.title === "string" ? r.title.replace(/\s+/g, " ").trim() : "";
    let at: URL;
    try {
      at = new URL(String(r?.url));
    } catch {
      continue;
    }
    const site = TRUSTED.find((t) => at.hostname === t || at.hostname.endsWith(`.${t}`));
    if (at.protocol !== "https:" || !site || title.length < 8 || title.length > 140 || /[<>]/.test(title) || HEAVY.test(`${title} ${at.pathname}`) || at.hostname === PAPERS || out.some((l) => l.url === at.href)) continue;
    out.push({ url: at.href, title, site });
    if (out.length === most) break;
  }
  return out;
}
