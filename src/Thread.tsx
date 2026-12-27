import { useAction, useMutation } from "convex/react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import type { Card as Post } from "../convex/posts";
import { again } from "../shared/again";
import { POPULAR_SCORE } from "../shared/limits";
import { TOPIC_NAMES } from "../shared/topics";
import { ReadToMe } from "./ReadToMe";
import { allLines, AnswerBox, Answers, Summary, useThread } from "./Answers";
import { AnswerCount, Cards, Credit, lookClass, Vote } from "./Card";
import { Dress } from "./Dress";
import { mySecret, postKeyFor, postLink } from "./ids";
import { showMature, useMature } from "./mature";
import { report } from "./report";
import { SAY } from "./say";
import { needsHelp, Support, type Help } from "./Support";
import { offerUndo } from "./Toast";
import { markSeen } from "./unread";

type Open = Exclude<NonNullable<ReturnType<typeof useThread>>, "mature">;

/** The way back without an account. */
function KeepLink({ id, linkKey }: { id: string; linkKey: string }) {
  const [note, setNote] = useState<string | null>(null);
  async function save() {
    const url = postLink(id, linkKey);
    try {
      if (navigator.share) await navigator.share({ title: "My private link", url });
      else {
        await navigator.clipboard.writeText(url);
        setNote("Copied. Paste it somewhere safe.");
      }
    } catch (error) {
      // Closing the menu lands here too, and that's fine.
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        report("link_failed", error);
        setNote("That didn't work. Try again.");
      }
    }
  }
  return (
    <section className="summary">
      <h2>Want to come back to this?</h2>
      <p>Put your private link somewhere safe, like your notes. It lets you edit or delete this post from any phone or computer.</p>
      <div className="row">
        <button className="main" onClick={() => void save()}>
          Save my link
        </button>
        <span className="quiet" role="status">
          {note ?? "Anyone who has it can edit this too."}
        </span>
      </div>
    </section>
  );
}

function Edit({ thread, onDone }: { thread: Open; onDone: (note: string | null) => void }) {
  const change = useMutation(api.posts.edit);
  const [title, setTitle] = useState(thread.title ?? "");
  const [text, setText] = useState(thread.text);
  const [look, setLook] = useState(thread.look);
  const [topic, setTopic] = useState(thread.topic);
  const [problem, setProblem] = useState<string | null>(null);
  const [step, setStep] = useState<"typing" | "sending" | "checking">("typing");
  const [help, setHelp] = useState<Help | null>(null);
  const settled = step === "checking" && (!thread.checking || thread.late);
  useEffect(() => {
    if (!settled) return;
    if (thread.late) onDone("The safety check is out right now. Your change is saved, and it goes up by itself after the check.");
    else if (thread.stop) {
      if (needsHelp(thread.stop)) setHelp(thread.stop);
      setProblem(SAY[thread.stop]);
      setStep("typing");
    } else onDone("Saved.");
  }, [settled, thread.late, thread.stop, onDone]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (step !== "typing") return;
    setStep("sending");
    setProblem(null);
    try {
      const result = await again(() => change({ id: thread.id, secret: mySecret(), ...postKeyFor(thread.id), title, text, look, topic }));
      if (result === "saved") return onDone("Saved.");
      if (result === "checking") return setStep("checking");
      if (needsHelp(result)) setHelp(result);
      setProblem(SAY[result]);
    } catch (error) {
      report("edit_failed", error);
      setProblem(SAY.offline);
    }
    setStep("typing");
  }
  return (
    <form onSubmit={submit}>
      {help && <Support kind={help} onClose={() => setHelp(null)} />}
      <Dress title={title} setTitle={setTitle} text={text} setText={setText} look={look} setLook={setLook} topic={topic} setTopic={setTopic} busy={step !== "typing"} />
      <p className="problem" role="alert">
        {problem}
      </p>
      <div className="row">
        <button className="main" disabled={step !== "typing" || !text.trim()}>
          {step === "typing" ? "Save changes" : "Checking"}
        </button>
        <button type="button" className="small" disabled={step !== "typing"} onClick={() => onDone(null)}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export function Thread({ id }: { id: string }) {
  const thread = useThread(id);
  const like = useAction(api.search.like);
  const remove = useMutation(api.posts.remove);
  const flag = useMutation(api.posts.report);
  const unflag = useMutation(api.posts.unreport);
  const [reported, setReported] = useState(false);
  const [near, setNear] = useState<Post[]>([]);
  const [asking, setAsking] = useState(false);
  const [editing, setEditing] = useState(false);
  const done = useCallback((said: string | null) => {
    setEditing(false);
    setNote(said);
  }, []);
  const [note, setNote] = useState<string | null>(null);
  const mature = useMature();
  const found = thread && thread !== "mature" ? thread.id : null;

  useEffect(() => {
    if (!found) return;
    let gone = false;
    like({ id: found, mature }).then((posts) => !gone && setNear(posts), (error) => report("similar_failed", error));
    return () => void (gone = true);
  }, [found, mature, like]);

  const own = thread && thread !== "mature" && thread.mine ? thread.answers : null;
  useEffect(() => {
    if (own === null || !found) return;
    // An answer that lands while the tab is in the background is still new.
    const look = () => document.hidden || markSeen({ id: found, answers: own });
    look();
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [own, found]);

  if (thread === undefined) return <main className="page narrow" aria-busy="true" />;
  if (thread === null)
    return (
      <main className="page narrow">
        <h1>That question isn't here.</h1>
        <p>It may have been deleted. <a href="#/">See what people are asking</a></p>
      </main>
    );

  if (thread === "mature")
    return (
      <main className="page narrow">
        <h1>This one is marked Mature.</h1>
        <p>It mentions something like sex, drugs, drinking or gambling. Those are only for people who are 18 or older.</p>
        <div className="row">
          <button className="main" onClick={() => showMature(true)}>
            I'm 18 or older, show them
          </button>
          <a href="#/">Back to the questions</a>
        </div>
      </main>
    );

  if (editing)
    return (
      <main className="page narrow">
        <h1>Edit your post</h1>
        <Edit thread={thread} onDone={done} />
      </main>
    );

  async function share() {
    const url = `${location.origin}/#/q/${id}`;
    try {
      if (navigator.share) await navigator.share({ url });
      else {
        await navigator.clipboard.writeText(url);
        setNote("Link copied.");
      }
    } catch {
      // Closing the share sheet lands here too, so there's nothing to say.
    }
  }

  return (
    <main className="page narrow">
      <article className={`post ${lookClass(thread.look)}`}>
        <a className="topic" href={`#/t/${thread.topic}`}>
          {TOPIC_NAMES[thread.topic]}
        </a>
        {thread.title && <h1 className="title">{thread.title}</h1>}
        {thread.title ? <p className="words">{thread.text}</p> : <h1 className="words">{thread.text}</h1>}
        <p className="meta">
          <Vote post={thread} />
          <AnswerCount n={thread.answers} />
          {thread.mature && <span>Mature</span>}
          {thread.edited && <span>Edited</span>}
          <span className="by">{thread.source ? <Credit source={thread.source} what="Starter. Excerpt from" /> : <a href={`#/u/${thread.name}`}>@{thread.name}</a>}</span>
        </p>
      </article>

      <div className="row under">
        <ReadToMe lines={allLines(thread)} label="Read out loud" />
        {thread.hidden ? (
          <span className="quiet">Hidden after several reports. Only you can see it.</span>
        ) : thread.held ? (
          <span className="quiet">Going up in a few seconds. Only you can see it.</span>
        ) : (
          <button className="small" onClick={() => void share()}>
            Share
          </button>
        )}
        {thread.mine ? (
          asking ? (
            <>
              <span className="quiet">Delete this and its answers for good?</span>
              <button
                className="small"
                onClick={() =>
                  remove({ id: thread.id, secret: mySecret(), ...postKeyFor(thread.id) }).then(
                    () => (location.hash = "#/"),
                    (error) => {
                      report("delete_failed", error);
                      setNote("That didn't go through. Try again.");
                    },
                  )
                }
              >
                Yes, delete
              </button>
              <button className="small" onClick={() => setAsking(false)}>
                Keep it
              </button>
            </>
          ) : (
            <>
              {!thread.hidden && !thread.held && (
                <button
                  className="small"
                  disabled={thread.checking}
                  onClick={() => {
                    setNote(null);
                    setEditing(true);
                  }}
                >
                  {thread.late ? "Your change is waiting for its check" : thread.checking ? "Checking your change" : "Edit"}
                </button>
              )}
              <button className="small" onClick={() => setAsking(true)}>
                Delete
              </button>
            </>
          )
        ) : (
          <button
            className="small faint"
            disabled={reported}
            onClick={() => {
              const about = { post: thread.id as Id<"posts">, secret: mySecret() };
              setReported(true);
              const sent = flag(about);
              offerUndo("Thanks, reported.", async () => {
                await sent;
                await unflag(about);
                setReported(false);
                return "Report taken back.";
              });
            }}
          >
            {reported ? "Reported" : "Report"}
          </button>
        )}
        <span className="quiet" role="status">
          {note}
        </span>
      </div>

      {thread.mine && thread.mature && !thread.popular && !thread.hidden && (
        <p className="quiet">Mature posts join the main page once they have {POPULAR_SCORE} more upvotes than downvotes. Until then people find yours by topic and search.</p>
      )}
      {thread.key && <KeepLink id={thread.id} linkKey={thread.key} />}
      {!thread.mine && postKeyFor(thread.id).key && <p className="problem">That private link isn't the right one for this post.</p>}
      <Summary thread={thread} />
      {!thread.mine && <AnswerBox post={thread.id} />}
      {thread.mine && !thread.hidden && !thread.held && !thread.list.length && <p className="quiet">No answers yet. When one comes in it shows up here by itself. Sharing the link helps.</p>}
      <Answers thread={thread} />
      {thread.leftOut > 0 && (
        <p className="quiet">
          {thread.leftOut === 1 ? "1 mature answer is" : `${thread.leftOut} mature answers are`} hidden. You can change that in <a href="#/settings">Settings</a>.
        </p>
      )}
      {near.length > 0 && (
        <section>
          <h2>More like this</h2>
          <Cards posts={near} most={2} />
        </section>
      )}
    </main>
  );
}
