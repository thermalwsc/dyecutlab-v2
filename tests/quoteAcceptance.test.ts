import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { acceptDatabaseMessage, acceptOpen } from "../lib/quoteAcceptance.ts";
import { nextPayment, type PaymentRow } from "../lib/payments.ts";

const read = (path: string) => readFileSync(path, "utf8");

test("Accept quote is offered while the quote is approved and not yet accepted", () => {
  assert.equal(acceptOpen("approved", null), true);
  assert.equal(acceptOpen("payment", null), true);
  assert.equal(acceptOpen("approved", "2026-12-04T10:00:00Z"), false, "already accepted");
  for (const status of ["lead", "development", "quote_ready", "factory_review", "proof", "production", "qc", "shipping", "delivered", "", null, undefined]) {
    assert.equal(acceptOpen(status, null), false, String(status));
  }
});

test("the deposit waits for Accept quote", () => {
  const none: PaymentRow[] = [];
  assert.deepEqual(nextPayment("approved", 100000, none, false), { due: null, why: "accept_first" });
  assert.deepEqual(nextPayment("approved", 100000, none, true), { due: "deposit", amountCents: 50000, resume: false });
  /* a caller that does not pass the flag behaves as before */
  assert.deepEqual(nextPayment("approved", 100000, none), { due: "deposit", amountCents: 50000, resume: false });
});

test("before the quote is approved nothing is due, whether or not it was accepted", () => {
  assert.deepEqual(nextPayment("quote_ready", 100000, [], false), { due: null, why: "not_yet" });
  assert.deepEqual(nextPayment("quote_ready", 100000, [], true), { due: null, why: "not_yet" });
});

test("a deposit that was already started or paid is never blocked by the Accept step", () => {
  const waiting: PaymentRow[] = [{ kind: "deposit", status: "pending", amount_cents: 50000 }];
  assert.deepEqual(nextPayment("payment", 100000, waiting, false), { due: "deposit", amountCents: 50000, resume: true });
  const paid: PaymentRow[] = [{ kind: "deposit", status: "paid", amount_cents: 50000 }];
  assert.deepEqual(nextPayment("production", 100000, paid, false), { due: "balance", amountCents: 50000, resume: false });
});

test("the refusal sentences never show the database's own words", () => {
  assert.match(acceptDatabaseMessage({ code: "42501" }), /owner/);
  assert.match(acceptDatabaseMessage({ code: "55000" }), /not ready/);
  assert.match(acceptDatabaseMessage({ code: "XX000" }), /could not be accepted/);
  assert.match(acceptDatabaseMessage(null), /could not be accepted/);
});

test("the route needs a signed-in owner, turns factories away and is rate limited", () => {
  const route = read("app/api/projects/[projectId]/accept-quote/route.ts");
  assert.match(route, /if \(!user\) return unauthorized\(\)/);
  assert.match(route, /role === "factory"\) return forbidden\(\)/);
  assert.match(route, /createRateLimiter/);
  assert.match(route, /\.rpc\("accept_quote"/, "the database function decides who may accept");
  assert.ok(!/ServiceRole/.test(route), "the route must use the caller's own session, never the server key");
  assert.ok(!/quote_accepted_at/.test(route.replace(/\/\*[\s\S]*?\*\//g, "")), "the route must not write the column itself");
});

test("the database function is owner only and cannot be called signed out", () => {
  const sql = read("supabase/migrations/20261204000000_accept_quote_and_delivery_date.sql");
  assert.match(sql, /owner_id is distinct from auth\.uid\(\)/);
  assert.match(sql, /revoke all on function public\.accept_quote\(text\) from public, anon/);
  assert.match(sql, /grant execute on function public\.accept_quote\(text\) to authenticated/);
  assert.ok(!/grant\s+update[^;]*quote_accepted_at/i.test(sql), "a customer must not be given update on the acceptance column");
  assert.ok(!/grant\s+update[^;]*estimated_delivery/i.test(sql), "a customer must not be given update on the delivery date");
});

test("if the column cannot be read, the deposit is not offered by mistake", () => {
  const context = read("lib/paymentContext.ts");
  assert.match(context, /acceptError \? acceptError\.code === "42703"/, "only a missing column skips the step; any other error counts as not accepted");
  assert.match(context, /nextPayment\(project\.status, totalCents, payments, quoteAccepted\)/);
});

test("the delivery date action is factory only, checks the date and the factory, and writes only that column", () => {
  const action = read("app/factory/deliveryActions.ts");
  assert.match(action, /requireRole\(\["factory"\]/);
  assert.match(action, /\.eq\("factory_id", profile\.factory_id\)\s*\.maybeSingle\(\)/, "the project must be found through the factory's own client");
  assert.match(action, /parseDeliveryDate\(/);
  assert.match(action, /deliveryDateOpen\(project\.status\)/);
  const update = action.slice(action.indexOf(".update({"), action.indexOf(".select(\"id\")", action.indexOf(".update({")));
  assert.match(update, /estimated_delivery: parsed\.value/);
  assert.ok(!/status|owner_id|factory_id:/.test(update.split(".eq(")[0]), "only the delivery date may be written");
  assert.match(update, /\.eq\("factory_id", profile\.factory_id\)/, "the write repeats the factory");
});
