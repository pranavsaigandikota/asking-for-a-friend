import { useMutation } from "convex/react";
import { useRef, useState, useSyncExternalStore, type PointerEvent } from "react";
import { api } from "../convex/_generated/api";
import type { Card as Post } from "../convex/posts";
import { again } from "../shared/again";
import type { Look } from "../shared/style";
import { TOPIC_NAMES } from "../shared/topics";
import { mySecret } from "./ids";
import { Count } from "./Live";
import { report } from "./report";
import { useExtra } from "./Safe";
import { watched } from "./seen";
import { unread, type useSeen } from "./unread";

export const lookClass = (look: Look) => `pool c-${look.color} f-${look.flow} t-${look.font}`;

/** It jumps when another answer comes in. */
export const AnswerCount = ({ n, news = 0 }: { n: number; news?: number }) => (
  <span>
    {n > 0 && <Count n={n} />} {n === 0 ? "No answers yet" : n === 1 ? "answer" : "answers"}
    {news > 0 && <span className="new">{news} new</span>}
  </span>
);

const ARROW = "M10 3.5 L16.5 11 H12.5 V16.5 H7.5 V11 H3.5 Z";
const worth = (vote: boolean | null) => (vote === null ? 0 : vote ? 1 : -1);

/** Shows your vote at once, before the server has answered. */
export function Vote({ post }: { post: Pick<Post, "id" | "votes"> }) {
  const secret = mySecret();
  const touched = useExtra(api.posts.touched, { secret });
  const send = useMutation(api.posts.vote);
  const [want, setWant] = useState<{ up: boolean | null } | null>(null);
  /** The arrow that was just pressed throws a few drops. */
  const [splash, setSplash] = useState<boolean | null>(null);
  const saved = touched?.up.includes(post.id) ? true : touched?.down.includes(post.id) ? false : null;
  // Search results don't update by themselves, so this remembers whether their number already has your vote in it.
  const counted = useRef<{ votes: number; mine: number } | null>(null);
  if (touched && counted.current?.votes !== post.votes) counted.current = { votes: post.votes, mine: worth(saved) };
  const now = want ? want.up : saved;
  // Nobody needs to see that strangers put them below zero.
  const score = Math.max(0, post.votes + (counted.current ? worth(now) - counted.current.mine : 0));
  const off = !touched || touched.own.includes(post.id);
  const arrow = (up: boolean) => (
    <button
      type="button"
      className={splash === up ? "splash" : undefined}
      aria-pressed={now === up}
      aria-label={up ? "Upvote" : "Downvote"}
      disabled={off}
      onClick={() => {
        const next = now === up ? null : up;
        setWant({ up: next });
        setSplash(next === null ? null : up);
        void again(() => send({ id: post.id, secret, up: next })).catch((error) => report("vote_failed", error)).finally(() => setWant(null));
      }}
    >
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <path d={ARROW} transform={up ? undefined : "rotate(180 10 10)"} />
      </svg>
    </button>
  );
  return (
    <span className="vote" role="group" aria-label={`Votes, ${score} so far`}>
      {arrow(true)}
      <span>{score}</span>
      {arrow(false)}
    </span>
  );
}

/** The card leans toward the mouse. The styles do the moving. */
export const tilt = {
  onPointerMove: (e: PointerEvent<HTMLElement>) => {
    if (e.pointerType !== "mouse") return;
    const box = e.currentTarget.getBoundingClientRect();
    const { style } = e.currentTarget;
    style.setProperty("--ry", `${(((e.clientX - box.left) / box.width - 0.5) * 9).toFixed(2)}deg`);
    style.setProperty("--rx", `${((0.5 - (e.clientY - box.top) / box.height) * 9).toFixed(2)}deg`);
  },
  onPointerLeave: (e: PointerEvent<HTMLElement>) => {
    e.currentTarget.style.removeProperty("--rx");
    e.currentTarget.style.removeProperty("--ry");
  },
};

export function Card({ post, fresh = false, news }: { post: Post; fresh?: boolean; news?: number }) {
  return (
    <article ref={watched(post.id)} className={`card ${lookClass(post.look)}${fresh ? " drop" : ""}`} {...tilt}>
      <p className="topic">{TOPIC_NAMES[post.topic]}</p>
      <a className={post.title ? "words title" : "words"} href={`#/q/${post.id}`}>
        {post.title ?? post.text}
      </a>
      {post.title && <p className="rest">{post.text}</p>}
      <p className="meta">
        <Vote post={post} />
        <AnswerCount n={post.answers} news={news} />
        {post.mature && <span>Mature</span>}
        {(post.source || post.name) && <span className="by">{post.source ? "Stack Exchange" : `@${post.name}`}</span>}
      </p>
    </article>
  );
}

const onResize = (changed: () => void) => {
  addEventListener("resize", changed);
  return () => removeEventListener("resize", changed);
};
const columnsThatFit = () => Math.max(1, Math.min(3, Math.floor(innerWidth / 330)));

/** Dealt out left to right, so the closest match comes first and loading more never moves a card. The `fresh` ones drop in. */
export function Cards({ posts, most = 3, fresh, seen }: { posts: readonly Post[]; most?: number; fresh?: ReadonlySet<string>; seen?: ReturnType<typeof useSeen> }) {
  const columns = Math.min(most, useSyncExternalStore(onResize, columnsThatFit));
  return (
    <div className="cards">
      {Array.from({ length: columns }, (_, c) => (
        <div key={c}>
          {posts.map((p, i) => i % columns === c && <Card key={p.id} post={p} fresh={!!fresh?.has(p.id)} news={seen && unread(p, seen)} />)}
        </div>
      ))}
    </div>
  );
}

/** Starters come from Stack Exchange, and its license asks for this credit. */
export function Credit({ source, what }: { source: NonNullable<Post["source"]>; what: string }) {
  return (
    <span className="credit">
      {what}{" "}
      {source.authorUrl ? (
        <a href={source.authorUrl} rel="noreferrer">
          {source.author}
        </a>
      ) : (
        source.author
      )}{" "}
      on{" "}
      <a href={source.url} rel="noreferrer">
        {source.site.replace(" Stack Exchange", "")}
      </a>
      ,{" "}
      <a href={`https://creativecommons.org/licenses/by-sa/${source.license.replace(/[^0-9.]/g, "")}/`} rel="noreferrer">
        {source.license}
      </a>
    </span>
  );
}
