/* =========================================================
   DYE CUT LAB — the beta numbers (blueprint KPIs)
============================================================
   Pure calculation over project_activity rows (project created, every stage change).
   Page: app/admin/beta/page.tsx. Tests: tests/betaStats.test.ts.

   Times are medians in hours (a median is not thrown off by one stuck order).
   "Team actions" is the number of stage changes made by DYE CUT LAB staff for an order. It is the
   closest honest stand-in for human effort, because the site does not record minutes. */

export type ActivityEvent = {
  project_id: string;
  kind: string;
  to_status: string | null;
  actor_role: string | null;
  created_at: string;
};

export type BetaStats = {
  orders: number;
  hoursToEstimate: number | null;
  hoursQuoteTurnaround: number | null;
  hoursQuoteToPayment: number | null;
  teamActionsPerOrder: number | null;
  samples: { estimate: number; quote: number; payment: number };
};

const HOUR = 3_600_000;

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function time(value: string) {
  return new Date(value).getTime();
}

/* The first time a project reached a stage (the earliest matching event). */
function firstReached(events: ActivityEvent[], stage: string) {
  const hits = events.filter((e) => e.kind === "status_change" && e.to_status === stage).map((e) => time(e.created_at));
  return hits.length ? Math.min(...hits) : null;
}

function hoursBetween(from: number | null, to: number | null) {
  if (from === null || to === null || Number.isNaN(from) || Number.isNaN(to) || to < from) return null;
  return (to - from) / HOUR;
}

export function computeBetaStats(events: ActivityEvent[]): BetaStats {
  const byProject = new Map<string, ActivityEvent[]>();
  for (const event of events) {
    const list = byProject.get(event.project_id) ?? [];
    list.push(event);
    byProject.set(event.project_id, list);
  }

  const estimate: number[] = [];
  const quote: number[] = [];
  const payment: number[] = [];
  const teamActions: number[] = [];

  for (const list of byProject.values()) {
    const created = list.filter((e) => e.kind === "created").map((e) => time(e.created_at));
    const start = created.length ? Math.min(...created) : null;

    const toEstimate = hoursBetween(start, firstReached(list, "quote_ready"));
    if (toEstimate !== null) estimate.push(toEstimate);

    const toQuote = hoursBetween(firstReached(list, "factory_review"), firstReached(list, "approved"));
    if (toQuote !== null) quote.push(toQuote);

    const toPayment = hoursBetween(firstReached(list, "approved"), firstReached(list, "proof"));
    if (toPayment !== null) payment.push(toPayment);

    teamActions.push(
      list.filter((e) => e.kind === "status_change" && (e.actor_role === "dcl_staff" || e.actor_role === "dcl_admin")).length,
    );
  }

  const orders = byProject.size;
  return {
    orders,
    hoursToEstimate: median(estimate),
    hoursQuoteTurnaround: median(quote),
    hoursQuoteToPayment: median(payment),
    teamActionsPerOrder: orders ? teamActions.reduce((a, b) => a + b, 0) / orders : null,
    samples: { estimate: estimate.length, quote: quote.length, payment: payment.length },
  };
}

/* "5 min", "3.5 h", "2 d": readable at a glance; null means not enough data yet. */
export function formatHours(hours: number | null): string {
  if (hours === null) return "Not enough data yet";
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))} min`;
  if (hours < 48) return `${Math.round(hours * 10) / 10} h`;
  return `${Math.round((hours / 24) * 10) / 10} d`;
}
