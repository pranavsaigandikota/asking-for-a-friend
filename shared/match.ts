import { MODELS } from "./closeness";

/** What the AI judge says about two problems. It answers four small questions before its verdict. */
export type Judged = {
  sameDecision: boolean;
  sameSide: boolean;
  sameTime: boolean;
  opposite: boolean;
  verdict: "same" | "related" | "different";
};
export type Match = "same" | "related" | "different";

/** Whether anything could come out as "same" with this model. If not, asking the judge is a waste. */
export const canMatch = (embedder: string) => MODELS[embedder] !== undefined;

/**
 * "Same" needs the judge and the similarity score to agree. Anything unsure is "related".
 * With no judge (the AI is down) a keyword match is only ever "related".
 */
export function decide(judged: Judged | null, similarity: number | null, embedder: string): Match {
  if (!judged) return "related";
  if (judged.verdict === "different" || judged.opposite) return "different";
  const least = MODELS[embedder]?.same;
  const close = similarity !== null && least !== undefined && similarity >= least;
  const agrees = judged.sameDecision && judged.sameSide && judged.sameTime;
  return judged.verdict === "same" && agrees && close ? "same" : "related";
}
