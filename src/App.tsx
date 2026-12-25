import { useEffect, useSyncExternalStore } from "react";
import { api } from "../convex/_generated/api";
import { isTopic, MISC } from "../shared/topics";
import { Ask } from "./Ask";
import { Example } from "./Example";
import { Home } from "./Home";
import { mySecret } from "./ids";
import { Count } from "./Live";
import { About, Key, Mine, Person, Settings, Yours } from "./Pages";
import { Offline, Safe, useExtra } from "./Safe";
import { Thread } from "./Thread";
import { Toasts } from "./Toast";
import { unread, useSeen } from "./unread";

const useHash = () =>
  useSyncExternalStore(
    (changed) => {
      addEventListener("hashchange", changed);
      return () => removeEventListener("hashchange", changed);
    },
    () => location.hash,
  );

function decode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function Page({ hash }: { hash: string }) {
  const [, kind = "", value = "", more = ""] = hash.split("/");
  const id = decode(value);
  if (kind === "q" && id) return <Thread key={id} id={id} />;
  if (kind === "ask" && id) return <Ask key={id} slug={id} />;
  if (kind === "u" && id) return <Person key={id} name={id} />;
  if (kind === "mine" && id) return <Mine key={hash} id={id} value={more} />;
  if (kind === "key" && id) return <Key key={id} value={id} />;
  if (kind === "example") return <Example />;
  if (kind === "yours") return <Yours />;
  if (kind === "settings") return <Settings />;
  if (kind === "about") return <About at={value} />;
  return <Home topic={kind === "t" && (isTopic(id) || id === MISC) ? id : null} />;
}

const TITLE = document.title;
/** Answers you haven't read yet, on every page and in the tab. Convex sends them as they come in, so there's no login or email. */
function YoursLink() {
  const posts = useExtra(api.posts.mine, { secret: mySecret() });
  const seen = useSeen();
  const news = posts?.reduce((sum, p) => sum + (p.hidden ? 0 : unread(p, seen)), 0) ?? 0;
  useEffect(() => {
    document.title = news ? `(${news}) ${TITLE}` : TITLE;
  }, [news]);
  return (
    <a href="#/yours" aria-label={news ? `Yours, ${news} new ${news === 1 ? "answer" : "answers"}` : undefined}>
      Yours
      {news > 0 && (
        <span className="new">
          <Count n={news} />
        </span>
      )}
    </a>
  );
}

export function App() {
  const hash = useHash();
  const place = hash.startsWith("#/t/") ? "#/" : hash;
  useEffect(() => void scrollTo({ top: 0 }), [place]);
  return (
    <>
      <header className="top">
        <a className="mark" href="#/">
          Asking for a friend
        </a>
        <nav>
          <Safe part="yours" instead={<a href="#/yours">Yours</a>}>
            <YoursLink />
          </Safe>
          <a href="#/settings">Settings</a>
          <a href="#/about">About</a>
        </nav>
      </header>
      <Offline />
      <Safe
        part="page"
        at={hash}
        instead={
          <main className="page narrow">
            <h1>This page didn't load.</h1>
            <p>It tries again by itself in a moment. The rest still works.</p>
            <p>
              <a href="#/">Go to the questions</a>
            </p>
          </main>
        }
      >
        <Page hash={hash} />
      </Safe>
      <footer className="foot">
        <a href="#/about/kept">What we keep and what we delete</a>
      </footer>
      <Safe part="toasts">
        <Toasts />
      </Safe>
    </>
  );
}
