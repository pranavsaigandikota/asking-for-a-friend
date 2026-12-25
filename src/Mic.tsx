import { useAction } from "convex/react";
import { useEffect, useRef, useState, type RefObject } from "react";
import { api } from "../convex/_generated/api";
import { VENT_SECONDS, VOICE_SECONDS } from "../shared/limits";
import { hush } from "./ReadToMe";
import { mySecret } from "./ids";
import type { Take } from "./listen";
import { Liquid } from "./Liquid";
import { report } from "./report";
import { SAY } from "./say";
import { useExtra } from "./Safe";

type Ear = { most: number; vent?: boolean; setText: (s: string) => void; onProblem: (s: string | null) => void; onTake?: ((take: Take) => void) | undefined };

/** Listens and types what it hears. `ready` is undefined while we find out, and false when there's nothing to listen with. */
export function useEar({ most, vent = false, setText, onProblem, onTake }: Ear) {
  // They can always type.
  const set = useExtra(api.voice.ready, {}, false);
  const pass = useAction(api.voice.pass);
  const [on, setOn] = useState(false);
  /** What moves with their voice. */
  const pool = useRef<HTMLDivElement>(null);
  const stop = useRef<(() => void) | null>(null);
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      stop.current?.();
    };
  }, []);

  /** Adds to `already`, the words that are there now. */
  async function start(already: string) {
    const before = already.trim();
    // Otherwise it would hear the page reading.
    hush();
    setOn(true);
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
          take: onTake,
          // Straight into the style, so the page isn't drawn again twenty times a second.
          loud: (level) => pool.current?.style.setProperty("--loud", level.toFixed(2)),
          text: (said) => setText([before, said].filter(Boolean).join(" ").slice(0, most)),
          end: (problem) => {
            stop.current = null;
            setOn(false);
            if (problem) onProblem(SAY[problem]);
            // "mic" is them saying no to the microphone, which is fine.
            if (problem === "offline") report("voice_dropped");
          },
        },
        vent ? VENT_SECONDS : VOICE_SECONDS,
      );
      // They closed it while the microphone was still starting.
      if (gone.current) stop.current?.();
    } catch (error) {
      report("voice_failed", error);
      setOn(false);
      onProblem(SAY.offline);
    }
  }
  return { ready: set === undefined ? undefined : set && "mediaDevices" in navigator, on, pool, start, stop: () => stop.current?.() };
}

export const MicIcon = () => (
  <svg viewBox="0 0 20 20" aria-hidden="true">
    <path d="M10 3a2.4 2.4 0 0 1 2.4 2.4v4.2a2.4 2.4 0 0 1-4.8 0V5.4A2.4 2.4 0 0 1 10 3ZM5.2 9.4a4.8 4.8 0 0 0 9.6 0M10 14.2V17" />
  </svg>
);

export const PlayIcon = () => (
  <svg viewBox="0 0 20 20" aria-hidden="true">
    <path d="M7 5.2v9.6a.8.8 0 0 0 1.2.7l7.4-4.8a.8.8 0 0 0 0-1.4L8.2 4.5A.8.8 0 0 0 7 5.2Z" fill="currentColor" />
  </svg>
);

/** The liquid moves with their voice, and each word lands as AssemblyAI hears it. */
export function Hearing({ said, before, pool }: { said: string; before: string; pool: RefObject<HTMLDivElement | null> }) {
  return (
    <div className="hearing" ref={pool}>
      <Liquid state="working" />
      <p className="heard" aria-live="off">
        <span>{said ? said.split(/\s+/).map((word, i) => <span key={i}>{word} </span>) : before}</span>
      </p>
    </div>
  );
}
export const LISTENING = "AssemblyAI turns it into text, and we never keep the sound.";
export const LISTENING_HERE = "AssemblyAI turns it into text. We never get the sound, and only this tab keeps it until you leave.";
