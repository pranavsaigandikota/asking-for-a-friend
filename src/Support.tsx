import { useEffect, useRef } from "react";
import type { Danger } from "../shared/safety";

type Line = { name: string; how: string; href: string };
type Place = { emergency: string; talk: Line; safe: Line };
const everywhere: Place = {
  emergency: "your local emergency number",
  talk: { name: "Find A Helpline", how: "Free lines in your country", href: "https://findahelpline.com" },
  safe: { name: "Find A Helpline", how: "Abuse support in your country", href: "https://findahelpline.com" },
};
const PLACES: Record<string, Place> = {
  US: {
    emergency: "911",
    talk: { name: "988 Lifeline", how: "Call or text 988, any time", href: "tel:988" },
    safe: { name: "National Domestic Violence Hotline", how: "Call 1-800-799-7233, any time", href: "tel:18007997233" },
  },
  CA: { emergency: "911", talk: { name: "9-8-8 Helpline", how: "Call or text 988, any time", href: "tel:988" }, safe: everywhere.safe },
  GB: {
    emergency: "999",
    talk: { name: "Samaritans", how: "Call 116 123, any time", href: "tel:116123" },
    safe: { name: "National Domestic Abuse Helpline", how: "Call 0808 2000 247, any time", href: "tel:08082000247" },
  },
  IE: { emergency: "112 or 999", talk: { name: "Samaritans", how: "Call 116 123, any time", href: "tel:116123" }, safe: everywhere.safe },
  AU: {
    emergency: "000",
    talk: { name: "Lifeline", how: "Call 13 11 14, any time", href: "tel:131114" },
    safe: { name: "1800RESPECT", how: "Call 1800 737 732, any time", href: "tel:1800737732" },
  },
  NZ: { emergency: "111", talk: { name: "Need to talk?", how: "Call or text 1737, any time", href: "tel:1737" }, safe: everywhere.safe },
  IN: { emergency: "112", talk: { name: "Tele MANAS", how: "Call 14416, any time", href: "tel:14416" }, safe: everywhere.safe },
};

/** Guessed from the browser's language setting. Nobody's location is asked for or sent. */
function here(): Place {
  const region = navigator.languages.map((l) => l.split("-")[1]?.toUpperCase()).find((r) => r && PLACES[r]);
  return (region && PLACES[region]) || everywhere;
}

export type Help = Danger | "danger" | "harmful";
/** Being stopped for one of these opens the pop up. Anything else is one line of text. */
export const needsHelp = (stop: unknown): stop is "danger" | "harmful" => stop === "danger" || stop === "harmful";

const SAYS: Record<Help, [title: string, text: string]> = {
  harmful: [
    "We don't promote violence or hate here.",
    "This sounds like it could hurt someone, so we didn't post it. If you're this angry or hurting, please don't sit with it alone. Talk to a therapist, or to one of these free lines.",
  ],
  medical: ["This sounds urgent.", "Strangers online can't help fast enough. Please get medical help now."],
  minor: [
    "Please talk to someone you trust.",
    "We can't post anything about sex when someone in it is under 18, and we didn't keep what you wrote. If anyone is pushing you, it isn't your fault, and these people will listen for free.",
  ],
  ...(Object.fromEntries(
    (["danger", "abuse", "self_harm"] as const).map((kind) => [
      kind,
      ["I'm glad you said it.", "This is bigger than strangers on a website, and you deserve someone trained and kind on the other end, like a therapist or one of these free lines. We didn't post or keep what you wrote."],
    ]),
  ) as Record<"danger" | "abuse" | "self_harm", [string, string]>),
};

/** Pops up over the page with people to talk to. */
export function Support({ kind, onClose }: { kind: Help; onClose: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    box.current?.showModal();
    heading.current?.focus();
  }, []);
  const place = here();
  const lines = kind === "medical" ? [] : kind === "abuse" || kind === "minor" ? [place.safe, place.talk] : kind === "danger" ? [place.talk, place.safe] : [place.talk];
  const shown = lines.filter((l, i) => lines.findIndex((o) => o.href === l.href) === i);
  const [title, text] = SAYS[kind];
  return (
    <dialog ref={box} className="support" aria-labelledby="support-title" onClose={onClose}>
      <h1 id="support-title" ref={heading} tabIndex={-1}>{title}</h1>
      <p>{text}</p>
      {shown.map((l) => (
        <a key={l.href} className="line" href={l.href} rel="noreferrer">
          <strong>{l.name}</strong>
          <span>{l.how}</span>
        </a>
      ))}
      <p>
        {kind === "medical" ? "Call" : "If you or someone else is in danger right now, call"} <strong>{place.emergency}</strong>.
      </p>
      {shown.every((l) => l.href !== everywhere.talk.href) && (
        <p className="quiet">
          Somewhere else? <a href="https://findahelpline.com" rel="noreferrer">findahelpline.com</a> lists free lines by country.
        </p>
      )}
      <button className="main" onClick={() => box.current?.close()}>
        {kind === "harmful" ? "Change what I wrote" : "Close"}
      </button>
    </dialog>
  );
}
