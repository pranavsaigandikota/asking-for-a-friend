import { useMutation, useQuery } from "convex/react";
import { useState, type FormEvent } from "react";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { ANSWER_MAX, ANSWERS_IN_SUMMARY } from "../shared/limits";
import { findDanger } from "../shared/safety";
import { Credit } from "./Card";
import { LISTENING, Mic } from "./Mic";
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

/** What people said taken together. It's made from their answers only, and says so. */
export function Summary({ thread }: { thread: Thread }) {
  if (!thread.summary) return null;
  return (
    <section className="summary" aria-label="Summary">
      <h2>What people say</h2>
      <p>{thread.summary.text}</p>
      <p className="quiet">AI summary of {thread.summary.answers > ANSWERS_IN_SUMMARY ? `the top ${ANSWERS_IN_SUMMARY}` : thread.summary.answers} answers</p>
    </section>
  );
}

export function Answers({ thread, most }: { thread: Thread; most?: number }) {
  const vote = useMutation(api.answers.vote);
  const flag = useMutation(api.posts.report);
  const unflag = useMutation(api.posts.unreport);
  const remove = useMutation(api.answers.remove);
  const [reported, setReported] = useState<string[]>([]);
  const secret = mySecret();
  // Your own come first for you, so you see that it went through.
  const list = [...thread.list.filter((a) => a.mine), ...thread.list.filter((a) => !a.mine)];
  return (
    <ul className="answers">
      {thread.waiting.map((a) => (
        <li key={a.id} className={a.stop ? "stopped" : "checking"}>
          <p>{a.text}</p>
          <p className="quiet" role="status">
            {a.stop ? SAY[a.stop] : "Checking your answer"}
          </p>
          {a.stop && (
            <div className="row">
              <button className="small" onClick={() => void remove({ id: a.id, secret })}>
                Remove
              </button>
            </div>
          )}
        </li>
      ))}
      {list.slice(0, most).map((a) => (
        <li key={a.id}>
          <p>{a.text}</p>
          <div className="row">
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

export function AnswerBox({ post, onSend }: { post?: Id<"posts">; onSend?: (text: string) => Promise<keyof typeof SAY | null> }) {
  const add = useMutation(api.answers.add);
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [listening, setListening] = useState(false);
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
      const refused = onSend ? await onSend(text) : post ? await add({ post, text, secret: mySecret() }) : null;
      if (refused) setProblem(SAY[refused]);
      else setText("");
    } catch (error) {
      report("answer_failed", error);
      setProblem(SAY.offline);
    }
    setSending(false);
  }
  return (
    <form className="answer-box" onSubmit={submit}>
      {/* In the ask flow the page's heading already says this, and the person just chose to answer. */}
      <label htmlFor="answer" className={onSend ? "hidden" : ""}>
        What would you do?
      </label>
      <textarea id="answer" rows={2} autoFocus={!!onSend} maxLength={ANSWER_MAX} placeholder="A sentence or two is plenty." value={text} readOnly={listening} onChange={(e) => setText(e.target.value)} />
      {listening && <p className="quiet">{LISTENING}</p>}
      <div className="ask-row">
        <p className="problem" role="alert">
          {problem}
        </p>
        <Mic text={text} most={ANSWER_MAX} setText={setText} onProblem={setProblem} onBusy={setListening} />
        <button className="main" disabled={sending || listening || !text.trim()}>
          {sending ? "Sending" : "Send"}
        </button>
      </div>
    </form>
  );
}
