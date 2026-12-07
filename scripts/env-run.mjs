// Runs a command with the TEST settings and nothing from the real .env.local.
//   node scripts/env-run.mjs next dev -p 3001
// It refuses to start if the test settings could reach anything real (rules: lib/testDatabase.ts).
import { readFileSync, existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { parseEnvText, testEnvProblems } from "../lib/testDatabase.ts";

const read = (file) => (existsSync(file) ? parseEnvText(readFileSync(file, "utf8")) : null);
const live = read(".env.local") ?? {};
const test = read(".env.test.local");

if (!test) {
  console.error("No .env.test.local found. Copy .env.test.example to .env.test.local and fill it in (see supabase/test-database/README.md).");
  process.exit(1);
}

const problems = testEnvProblems(live, test);
if (problems.length) {
  console.error("The test settings are not safe yet. Nothing was started:\n");
  for (const p of problems) console.error("  - " + p);
  process.exit(1);
}

// Next reads .env.local too, and values already in the environment win over files. So every setting that
// exists only in the real file is set to empty here. That way nothing real can leak into the test site.
const env = { ...process.env };
for (const key of Object.keys(live)) env[key] = "";
Object.assign(env, test);

const [command, ...args] = process.argv.slice(2);
if (!command) {
  console.error("Usage: node scripts/env-run.mjs <command> [args]");
  process.exit(1);
}
const child = spawn(command, args, { stdio: "inherit", env, shell: process.platform === "win32" });
child.on("exit", (code) => process.exit(code ?? 0));
