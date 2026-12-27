import { useMutation, useQuery } from "convex/react";
import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { api } from "../convex/_generated/api";
import { again } from "../shared/again";
import { initials, suggestName } from "../shared/names";
import { surprise, type Look } from "../shared/style";
import type { Topic } from "../shared/topics";
import { AnswerBox, Answers, Summary, useThread } from "./Answers";
import { Cards, tilt } from "./Card";
import { Dress } from "./Dress";
import { Home } from "./Home";
import { mySecret } from "./ids";
import { Invite } from "./Invite";
import { Liquid } from "./Liquid";
import type { Take } from "./listen";
import { hush, useReading } from "./ReadToMe";
import { Live } from "./Live";
import { PlayIcon } from "./Mic";
import { report } from "./report";
import { Safe } from "./Safe";
import { SAY, saveTyped, typedBefore } from "./say";
import { needsHelp, Support } from "./Support";
import { useSearch } from "./useSearch";
import { offerUndo } from "./Toast";

const useDraft = (slug: string) => useQuery(api.drafts.get, { slug, secret: mySecret() });
type Draft = NonNullable<ReturnType<typeof useDraft>>;

export function Ask({ slug }: { slug: string }) {
  const draft = useDraft(slug);
  const [posting, setPosting] = useState(false);
  /** Their own voice, if they spoke the answer. It's only ever in this tab, and goes when they leave this page. */
  const [voice, setVoice] = useState<Take[]>([]);
  const answer = useMutation(api.drafts.answer);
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
        {(draft.stop === "unchecked" || draft.stop === "limit_all") && (
          <Safe part="meanwhile" instead={null}>
            <Meanwhile />
          </Safe>
        )}
      </main>
    );
  if (draft.step === "working")
    return (
      <main className="page narrow center" aria-live="polite">
        <Liquid state="working" />
        <h1>Finding three problems</h1>
        <Patience />
      </main>
    );
  if (draft.held) return <Held slug={slug} name={draft.held} />;
  if (posting || draft.last || !draft.three.length) return <Post slug={slug} draft={draft} />;
  const onPost = () => setPosting(true);
  if (draft.reveal) return <Reveal slug={slug} draft={draft} reveal={draft.reveal} voice={voice} onPost={onPost} />;
  const send = async (index: number, text: string, voice: Take[]) => {
    const refused = await again(() => answer({ slug, secret: mySecret(), index, text }));
    if (!refused) setVoice(voice);
    return refused;
  };
  const { next } = draft;
  if (next !== null) return <OneMore text={draft.three[next]!} onSend={(text, voice) => send(next, text, voice)} onSkip={onPost} />;
  // Theirs wasn't ready in time to be one of the three, so it's still being written.
  if (draft.helped) return <Coming onSkip={onPost} />;
  const { choose } = draft;
  return (
    <main className="page narrow">
      <Pick three={choose.map((i) => draft.three[i]!)} onSend={(i, text, voice) => send(choose[i]!, text, voice)} onSkip={onPost} />
    </main>
  );
}

/** The AI couldn't do its part, so nobody can answer theirs right now. What people said about something close doesn't need any AI. */
function Meanwhile() {
  const [text] = useState(typedBefore);
  const posts = useSearch(text)?.posts;
  return (
    <section>
      <p>
        If you need to talk to someone now, <a href="https://findahelpline.com" target="_blank" rel="noreferrer noopener">findahelpline.com</a> lists free lines.
      </p>
      {!!posts?.length && (
        <>
          <h2>What people said about something close</h2>
          <Cards posts={posts.slice(0, 3)} />
        </>
      )}
      <p>
        <a href="#/example">See how it works in an example</a>
      </p>
    </section>
  );
}

/** No AI can check it right now. It's kept and tried again without them. */
function Held({ slug, name }: { slug: string; name: string }) {
  const takeBack = useMutation(api.drafts.takeBack);
  return (
    <main className="page narrow">
      <h1>It's saved, and it goes up by itself.</h1>
      <p>Every post gets a safety check first, and that isn't working right now. We keep trying, and nobody else sees yours until it passes. You can close this page.</p>
      <p className="quiet">Search @{name} later to find it. If it can't be checked within a day, it's deleted. Any name found in the check is cut to one letter.</p>
      <div className="row">
        <a className="main" href="#/">
          Read what others asked
        </a>
        <button className="small" onClick={() => void again(() => takeBack({ slug, secret: mySecret() })).catch((error) => report("take_back_failed", error))}>
          Take it back
        </button>
      </div>
    </main>
  );
}

const STUCK_MS = 75_000;
/** Most take about ten seconds. When it's slower, it says so instead of looking stuck. When it is stuck, there's a way back. */
function Patience() {
  const [wait, setWait] = useState<"normal" | "slow" | "stuck">("normal");
  useEffect(() => {
    const slow = setTimeout(() => setWait("slow"), 13_000);
    const stuck = setTimeout(() => {
      setWait("stuck");
      report("ask_stuck");
    }, STUCK_MS);
    return () => [slow, stuck].forEach(clearTimeout);
  }, []);
  if (wait === "stuck")
    return (
      <p>
        This is taking too long. <a href="#/">Go back and ask again</a>, your words are still there.
      </p>
    );
  return <p className="quiet">{wait === "slow" ? "Almost there. This one takes a bit longer." : "This takes about ten seconds."}</p>;
}

type Send = (index: number, text: string, voice: Take[]) => Promise<keyof typeof SAY | null>;
/** Three problems. They choose one and answer it. `children` is only there while they choose. */
export function Pick({ three, filled, onSend, onSkip, children }: { three: string[]; filled?: string[]; onSend: Send; onSkip?: () => void; children?: ReactNode }) {
  const [picked, setPicked] = useState<number | null>(null);
  if (picked === null)
    return (
      <>
        {children}
        <h1>First, help one of them.</h1>
        <p className="quiet">Pick the one you'd have something to say to.</p>
        <div className="three">
          {three.map((text, i) => (
            <button key={i} className="card pool c-tide f-lava t-round drop" style={{ "--i": i } as CSSProperties} {...tilt} onClick={() => setPicked(i)}>
              <span className="words">{text}</span>
            </button>
          ))}
        </div>
        {onSkip && (
          <button className="plain more" onClick={onSkip}>
            Skip, just post mine
          </button>
        )}
      </>
    );
  return (
    <>
      <h1>What do you think?</h1>
      <div className="three">
        <div className="card pool c-tide f-lava t-round">
          <p className="words">{three[picked]}</p>
        </div>
      </div>
      <AnswerBox {...(filled ? { filled: filled[picked]! } : {})} onSend={(text, voice) => onSend(picked, text, voice)} />
      {/* Said the same way for all three, so it gives nothing away. */}
      {!filled && <p className="quiet">Your answer can go up under their question, with no name on it.</p>}
      <button className="plain more" onClick={() => setPicked(null)}>
        Pick a different one
      </button>
    </>
  );
}

/** After helping a real person. The one they get now is their own, and it doesn't say so until they've answered. */
function OneMore({ text, onSend, onSkip }: { text: string; onSend: (text: string, voice: Take[]) => ReturnType<Send>; onSkip: () => void }) {
  return (
    <main className="page narrow">
      <h1>Got one more in you?</h1>
      <p className="quiet">Your answer is in. What do you think about this one?</p>
      <div className="three">
        <div className="card pool c-tide f-lava t-round drop">
          <p className="words">{text}</p>
        </div>
      </div>
      <AnswerBox onSend={onSend} />
      <button className="plain more" onClick={onSkip}>
        Skip, just post mine
      </button>
    </main>
  );
}

/** They answered faster than the next one could be found. */
function Coming({ onSkip }: { onSkip: () => void }) {
  return (
    <main className="page narrow center" aria-live="polite">
      <Liquid state="working" />
      <h1>Your answer is in.</h1>
      <p className="quiet">One more is on its way.</p>
      <button className="plain more" onClick={onSkip}>
        Skip, just post mine
      </button>
    </main>
  );
}

/** What other people said to a question. */
function Said({ post, title }: { post: string | null; title: string }) {
  const found = useThread(post);
  const thread = found === "mature" ? null : found;
  if (!thread) return null;
  return (
    <section>
      <h2>{title}</h2>
      <p className="quiet">{thread.text}</p>
      <Summary thread={thread} />
      <Answers thread={thread} most={4} />
      <p>
        <a href={`#/q/${thread.id}`}>See the whole thread</a>
      </p>
    </section>
  );
}

/** Plays what they said, from this tab's memory. `heard` is how many of the words have been played, or null when it isn't playing. */
function useVoice(takes: Take[]) {
  const player = useRef<HTMLAudioElement | null>(null);
  const [heard, setHeard] = useState<number | null>(null);
  const reading = useReading();
  const stop = () => {
    const was = player.current;
    player.current = null;
    was?.pause();
    if (was) URL.revokeObjectURL(was.src);
    setHeard(null);
  };
  useEffect(() => stop, []);
  useEffect(() => {
    if (reading) stop();
  }, [reading]);
  function play(i = 0, before = 0) {
    stop();
    hush();
    const take = takes[i];
    if (!take) return;
    const audio = new Audio(URL.createObjectURL(take.sound));
    player.current = audio;
    setHeard(before);
    // The page follows the sound itself, so the words stay with it however slowly it starts.
    const timer = setInterval(() => {
      if (player.current !== audio) return clearInterval(timer);
      setHeard(before + take.words.filter((w) => w.at <= audio.currentTime * 1000 + 60).length);
    }, 60);
    // They may have stopped and started talking more than once.
    audio.onended = audio.onerror = () => player.current === audio && play(i + 1, before + take.words.length);
    audio.play().catch((error) => {
      if (player.current !== audio) return; // They pressed stop.
      report("replay_failed", error);
      stop();
    });
  }
  return { heard, toggle: () => (heard === null ? play() : stop()) };
}

const TURN_MS = 1100;
/** Their own problem with what they just said to do about it. It starts as the disguise they answered and turns into theirs. */
export function Mirror({ problem, disguise, advice, yours, note, swaps = [], same = false, picked = false, elsewhere = false, voice = [] }: { problem: string; disguise: string; advice: string; yours?: string | null; note?: string; swaps?: { theirs: string; became: string }[]; /** The app checked that the disguise asks for the same decision. */ same?: boolean; /** It's a letter written ahead of time, so AI hid nothing. */ picked?: boolean; /** They said it to someone else, not to this one. */ elsewhere?: boolean; voice?: Take[] }) {
  const [own, setOwn] = useState(false);
  const { heard, toggle } = useVoice(voice);
  const words = voice.flatMap((take) => take.words);
  useEffect(() => {
    const timer = setTimeout(() => setOwn(true), TURN_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className="mirror">
      <section>
        <h2>{own ? "What you asked" : "What you saw"}</h2>
        <button type="button" className={own ? "turn own" : "turn"} aria-label={own ? `${problem} Show the one you answered` : `${disguise} Show what you asked`} onClick={() => setOwn(!own)}>
          <span className="pool c-tide f-lava words">{disguise}</span>
          <span className="pool c-honey f-lava words">{problem}</span>
        </button>
        <p className="quiet">{!own ? "Tap it to see yours." : picked ? "Tap it to see the one you answered." : "Tap it to see how we hid it."}</p>
      </section>
      <section>
        <h2>{elsewhere ? "What you said" : own ? "What you told yourself" : "What you told them"}</h2>
        <blockquote className={heard === null ? "own-advice" : "own-advice talking"}>
          {heard === null || !words.length
            ? advice
            : words.map((word, i) => (
                <span key={i} className={i < heard ? "said" : undefined}>
                  {word.text}{" "}
                </span>
              ))}
        </blockquote>
        {yours && own && (
          <div className="yours">
            <h3>For yours, that means</h3>
            <p>{yours}</p>
            {note && <p className="quiet">{note}</p>}
          </div>
        )}
        {voice.length > 0 && (
          <button type="button" className="main speak" onClick={toggle}>
            {heard === null && <PlayIcon />}
            {heard === null ? "Hear yourself say it" : "Stop"}
          </button>
        )}
      </section>
      {swaps.length > 0 && (
        <details className="swaps">
          <summary>See what changed</summary>
          <dl>
            {swaps.map(({ theirs, became }, i) => (
              <div key={i}>
                <dt>
                  <span className="quiet">Yours</span> {theirs}
                </dt>
                <dd>
                  <span className="quiet">Became</span> {became}
                </dd>
              </div>
            ))}
          </dl>
          <p className="quiet">{same ? "The life is different. What you had to decide is the same." : "The life is different."}</p>
        </details>
      )}
    </div>
  );
}

const ASKED = [
  { about: "coming", ask: "Did you see it coming?" },
  { about: "fits", ask: "Does your advice fit?" },
] as const;
/** Two questions with one tap each. Only how many people said what is kept. */
function Proof({ slug, said }: { slug: string; said: Draft["said"] }) {
  const tell = useMutation(api.drafts.tell);
  const [tapped, setTapped] = useState<{ coming?: boolean; fits?: boolean }>({});
  return (
    <section className="proof" aria-label="Two quick questions">
      {ASKED.map(({ about, ask }) => {
        const answer = said?.[about] ?? tapped[about];
        return (
          <div className="row" key={about}>
            <span>{ask}</span>
            {[true, false].map((yes) => (
              <button
                key={String(yes)}
                type="button"
                className="small"
                aria-pressed={answer === yes}
                disabled={answer !== undefined}
                onClick={() => {
                  setTapped((was) => ({ ...was, [about]: yes }));
                  void again(() => tell({ slug, secret: mySecret(), about, yes })).catch((error) => report("tell_failed", error));
                }}
              >
                {yes ? "Yes" : "No"}
              </button>
            ))}
          </div>
        );
      })}
      <p className="quiet">We only count the taps.</p>
    </section>
  );
}

function Reveal({ slug, draft, reveal, voice, onPost }: { slug: string; draft: Draft; reveal: NonNullable<Draft["reveal"]>; voice: Take[]; onPost: () => void }) {
  const others = reveal.mine.length - 1;
  const all = reveal.mine.length === draft.three.length;
  // They answered someone else's, and theirs was next to it all along. That one is what turns over, so nobody misses it.
  const missed = reveal.real ? reveal.mine.find((i) => draft.choose.includes(i)) : undefined;
  const sent = reveal.starter ? "You answered a real question from Stack Exchange, and your answer goes up under it here. " : "Your answer goes to the person who asked. ";
  return (
    <main className="page narrow">
      <h1>{missed !== undefined ? "One of the others was you." : reveal.real ? "Now try it on yours." : reveal.backup ? "That one was picked for you." : !all ? "That one was yours." : draft.three.length === 3 ? "All three were yours." : "Both were yours."}</h1>
      <p>
        {reveal.plain ? "You answered a real question. Your answer goes up under it once it passes the safety check. Here it is next to your own problem. " : reveal.real ? `${sent}${reveal.sure ? "The same advice can help with yours." : "Here it is next to your own problem."} ` : reveal.backup ? "It's a letter we made up for this app, and the same advice can help with yours. No real person sent it. " : all ? "We hid yours in other lives. " : "We hid it in someone else's life. "}
        See if your own advice fits.{reveal.real && reveal.letter ? " One of the others was a letter we made up for this app." : ""}{!reveal.real && !all && others ? " One of the others was yours too." : ""}
      </p>
      <Mirror problem={draft.text} disguise={draft.three[missed ?? reveal.index]!} advice={reveal.advice} yours={reveal.yours} note="Your answer, put into your own problem." swaps={reveal.swaps} same={reveal.fits} picked={reveal.backup || (reveal.real && missed === undefined)} elsewhere={reveal.real} voice={voice} />
      <div className="row">
        <button className="main" onClick={onPost}>
          Now post yours
        </button>
        <Invite />
      </div>
      {!reveal.real && <Proof slug={slug} said={draft.said} />}
      {reveal.reading.length > 0 && (
        <section className="reading">
          <h2>Worth reading</h2>
          <ul>
            {reveal.reading.map((link) => (
              <li key={link.url}>
                <a href={link.url} target="_blank" rel="noreferrer noopener">
                  {link.title}
                  <span>{link.site}</span>
                </a>
              </li>
            ))}
          </ul>
          <p className="quiet">Found with Firecrawl for this kind of problem. It never saw your words.</p>
        </section>
      )}
      <Live />
      <Said post={reveal.post} title={reveal.plain ? "What everyone else said" : draft.helped ? "What everyone else said to the other one" : "What people said about something close"} />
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
  /** They want the names we found to stay. */
  const [keep, setKeep] = useState(false);
  // After pressing Post it can come back with a name cut that they typed in later.
  const before = useRef(draft.text);
  useEffect(() => {
    if (before.current === draft.text) return;
    before.current = draft.text;
    setOwn(draft.text);
    setTitle(draft.title);
    setWantsAi(false);
    setKeep(false);
  }, [draft.text, draft.title]);
  const { names } = draft;
  const back = (from: string) => names.reduce((said, name) => said.replaceAll(initials(name), name), from);
  function keepNames(stay: boolean) {
    setKeep(stay);
    // What they typed comes back as it was. If they changed something since, only the names do.
    setOwn(stay ? (own === draft.text ? draft.typed : back(own)) : own === draft.typed ? draft.text : names.reduce((said, name) => said.replaceAll(name, initials(name)), own));
    setTitle(stay ? back(title) : title === back(draft.title) ? draft.title : names.reduce((said, name) => said.replaceAll(name, initials(name)), title));
  }
  const [name, setName] = useState(() => draft.last?.name ?? suggestName());
  const [look, setLook] = useState<Look>(() => draft.last?.look ?? surprise());
  /** Empty until they pick a tag themselves. Until then the AI's is used. */
  const [topic, setTopic] = useState<Topic | null>(null);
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
      const result = await publish({ slug, secret: mySecret(), title, text, name, look, ...(topic ? { topic } : {}), ...(keep && !isAi ? { keep } : {}) });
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
                void askReword({ slug, secret: mySecret() }).catch((error) => {
                  report("reword_failed", error);
                  setWantsAi(false);
                  setProblem("offline");
                });
              }}
            />
            <span>Reworded</span>
          </label>
        </fieldset>
        <p className="quiet" role="status">
          {rewording
            ? "Rewording it. This takes a few seconds."
            : isAi
              ? "Harder to recognize as you. Check that it still says what you meant."
              : wantsAi
                ? "We couldn't reword it this time, so these are still your words."
                : `${draft.unchecked ? "It gets a safety check before anyone else sees it. " : ""}People who know you might recognize how you write.`}
        </p>
        <Dress title={title} setTitle={setTitle} text={text} setText={isAi ? setEdited : setOwn} look={look} setLook={setLook} topic={topic ?? draft.topic} setTopic={setTopic} busy={rewording} />
        <label className="name">
          <span>Name</span>
          <input value={name} maxLength={24} autoCapitalize="none" autoComplete="off" spellCheck={false} onChange={(e) => setName(e.target.value)} />
        </label>
        <p className="quiet">{draft.unchecked ? "The title is the start of what you wrote. Leave it and you get a better one." : "You can change the title."} Search @{name || "name"} any time to find this again. Anyone who knows the name can too, so don't use your real one.</p>
        {names.length > 0 && !isAi && (
          <div className="found" role="status">
            <p>
              {keep ? (
                <>You're keeping {names.join(", ")}. Everyone will see it.</>
              ) : (
                <>
                  We're replacing {names.length > 1 ? "names" : "a name"} we found. {names.map((n) => `${n} becomes ${initials(n)}`).join(", ")}
                </>
              )}
            </p>
            <button type="button" className="small" disabled={waiting} onClick={() => keepNames(!keep)}>
              {keep ? "Replace it" : names.length > 1 ? "No, keep them" : "No, keep it"}
            </button>
          </div>
        )}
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
