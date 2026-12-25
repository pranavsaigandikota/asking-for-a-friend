import { useSyncExternalStore } from "react";

/** How many answers you've already seen on each of your own posts. It stays in this browser. */
type Seen = Readonly<Record<string, number>>;
let seen: Seen | undefined;
const listeners = new Set<() => void>();
const tellAll = () => listeners.forEach((changed) => changed());

function load(): Seen {
  if (seen) return seen;
  try {
    seen = (JSON.parse(localStorage.getItem("seen") ?? "{}") as Seen | null) ?? {};
  } catch {
    seen = {};
  }
  return seen;
}

/** Opening the post in one tab clears the number in the others. */
addEventListener("storage", (e) => {
  if (e.key !== "seen") return;
  seen = undefined;
  tellAll();
});

export const useSeen = () =>
  useSyncExternalStore((changed) => {
    listeners.add(changed);
    return () => listeners.delete(changed);
  }, load);

type Post = { id: string; answers: number };
export const unread = (post: Post, seen: Seen) => Math.max(0, post.answers - (seen[post.id] ?? 0));

export function markSeen({ id, answers }: Post) {
  if (load()[id] === answers) return;
  seen = { ...load(), [id]: answers };
  try {
    localStorage.setItem("seen", JSON.stringify(seen));
  } catch {
    // Private windows can refuse. It still counts until the page closes.
  }
  tellAll();
}
