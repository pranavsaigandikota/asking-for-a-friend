import { useAction } from "convex/react";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { mySecret } from "./ids";
import { report } from "./report";

/** One thing to read out loud: a question or an answer. */
export type Line = { what: "post" | "answer"; id: string; text: string };
type Now = { id: string; step: "loading" | "playing" | "failed" } | null;

/** Only one thing is read at a time on the whole page, so this is kept outside of React. */
let now: Now = null;
let run = 0;
let player: HTMLAudioElement | null = null;
/** Ends the wait for whatever is being said. */
let finish: () => void = () => {};
const watching = new Set<() => void>();
const show = (next: Now) => {
  now = next;
  watching.forEach((tell) => tell());
};
export const useReading = () =>
  useSyncExternalStore(
    (tell) => (watching.add(tell), () => void watching.delete(tell)),
    () => now,
  );

export function hush() {
  run++;
  player?.pause();
  window.speechSynthesis?.cancel();
  finish();
  if (now) show(null);
}
addEventListener("hashchange", hush);

/** A few silent samples. Phones only let a page make sound later if it started some when you tapped. */
const silence = () => {
  const wav = new DataView(new ArrayBuffer(60));
  [..."RIFF4\0\0\0WAVEfmt \x10\0\0\0\x01\0\x01\0\x40\x1f\0\0\x80\x3e\0\0\x02\0\x10\0data\x10\0\0\0"].forEach((c, i) => wav.setUint8(i, c.charCodeAt(0)));
  return new Blob([wav], { type: "audio/wav" });
};

const play = (sound: Blob) =>
  new Promise<boolean>((done) => {
    const audio = player!;
    const url = URL.createObjectURL(sound);
    const end = (ok: boolean) => {
      URL.revokeObjectURL(url);
      done(ok);
    };
    finish = () => end(false);
    audio.onended = () => end(true);
    audio.onerror = () => end(false);
    audio.src = url;
    audio.play().catch(() => end(false));
  });

/** The voice that comes with the phone or computer. It's there when AssemblyAI isn't. */
const speak = (text: string) =>
  new Promise<boolean>((done) => {
    if (!window.speechSynthesis) return done(false);
    finish = () => done(false);
    // Chrome goes quiet in the middle of a long text, so it gets one sentence at a time.
    const parts = (text.match(/[^.!?\n]+[.!?]*\s*/g) ?? [text]).map((part) => new SpeechSynthesisUtterance(part));
    parts.forEach((part) => {
      part.lang = "en-US";
      part.onerror = () => done(false);
      speechSynthesis.speak(part);
    });
    parts.at(-1)!.onend = () => done(true);
  });

type Get = (line: Line) => Promise<ArrayBuffer | null>;
/** Listening again in this tab doesn't ask again. */
const had = new Map<string, Promise<Blob | null>>();
const WAIT_MS = 6000;
function soundOf(line: Line, get: Get): Promise<Blob | null> {
  const key = `${line.id} ${line.text}`;
  const known = had.get(key);
  if (known) return known;
  const sound = Promise.race([
    get(line).then((bytes) => bytes && new Blob([bytes], { type: "audio/mpeg" })),
    new Promise<null>((done) => setTimeout(() => done(null), WAIT_MS)),
  ]).catch(() => null);
  had.set(key, sound);
  void sound.then((got) => got || had.delete(key));
  return sound;
}

/** Reads the line they tapped and then the ones after it. */
async function read(lines: Line[], get: Get) {
  hush();
  const mine = run;
  player ??= new Audio();
  player.src = URL.createObjectURL(silence());
  void player.play().catch(() => {});
  window.speechSynthesis?.speak(new SpeechSynthesisUtterance(""));
  let natural = true;
  for (const [i, line] of lines.entries()) {
    show({ id: line.id, step: "loading" });
    // Once it has to use the phone's voice it stays with it, so nobody waits before every answer.
    const sound: Blob | null = natural ? await soundOf(line, get) : null;
    if (run !== mine) return;
    natural = sound !== null;
    show({ id: line.id, step: "playing" });
    const next = lines[i + 1];
    if (sound && next) void soundOf(next, get);
    const said = (sound && (await play(sound))) || (run === mine && (await speak(line.text)));
    if (run !== mine) return;
    if (!said) {
      report("reading_failed");
      return show({ id: line.id, step: "failed" });
    }
  }
  show(null);
}

const SpeakerIcon = () => (
  <svg viewBox="0 0 20 20" aria-hidden="true">
    <path d="M3.5 8v4h2.6l3.9 3.2V4.8L6.1 8H3.5ZM12.8 7.6a3.4 3.4 0 0 1 0 4.8M15 5.4a6.5 6.5 0 0 1 0 9.2" />
  </svg>
);
const StopIcon = () => (
  <svg viewBox="0 0 20 20" aria-hidden="true">
    <rect x="5.5" y="5.5" width="9" height="9" rx="2" fill="currentColor" />
  </svg>
);

/** Reads the first of `lines` out loud, then the rest. Tapping it again stops. */
export function ReadToMe({ lines, label }: { lines: Line[]; label?: string }) {
  const say = useAction(api.voice.say);
  const now = useReading();
  const button = useRef<HTMLButtonElement>(null);
  const id = lines[0]!.id;
  const step = now?.id === id ? now.step : null;
  const on = step === "loading" || step === "playing";
  useEffect(() => {
    // Keeps the one being read on the screen.
    if (step === "playing") button.current?.closest("li")?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [step]);
  const words = step === "failed" ? "No sound here" : on && label ? "Stop" : label;
  return (
    <button
      type="button"
      ref={button}
      className={`small reader${step === "loading" ? " waiting" : ""}`}
      aria-pressed={on}
      aria-label={on ? "Stop reading" : words ? undefined : "Read out loud from here"}
      title={on ? undefined : "Read out loud"}
      onClick={() => {
        if (on) return hush();
        void read(lines, ({ what, id }) => say({ secret: mySecret(), ...(what === "post" ? { post: id as Id<"posts"> } : { answer: id as Id<"answers"> }) }));
      }}
    >
      {on ? <StopIcon /> : <SpeakerIcon />}
      {words}
    </button>
  );
}
