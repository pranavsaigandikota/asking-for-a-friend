/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as answers from "../answers.js";
import type * as back from "../back.js";
import type * as crons from "../crons.js";
import type * as drafts from "../drafts.js";
import type * as late from "../late.js";
import type * as limits from "../limits.js";
import type * as live from "../live.js";
import type * as numbers from "../numbers.js";
import type * as people from "../people.js";
import type * as posts from "../posts.js";
import type * as reading from "../reading.js";
import type * as report from "../report.js";
import type * as search from "../search.js";
import type * as starters from "../starters.js";
import type * as voice from "../voice.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  answers: typeof answers;
  back: typeof back;
  crons: typeof crons;
  drafts: typeof drafts;
  late: typeof late;
  limits: typeof limits;
  live: typeof live;
  numbers: typeof numbers;
  people: typeof people;
  posts: typeof posts;
  reading: typeof reading;
  report: typeof report;
  search: typeof search;
  starters: typeof starters;
  voice: typeof voice;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
  staticHosting: import("@convex-dev/static-hosting/_generated/component.js").ComponentApi<"staticHosting">;
};
