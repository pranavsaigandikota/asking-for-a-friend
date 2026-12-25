import { useAction } from "convex/react";
import { useEffect, useRef, useState } from "react";
import { api } from "../convex/_generated/api";
import { QUESTION_MAX } from "../shared/limits";
import { findDanger } from "../shared/safety";
import { words } from "../shared/words";
import { mySecret } from "./ids";
import { Liquid } from "./Liquid";
import { Hearing, LISTENING, MicIcon, useEar } from "./Mic";
import { report } from "./report";
import { SAY } from "./say";
import type { Help } from "./Support";

type Props = {
  /** What was already in the box. */
  begin: string;
  onPost: (text: string) => void;
  onHelp: (kind: Help) => void;
  /** Gives back their words, so closing it never loses them. */
  onClose: (text: string) => void;
};

/** Say it all out loud. Then post it as is, or let the AI find the question in it. */
export function Vent({ begin, onPost, onHelp, onClose }: Props) {
  const box = useRef<HTMLDialogElement>(null);
  const [said, setSaid] = useState(begin);
  const [post, setPost] = useState<string | null>(null);
  const [shaping, setShaping] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const shape = useAction(api.voice.shape);
  const { ready, on, pool, start, stop } = useEar({ most: QUESTION_MAX, vent: true, setText: setSaid, onProblem: setProblem });
  useEffect(() => box.current?.showModal(), []);
  // Starts listening right away, once. Without a microphone they can type it out instead.
  const began = useRef(false);
  useEffect(() => {
    if (!ready || began.current) return;
    began.current = true;
    void start(begin);
  });

  const mine = post === null;
  const text = post ?? said;
  const enough = words(text).length > 0;

  function send() {
    const kind = findDanger(text);
    if (kind) onHelp(kind);
    else onPost(text);
  }
  async function turn() {
    // Someone in danger gets help before anything is sent.
    const kind = findDanger(said);
    if (kind) return onHelp(kind);
    setShaping(true);
    setProblem(null);
    try {
      const got = await shape({ secret: mySecret(), text: said });
      if ("post" in got) setPost(got.post);
      else if (got.why === "stop") onHelp(got.kind);
      else setProblem(SAY[got.why]);
    } catch (error) {
      report("vent_failed", error);
      setProblem(SAY.offline);
    }
    setShaping(false);
  }

  return (
    <dialog ref={box} className="support vent" aria-labelledby="vent-title" onClose={() => onClose(said)}>
      <button type="button" className="shut" aria-label="Close" onClick={() => box.current?.close()}>
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M5 5l10 10M15 5L5 15" />
        </svg>
      </button>
      <h1 id="vent-title">{shaping ? "Finding the question in it" : on ? "Let it all out." : !mine ? "Here's your post." : enough ? "Got it all?" : "What's on your mind?"}</h1>
      {on || shaping ? (
        <>
          {on ? (
            <Hearing said={said} before="Just start talking." pool={pool} />
          ) : (
            <>
              <Liquid state="working" />
              <p className="heard">
                <span>{said}</span>
              </p>
            </>
          )}
          <p className="quiet">{shaping ? "This takes a few seconds." : `${LISTENING} You have two minutes.`}</p>
        </>
      ) : (
        <>
          <label className="hidden" htmlFor="vent-text">
            {mine ? "What you said" : "Your post"}
          </label>
          <textarea
            id="vent-text"
            rows={6}
            maxLength={QUESTION_MAX}
            placeholder="Say whatever is on your mind. It doesn't have to make sense yet."
            value={text}
            onChange={(e) => {
              (mine ? setSaid : setPost)(e.target.value);
              setProblem(null);
            }}
          />
          {!mine && <p className="quiet">AI wrote this from what you said, so check that it got you right. You can change anything.</p>}
        </>
      )}
      <p className="problem" role="alert">
        {problem}
      </p>
      {!shaping && (
        <div className="choices">
          {on ? (
            <button type="button" className="main" onClick={stop}>
              I'm done
            </button>
          ) : mine ? (
            <>
              <button type="button" className="main" disabled={!enough} onClick={() => void turn()}>
                Turn it into a post
              </button>
              <button type="button" className="other" disabled={!enough} onClick={send}>
                Post as is
              </button>
              {ready && (
                <button type="button" className="mic" aria-label="Keep talking" onClick={() => void start(said)}>
                  <MicIcon />
                </button>
              )}
            </>
          ) : (
            <>
              <button type="button" className="main" disabled={!enough} onClick={send}>
                Post this
              </button>
              <button type="button" className="other" onClick={() => setPost(null)}>
                Back to my own words
              </button>
            </>
          )}
        </div>
      )}
    </dialog>
  );
}
