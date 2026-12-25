import { useEffect, useSyncExternalStore } from "react";
import { isTopic } from "../shared/topics";
import { Ask } from "./Ask";
import { Example } from "./Example";
import { Home } from "./Home";
import { About, Key, Mine, Person, Settings, Yours } from "./Pages";
import { Thread } from "./Thread";
import { Toasts } from "./Toast";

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
  if (kind === "about") return <About />;
  return <Home topic={kind === "t" && isTopic(id) ? id : null} />;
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
          <a href="#/yours">Yours</a>
          <a href="#/settings">Settings</a>
          <a href="#/about">About</a>
        </nav>
      </header>
      <Page hash={hash} />
      <Toasts />
    </>
  );
}
