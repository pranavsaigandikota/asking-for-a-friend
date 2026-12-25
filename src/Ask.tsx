import { useMutation, useQuery } from "convex/react";
import { useEffect, useState, type CSSProperties, type FormEvent } from "react";
import { api } from "../convex/_generated/api";
import { suggestName } from "../shared/names";
import { PLAIN, type Look } from "../shared/style";
import { AnswerBox, Answers, Summary, useThread } from "./Answers";
import { tilt } from "./Card";
import { Dress } from "./Dress";
import { Home } from "./Home";
import { mySecret } from "./ids";
import { Liquid } from "./Liquid";
import { report } from "./report";
import { SAY, saveTyped } from "./say";
import { needsHelp, Support } from "./Support";
import { offerUndo } from "./Toast";

const useDraft = (slug: string) => useQuery(api.drafts.get, { slug, secret: mySecret() });
type Draft = NonNullable<ReturnType<typeof useDraft>>;

export function Ask({ slug }: { slug: string }) {
  const draft = useDraft(slug);
  const [posting, setPosting] = useState(false);
  const undo = useMutation(api.drafts.undo);
  const posted = draft?.posted;
  // Still there means it can be undone. Later it's only a link to the post.
  const fresh = !!draft?.last;
  useEffect(() => {
    if (!posted) return;
    saveTyped("");
    if (fresh)
      offerUndo("Your post goes up in a few seconds.", async () => {
        if (!(await undo({ slug, secret: mySecret() }))) return "It's already up. You can still edit or delete it.";
        location.hash = `#/ask/${slug}`;
        return "Taken back. Nobody saw it.";
      });
    location.replace(`#/q/${posted}`);
  }, [posted, fresh, slug, undo]);

  if (draft === undefined || posted) return <main className="page narrow" aria-busy="true" />;
  if (draft === null)
    return (
      <main className="page narrow">
        <h1>That question is gone.</h1>
        <p>Unposted questions are deleted within a day. <a href="#/">Start a new one</a></p>
      </main>
    );
  if (draft.step === "stopped")
    return needsHelp(draft.stop) ? (
      <Home topic={null} stopped={draft.stop} onSeen={() => location.replace("#/")} />
    ) : (
      <main className="page narrow">
        <h1>This one didn't go through.</h1>
        <p>{SAY[draft.stop ?? "unchecked"]}</p>
        <p>
          <a className="main" href="#/">
            Edit and try again
          </a>
        </p>
      </main>
    );
  if (draft.step === "working")
    return (
      <main className="page narrow center" aria-live="polite">
        <Liquid state="working" />
        <h1>Finding problems like yours</h1>
        <p className="quiet">This takes about ten seconds.</p>
      </main>
    );
  if (posting || draft.last || !draft.three.length) return <Post slug={slug} draft={draft} />;
  if (!draft.reveal) return <Three slug={slug} draft={draft} onSkip={() => setPosting(true)} />;
  return <Reveal draft={draft} reveal={draft.reveal} onPost={() => setPosting(true)} />;
}

function Three({ slug, draft, onSkip }: { slug: string; draft: Draft; onSkip: () => void }) {
  const [picked, setPicked] = useState<number | null>(null);
  const answer = useMutation(api.drafts.answer);
  return (
    <main className="page narrow">
      <h1>{picked === null ? "First, help one of them." : "What would you do?"}</h1>
      {picked === null && <p className="quiet">Pick the one you'd have something to say to.</p>}
      <div className="three">
        {draft.three.map((text, i) =>
          picked === null ? (
            <button key={i} className="card pool c-tide f-lava t-round drop" style={{ "--i": i } as CSSProperties} {...tilt} onClick={() => setPicked(i)}>
              <span className="words">{text}</span>
            </button>
          ) : (
            picked === i && (
              <div key={i} className="card pool c-tide f-lava t-round">
                <p className="words">{text}</p>
              </div>
            )
          ),
        )}
      </div>
      {picked === null ? (
        <button className="plain more" onClick={onSkip}>
          Skip, just post mine
        </button>
      ) : (
        <>
          <AnswerBox onSend={(text) => answer({ slug, secret: mySecret(), index: picked, text })} />
          <button className="plain more" onClick={() => setPicked(null)}>
            Pick a different one
          </button>
        </>
      )}
    </main>
  );
}

function Reveal({ draft, reveal, onPost }: { draft: Draft; reveal: NonNullable<Draft["reveal"]>; onPost: () => void }) {
  const found = useThread(reveal.post);
  const thread = found === "mature" ? null : found;
  const own = reveal.mine.includes(reveal.index);
  const others = reveal.mine.filter((i) => i !== reveal.index);
  return (
    <main className="page narrow">
      {own ? (
        <>
          <h1>{others.length === 2 ? "All three were yours." : "That one was yours."}</h1>
          <p>
            {others.length === 2 && "Nobody here has asked anything like it yet, so AI put your problem into three other lives. "}
            {others.length === 1 && "So was one of the others. "}
            {others.length < 2 && "We changed the people and the place. "}
            What you have to decide is the same. This is what you told yourself:
          </p>
          <blockquote className="own-advice">{reveal.advice}</blockquote>
        </>
      ) : (
        <h1>Your answer is in.</h1>
      )}
      <p>
        <button className="main" onClick={onPost}>
          Now post yours
        </button>
      </p>
      {!own && others.length > 0 && (
        <section className="twist">
          <h2>{others.length === 2 ? "The other two were yours" : "One of the other two was yours"}</h2>
          {others.map((i) => (
            <p key={i}>{draft.three[i]}</p>
          ))}
          <p className="quiet">Same problem, different people. What would you tell them?</p>
        </section>
      )}
      {thread && (
        <section>
          <h2>{own ? "What people said about something close" : "What everyone else said"}</h2>
          <p className="quiet">{thread.text}</p>
          <Summary thread={thread} />
          <Answers thread={thread} most={4} />
          <p>
            <a href={`#/q/${thread.id}`}>See the whole thread</a>
          </p>
        </section>
      )}
    </main>
  );
}

function Post({ slug, draft }: { slug: string; draft: Draft }) {
  const publish = useMutation(api.drafts.publish);
  const askReword = useMutation(api.drafts.reword);
  const [title, setTitle] = useState(draft.title);
  const [own, setOwn] = useState(draft.text);
  /** Their changes to the AI's version, kept apart so switching back and forth loses nothing. */
  const [edited, setEdited] = useState<string | null>(null);
  const [wantsAi, setWantsAi] = useState(false);
  const rewording = wantsAi && (!draft.reword || draft.reword.step === "working");
  const isAi = wantsAi && draft.reword?.step === "done";
  const text = isAi ? (edited ?? draft.reword!.text) : own;
  const [name, setName] = useState(() => draft.last?.name ?? suggestName());
  const [look, setLook] = useState<Look>(draft.last?.look ?? PLAIN);
  const [problem, setProblem] = useState<keyof typeof SAY | null>(null);
  const [sending, setSending] = useState(false);
  const waiting = sending || draft.step === "posting";
  const stop = problem ?? (waiting ? null : draft.stop);
  /** The pop up opens once for each time a change is turned down. */
  const [seen, setSeen] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (waiting) return;
    setSending(true);
    setProblem(null);
    setSeen(false);
    try {
      const result = await publish({ slug, secret: mySecret(), title, text, name, look });
      if (result !== "posted" && result !== "checking") setProblem(result);
    } catch (error) {
      report("post_failed", error);
      setProblem("offline");
    }
    setSending(false);
  }

  return (
    <main className="page narrow">
      {needsHelp(stop) && !seen && <Support kind={stop} onClose={() => setSeen(true)} />}
      <h1>Make it yours, then post it.</h1>
      <form onSubmit={submit}>
        <fieldset className="choice">
          <legend>Words</legend>
          <label>
            <input type="radio" name="version" checked={!wantsAi} onChange={() => setWantsAi(false)} />
            <span>Mine</span>
          </label>
          <label>
            <input
              type="radio"
              name="version"
              checked={wantsAi}
              onChange={() => {
                setWantsAi(true);
                void askReword({ slug, secret: mySecret() }).catch(() => {
                  setWantsAi(false);
                  setProblem("offline");
                });
              }}
            />
            <span>Reworded by AI</span>
          </label>
        </fieldset>
        <p className="quiet" role="status">
          {rewording
            ? "Rewording it. This takes a few seconds."
            : isAi
              ? "Harder to recognize as you. Check that it still says what you meant."
              : wantsAi
                ? "The AI couldn't reword it without changing what you meant, so these are still your words."
                : `${draft.shortened ? "We cut names down to one letter. " : ""}People who know you might recognize how you write.`}
        </p>
        <Dress title={title} setTitle={setTitle} text={text} setText={isAi ? setEdited : setOwn} look={look} setLook={setLook} busy={rewording} />
        <label className="name">
          <span>Name</span>
          <input value={name} maxLength={24} autoCapitalize="none" autoComplete="off" spellCheck={false} onChange={(e) => setName(e.target.value)} />
        </label>
        <p className="quiet">AI wrote the title, and you can change it. Search @{name || "name"} any time to find this again. Anyone who knows the name can too, so don't use your real one.</p>
        <p className="problem" role="alert">
          {stop && SAY[stop]}
        </p>
        <div className="ask-row">
          <button className="main" disabled={waiting || rewording || !text.trim()}>
            {waiting ? "Checking" : "Post it"}
          </button>
        </div>
      </form>
    </main>
  );
}
