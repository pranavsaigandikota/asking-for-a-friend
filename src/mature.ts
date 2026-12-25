import { useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
let shown: boolean | undefined;

/** On unless someone turned it off in this browser. */
function read(): boolean {
  if (shown !== undefined) return shown;
  try {
    shown = localStorage.getItem("mature") !== "off";
  } catch {
    shown = true;
  }
  return shown;
}

export function showMature(show: boolean) {
  shown = show;
  try {
    if (show) localStorage.removeItem("mature");
    else localStorage.setItem("mature", "off");
  } catch {
    // Private windows can refuse. It still counts until the page closes.
  }
  for (const changed of listeners) changed();
}

export const useMature = () =>
  useSyncExternalStore((changed) => {
    listeners.add(changed);
    return () => listeners.delete(changed);
  }, read);
