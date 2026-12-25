import { useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
let shown: boolean | undefined;

/** Off unless someone said they're 18 or older and turned it on in this browser. */
export function isMature(): boolean {
  if (shown !== undefined) return shown;
  try {
    shown = localStorage.getItem("mature") === "on";
  } catch {
    shown = false;
  }
  return shown;
}

export function showMature(show: boolean) {
  shown = show;
  try {
    if (show) localStorage.setItem("mature", "on");
    else localStorage.removeItem("mature");
  } catch {
    // Private windows can refuse. It still counts until the page closes.
  }
  for (const changed of listeners) changed();
}

export const useMature = () =>
  useSyncExternalStore((changed) => {
    listeners.add(changed);
    return () => listeners.delete(changed);
  }, isMature);
