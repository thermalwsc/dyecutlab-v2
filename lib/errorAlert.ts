/* =========================================================
   DYE CUT LAB — telling the team when the live site hits an unexpected error
============================================================
   Pure pieces, covered by tests/errorAlert.test.ts:
     - shouldAlertError: which errors are worth an email (and which are routine noise)
     - redactText:       customer details and secrets are removed before anything is put in an email
     - fingerprint:      the same mistake on the same page is the same alert
     - createAlertGate:  the same alert is sent at most once an hour, and never more than a handful an hour
     - buildErrorAlert:  the words of the email
   Sending is in lib/brevo.ts (sendStaffErrorEmail) and the wiring is lib/errorReport.ts and instrumentation.ts.

   What an alert NEVER contains: request headers, cookies, the request body, or any value from the database.
   Only the page address (with ids replaced), the kind of request, a cleaned one line message and Next's own
   error code (digest). */

export type ErrorInput = {
  message: string;
  digest?: string | null;
  /** The address that was requested, for example /api/projects/DCL-00031/payments?x=1 */
  path?: string | null;
  method?: string | null;
  /** render, route, action or proxy (from Next) */
  routeType?: string | null;
  /** The file route, for example /app/api/projects/[projectId]/payments/route */
  routePath?: string | null;
  /** A short name when the error was caught by our own code, for example "Square notification" */
  label?: string | null;
};

/* Routine things that are not a problem with the site. */
const IGNORED_MESSAGES: RegExp[] = [
  /NEXT_REDIRECT/,
  /NEXT_NOT_FOUND/,
  /NEXT_HTTP_ERROR_FALLBACK/,
  /NEXT_UNAUTHORIZED|NEXT_FORBIDDEN/,
  /\baborted\b/i,
  /\bECONNRESET\b/,
  /socket hang up/i,
  /The operation was aborted/i,
  /Failed to find Server Action/i, /* a page left open across a deploy */
  /Body exceeded .* limit/i,
  /Sendblue/i, /* text messages are declined on the current plan; email still goes out */
  /INBOUND_ONLY_PLAN/,
];

export function shouldAlertError(input: ErrorInput): boolean {
  const text = `${input.message ?? ""} ${input.digest ?? ""}`;
  if (!text.trim()) return false;
  return !IGNORED_MESSAGES.some((pattern) => pattern.test(text));
}

/* One short line with nothing private in it: emails, long tokens, signed links, card-like numbers removed. */
export function redactText(value: string | null | undefined, max = 300): string {
  let text = String(value ?? "");
  text = text.replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/g, "[token]");
  text = text.replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, "Bearer [token]");
  text = text.replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[email]");
  text = text.replace(/https?:\/\/\S*(?:token|signature|sig|key|secret|code)=\S*/gi, "[link]");
  text = text.replace(/\b[A-Za-z0-9_-]{32,}\b/g, "[value]");
  text = text.replace(/\b\d{9,}\b/g, "[number]");
  text = text.replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/* The address with ids replaced and the query string dropped, so DCL-00031 and DCL-00032 are one page. */
export function normalizePath(path: string | null | undefined): string {
  const clean = String(path ?? "").split("?")[0].split("#")[0];
  return clean
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, ":id")
    .replace(/\bDCL-\d+\b/gi, ":project")
    .replace(/\/\d+(?=\/|$)/g, "/:n");
}

export function fingerprint(input: ErrorInput): string {
  const where = input.routePath || normalizePath(input.path) || input.label || "unknown";
  const what = redactText(input.message, 120).replace(/\d+/g, "#").toLowerCase();
  return `${where}|${what}`;
}

/* The same alert at most once per `perKeyMs`, and at most `maxPerWindow` alerts in any `windowMs`. */
export function createAlertGate(options: { perKeyMs?: number; windowMs?: number; maxPerWindow?: number; now?: () => number } = {}) {
  const perKeyMs = options.perKeyMs ?? 60 * 60 * 1000;
  const windowMs = options.windowMs ?? 60 * 60 * 1000;
  const maxPerWindow = options.maxPerWindow ?? 10;
  const now = options.now ?? (() => Date.now());
  const lastByKey = new Map<string, number>();
  let sent: number[] = [];

  return {
    allow(key: string): boolean {
      const t = now();
      sent = sent.filter((time) => t - time < windowMs);
      const last = lastByKey.get(key);
      if (last !== undefined && t - last < perKeyMs) return false;
      if (sent.length >= maxPerWindow) return false;
      lastByKey.set(key, t);
      sent.push(t);
      /* keep the memory small on a long running server */
      if (lastByKey.size > 500) for (const [k, time] of lastByKey) if (t - time >= perKeyMs) lastByKey.delete(k);
      return true;
    },
  };
}

export function buildErrorAlert(input: ErrorInput, options: { environment?: string; at?: string } = {}) {
  const where = normalizePath(input.path) || input.routePath || input.label || "unknown page";
  const what = redactText(input.message, 240) || "No message";
  const environment = options.environment || "live";
  const rows = [
    { label: "Where", value: input.label ? `${input.label} (${where})` : where },
    { label: "What happened", value: what },
  ];
  if (input.method) rows.push({ label: "Request", value: `${input.method}${input.routeType ? `, ${input.routeType}` : ""}` });
  else if (input.routeType) rows.push({ label: "Kind", value: input.routeType });
  if (input.digest) rows.push({ label: "Error code", value: redactText(input.digest, 60) });
  rows.push({ label: "Site", value: environment });
  if (options.at) rows.push({ label: "Time", value: options.at });

  return {
    subject: `Site error on ${where}`,
    headline: input.label ? `${input.label} hit an error` : "The site hit an unexpected error",
    rows,
    footer:
      "This is one alert for this error. The same one will not be sent again for an hour. Nothing private (no customer details, cookies or request contents) is included. Look in the Vercel logs for the full detail.",
  };
}
