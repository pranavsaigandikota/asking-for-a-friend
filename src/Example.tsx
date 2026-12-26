import { useState } from "react";
import { Mirror, Pick } from "./Ask";
import { Invite } from "./Invite";
import { beenHere } from "./seen";

/** Everything here is in the page itself, so it needs no AI and no server, and nothing is sent or saved. */
const PROBLEM = "My best friend never texts first. If I stop, we just don't talk. Should I keep trying?";
/** What the app's AI made of it on 25 December 2026, word for word. We wrote the answers, what they mean for yours, and the lists of what changed. */
const THREE = [
  {
    text: "I'm the one who always organizes the weekly shifts for our volunteer group. If I didn't send the emails, nobody would show up. Should I look for a new crew?",
    advice: "Stop doing it for two weeks and see who steps up. If nobody does, you have your answer.",
    yours: "Stop texting first for two weeks and see if your friend does. If not, you have your answer.",
    became: ["I always send the emails", "Nobody would show up", "Should I look for a new crew?"],
  },
  {
    text: "Our gaming guild is basically dead unless I log on and ping everyone to join the raid. I really enjoy the team dynamic, but I'm starting to feel like I'm just playing by myself. Do I keep dragging them along or just find a new crew?",
    advice: "Tell them you're tired of always being the one who asks. Then let somebody else go first for once.",
    yours: "Tell your friend you're tired of always being the one who texts. Then let them go first for once.",
    became: ["I always log on and ping everyone", "The guild is basically dead", "Drag them along or find a new crew?"],
  },
  {
    text: "We share a studio apartment and I'm always the one checking in on how we are doing with the bills and the chores. If I stopped being the one to bring things up, we would just drift into silence. I can either find a new place or keep trying to fix this.",
    advice: "Say it out loud before you walk away. They might not even know it's always you.",
    yours: "Say it out loud before you stop. Your friend might not even know it's always you.",
    became: ["I'm always the one checking in", "We would just drift into silence", "Find a new place or keep trying?"],
  },
];
const FACTS = ["I'm always the one who texts first", "If I stop, we don't talk", "Should I keep trying?"];

/** The same steps as the real thing, for someone who wants to see it before they type their own. */
export function Example() {
  const [told, setTold] = useState<{ index: number; advice: string } | null>(null);
  if (!told)
    return (
      <main className="page narrow">
        <p className="tag">Example</p>
        <Pick
          three={THREE.map((t) => t.text)}
          filled={THREE.map((t) => t.advice)}
          onSend={async (index, advice) => {
            setTold({ index, advice });
            beenHere();
            scrollTo({ top: 0 });
            return null;
          }}
        >
          <p className="pretend">
            Say you just asked this. <strong>{PROBLEM}</strong>
          </p>
        </Pick>
      </main>
    );
  return (
    <main className="page narrow">
      <p className="tag">Example</p>
      <h1>All three were yours.</h1>
      <p>AI hid the same problem in three other lives, so you'd answer it like it was someone else's.</p>
      <Mirror problem={PROBLEM} disguise={THREE[told.index]!.text} advice={told.advice} yours={told.advice === THREE[told.index]!.advice ? THREE[told.index]!.yours : null} swaps={FACTS.map((theirs, i) => ({ theirs, became: THREE[told.index]!.became[i]! }))} same />
      <div className="row">
        <a className="main" href="#/">
          Now try yours
        </a>
        <Invite />
      </div>
      <p className="quiet">The app's AI really wrote those three from that one problem. We filled in the answer, what it means for yours and the list of what changed. Nothing here was sent or saved.</p>
    </main>
  );
}
