import { useAction, useQuery } from "convex/react";
import { useEffect, useRef, useState } from "react";
import { api } from "../convex/_generated/api";
import { VENT_SECONDS, VOICE_SECONDS } from "../shared/limits";
import { mySecret } from "./ids";
import { SAY } from "./say";

type Ear = { most: number; vent?: boolean; setText: (s: string) => void; onProblem: (s: string | null) => void; onBusy?: (listening: boolean) => void; onSound?: ((sound: Blob) => void) | undefined };

/** Listens and types what it hears. `ready` is undefined while we find out, and false when there's nothing to listen with. */
export function useEar({ most, vent = false, setText, onProblem, onBusy, onSound }: Ear) {
  const set = useQuery(api.voice.ready, {});
  const pass = useAction(api.voice.pass);
  const [on, setOn] = useState(false);
  const stop = useRef<(() => void) | null>(null);
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      stop.current?.();
    };
  }, []);
  const change = (listening: boolean) => {
    setOn(listening);
    onBusy?.(listening);
  };

  /** Adds to `already`, the words that are there now. */
  async function start(already: string) {
    const before = already.trim();
    change(true);
    onProblem(null);
    try {
      // Only fetched when someone uses it.
      const { listen } = await import("./listen");
      stop.current = await listen(
        async () => {
          const got = await pass({ secret: mySecret(), vent });
          if ("token" in got) return got.token;
          onProblem(SAY[got.why === "limit_all" ? "voice_all" : got.why]);
          return null;
        },
        {
          sound: onSound,
          text: (said) => setText([before, said].filter(Boolean).join(" ").slice(0, most)),
          end: (problem) => {
            stop.current = null;
            change(false);
            if (problem) onProblem(SAY[problem]);
          },
        },
        vent ? VENT_SECONDS : VOICE_SECONDS,
      );
      // They closed it while the microphone was still starting.
      if (gone.current) stop.current?.();
    } catch {
      change(false);
      onProblem(SAY.offline);
    }
  }
  return { ready: set === undefined ? undefined : set && "mediaDevices" in navigator, on, start, stop: () => stop.current?.() };
}

export const MicIcon = ({ on = false }: { on?: boolean }) => (
  <svg viewBox="0 0 20 20" aria-hidden="true">
    {on ? <rect x="6" y="6" width="8" height="8" rx="2" /> : <path d="M10 3a2.4 2.4 0 0 1 2.4 2.4v4.2a2.4 2.4 0 0 1-4.8 0V5.4A2.4 2.4 0 0 1 10 3ZM5.2 9.4a4.8 4.8 0 0 0 9.6 0M10 14.2V17" />}
  </svg>
);

/** Say it instead of typing it. What you say lands in the box, where you can still change it. */
export function Mic({ text, ...ear }: { text: string } & Ear) {
  const { ready, on, start, stop } = useEar(ear);
  if (!ready) return null;
  return (
    <button type="button" className="mic" aria-pressed={on} aria-label={on ? "Stop listening" : "Say it instead"} onClick={() => (on ? stop() : void start(text))}>
      <MicIcon on={on} />
    </button>
  );
}
export const LISTENING = "Listening. AssemblyAI turns it into text, and we never keep the sound.";
export const LISTENING_HERE = "Listening. AssemblyAI turns it into text. We never get the sound, and only this tab keeps it until you leave.";
