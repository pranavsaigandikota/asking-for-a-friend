import { useConvexConnectionState, useQuery_experimental } from "convex/react";
import { getFunctionName, type FunctionArgs, type FunctionReference, type FunctionReturnType } from "convex/server";
import { Component, useEffect, useState, type ReactNode } from "react";
import { report } from "./report";

const RETRY_MS = 15_000;

/**
 * Keeps a part that breaks from taking the rest of the page with it. The others go on, `instead` stands in for it, and
 * it's tried again after a moment, or right away when `at` changes.
 */
export class Safe extends Component<{ part: string; at?: string; instead?: ReactNode; children: ReactNode }, { broke: boolean }> {
  override state = { broke: false };
  #timer: ReturnType<typeof setTimeout> | undefined;
  #told = false;
  static getDerivedStateFromError() {
    return { broke: true };
  }
  override componentDidCatch(error: unknown) {
    // Once is enough, however often it's tried again.
    if (!this.#told) report(`${this.props.part}_broke`, error);
    this.#told = true;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.setState({ broke: false }), RETRY_MS);
  }
  override componentDidUpdate(before: { at?: string }) {
    if (before.at !== this.props.at && this.state.broke) this.setState({ broke: false });
  }
  override componentWillUnmount() {
    clearTimeout(this.#timer);
  }
  override render() {
    return this.state.broke ? this.props.instead : this.props.children;
  }
}

/** Every card asks for the votes, so without this one failure would be reported once for each of them. */
const told = new Set<string>();

/** For parts the page can do without. When Convex can't answer this one, it's as if it was still loading, or `failed` if that's given. */
export function useExtra<Q extends FunctionReference<"query">>(query: Q, args: FunctionArgs<Q> | "skip", failed?: FunctionReturnType<Q>): FunctionReturnType<Q> | undefined {
  const got = useQuery_experimental({ query, args });
  const error = got.status === "error" ? got.error : null;
  const name = getFunctionName(query).toLowerCase().replace(/\W/g, "_");
  useEffect(() => {
    if (!error || told.has(name)) return;
    told.add(name);
    report(`${name}_broke`, error);
  }, [name, !error]);
  return got.status === "success" ? got.data : error ? failed : undefined;
}

/** Shown when Convex can't be reached for a few seconds. Convex keeps what was pressed and sends it when it's back. */
export function Offline() {
  const { isWebSocketConnected } = useConvexConnectionState();
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (isWebSocketConnected) return setLate(false);
    const timer = setTimeout(() => setLate(true), 5000);
    return () => clearTimeout(timer);
  }, [isWebSocketConnected]);
  return (
    <p className="offline" role="status" hidden={!late}>
      {late && "Can't connect right now. Keep this page open. Your words stay here, and it carries on by itself."}
    </p>
  );
}
