import { useQuery } from "convex/react";
import { useEffect, useRef, useState } from "react";
import { api } from "../convex/_generated/api";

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

/** How often someone found out it was their own. Convex sends the new number to every open page. It doesn't give the ending away. */
export function Live() {
  const now = useQuery(api.live.reveals, {});
  const [clock, setClock] = useState(Date.now);
  useEffect(() => {
    setClock(Date.now());
    const timer = setInterval(() => setClock(Date.now()), 20_000);
    return () => clearInterval(timer);
  }, [now?.last]);
  if (!now) return <p className="live" />;
  const since = now.last === null ? Infinity : Math.max(0, clock - now.last);
  return (
    <p className="live">
      <i aria-hidden="true" />
      {now.count === 0 ? (
        "No surprise endings yet. Yours could be the first."
      ) : (
        <span>
          <Count n={now.count} /> surprise {now.count === 1 ? "ending" : "endings"} so far{since < 86_400_000 && `, the last one ${ago(since)}`}
        </span>
      )}
    </p>
  );
}
