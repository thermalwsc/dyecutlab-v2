// Puts the four test accounts, a test factory and a test margin into the TEST database.
//   npm run seed:test
// It reads .env.test.local only, runs the same safety rules as dev:test, and refuses to write to
// the live database. Safe to run twice (existing accounts are kept, their role is set again).
import { readFileSync, existsSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { parseEnvText, parseSeedAccounts, testEnvProblems } from "../lib/testDatabase.ts";

const read = (file) => (existsSync(file) ? parseEnvText(readFileSync(file, "utf8")) : null);
const live = read(".env.local") ?? {};
const test = read(".env.test.local");
if (!test) {
  console.error("No .env.test.local found. See supabase/test-database/README.md.");
  process.exit(1);
}
const problems = testEnvProblems(live, test);
if (problems.length) {
  console.error("Not writing anything. The test settings are not safe yet:\n");
  for (const p of problems) console.error("  - " + p);
  process.exit(1);
}

const supabase = createClient(test.NEXT_PUBLIC_SUPABASE_URL, test.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const password = test.TEST_SEED_PASSWORD.trim();
const accounts = parseSeedAccounts(test.SEED_ACCOUNTS);

const fail = (what, error) => {
  console.error(`${what}: ${error?.message ?? error}`);
  process.exit(1);
};

// 1. A test factory (kept if it already exists).
const factoryName = "TEST Factory (not real)";
let { data: factory, error } = await supabase.from("factories").select("id").ilike("name", factoryName).maybeSingle();
if (error) fail("Reading factories (is the database built? see README)", error);
if (!factory) {
  ({ data: factory, error } = await supabase.from("factories").insert({ name: factoryName, contact_name: "Test Contact", contact_email: "factory@example.test" }).select("id").single());
  if (error) fail("Creating the test factory", error);
}

// 2. The accounts. The sign-up trigger makes each profile; the role is then set by the server key.
const { data: existing, error: listError } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 });
if (listError) fail("Listing accounts", listError);
for (const account of accounts) {
  let user = existing.users.find((u) => u.email?.toLowerCase() === account.email);
  if (!user) {
    const { data, error: createError } = await supabase.auth.admin.createUser({ email: account.email, password, email_confirm: true, user_metadata: { full_name: `Test ${account.role}` } });
    if (createError) fail(`Creating ${account.email}`, createError);
    user = data.user;
  }
  const { error: roleError } = await supabase
    .from("profiles")
    .update({ role: account.role, factory_id: account.role === "factory" ? factory.id : null, full_name: `Test ${account.role}` })
    .eq("id", user.id);
  if (roleError) fail(`Setting the role of ${account.email}`, roleError);
  console.log(`  ${account.email}  ${account.role}`);
}

// 3. One test margin so quotes can be priced (the live margins are empty until the client decides).
const { data: margin } = await supabase.from("pricing_margins").select("id").eq("name", "TEST margin (not real)").maybeSingle();
if (!margin) {
  const { error: marginError } = await supabase.from("pricing_margins").insert({ name: "TEST margin (not real)", margin: 0.3, notes: "Test data only." });
  if (marginError) fail("Creating the test margin", marginError);
}

console.log("Test database ready. Start the test site with: npm run dev:test");
