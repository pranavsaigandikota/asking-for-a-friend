import { useState } from "react";
import { QUESTION_MAX, TITLE_MAX } from "../shared/limits";
import { COLORS, FLOWS, FONTS, surprise, type Look } from "../shared/style";
import { TOPIC_NAMES, TOPICS, type Topic } from "../shared/topics";
import { lookClass } from "./Card";

const NAMES = {
  color: {
    ink: "Ink", tide: "Tide", sky: "Sky", mint: "Mint", moss: "Moss", honey: "Honey", coral: "Coral",
    ember: "Ember", cherry: "Cherry", rose: "Rose", lilac: "Lilac", plum: "Plum", fog: "Fog", coal: "Coal",
  },
  flow: {
    still: "Still", ripple: "Ripple", bubbles: "Bubbles", lava: "Lava", waves: "Waves",
    rain: "Rain", fizz: "Fizz", marble: "Marble", aurora: "Aurora", moon: "Moon",
  },
  font: { round: "Round", book: "Book", sleek: "Sleek" },
} as const;

function Choice<K extends keyof Look>({ kind, label, options, look, set }: { kind: K; label: string; options: readonly Look[K][]; look: Look; set: (look: Look) => void }) {
  const names = NAMES[kind] as Record<string, string>;
  return (
    <fieldset className={`choice ${kind}`}>
      <legend>{label}</legend>
      {options.map((o) => (
        <label key={o} className={kind === "color" ? `swatch c-${o}` : kind === "font" ? `t-${o}` : ""}>
          <input type="radio" name={kind} checked={look[kind] === o} onChange={() => set({ ...look, [kind]: o })} />
          {/* Each flow shows itself, in the color that's picked. */}
          <span className={kind === "flow" ? `pool c-${look.color} f-${o}` : undefined}>{names[o]}</span>
        </label>
      ))}
    </fieldset>
  );
}

type Props = { title: string; setTitle: (s: string) => void; text: string; setText: (s: string) => void; look: Look; setLook: (look: Look) => void; topic: Topic | null; setTopic: (topic: Topic) => void; busy?: boolean };

/** The post as it will look, typed right into, with its tag, color, flow and letters below. */
export function Dress({ title, setTitle, text, setText, look, setLook, topic, setTopic, busy = false }: Props) {
  /** Each surprise pours the new look over the post. */
  const [pours, setPours] = useState(0);
  return (
    <>
      <div key={pours} className={`post ${lookClass(look)}${pours ? " poured" : ""}`} aria-busy={busy}>
        <label className="hidden" htmlFor="post-title">
          Title
        </label>
        <textarea id="post-title" className="title" rows={1} maxLength={TITLE_MAX} placeholder="AI writes a title if this is empty" value={title} onChange={(e) => setTitle(e.target.value.replace(/\n/g, " "))} />
        <label className="hidden" htmlFor="post-text">
          Your question
        </label>
        <textarea id="post-text" className="words" maxLength={QUESTION_MAX} value={text} readOnly={busy} onChange={(e) => setText(e.target.value)} />
      </div>
      <fieldset className="choice">
        <legend>Tag</legend>
        {TOPICS.map((t) => (
          <label key={t}>
            <input type="radio" name="topic" checked={topic === t} onChange={() => setTopic(t)} />
            <span>{TOPIC_NAMES[t]}</span>
          </label>
        ))}
      </fieldset>
      <button
        type="button"
        className="small surprise"
        onClick={() => {
          setLook(surprise(look));
          setPours(pours + 1);
        }}
      >
        Surprise me
      </button>
      <Choice kind="color" label="Color" options={COLORS} look={look} set={setLook} />
      <Choice kind="flow" label="Flow" options={FLOWS} look={look} set={setLook} />
      <Choice kind="font" label="Letters" options={FONTS} look={look} set={setLook} />
    </>
  );
}
