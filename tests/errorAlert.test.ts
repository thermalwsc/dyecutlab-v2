import { test } from "node:test";
import assert from "node:assert/strict";
import { buildErrorAlert, createAlertGate, fingerprint, normalizePath, redactText, shouldAlertError } from "../lib/errorAlert.ts";

test("routine noise is not worth an email", () => {
  for (const message of [
    "NEXT_REDIRECT",
    "Error: NEXT_NOT_FOUND",
    "NEXT_HTTP_ERROR_FALLBACK;404",
    "aborted",
    "read ECONNRESET",
    "socket hang up",
    "The operation was aborted",
    "Failed to find Server Action abc123. This request might be from an older or newer deployment.",
    "Sendblue /api/send-message responded 400: INBOUND_ONLY_PLAN",
    "Body exceeded 1 MB limit",
  ]) {
    assert.equal(shouldAlertError({ message }), false, message);
  }
  assert.equal(shouldAlertError({ message: "", digest: "" }), false, "nothing to say, nothing to send");
});

test("a real failure is worth an email", () => {
  for (const message of [
    "The payment could not be recorded.",
    "TypeError: Cannot read properties of undefined (reading 'id')",
    "relation does not exist",
    "Failed to fetch",
  ]) {
    assert.equal(shouldAlertError({ message }), true, message);
  }
  assert.equal(shouldAlertError({ message: "Server Components render error", digest: "1234567890" }), true);
});

test("a redirect that Next raises as an error is recognised by its code too", () => {
  assert.equal(shouldAlertError({ message: "x", digest: "NEXT_REDIRECT;replace;/signin;307;" }), false);
});

test("customer details and secrets are removed from the text", () => {
  const dirty = "duplicate key for ghianladislao1@gmail.com token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijk and Bearer sk_abcdefghijklmnop at https://x.test/pay?signature=abcdef123 card 4242424242424242 key AbCdEfGhIjKlMnOpQrStUvWxYz0123456789";
  const clean = redactText(dirty, 1000);
  for (const secret of ["ghianladislao1", "eyJhbGci", "sk_abcdefghijklmnop", "signature=abcdef123", "4242424242424242", "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789"]) {
    assert.ok(!clean.includes(secret), `${secret} must be removed: ${clean}`);
  }
  assert.match(clean, /\[email\]/);
});

test("text is one short line", () => {
  const out = redactText("line one\nline two\t\tand   spaces " + "x ".repeat(400), 100);
  assert.ok(!/\n|\t/.test(out));
  assert.ok(out.length <= 100);
  assert.equal(redactText(null), "");
  assert.equal(redactText(undefined), "");
});

test("ids in the address are replaced and the query is dropped", () => {
  assert.equal(normalizePath("/api/projects/DCL-00031/payments?x=1&y=2"), "/api/projects/:project/payments");
  assert.equal(normalizePath("/admin/projects/3146ef00-e11b-487b-aa0e-53834ada99ec"), "/admin/projects/:id");
  assert.equal(normalizePath("/orders/123/items/45"), "/orders/:n/items/:n");
  assert.equal(normalizePath("/account#top"), "/account");
  assert.equal(normalizePath(null), "");
});

test("the same mistake on the same kind of page is one alert, different mistakes are not", () => {
  const a = fingerprint({ message: "Cannot read x of project 31", path: "/api/projects/DCL-00031/shipping" });
  const b = fingerprint({ message: "Cannot read x of project 32", path: "/api/projects/DCL-00032/shipping" });
  const c = fingerprint({ message: "Something else", path: "/api/projects/DCL-00031/shipping" });
  const d = fingerprint({ message: "Cannot read x of project 31", path: "/api/projects/DCL-00031/proofs" });
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.notEqual(a, d);
});

test("the same alert is sent at most once an hour", () => {
  let clock = 1_000_000;
  const gate = createAlertGate({ now: () => clock });
  assert.equal(gate.allow("a"), true);
  assert.equal(gate.allow("a"), false, "straight away");
  clock += 59 * 60 * 1000;
  assert.equal(gate.allow("a"), false, "59 minutes later");
  clock += 2 * 60 * 1000;
  assert.equal(gate.allow("a"), true, "after an hour");
  assert.equal(gate.allow("b"), true, "a different error is not held back by the first");
});

test("no more than ten alerts an hour, however many different errors there are", () => {
  let clock = 5_000_000;
  const gate = createAlertGate({ now: () => clock });
  let allowed = 0;
  for (let i = 0; i < 50; i++) if (gate.allow(`error-${i}`)) allowed++;
  assert.equal(allowed, 10);
  clock += 61 * 60 * 1000;
  assert.equal(gate.allow("error-new"), true, "the cap lifts after the hour");
});

test("the gate does not grow without limit", () => {
  let clock = 0;
  const gate = createAlertGate({ now: () => clock, maxPerWindow: 1_000_000 });
  for (let i = 0; i < 2000; i++) {
    clock += 2 * 60 * 60 * 1000;
    gate.allow(`k${i}`);
  }
  assert.equal(gate.allow("k1999"), false, "the newest key is still remembered");
});

test("the alert says where, what and when, and nothing private", () => {
  const alert = buildErrorAlert(
    { message: "The payment could not be recorded for ghianladislao1@gmail.com", digest: "98765", path: "/api/square/webhook?token=abc", method: "POST", routeType: "route", label: "Square notification" },
    { environment: "live", at: "Dec 2, 2026, 10:15" }
  );
  assert.equal(alert.subject, "Site error on /api/square/webhook");
  assert.equal(alert.headline, "Square notification hit an error");
  const text = JSON.stringify(alert);
  assert.ok(!text.includes("ghianladislao1"), "no email address");
  assert.ok(!text.includes("token=abc"), "no query string");
  const row = (label: string) => alert.rows.find((r) => r.label === label)?.value;
  assert.equal(row("Request"), "POST, route");
  assert.equal(row("Error code"), "98765");
  assert.equal(row("Site"), "live");
  assert.equal(row("Time"), "Dec 2, 2026, 10:15");
  assert.match(alert.footer, /once for an hour|not be sent again for an hour/);
});

test("an alert with little information still reads sensibly", () => {
  const alert = buildErrorAlert({ message: "boom" });
  assert.equal(alert.subject, "Site error on unknown page");
  assert.equal(alert.headline, "The site hit an unexpected error");
  assert.equal(alert.rows.find((r) => r.label === "What happened")?.value, "boom");
});
