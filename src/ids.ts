/** 128 random bits as 22 letters, from the browser's secure source. */
export function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
const isId = (s: string | null): s is string => s !== null && /^[A-Za-z0-9_-]{22}$/.test(s);

/** This browser's secret. It's what makes a post yours, since there are no accounts. */
let secret: string | null = null;
export function mySecret(): string {
  if (secret) return secret;
  try {
    const kept = localStorage.getItem("key");
    secret = isId(kept) ? kept : newId();
    localStorage.setItem("key", secret);
  } catch {
    secret = newId();
  }
  return secret;
}

/** Opening your private link on another phone makes your posts yours there too. */
export function useKey(key: string): boolean {
  if (!isId(key)) return false;
  secret = key;
  try {
    localStorage.setItem("key", key);
  } catch {
    return false;
  }
  return true;
}
/** One post's private link. It opens that post to edit or delete, and nothing else of yours. */
export const postLink = (id: string, key: string) => `${location.origin}/#/mine/${id}/${key}`;
const opened = new Map<string, string>();
export function keepPostKey(id: string, key: string): boolean {
  if (!/^[0-9a-f]{32}$/.test(key)) return false;
  opened.set(id, key);
  try {
    localStorage.setItem(`post:${id}`, key);
  } catch {
    // It still works until the page closes.
  }
  return true;
}
export function postKeyFor(id: string): { key?: string } {
  try {
    const key = opened.get(id) ?? localStorage.getItem(`post:${id}`);
    return key ? { key } : {};
  } catch {
    return {};
  }
}
export const privateLink = () => `${location.origin}/#/key/${mySecret()}`;
