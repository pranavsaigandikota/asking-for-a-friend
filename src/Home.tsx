import { useMutation, usePaginatedQuery } from "convex/react";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type FormEvent } from "react";
import { api } from "../convex/_generated/api";
import { again } from "../shared/again";
import { QUESTION_MAX, QUESTION_MIN_WORDS } from "../shared/limits";
import { cleanName, isName } from "../shared/names";
import { steady } from "../shared/rank";
import { findDanger } from "../shared/safety";
import { MISC, TOPIC_NAMES, TOPICS, TRENDING, type Topic } from "../shared/topics";
import { words } from "../shared/words";
import { Cards } from "./Card";
import { Liquid } from "./Liquid";
import { Live } from "./Live";
import { mySecret, newId } from "./ids";
import { MicIcon } from "./Mic";
import { useMature } from "./mature";
import { report } from "./report";
import { Safe, useExtra } from "./Safe";
import { saveTyped, SAY, typedBefore } from "./say";
import { Support, type Help } from "./Support";
import { useSearch } from "./useSearch";
import { Vent } from "./Vent";

const narrow = matchMedia("(max-width: 40rem)");
const usePhone = () =>
  useSyncExternalStore(
    (changed) => {
      narrow.addEventListener("change", changed);
      return () => narrow.removeEventListener("change", changed);
    },
    () => narrow.matches,
  );

type Tab = Topic | typeof MISC;
/** Popular ones on top. Votes can come in while you read, so the order only changes when you come back. */
function Feed({ topic }: { topic: Tab | null }) {
  const { results, status, loadMore } = usePaginatedQuery(api.posts.feed, { mature: useMature(), ...(topic ? { topic } : {}) }, { initialNumItems: 12 });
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

/** Which topics are trending can change while you read, so the row only changes when the page is opened again. */
let row: Topic[] | undefined;
const USUAL = TOPICS.slice(0, TRENDING);

/** The drop under the topic you're on. Its front edge moves before its back edge, so it stretches like liquid. */
function Topics({ topic }: { topic: Tab | null }) {
  const latest = useExtra(api.posts.topics, {}, USUAL);
  const top = (row ??= latest);
  // One that isn't in the row is under Misc.
  const on = topic && top && !top.includes(topic as Topic) ? MISC : topic;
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
  }, [on, top]);
  return (
    <nav className="topics" aria-label="Topics" ref={nav}>
      {at && <i className={`under ${at.way}`} aria-hidden="true" style={{ "--l": `${at.left}px`, "--r": `${at.right}px` } as CSSProperties} />}
      <a href="#/" aria-current={on ? undefined : "page"}>
        All
      </a>
      {top?.map((t) => (
        <a key={t} href={`#/t/${t}`} aria-current={on === t ? "page" : undefined}>
          {TOPIC_NAMES[t]}
        </a>
      ))}
      {top && (
        <a href={`#/t/${MISC}`} aria-current={on === MISC ? "page" : undefined}>
          Misc
        </a>
      )}
    </nav>
  );
}

/** `stopped` opens the pop up right away, for when the AI's check turned a question down. */
export function Home({ topic, stopped, onSeen }: { topic: Tab | null; stopped?: Help; onSeen?: () => void }) {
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
  const phone = usePhone();
  const isLookup = /^@\S/.test(text.trim());
  const found = useSearch(isLookup ? "" : text);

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
      const result = await again(() => start({ slug, secret: mySecret(), text, mature }));
      if (result.ok) {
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
              placeholder={phone ? "Don't worry, there's no login needed." : "What's going on? Don't worry, there's no login."}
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
              <p className="quiet">{words(text).length ? "AI checks that it's safe before anyone sees it." : "Type to search. Look someone up with @name."}</p>
              <button type="button" className="vent-open" onClick={() => setVenting(true)}>
                <MicIcon />
                Vent
              </button>
              <button className="main" disabled={sending || !text.trim()}>
                {isLookup ? "Look up" : sending ? "One moment" : "Ask"}
              </button>
            </div>
          </form>
        </div>
        <p className="problem" role="alert">
          {problem}
        </p>
        {(!typing || problem) && (
          <div className="below">
            <a className="small" href="#/example">
              <span className="wide-only">Just looking? </span>Try an example
            </a>
            <a className="small" href="#/about">
              What are we?
            </a>
            <Safe part="live">
              <Live />
            </Safe>
          </div>
        )}
      </section>

      {typing ? (
        <section aria-live="polite">
          <h2>{found.looking ? "Looking for something like this" : found.close ? "People asked something like this" : found.posts.length ? "Nobody has asked this yet. These come closest." : "Nobody has asked this yet"}</h2>
          <Cards posts={found.posts} />
        </section>
      ) : (
        <section>
          <Topics topic={topic} />
          <Safe part="feed" at={topic ?? "all"} instead={<p className="quiet">The questions didn't load, so we're trying again. You can still ask yours.</p>}>
            <Feed key={topic ?? "all"} topic={topic} />
          </Safe>
        </section>
      )}
    </main>
  );
}
