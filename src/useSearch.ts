import { useAction, useQuery } from "convex/react";
import { useEffect, useRef, useState } from "react";
import { api } from "../convex/_generated/api";
import type { Results } from "../convex/search";
import { words } from "../shared/words";
import { useMature } from "./mature";
import { mySecret } from "./ids";
import { report } from "./report";

/** Word matches appear while you type. When you pause, matches by meaning take over. */
export function useSearch(text: string): Results | null {
  const typed = text.trim();
  const mature = useMature();
  // Waits for a gap between letters, so a long question isn't dozens of searches.
  const [settled, setSettled] = useState(typed);
  useEffect(() => {
    const wait = setTimeout(() => setSettled(typed), 150);
    return () => clearTimeout(wait);
  }, [typed]);
  const instant = useQuery(api.search.instant, settled.length >= 3 ? { text: settled, mature } : "skip");
  const byMeaning = useAction(api.search.meaning);
  const [close, setClose] = useState<(Results & { for: string }) | null>(null);
  const last = useRef<Results>({ close: false, posts: [] });

  useEffect(() => {
    if (words(typed).length < 3) return;
    let stale = false;
    const wait = setTimeout(() => {
      byMeaning({ text: typed, secret: mySecret(), mature }).then(
        (found) => !stale && found && setClose({ for: typed, ...found }),
        // The word matches are already on the page.
        (error) => report("search_failed", error),
      );
    }, 550);
    return () => {
      stale = true;
      clearTimeout(wait);
    };
  }, [typed, mature, byMeaning]);

  if (typed.length < 3) return null;
  if (close?.for === typed) return (last.current = close);
  if (instant) last.current = { close: instant.length > 0, posts: instant };
  return last.current;
}
