import { test } from "node:test";
import assert from "node:assert/strict";
import { computeBetaStats, formatHours, median, type ActivityEvent } from "../lib/betaStats.ts";

const at = (hoursFromStart: number) => new Date(Date.UTC(2026, 11, 1) + hoursFromStart * 3_600_000).toISOString();
const created = (project_id: string, h: number): ActivityEvent => ({ project_id, kind: "created", to_status: "lead", actor_role: "customer", created_at: at(h) });
const moved = (project_id: string, to: string, h: number, role = "dcl_staff"): ActivityEvent => ({ project_id, kind: "status_change", to_status: to, actor_role: role, created_at: at(h) });

test("median handles empty, odd and even lists", () => {
  assert.equal(median([]), null);
  assert.equal(median([5, 1, 3]), 3);
  assert.equal(median([1, 2, 3, 10]), 2.5);
});

test("the times are medians over the orders that have both ends", () => {
  const stats = computeBetaStats([
    created("a", 0), moved("a", "quote_ready", 2), moved("a", "factory_review", 3), moved("a", "approved", 7, "dcl_admin"), moved("a", "proof", 10, "customer"),
    created("b", 0), moved("b", "quote_ready", 4), moved("b", "factory_review", 5), moved("b", "approved", 15, "dcl_admin"), moved("b", "proof", 20, "customer"),
    created("c", 0),
  ]);
  assert.equal(stats.orders, 3);
  assert.equal(stats.hoursToEstimate, 3); /* 2 and 4 */
  assert.equal(stats.hoursQuoteTurnaround, 7); /* 4 and 10 */
  assert.equal(stats.hoursQuoteToPayment, 4); /* 3 and 5 */
  assert.deepEqual(stats.samples, { estimate: 2, quote: 2, payment: 2 });
});

test("team actions count only staff stage changes, averaged per order", () => {
  const stats = computeBetaStats([
    created("a", 0), moved("a", "quote_ready", 1), moved("a", "factory_review", 2), moved("a", "proof", 3, "customer"),
    created("b", 0), moved("b", "development", 1, "factory"),
  ]);
  assert.equal(stats.teamActionsPerOrder, 1); /* 2 staff moves over 2 orders */
});

test("a backwards or missing step gives no number instead of a wrong one", () => {
  const stats = computeBetaStats([created("a", 5), moved("a", "quote_ready", 1)]);
  assert.equal(stats.hoursToEstimate, null);
  assert.equal(computeBetaStats([]).orders, 0);
  assert.equal(computeBetaStats([]).teamActionsPerOrder, null);
});

test("hours read at a glance", () => {
  assert.equal(formatHours(null), "Not enough data yet");
  assert.equal(formatHours(0.25), "15 min");
  assert.equal(formatHours(3.5), "3.5 h");
  assert.equal(formatHours(72), "3 d");
});
