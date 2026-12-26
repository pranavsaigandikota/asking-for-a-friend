/**
 * The posts that were on this screen since the page opened. They go along with a new question, so none of them is shown
 * again as one of the three. Only in this tab's memory.
 */
const seen = new Set<string>();
const ids = new WeakMap<Element, string>();
const eye =
  typeof IntersectionObserver === "undefined"
    ? null
    : new IntersectionObserver((cards) => {
        for (const card of cards) if (card.isIntersecting) seen.add(ids.get(card.target) ?? "");
      });
/** For a card's `ref`. Without a way to tell what's on screen, every card counts. */
export const watched = (id: string) => (card: Element | null) => {
  if (!card) return;
  ids.set(card, id);
  if (eye) eye.observe(card);
  else seen.add(id);
  return () => eye?.unobserve(card);
};
export const seenPosts = () => [...seen].filter(Boolean).slice(-80);

/** True until this browser has asked something or been through the example. New people get the example as the big button. */
export function isNew(): boolean {
  try {
    return localStorage.getItem("been") === null;
  } catch {
    return false;
  }
}
export function beenHere() {
  try {
    localStorage.setItem("been", "1");
  } catch {
    // Then the example stays the big button, which is fine.
  }
}
