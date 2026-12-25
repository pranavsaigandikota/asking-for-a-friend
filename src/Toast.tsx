import { useEffect, useState, useSyncExternalStore } from "react";
import { UNDO_SECONDS } from "../shared/limits";
import { report } from "./report";
import { SAY } from "./say";

type Toast = { id: number; text: string; /** Takes it back. What it returns is shown for a moment. */ undo?: () => Promise<string | null> };
let now: Toast | null = null;
let count = 0;
const watching = new Set<() => void>();
function show(toast: Omit<Toast, "id"> | null) {
  now = toast && { ...toast, id: ++count };
  watching.forEach((tell) => tell());
}
/** A note at the bottom with ten seconds to take it back. It stays while you move between pages. */
export const offerUndo = (text: string, undo: () => Promise<string | null>) => show({ text, undo });

export function Toasts() {
  const toast = useSyncExternalStore(
    (changed) => (watching.add(changed), () => void watching.delete(changed)),
    () => now,
  );
  return toast && <Shown key={toast.id} toast={toast} />;
}

function Shown({ toast }: { toast: Toast }) {
  const [left, setLeft] = useState(toast.undo ? UNDO_SECONDS : 3);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (busy) return;
    const timer = setInterval(() => setLeft((s) => s - 1), 1000);
    return () => clearInterval(timer);
  }, [busy]);
  useEffect(() => {
    if (left <= 0) show(null);
  }, [left]);
  async function undo() {
    setBusy(true);
    let said: string | null;
    try {
      said = await toast.undo!();
    } catch (error) {
      report("undo_failed", error);
      said = SAY.offline;
    }
    show(said ? { text: said } : null);
  }
  return (
    <div className="toast">
      {toast.undo && <i className="level" aria-hidden="true" />}
      <span role="status">{toast.text}</span>
      {toast.undo && (
        <button className="main" disabled={busy} onClick={() => void undo()}>
          Undo <span aria-hidden="true">{Math.max(left, 0)}</span>
        </button>
      )}
    </div>
  );
}
