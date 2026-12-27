import { useQuery } from "convex/react";
import { useEffect, useRef, useState } from "react";
import { api } from "../convex/_generated/api";
import { Cards } from "./Card";
import { keepPostKey, mySecret, privateLink, useKey as keepKey } from "./ids";
import { showMature, useMature } from "./mature";
import { Safe } from "./Safe";
import { useSeen } from "./unread";

export function Person({ name }: { name: string }) {
  const posts = useQuery(api.posts.byName, { name, mature: useMature() });
  return (
    <main className="page" aria-busy={posts === undefined}>
      <h1>@{name}</h1>
      {posts && (posts.length ? <Cards posts={posts} /> : <p className="quiet">Nothing posted under this name.</p>)}
    </main>
  );
}

export function Yours() {
  const posts = useQuery(api.posts.mine, { secret: mySecret() });
  const seen = useSeen();
  const hidden = posts?.filter((p) => p.hidden) ?? [];
  return (
    <main className="page" aria-busy={posts === undefined}>
      <h1>Your questions</h1>
      {posts && (posts.length ? <Cards posts={posts.filter((p) => !p.hidden)} seen={seen} /> : <p className="quiet">Questions you post from this browser show up here.</p>)}
      {hidden.length > 0 && (
        <section>
          <h2>Hidden after several reports</h2>
          <p className="quiet">Only you can see these. Open one to delete it.</p>
          <Cards posts={hidden} />
        </section>
      )}
      <p className="quiet">On another phone or computer? Get your private link in <a href="#/settings">Settings</a>.</p>
    </main>
  );
}

export function Settings() {
  const mature = useMature();
  /** Turning it on asks one thing first. Turning it off never does. */
  const [asking, setAsking] = useState(false);
  const [copied, setCopied] = useState(false);
  return (
    <main className="page narrow">
      <h1>Settings</h1>
      <section className="summary">
        <label className="switch">
          Show mature content
          <input type="checkbox" role="switch" checked={mature} onChange={() => (mature ? showMature(false) : setAsking(true))} />
        </label>
        <p className="quiet">Questions and answers that mention things like sex, drugs, drinking or gambling. They're off unless you turn them on.</p>
        {asking && !mature && (
          <div className="row" role="group" aria-label="Are you 18 or older?">
            <strong className="wide">Are you 18 or older?</strong>
            <button
              className="small"
              autoFocus
              onClick={() => {
                showMature(true);
                setAsking(false);
              }}
            >
              Yes, show them
            </button>
            <button className="small" onClick={() => setAsking(false)}>
              No
            </button>
          </div>
        )}
      </section>
      <section className="summary">
        <h2>Use another phone</h2>
        <p>This private link lets you open and delete your questions anywhere. Anyone who has it can too, so keep it to yourself.</p>
        <button
          className="small"
          onClick={() =>
            navigator.clipboard.writeText(privateLink()).then(
              () => setCopied(true),
              () => setCopied(false),
            )
          }
        >
          {copied ? "Copied" : "Copy private link"}
        </button>
      </section>
    </main>
  );
}

/** Opens one post from its private link. The key leaves the address, so copying the address later can't give it away. */
export function Mine({ id, value }: { id: string; value: string }) {
  const [bad, setBad] = useState(false);
  useEffect(() => {
    if (keepPostKey(id, value)) location.replace(`#/q/${id}`);
    else setBad(true);
  }, [id, value]);
  return (
    <main className="page narrow" aria-busy={!bad}>
      {bad && (
        <>
          <h1>That link doesn't work.</h1>
          <p>Part of it may be missing. <a href={`#/q/${id}`}>Open the post without it</a></p>
        </>
      )}
    </main>
  );
}

export function Key({ value }: { value: string }) {
  const [bad, setBad] = useState(false);
  return (
    <main className="page narrow">
      <h1>{bad ? "That link doesn't work." : "Open your questions here?"}</h1>
      {bad ? (
        <p>Copy it again from the phone or computer you posted from.</p>
      ) : (
        <>
          <p>Only do this with your own link, on your own device. It replaces the questions tied to this browser now.</p>
          <button
            className="main"
            onClick={() => {
              // Replaces this address, so the private key doesn't stay in the browser's history.
              if (keepKey(value)) location.replace("#/yours");
              else setBad(true);
            }}
          >
            Yes, it's mine
          </button>
        </>
      )}
    </main>
  );
}

/** One point: a few big words with a card's pattern inside the letters, then a plain line. */
function Point({ look, words, children }: { look: string; words: string; children: string }) {
  return (
    <div>
      <h3 className={`print ${look}`}>{words}</h3>
      <p>{children}</p>
    </div>
  );
}

/**
 * Plays by itself, with sound when the browser allows it. Many only allow that after a tap, so then it plays silently
 * and offers the sound. It comes from our own site, so no video service sees who watches.
 */
function Trailer() {
  const video = useRef<HTMLVideoElement>(null);
  const [silent, setSilent] = useState(false);
  const [broke, setBroke] = useState(false);
  useEffect(() => {
    const el = video.current;
    // Someone who turned motion off starts it themselves.
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.play().catch((error: unknown) => {
      if (!(error instanceof DOMException) || error.name !== "NotAllowedError") return;
      el.muted = true;
      setSilent(true);
      // Some phones on low battery refuse this too. The play button is still there.
      el.play().catch(() => {});
    });
    return () => el.pause();
  }, []);
  if (broke) return null;
  return (
    <div className="trailer">
      <video
        ref={video}
        src="/trailer.mp4"
        poster="/trailer.jpg"
        controls
        playsInline
        aria-label="One minute trailer for WDYT"
        onVolumeChange={(e) => !e.currentTarget.muted && setSilent(false)}
        onError={() => setBroke(true)}
      />
      {silent && (
        <button
          className="main"
          onClick={() => {
            const el = video.current;
            if (!el) return;
            el.muted = false;
            el.currentTime = 0;
            el.play().catch(() => {});
          }}
        >
          Turn on sound
        </button>
      )}
    </div>
  );
}

/** `at` is the part to open at, for links that go straight to it. */
export function About({ at }: { at: string }) {
  const kept = useRef<HTMLElement>(null);
  useEffect(() => {
    if (at !== "kept") return;
    // After the page has gone to the top, as it does for every new page.
    const timer = setTimeout(() => {
      kept.current?.scrollIntoView();
      kept.current?.querySelector("h2")?.focus({ preventScroll: true });
    });
    return () => clearTimeout(timer);
  }, [at]);
  return (
    <main className="page about">
      <section>
        <h1>What are we?</h1>
        <p>WDYT is short for what do you think. It's a place to ask what you can't ask out loud. No login and no real name.</p>
        <Safe part="trailer">
          <Trailer />
        </Safe>
      </section>
      <section>
        <h2>Inspired by research</h2>
        <div className="points">
          <Point look="c-honey p-ripple" words="Solomon's paradox">
            In studies, people reasoned more wisely about other people's problems than their own.
          </Point>
          <Point look="c-mint p-waves" words="Helping helps you">
            People who were struggling felt more motivated after giving advice than after getting it.
          </Point>
        </div>
        <p className="quiet">The first effect is modest, and this app itself hasn't been tested in a study.</p>
      </section>
      <section>
        <h2>So we built it into the app</h2>
        <div className="points">
          <Point look="c-rose p-bubbles" words="Help someone first">
            We go through other people's posts and look for ones where the same advice would help you too. You see three problems, pick one and answer it. What you tell them might be the answer to yours.
          </Point>
        </div>
        <details>
          <summary>Spoiler: how the twist works</summary>
          <div className="points">
            <Point look="c-lilac p-lava" words="It might be you">
              One of the three can secretly be your own problem, told like it happened to someone else. You find out after you answer. The others are usually posts from real people. If you pick one of those, your answer goes up under their question, and you still see what it means for yours.
            </Point>
            <Point look="c-sky p-ripple" words="People first">
              The answers on here come from people, never from AI. AI stays in the back. It hides your problem, checks that posts are safe, says your advice for your own problem and sums up what people said. If it can't hide yours, you may get a letter we made up, and we tell you right after. If AI is down, our own matching finds you three real posts without it.
            </Point>
          </div>
        </details>
      </section>
      <section>
        <h2>Your words stay yours</h2>
        <div className="points big">
          <Point look="c-mint p-lava" words="Anonymous">
            No login, email, phone or real name. We cut every name we spot in your story down to one letter and show you before it goes up. You can say no.
          </Point>
          <Point look="c-lilac p-waves" words="Private">
            Only what you approve goes public, and you can edit or delete it anytime. Anything you don't post is gone within a day.
          </Point>
          <Point look="c-rose p-rain" words="Free">
            No price, no ads and no card. Just ask.
          </Point>
        </div>
        <p className="quiet">Leave out anything that would point to you, since someone could still recognize a story. Answers come from strangers and aren't professional advice.</p>
      </section>
      <section ref={kept} className="kept">
        <h2 tabIndex={-1}>What we keep and what we delete</h2>
        <div className="points">
          <div>
            <h3>We keep</h3>
            <ul>
              <li>Questions and answers you post, until you delete them</li>
              <li>The made up name you post with. It stays taken, so nobody else can post as you</li>
              <li>Your votes and reports, so nobody counts twice</li>
              <li>How many people tapped yes or no on the two questions after the surprise. Only the totals</li>
              <li>A scrambled code that shows a post is yours, so only you can change it</li>
            </ul>
          </div>
          <div>
            <h3>We delete</h3>
            <ul>
              <li>Anything you type and don't post, within a day</li>
              <li>What you told yourself, within a day, or about a minute after you post</li>
              <li>An answer that didn't pass the check, within a day</li>
              <li>A post you delete, right away, with its answers and votes</li>
            </ul>
          </div>
          <div>
            <h3>We never save</h3>
            <ul>
              <li>Your real name, email or phone. We don't ask</li>
              <li>Your internet address. We only use a scrambled code to stop spam, and it stops working the next day</li>
              <li>The sound of your voice. It goes to AssemblyAI to be typed out and never to our server</li>
            </ul>
          </div>
        </div>
      </section>
      <section>
        <h2>Why not a friend, Google, Reddit or a chat AI?</h2>
        <div className="points">
          <Point look="c-rose p-waves" words="No sides">
            You can't tell a friend everything, and a friend might agree with you just because it's you. Sometimes you need an honest opinion from someone who doesn't know you.
          </Point>
          <Point look="c-sky p-ripple" words="Real people">
            Google finds pages written for everybody. Here people answer the thing you're stuck on.
          </Point>
          <Point look="c-coral p-rain" words="No account">
            On Reddit you need one to post, and then you wait. Here you just type, and similar answers show up right away.
          </Point>
          <Point look="c-honey p-bubbles" words="Many voices">
            A chat AI is one voice, and it often just agrees with you. Here AI sums up what people said but never writes the answers.
          </Point>
        </div>
      </section>
      <section>
        <details>
          <summary>The studies</summary>
          <ul>
            <li>
              <a href="https://doi.org/10.1177/0956797614535400" rel="noreferrer">Grossmann and Kross, 2014</a>. Wiser about others' problems than their own.
            </li>
            <li>
              <a href="https://doi.org/10.3389/fpsyg.2023.1181187" rel="noreferrer">Lin, Zheng and Wang, 2023</a>. A review of six studies found a small effect.
            </li>
            <li>
              <a href="https://doi.org/10.1177/0956797618795472" rel="noreferrer">Eskreis-Winkler, Fishbach and Duckworth, 2018</a>. Giving advice motivated the giver.
            </li>
          </ul>
        </details>
        <details>
          <summary>Privacy and rules</summary>
          <ul>
            <li>Your words go to AI at Cloudflare to find similar questions while you type, and to check that they're safe when you ask. If that AI is down, a backup called Firecrawl does the check. Your words stay as they are unless you ask for a reword.</li>
            <li>If you talk instead of typing, the sound goes from your browser to AssemblyAI to be turned into text. It never reaches our server. When you answer one of the three out loud, this tab also keeps the sound so you can hear yourself after. It's gone when you leave the page.</li>
            <li>If you press the speaker, AssemblyAI reads that question or answer out loud. It only gets words that are already public, and we don't keep the sound.</li>
            <li>After the surprise, Firecrawl's search finds two things worth reading. It only gets our own fixed words for the kind of problem, like "how to bring up a problem with someone". It never gets yours, and the links only come from a short list of sites we trust.</li>
            <li>You can ask about almost anything. We only stop violence, hate and rage, and when someone sounds like they're in danger we point them to people who can help.</li>
            <li>
              Things like sex, drugs, drinking or gambling are marked Mature. They're off unless you say you're 18 or older and turn them on in <a href="#/settings">Settings</a>. Even then they only reach the main page when enough people upvote them.
            </li>
            <li>To stop spam, we count how much comes from one internet connection in a day. We never store the address, only a scrambled code that stops working the next day.</li>
            <li>If something breaks, Sentry gets the kind of error and where in our code it happened. It never gets your words or where you are.</li>
          </ul>
        </details>
        <details>
          <summary>Starter questions</summary>
          <p>Questions marked Starter are excerpts from real posts on Stack Exchange, used under its open license. We kept only some of the sentences, cut first names down to one letter and added the titles. Each one links to its writer and the full post.</p>
        </details>
        <p className="quiet">Built with Convex, AssemblyAI, Firecrawl and Sentry.</p>
      </section>
    </main>
  );
}
