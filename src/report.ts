import type { ErrorEvent } from "@sentry/react";

/**
 * Keeps the kind of error, where in our code it happened and nothing else.
 * Error messages are dropped too, because a message can carry someone's text.
 */
export function scrub(event: ErrorEvent): ErrorEvent {
  const code = event.tags?.code;
  return {
    type: undefined,
    event_id: event.event_id,
    timestamp: event.timestamp,
    platform: event.platform,
    level: event.level,
    release: event.release,
    environment: event.environment,
    sdk: event.sdk,
    tags: typeof code === "string" && /^[a-z_0-9]{1,30}$/.test(code) ? { code } : {},
    exception: {
      values: event.exception?.values?.map((e) => ({
        type: e.type,
        value: "(removed)",
        stacktrace: {
          frames: e.stacktrace?.frames?.map((f) => ({
            // The page address can hold a private link, so keep only the file name.
            filename: f.filename?.split(/[?#]/)[0]?.split("/").pop(),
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
      // Errors only: no recordings, no breadcrumbs, no page address, nothing anyone typed.
      dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false, stackFrameVariables: false },
      beforeBreadcrumb: () => null,
      beforeSend: scrub,
    });
    return Sentry;
  }));

export function startReports() {
  if (dsn) addEventListener("load", () => setTimeout(() => void load(), 1500), { once: true });
}

/** `code` is one of our own fixed words, never something a person typed. */
export function report(code: string, error?: unknown) {
  if (dsn) void load().then((Sentry) => Sentry.captureException(error ?? new Error(code), { tags: { code } }));
}
