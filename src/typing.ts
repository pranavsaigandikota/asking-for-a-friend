import { useEffect, type RefObject } from "react";

/** What the empty box says, one after the other. */
export const PROMPTS = ["Type what problem is on your mind.", "Type what you want advice on.", "Don't worry, there's no login."];

/** Types a line, keeps it for a while, deletes it and goes on with the next one. Each step is what to show and for how many milliseconds. */
export function* typed(lines: readonly string[]): Generator<[text: string, ms: number], never> {
  for (let i = 0; ; i = (i + 1) % lines.length) {
    const line = lines[i]!;
    for (let n = 1; n < line.length; n++) yield [`${line.slice(0, n)}|`, 45];
    yield [line, 2600];
    for (let n = line.length - 1; n > 0; n--) yield [`${line.slice(0, n)}|`, 22];
    yield ["|", 350];
  }
}

/** Runs in the box itself, so the page around it doesn't render again for every letter. It holds still once someone is in the box, and for people who asked for less motion. */
export function useTyping(box: RefObject<HTMLTextAreaElement | null>, empty: boolean) {
  useEffect(() => {
    const el = box.current;
    if (!el || !empty) return;
    let timer = 0;
    const still = () => {
      clearTimeout(timer);
      el.placeholder = PROMPTS[0]!;
    };
    const go = () => {
      clearTimeout(timer);
      if (document.activeElement === el || matchMedia("(prefers-reduced-motion: reduce)").matches) return still();
      const steps = typed(PROMPTS);
      const next = () => {
        const [text, ms] = steps.next().value;
        el.placeholder = text;
        timer = window.setTimeout(next, ms);
      };
      next();
    };
    go();
    el.addEventListener("focus", still);
    el.addEventListener("blur", go);
    return () => {
      clearTimeout(timer);
      el.removeEventListener("focus", still);
      el.removeEventListener("blur", go);
    };
  }, [box, empty]);
}
