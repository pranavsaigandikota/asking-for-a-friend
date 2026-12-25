import type { ErrorEvent } from "@sentry/react";

/**
 * Our own built files keep their address, so Sentry can open the source map next to them and show the real line.
 * Anything else keeps only its name, because the page address can hold a private link.
 */
const fileOf = (address?: string) => {
  const path = address?.split(/[?#]/)[0];
  return path && /^https:\/\/[^/]+\/assets\/[\w.-]+\.js$/.test(path) ? path : path?.split("/").pop();
};

/**
 * Keeps the kind of error, where in our code it happened and nothing else.
 * Error messages are dropped too, because a message can carry someone's text.
 */
export function scrub(event: ErrorEvent): ErrorEvent {
  const tag = event.tags?.code;
  const code = typeof tag === "string" && /^[a-z_0-9]{1,30}$/.test(tag) ? tag : null;
  return {
    type: undefined,
    event_id: event.event_id,
    timestamp: event.timestamp,
    platform: event.platform,
    level: event.level,
    release: event.release,
    environment: event.environment,
    sdk: event.sdk,
    // Left out, Sentry works out the city from the connection and keeps it. Empty, it keeps nothing.
    user: { geo: {} },
    tags: code ? { code } : {},
    // One issue for each thing that can fail.
    ...(code ? { fingerprint: ["page", code] } : {}),
    exception: {
      values: event.exception?.values?.map((e) => ({
        type: e.type,
        value: code ?? "(removed)",
        stacktrace: {
          frames: e.stacktrace?.frames?.map((f) => ({
            filename: fileOf(f.filename),
            function: f.function,
            lineno: f.lineno,
            colno: f.colno,
          })),
        },
      })),
    },
  };
}

const dsn = import.meta.env.VITE_SENTRY_DSN as string | undefined;
/** Loaded after the page, so error reports never slow it down. */
let sentry: Promise<typeof import("@sentry/react")> | null = null;
const load = () =>
  (sentry ??= import("@sentry/react").then((Sentry) => {
    Sentry.init({
      dsn,
      // What I break on my own computer never looks like it happened to someone.
      environment: location.hostname === "localhost" ? "test" : "production",
      // Errors only: no recordings, no breadcrumbs, no page address, nothing anyone typed.
      dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false, stackFrameVariables: false },
      beforeBreadcrumb: () => null,
      beforeSend: scrub,
    });
    return Sentry;
  }).catch((error: unknown) => {
    // The next report tries to fetch it again.
    sentry = null;
    throw error;
  }));

export function startReports() {
  if (dsn) addEventListener("load", () => setTimeout(() => void load().catch(() => {}), 1500), { once: true });
}

/** `code` is one of our own fixed words, never something a person typed. */
export function report(code: string, error?: unknown) {
  if (dsn) load().then((Sentry) => Sentry.captureException(error ?? new Error(code), { tags: { code } }), () => {});
}
