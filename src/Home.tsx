import { useMutation, usePaginatedQuery } from "convex/react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { api } from "../convex/_generated/api";
import { again } from "../shared/again";
import { QUESTION_MAX, QUESTION_MIN_WORDS } from "../shared/limits";
import { cleanName, isName } from "../shared/names";
import { steady } from "../shared/rank";
import { findDanger } from "../shared/safety";
import { TOPIC_NAMES, TOPICS, type Topic } from "../shared/topics";
import { words } from "../shared/words";
import { Cards } from "./Card";
import { Liquid } from "./Liquid";
import { Live } from "./Live";
import { mySecret, newId } from "./ids";
import { MicIcon } from "./Mic";
import { useMature } from "./mature";
import { report } from "./report";
import { Safe } from "./Safe";
import { saveTyped, SAY, typedBefore } from "./say";
import { beenHere, isNew, seenPosts } from "./seen";
import { Support, type Help } from "./Support";
import { useTyping } from "./typing";
import { useSearch } from "./useSearch";
import { Vent } from "./Vent";

/** Popular ones on top. Votes can come in while you read, so the order only changes when you come back. */
function Feed({ topic }: { topic: Topic | null }) {
  const which = { mature: useMature(), ...(topic ? { topic } : {}) };
  const people = usePaginatedQuery(api.posts.feed, { ...which, starters: false }, { initialNumItems: 12 });
  const others = usePaginatedQuery(api.posts.feed, { ...which, starters: true }, { initialNumItems: 12 });
  // What people posted here comes first, and the ones from Stack Exchange fill in after the last of those.
  const all = people.status === "Exhausted";
  const results = all ? [...people.results, ...others.results] : people.results;
  const { status, loadMore } = all ? others : people;
  const order = useRef<string[]>([]);
  /** Posted while this page was open. */
  const fresh = useRef(new Set<string>());
  const had = order.current;
  order.current = steady(had, results.map((p) => p.id));
  // More of the old ones go in at the end, so a new one is any that's ahead of the last one we had.
  const end = order.current.indexOf(had.at(-1) ?? "");
  order.current.slice(0, Math.max(0, end)).forEach((id) => had.includes(id) || fresh.current.add(id));
  const posts = new Map<string, (typeof results)[number]>(results.map((p) => [p.id, p]));
  return (
    <>
      <Cards posts={order.current.map((id) => posts.get(id)!)} fresh={fresh.current} />
      {status === "Exhausted" && !results.length && <p className="quiet">Nothing here yet. Yours could be the first.</p>}
      {status === "CanLoadMore" && (
        <button className="plain more" onClick={() => loadMore(12)}>
          Show more
        </button>
      )}
    </>
  );
}

/** The drop under the topic you're on. Its front edge moves before its back edge, so it stretches like liquid. */
function Topics({ topic }: { topic: Topic | null }) {
  const nav = useRef<HTMLElement>(null);
  const [at, setAt] = useState<{ left: number; right: number; way: string } | null>(null);
  useLayoutEffect(() => {
    const link = nav.current!.querySelector<HTMLElement>("[aria-current]");
    if (!link) return;
    const place = (slide: boolean) => {
      const [left, right] = [link.offsetLeft, link.offsetLeft + link.offsetWidth];
      setAt((was) => (was?.left === left && was.right === right ? was : { left, right, way: !slide || !was || was.left === left ? "still" : was.left < left ? "ahead" : "back" }));
    };
    place(true);
    link.scrollIntoView({ block: "nearest", inline: "nearest" });
    // The row moves when the window changes size, and the letters get wider once the font is in.
    const follow = new ResizeObserver(() => place(false));
    follow.observe(nav.current!);
    void document.fonts.ready.then(() => place(true));
    return () => follow.disconnect();
  }, [topic]);
  return (
    <nav className="topics" aria-label="Topics" ref={nav}>
      {at && <i className={`under ${at.way}`} aria-hidden="true" style={{ "--l": `${at.left}px`, "--r": `${at.right}px` } as CSSProperties} />}
      <a href="#/" aria-current={topic ? undefined : "page"}>
        All
      </a>
      {TOPICS.map((t) => (
        <a key={t} href={`#/t/${t}`} aria-current={topic === t ? "page" : undefined}>
          {TOPIC_NAMES[t]}
        </a>
      ))}
    </nav>
  );
}

/** `stopped` opens the pop up right away, for when the AI's check turned a question down. */
export function Home({ topic, stopped, onSeen }: { topic: Topic | null; stopped?: Help; onSeen?: () => void }) {
  // Their words stay so they can change them, unless they were in danger. Then nothing is kept, not even in this tab.
  const wipe = stopped !== undefined && stopped !== "harmful";
  const [text, setText] = useState(() => (wipe ? "" : typedBefore()));
  useEffect(() => {
    if (wipe) saveTyped("");
  }, [wipe]);
  const [problem, setProblem] = useState<string | null>(null);
  const [help, setHelp] = useState<Help | null>(stopped ?? null);
  const [sending, setSending] = useState(false);
  const [venting, setVenting] = useState(false);
  const start = useMutation(api.drafts.start);
  const mature = useMature();
  const box = useRef<HTMLTextAreaElement>(null);
  useTyping(box, !text);
  const isLookup = /^@\S/.test(text.trim());
  // The same check that runs when they ask. Someone in danger shouldn't get a page of other people's problems first.
  const danger = isLookup ? null : findDanger(text);
  const found = useSearch(isLookup || danger ? "" : text);
  const [fresh] = useState(isNew);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (sending) return;
    if (isLookup) {
      const name = cleanName(text);
      if (isName(name)) location.hash = `#/u/${name}`;
      else setProblem("Names are 3 to 24 letters, numbers or underscores.");
    } else void send(text);
  }

  /** Clears what they wrote and shows who can help. */
  function getHelp(kind: Help) {
    setVenting(false);
    saveTyped("");
    setText("");
    setHelp(kind);
  }

  async function send(text: string) {
    // Someone in danger gets help before anything is sent.
    const kind = findDanger(text);
    if (kind) return getHelp(kind);
    setSending(true);
    setProblem(null);
    const slug = newId();
    try {
      const result = await again(() => start({ slug, secret: mySecret(), text, mature, seen: seenPosts() }));
      if (result.ok) {
        beenHere();
        location.hash = `#/ask/${slug}`;
      } else if (result.why === "danger") getHelp(result.kind);
      else setProblem(result.why === "short" ? `Say a little more. ${QUESTION_MIN_WORDS} words or so is enough.` : SAY[result.why]);
    } catch (error) {
      report("ask_failed", error);
      setProblem(SAY.offline);
    }
    setSending(false);
  }

  const typing = found !== null;
  return (
    <main className="page">
      {help && (
        <Support
          kind={help}
          onClose={() => {
            setHelp(null);
            onSeen?.();
          }}
        />
      )}
      {venting && (
        <Vent
          begin={isLookup ? "" : text}
          onPost={(said) => {
            setVenting(false);
            setText(said);
            saveTyped(said);
            void send(said);
          }}
          onHelp={(kind) => {
            // Rage keeps their words so they can change them. Danger doesn't.
            if (kind === "harmful") {
              setVenting(false);
              setHelp(kind);
            } else getHelp(kind);
          }}
          onClose={(said) => {
            setVenting(false);
            if (said === text || !said.trim()) return;
            setText(said);
            saveTyped(said);
          }}
        />
      )}
      <section className="hero">
        <h1>Everyone gives better advice than they take.</h1>
        <div className="ask-pool">
          <Liquid state="rest" />
          <form className="ask" onSubmit={submit}>
            <label className="hidden" htmlFor="ask">
              What's going on?
            </label>
            <textarea
              id="ask"
              rows={3}
              maxLength={QUESTION_MAX}
              ref={box}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                saveTyped(e.target.value);
                setProblem(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && isLookup) submit(e);
              }}
            />
            <div className="ask-row">
              <p className="quiet">{words(text).length ? "It gets a safety check before anyone sees it." : "Type to search. Look someone up with @name."}</p>
              <button type="button" className="vent-open" onClick={() => setVenting(true)}>
                <MicIcon />
                Vent
              </button>
              {fresh && !text.trim() ? (
                <a className="main" href="#/example">
                  Try an example
                </a>
              ) : (
                <button className="main" disabled={sending || !text.trim()}>
                  {isLookup ? "Look up" : sending ? "One moment" : "Ask"}
                </button>
              )}
            </div>
          </form>
        </div>
        <p className="problem" role="alert">
          {problem}
        </p>
        {danger && (
          <p className="calm">
            That sounds like a lot to carry.{" "}
            <button type="button" className="plain" onClick={() => getHelp(danger)}>
              See who can help right now
            </button>
          </p>
        )}
        {!danger && (!typing || problem) && (
          <div className="below">
            {!(fresh && !text.trim()) && (
              <a className="small" href="#/example">
                <span className="wide-only">Just looking? </span>Try an example
              </a>
            )}
            <Safe part="live">
              <Live />
            </Safe>
          </div>
        )}
      </section>

      {danger ? null : typing ? (
        <section aria-live="polite">
          <h2>{found.looking ? "Looking for something like this" : found.close ? "People asked something like this" : found.byWords && found.posts.length ? "These come closest" : found.posts.length ? "Nobody has asked this yet. These come closest." : "Nobody has asked this yet"}</h2>
          <Cards posts={found.posts} />
        </section>
      ) : (
        <section>
          <div className="others">
            <h2>Here's what others are asking</h2>
            <p className="quiet">Scroll down to find something like yours.</p>
          </div>
          <Topics topic={topic} />
          <Safe part="feed" at={topic ?? "all"} instead={<p className="quiet">The questions didn't load, so we're trying again. You can still ask yours.</p>}>
            <Feed key={topic ?? "all"} topic={topic} />
          </Safe>
        </section>
      )}
    </main>
  );
}
