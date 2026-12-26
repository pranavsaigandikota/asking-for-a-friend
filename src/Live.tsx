import { useEffect, useRef, useState } from "react";
import { api } from "../convex/_generated/api";
import { useExtra } from "./Safe";

/** A number that jumps when it changes while you're looking at it. */
export function Count({ n }: { n: number }) {
  const first = useRef(n);
  if (first.current !== n) first.current = NaN;
  return (
    <span key={n} className={Number.isNaN(first.current) ? "count jump" : "count"}>
      {n}
    </span>
  );
}

const ago = (ms: number) => {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return minutes === 1 ? "a minute ago" : `${minutes} minutes ago`;
  const hours = Math.floor(minutes / 60);
  return hours === 1 ? "an hour ago" : `${hours} hours ago`;
};

const NEWS_MS = 9000;
const SHOW_COUNT_FROM = 25;
/** An answer that came in while this page was open. Never an old one, and nothing when nothing happened. */
function useNews() {
  const latest = useExtra(api.live.latest, {});
  const [news, setNews] = useState<typeof latest>(null);
  /** The newest one that was already there. */
  const seen = useRef<number | null>(null);
  useEffect(() => {
    if (latest === undefined) return;
    const at = latest?.at ?? 0;
    const isNew = seen.current !== null && at > seen.current;
    seen.current = Math.max(seen.current ?? 0, at);
    if (isNew) setNews(latest);
  }, [latest]);
  useEffect(() => {
    if (!news) return;
    const timer = setTimeout(() => setNews(null), NEWS_MS);
    return () => clearTimeout(timer);
  }, [news]);
  return news;
}

/**
 * What's happening right now. Convex sends it to every open page, so nobody has to reload. It's how often someone found
 * out it was their own, without giving the ending away, and for a moment each new answer. Empty when there's nothing to say.
 */
export function Live() {
  const news = useNews();
  const now = useExtra(api.live.reveals, {});
  const [clock, setClock] = useState(Date.now);
  useEffect(() => {
    setClock(Date.now());
    const timer = setInterval(() => setClock(Date.now()), 20_000);
    return () => clearInterval(timer);
  }, [now?.last]);
  if (news)
    return (
      <p className="live">
        <a key={news.at} className="news" href={`#/q/${news.post}`}>
          Someone just answered “{news.title}”
        </a>
      </p>
    );
  // Whether people saw it coming says more than a small number, so that goes first once enough have answered.
  if (now?.coming)
    return (
      <p className="live">
        <span>
          <Count n={now.coming.of - now.coming.yes} /> of {now.coming.of} didn't see it coming
        </span>
      </p>
    );
  // A handful would only show how new this is.
  if (!now || now.count < SHOW_COUNT_FROM) return <p className="live" />;
  const since = now.last === null ? Infinity : Math.max(0, clock - now.last);
  return (
    <p className="live">
      <span>
        <Count n={now.count} /> surprise {now.count === 1 ? "ending" : "endings"} so far{since < 86_400_000 && <span className="when">, the last one {ago(since)}</span>}
      </span>
    </p>
  );
}
