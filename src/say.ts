/** What the app says when something doesn't go through. Each one says what to do next. */
export const SAY = {
  short: "Say a little more, a sentence is enough.",
  long: "That's a bit long. Trim it down and try again.",
  limit_you: "This browser or wifi has used up its turns for today. The example still works, and you can read everything.",
  limit_all: "The free AI is used up for today, and more opens tomorrow. The example still works, and you can read everything.",
  busy: "It's busy right now. Wait a minute and try again.",
  offline: "That didn't go through. Check your connection and try again.",
  gone: "That one isn't here any more.",
  private: "Take out names, links, phone numbers and handles, then try again.",
  danger: "This sounds serious, so we didn't post it. If you or someone else needs help now, findahelpline.com lists free lines.",
  harmful: "We don't promote violence or hate here, so that wasn't posted. Try saying it another way.",
  spam: "That didn't look like a real problem, so it wasn't posted.",
  off_topic: "That didn't seem to answer them. Try saying what you would do.",
  unchecked: "The safety check isn't working right now, so nothing was posted. Try again in a few minutes.",
  name_bad: "Use 3 to 24 letters, numbers or underscores.",
  name_taken: "Someone else has that name. Pick another one.",
  name_refused: "Pick a different name. That one could upset someone or point to a real person.",
  voice_all: "Talking is used up for today. You can still type it.",
  unshaped: "We couldn't turn that one into a post. You can still edit it and post it as is.",
  mic: "We couldn't use the microphone. Allow it in your browser, or type it instead.",
  limit_edits: "That's as many changes as we can check. Go back to the wording we gave you, or start over.",
} as const;

/** Keeps what you typed in this tab only, so a failed check never loses it. */
export const saveTyped = (text: string) => {
  try {
    if (text) sessionStorage.setItem("typed", text);
    else sessionStorage.removeItem("typed");
  } catch {
    // Private windows can refuse. Nothing else depends on it.
  }
};
export const typedBefore = () => {
  try {
    return sessionStorage.getItem("typed") ?? "";
  } catch {
    return "";
  }
};
