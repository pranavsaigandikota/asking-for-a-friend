import { useMutation, useQuery } from "convex/react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { again } from "../shared/again";
import { ANSWER_MAX, ANSWERS_IN_SUMMARY } from "../shared/limits";
import { findDanger } from "../shared/safety";
import { ReadToMe, hush, useReading, type Line } from "./ReadToMe";
import { Credit } from "./Card";
import type { Take } from "./listen";
import { Hearing, LISTENING, LISTENING_HERE, MicIcon, useEar } from "./Mic";
import { offerUndo } from "./Toast";
import { mySecret, postKeyFor } from "./ids";
import { useMature } from "./mature";
import { report } from "./report";
import { SAY } from "./say";

export function useThread(id: string | null) {
  const mature = useMature();
  return useQuery(api.posts.thread, id ? { id, secret: mySecret(), ...postKeyFor(id), mature } : "skip");
}
type Thread = Exclude<NonNullable<ReturnType<typeof useThread>>, "mature">;

/** What people said, put together into one answer. It's made from their answers only, and says so. */
export function Summary({ thread }: { thread: Thread }) {
  if (!thread.summary) return null;
  return (
    <section className="summary" aria-label="Summary">
      <h2>{thread.summary.answers > 1 ? "What people say" : "In short"}</h2>
      <p>{thread.summary.text}</p>
      <p className="quiet">{thread.summary.answers === 1 ? "From 1 answer" : `${thread.summary.answers > ANSWERS_IN_SUMMARY ? `The top ${ANSWERS_IN_SUMMARY}` : thread.summary.answers} answers, put together`}</p>
    </section>
  );
}

/** Your own come first for you, so you see that it went through. */
const inOrder = (thread: Thread) => [...thread.list.filter((a) => a.mine), ...thread.list.filter((a) => !a.mine)];
/** What gets read out loud, in the order it's on the page. */
const linesOf = (thread: Thread, most?: number): Line[] => inOrder(thread).slice(0, most).map((a) => ({ what: "answer", id: a.id, text: a.text }));
export const allLines = (thread: Thread): Line[] => [{ what: "post", id: thread.id, text: [thread.title, thread.text].filter(Boolean).join(". ") }, ...linesOf(thread)];

export function Answers({ thread, most }: { thread: Thread; most?: number }) {
  const vote = useMutation(api.answers.vote);
  const flag = useMutation(api.posts.report);
  const unflag = useMutation(api.posts.unreport);
  const remove = useMutation(api.answers.remove);
  const [reported, setReported] = useState<string[]>([]);
  const secret = mySecret();
  /** The ones that were there when they opened it. The rest came in while they watched. */
  const before = useRef<Set<string> | null>(null);
  before.current ??= new Set(thread.list.map((a) => a.id));
  const lines = linesOf(thread, most);
  const reading = useReading()?.id;
  useEffect(() => hush, []);
  return (
    <ul className="answers">
      {thread.waiting.map((a) => (
        <li key={a.id} className={a.stop ? "stopped" : "checking"}>
          <p>{a.text}</p>
          <p className="quiet" role="status">
            {a.stop ? SAY[a.stop] : a.late ? "The safety check is out right now. Your answer is saved, and it goes up by itself after the check." : "Checking your answer"}
          </p>
          {(a.stop || a.late) && (
            <div className="row">
              <button className="small" onClick={() => void remove({ id: a.id, secret })}>
                Remove
              </button>
            </div>
          )}
        </li>
      ))}
      {inOrder(thread).slice(0, most).map((a, i) => (
        <li key={a.id} className={[!before.current!.has(a.id) && "arrived", reading === a.id && "reading"].filter(Boolean).join(" ") || undefined}>
          <p>{a.text}</p>
          <div className="row">
            <ReadToMe lines={lines.slice(i)} />
            {a.mine ? (
              <>
                {a.mature && <span className="quiet">Mature</span>}
                <span className="quiet">Your answer{a.helpful ? `, helpful to ${a.helpful}` : ""}</span>
                <button className="small" onClick={() => void remove({ id: a.id, secret })}>
                  Delete
                </button>
              </>
            ) : (
              <>
                <button className="small" aria-pressed={a.vote === "up"} onClick={() => void vote({ id: a.id, secret, helpful: true })}>
                  Helpful{a.helpful ? ` ${a.helpful}` : ""}
                </button>
                <button className="small" aria-pressed={a.vote === "down"} onClick={() => void vote({ id: a.id, secret, helpful: false })}>
                  Not for me
                </button>
                <button
                  className="small faint"
                  disabled={reported.includes(a.id)}
                  onClick={() => {
                    const about = { answer: a.id, secret };
                    setReported([...reported, a.id]);
                    const sent = flag(about);
                    offerUndo("Thanks, reported.", async () => {
                      await sent;
                      await unflag(about);
                      setReported((list) => list.filter((id) => id !== a.id));
                      return "Report taken back.";
                    });
                  }}
                >
                  {reported.includes(a.id) ? "Reported" : "Report"}
                </button>
              </>
            )}
          </div>
          {a.source && <Credit source={a.source} what="Excerpt from" />}
        </li>
      ))}
    </ul>
  );
}

type Box = {
  post?: Id<"posts">;
  /** Used in the ask flow. If they spoke, their voice comes along so the page can play it back to them. It's never sent. */
  onSend?: (text: string, voice: Take[]) => Promise<keyof typeof SAY | null>;
  /** Already written for them, in the example. */
  filled?: string;
};
export function AnswerBox({ post, onSend, filled }: Box) {
  const add = useMutation(api.answers.add);
  const [text, setText] = useState(filled ?? "");
  const voice = useRef<Take[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const ear = useEar({ most: ANSWER_MAX, setText, onProblem: setProblem, onTake: onSend && ((take) => void voice.current.push(take)) });
  // On a phone the keyboard would cover the button for talking.
  const box = useRef<HTMLTextAreaElement>(null);
  const jump = !!onSend && filled === undefined;
  useEffect(() => {
    if (jump && matchMedia("(pointer: fine)").matches) box.current?.focus();
  }, [jump]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (sending) return;
    if (findDanger(text)) {
      setProblem(SAY.danger);
      return;
    }
    setSending(true);
    setProblem(null);
    try {
      const refused = onSend ? await onSend(text, voice.current) : post ? await again(() => add({ post, text, secret: mySecret() })) : null;
      if (refused) setProblem(SAY[refused]);
      else setText("");
    } catch (error) {
      report("answer_failed", error);
      setProblem(SAY.offline);
    }
    setSending(false);
  }
  if (ear.on)
    return (
      <div className="answer-box">
        <Hearing said={text} before="Say it like they're right there." pool={ear.pool} />
        <div className="ask-row">
          <p className="quiet">{onSend ? LISTENING_HERE : LISTENING}</p>
          <button type="button" className="main" onClick={ear.stop}>
            I'm done
          </button>
        </div>
      </div>
    );
  const empty = !text.trim();
  return (
    <form className="answer-box" onSubmit={submit}>
      {/* In the ask flow the page's heading already says this, and the person just chose to answer. */}
      <label htmlFor="answer" className={onSend ? "hidden" : ""}>
        What do you think?
      </label>
      <textarea
        id="answer"
        ref={box}
        rows={2}
        maxLength={ANSWER_MAX}
        placeholder="Say what you would do. A sentence or two is plenty."
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          // They threw away what they said.
          if (!e.target.value.trim()) voice.current = [];
        }}
      />
      <p className="problem" role="alert">
        {problem}
      </p>
      <div className="ask-row">
        {filled === undefined && ear.ready && (
          <button type="button" className={empty ? "main speak" : "speak"} onClick={() => void ear.start(text)}>
            <MicIcon />
            {empty ? "Say it out loud" : "Say more"}
          </button>
        )}
        <button className={empty && ear.ready ? "other" : "main"} disabled={sending || empty}>
          {sending ? "Sending" : "Send"}
        </button>
      </div>
    </form>
  );
}
