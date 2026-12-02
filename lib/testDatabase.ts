/* =========================================================
   DYE CUT LAB — the separate test site and its database
============================================================
   The test site (npm run dev:test) must never touch the real customers, the real money or real messages.
   These pure rules read two env files (the real .env.local and .env.test.local) and list every way the
   test settings could still reach the real thing. scripts/env-run.mjs refuses to start when the list is not empty,
   and scripts/seed-test-database.mjs refuses to write. Covered by tests/testDatabase.test.ts. */

export type EnvMap = Record<string, string>;

/* KEY=value lines, # comments, optional quotes. No variable expansion. */
export function parseEnvText(text: string): EnvMap {
  const out: EnvMap = {};
  for (const raw of String(text ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim().replace(/^export\s+/, "");
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    else value = value.replace(/\s+#.*$/, "");
    out[key] = value;
  }
  return out;
}

/* The settings that point at something real. A test file must not share any of these values with the live file. */
export const MUST_DIFFER_FROM_LIVE = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "SQUARE_ACCESS_TOKEN",
  "SQUARE_LOCATION_ID",
  "SQUARE_WEBHOOK_SIGNATURE_KEY",
  "BREVO_API_KEY",
  "SENDBLUE_API_KEY",
  "SENDBLUE_API_SECRET",
] as const;

/* Test values that must be present for the test site to work. */
export const REQUIRED_IN_TEST = ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SERVICE_ROLE_KEY"] as const;

const PRODUCTION_HOSTS = ["dyecutlab.com", "www.dyecutlab.com"];

function hostOf(value: string | undefined): string {
  try {
    return new URL(String(value ?? "")).host.toLowerCase();
  } catch {
    return "";
  }
}

/* Every problem, in plain words. An empty list means the test settings are safe to use. */
export function testEnvProblems(live: EnvMap, test: EnvMap): string[] {
  const problems: string[] = [];

  if (test.APP_ENV !== "test") problems.push("APP_ENV must be test in .env.test.local.");

  for (const key of REQUIRED_IN_TEST) {
    if (!test[key]?.trim()) problems.push(`${key} is missing in .env.test.local.`);
  }

  for (const key of MUST_DIFFER_FROM_LIVE) {
    const t = test[key]?.trim();
    const l = live[key]?.trim();
    if (t && l && t === l) problems.push(`${key} is the same as the live value. The test site would use the real one.`);
  }

  const supabaseHost = hostOf(test.NEXT_PUBLIC_SUPABASE_URL);
  if (test.NEXT_PUBLIC_SUPABASE_URL && !supabaseHost) problems.push("NEXT_PUBLIC_SUPABASE_URL is not a web address.");
  if (supabaseHost && supabaseHost === hostOf(live.NEXT_PUBLIC_SUPABASE_URL)) problems.push("The test database is the live database (same Supabase project). Create a second project.");

  /* Money: test mode only. */
  if (test.PAYMENTS_ENABLED === "true") {
    const base = String(test.SQUARE_API_BASE ?? test.SQUARE_ENVIRONMENT ?? "").toLowerCase();
    if (!base.includes("sandbox")) problems.push("PAYMENTS_ENABLED is true but Square is not set to sandbox (SQUARE_ENVIRONMENT=sandbox).");
    if (!test.SQUARE_ACCESS_TOKEN?.trim()) problems.push("PAYMENTS_ENABLED is true but there is no Square sandbox token.");
  }
  if (String(test.SQUARE_ENVIRONMENT ?? "").toLowerCase() === "production") problems.push("SQUARE_ENVIRONMENT is production in the test file.");

  /* Messages: nobody real may be emailed or texted from the test site. */
  if (test.BREVO_API_KEY?.trim() && test.ALLOW_TEST_MESSAGES !== "true") problems.push("A Brevo key is set in the test file. Remove it (the test site sends no email) or set ALLOW_TEST_MESSAGES=true knowingly.");
  if ((test.SENDBLUE_API_KEY?.trim() || test.SENDBLUE_API_SECRET?.trim()) && test.ALLOW_TEST_MESSAGES !== "true") problems.push("A Sendblue key is set in the test file. Remove it (the test site sends no texts).");

  /* The site and notification addresses must not be the real site (and must be set, or emails would link to it). */
  if (!test.NEXT_PUBLIC_SITE_URL?.trim()) problems.push("NEXT_PUBLIC_SITE_URL is missing (use http://localhost:3001).");
  for (const key of ["SITE_URL", "NEXT_PUBLIC_SITE_URL", "SQUARE_WEBHOOK_URL"]) {
    if (PRODUCTION_HOSTS.includes(hostOf(test[key]))) problems.push(`${key} is the real site.`);
  }

  /* Seed accounts: only addresses that can never be a real person. */
  for (const email of seedEmails(test)) {
    if (!/@example\.test$/i.test(email)) problems.push(`Seed account ${email} must end in @example.test.`);
  }
  if (!test.TEST_SEED_PASSWORD?.trim()) problems.push("TEST_SEED_PASSWORD is missing (the password for the test accounts).");
  else if (test.TEST_SEED_PASSWORD.trim().length < 12) problems.push("TEST_SEED_PASSWORD must be at least 12 characters.");

  return problems;
}

export const DEFAULT_SEED_ACCOUNTS = "admin@example.test:dcl_admin,staff@example.test:dcl_staff,factory@example.test:factory,customer@example.test:customer";

export type SeedAccount = { email: string; role: "customer" | "dcl_staff" | "dcl_admin" | "factory" };

const ROLES = ["customer", "dcl_staff", "dcl_admin", "factory"] as const;

/* SEED_ACCOUNTS=email:role,email:role. Unknown roles are dropped, not guessed. */
export function parseSeedAccounts(value: string | undefined): SeedAccount[] {
  const out: SeedAccount[] = [];
  for (const part of String(value || DEFAULT_SEED_ACCOUNTS).split(",")) {
    const [email, role] = part.split(":").map((s) => s?.trim());
    if (!email || !role) continue;
    if (!(ROLES as readonly string[]).includes(role)) continue;
    out.push({ email: email.toLowerCase(), role: role as SeedAccount["role"] });
  }
  return out;
}

export function seedEmails(test: EnvMap): string[] {
  return parseSeedAccounts(test.SEED_ACCOUNTS).map((a) => a.email);
}

/* Order of the files for a fresh test database: the starting tables, then every migration by name. */
export function orderMigrationFiles(names: string[]): string[] {
  return names.filter((n) => /^\d{14}_.+\.sql$/.test(n)).sort();
}

/* The storage area the app expects. Safe to run twice. */
export const BUCKET_SQL = `insert into storage.buckets (id, name, public) values ('project-files', 'project-files', false)
on conflict (id) do update set public = false;`;
