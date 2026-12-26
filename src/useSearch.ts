import { useAction } from "convex/react";
import { useEffect, useRef, useState } from "react";
import { api } from "../convex/_generated/api";
import type { Results } from "../convex/search";
import { words } from "../shared/words";
import { useMature } from "./mature";
import { mySecret } from "./ids";
import { report } from "./report";
import { useExtra } from "./Safe";

/** Word matches appear while you type. When you pause, matches by meaning take over. `looking` is until the first of them is here. */
export function useSearch(text: string): (Results & { looking?: boolean }) | null {
  const typed = text.trim();
  const mature = useMature();
  // Waits for a gap between letters, so a long question isn't dozens of searches.
  const [settled, setSettled] = useState(typed);
  useEffect(() => {
    const wait = setTimeout(() => setSettled(typed), 150);
    return () => clearTimeout(wait);
  }, [typed]);
  const instant = useExtra(api.search.instant, settled.length >= 3 ? { text: settled, mature } : "skip");
  const byMeaning = useAction(api.search.meaning);
  const [close, setClose] = useState<(Results & { for: string }) | null>(null);
  const last = useRef<Results & { looking?: boolean }>({ close: false, posts: [], looking: true });
  /** Searches by meaning that came back with nothing, so the page stops saying it's still looking. */
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  const gaveUp = (text: string) => setFailed((was) => new Set([...was].slice(-20)).add(text));

  useEffect(() => {
    if (words(typed).length < 3) return;
    let stale = false;
    const wait = setTimeout(() => {
      byMeaning({ text: typed, secret: mySecret(), mature }).then(
        (found) => {
          if (stale) return;
          if (found) setClose({ for: typed, ...found });
          else gaveUp(typed);
        },
        // The word matches are already on the page.
        (error) => {
          report("search_failed", error);
          if (!stale) gaveUp(typed);
        },
      );
    }, 550);
    return () => {
      stale = true;
      clearTimeout(wait);
    };
  }, [typed, mature, byMeaning]);

  if (typed.length < 3) return null;
  if (close?.for === typed) return (last.current = close);
  // Sharing a word doesn't make two problems alike. Only the search by meaning may say that someone asked something like this.
  if (instant) last.current = { close: false, posts: instant, looking: words(typed).length >= 3 && !failed.has(typed) };
  return last.current;
}
