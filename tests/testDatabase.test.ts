import { test } from "node:test";
import assert from "node:assert/strict";
import { BUCKET_SQL, orderMigrationFiles, parseEnvText, parseSeedAccounts, testEnvProblems } from "../lib/testDatabase.ts";

const live = {
  NEXT_PUBLIC_SUPABASE_URL: "https://liveproj.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "live-anon",
  SUPABASE_SERVICE_ROLE_KEY: "live-service",
  SQUARE_ACCESS_TOKEN: "live-square",
  BREVO_API_KEY: "live-brevo",
};
const good = {
  APP_ENV: "test",
  NEXT_PUBLIC_SITE_URL: "http://localhost:3001",
  NEXT_PUBLIC_SUPABASE_URL: "https://testproj.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "test-anon",
  SUPABASE_SERVICE_ROLE_KEY: "test-service",
  TEST_SEED_PASSWORD: "a-long-test-password",
};
const hasProblem = (env: Record<string, string>, text: RegExp) => testEnvProblems(live, env).some((p) => text.test(p));

test("a proper test file has no problems", () => {
  assert.deepEqual(testEnvProblems(live, good), []);
});

test("it reads env text with comments, quotes and export", () => {
  const env = parseEnvText("# note\r\nA=1\nexport B=\"two words\"\nC='x'\nD=val # trailing\nbad line\n=nokey\n");
  assert.deepEqual(env, { A: "1", B: "two words", C: "x", D: "val" });
});

test("the live database, keys or Square token are refused", () => {
  assert.ok(hasProblem({ ...good, NEXT_PUBLIC_SUPABASE_URL: live.NEXT_PUBLIC_SUPABASE_URL }, /same Supabase project/));
  assert.ok(hasProblem({ ...good, SUPABASE_SERVICE_ROLE_KEY: live.SUPABASE_SERVICE_ROLE_KEY }, /SUPABASE_SERVICE_ROLE_KEY is the same/));
  assert.ok(hasProblem({ ...good, SQUARE_ACCESS_TOKEN: live.SQUARE_ACCESS_TOKEN }, /SQUARE_ACCESS_TOKEN is the same/));
});

test("settings must be present and APP_ENV must be test", () => {
  assert.ok(hasProblem({ ...good, APP_ENV: "production" }, /APP_ENV/));
  assert.ok(hasProblem({ ...good, NEXT_PUBLIC_SUPABASE_URL: "" }, /NEXT_PUBLIC_SUPABASE_URL is missing/));
  assert.ok(hasProblem({ ...good, NEXT_PUBLIC_SITE_URL: "" }, /NEXT_PUBLIC_SITE_URL is missing/));
  assert.ok(hasProblem({ ...good, NEXT_PUBLIC_SUPABASE_URL: "not a url" }, /not a web address/));
});

test("payments are allowed only against Square sandbox", () => {
  assert.ok(hasProblem({ ...good, PAYMENTS_ENABLED: "true" }, /not set to sandbox/));
  assert.ok(hasProblem({ ...good, PAYMENTS_ENABLED: "true", SQUARE_ENVIRONMENT: "production", SQUARE_ACCESS_TOKEN: "t" }, /production/));
  assert.ok(hasProblem({ ...good, PAYMENTS_ENABLED: "true", SQUARE_ENVIRONMENT: "sandbox" }, /no Square sandbox token/));
  assert.deepEqual(testEnvProblems(live, { ...good, PAYMENTS_ENABLED: "true", SQUARE_ENVIRONMENT: "sandbox", SQUARE_ACCESS_TOKEN: "sandbox-token" }), []);
});

test("the test site sends no real email or texts", () => {
  assert.ok(hasProblem({ ...good, BREVO_API_KEY: "some-test-key" }, /Brevo/));
  assert.ok(hasProblem({ ...good, SENDBLUE_API_KEY: "k" }, /Sendblue/));
  assert.deepEqual(testEnvProblems(live, { ...good, BREVO_API_KEY: "k", ALLOW_TEST_MESSAGES: "true" }), []);
});

test("the test site address and the webhook are never the real site", () => {
  assert.ok(hasProblem({ ...good, NEXT_PUBLIC_SITE_URL: "https://dyecutlab.com" }, /NEXT_PUBLIC_SITE_URL is the real site/));
  assert.ok(hasProblem({ ...good, SQUARE_WEBHOOK_URL: "https://www.dyecutlab.com/api/square/webhook" }, /SQUARE_WEBHOOK_URL is the real site/));
});

test("seed accounts can only be addresses that cannot belong to a real person", () => {
  assert.ok(hasProblem({ ...good, SEED_ACCOUNTS: "me@gmail.com:dcl_admin" }, /must end in @example\.test/));
  assert.ok(hasProblem({ ...good, TEST_SEED_PASSWORD: "" }, /TEST_SEED_PASSWORD is missing/));
  assert.ok(hasProblem({ ...good, TEST_SEED_PASSWORD: "short" }, /at least 12/));
});

test("seed accounts: defaults, and unknown roles are dropped, never guessed", () => {
  const roles = parseSeedAccounts(undefined).map((a) => a.role).sort();
  assert.deepEqual(roles, ["customer", "dcl_admin", "dcl_staff", "factory"]);
  assert.deepEqual(parseSeedAccounts("A@Example.test:dcl_admin, b@example.test:superuser, c@example.test"), [{ email: "a@example.test", role: "dcl_admin" }]);
});

test("migrations run in name order and only real migration files count", () => {
  assert.deepEqual(orderMigrationFiles(["20261002000000_b.sql", "notes.md", "20260925000000_a.sql", ".DS_Store"]), ["20260925000000_a.sql", "20261002000000_b.sql"]);
});

test("the storage area is private and the statement can run twice", () => {
  assert.match(BUCKET_SQL, /'project-files'/);
  assert.match(BUCKET_SQL, /public = false/);
  assert.match(BUCKET_SQL, /on conflict/);
});
