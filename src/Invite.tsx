import { useState } from "react";
import { report } from "./report";

/** Sends a friend the link. It never says what you asked, and it doesn't give the ending away. */
export function Invite() {
  const [copied, setCopied] = useState(false);
  async function send() {
    const url = `${location.origin}/`;
    try {
      if (navigator.share) await navigator.share({ text: "I asked for advice here and didn't see the ending coming. Try it.", url });
      else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
      }
    } catch (error) {
      // Closing the menu lands here too, and that's fine.
      if (!(error instanceof DOMException && error.name === "AbortError")) report("link_failed", error);
    }
  }
  return (
    <button type="button" className="small" onClick={() => void send()}>
      {copied ? "Link copied" : "Try it on a friend"}
    </button>
  );
}
