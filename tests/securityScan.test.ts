import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/* Security guard rails. These read the source files and fail when a rule that protects data is broken, the
   same idea as tests/apiErrors.test.ts. They cannot prove the database is safe (the SQL checks in
   supabase/tests do that, in a rolled back transaction), but they catch the mistakes that are easy to make
   again: a new page with no role check, a new route open to everyone, a table without row level security,
   a secret pasted into the code. Add a new public route or table on purpose and the list below says so. */

const norm = (p: string) => p.replace(/\\/g, "/");

function walk(dir: string, keep: (path: string) => boolean): string[] {
  const out: string[] = [];
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".next") continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...walk(path, keep));
    else if (keep(norm(path))) out.push(norm(path));
  }
  return out;
}

const read = (path: string) => readFileSync(path, "utf8");

/* SQL with its comments removed, so a comment that mentions "using (true)" is not mistaken for a policy. */
const sqlCode = (path: string) =>
  read(path)
    .split(/\r?\n/)
    .map((line) => line.replace(/--.*$/, ""))
    .join("\n");

/* ---------------------------------------------------------------------------
   Pages
   --------------------------------------------------------------------------- */

/* The most specific folder first. Each signed-in area asks for exactly these roles. */
const PAGE_RULES: [string, string[]][] = [
  ["app/admin/accounts/", ["dcl_admin"]],
  ["app/admin/", ["dcl_admin", "dcl_staff"]],
  ["app/factory/", ["factory"]],
  ["app/account/", ["customer"]],
];

function rolesAskedFor(source: string): string[] | null {
  const match = source.match(/requireRole\(\s*\[([^\]]*)\]/);
  if (!match) return null;
  return [...match[1].matchAll(/"([a-z_]+)"/g)].map((m) => m[1]).sort();
}

test("every signed-in page asks for exactly the right role", () => {
  const pages = walk("app", (p) => p.endsWith("/page.tsx") && PAGE_RULES.some(([dir]) => p.startsWith(dir)));
  assert.ok(pages.length >= 12, `found only ${pages.length} signed-in pages`);

  for (const page of pages) {
    const rule = PAGE_RULES.find(([dir]) => page.startsWith(dir));
    assert.ok(rule, page);
    const asked = rolesAskedFor(read(page));
    assert.ok(asked, `${page} never calls requireRole`);
    assert.deepEqual(asked, [...rule[1]].sort(), `${page} asks for ${JSON.stringify(asked)}, expected ${JSON.stringify(rule[1])}`);
  }
});

test("the team-only account pages ask for admin alone, never for staff", () => {
  const source = read("app/admin/accounts/page.tsx");
  assert.deepEqual(rolesAskedFor(source), ["dcl_admin"]);
});

/* ---------------------------------------------------------------------------
   Server actions (a server action is a public address: anyone can call it, so each one must check)
   --------------------------------------------------------------------------- */

const GUARD = /requireRole\(|await team\(/;
const DATABASE = /getServiceRoleSupabase\(|getServerSupabase\(|\.from\(|service\(path\)/;

test("every server action checks who is asking before it touches the database", () => {
  const files = walk("app", (p) => p.endsWith(".ts") || p.endsWith(".tsx")).filter((p) => read(p).trimStart().startsWith('"use server"'));
  assert.ok(files.length >= 15, `found only ${files.length} action files`);

  for (const file of files) {
    const chunks = read(file).split(/\nexport async function /).slice(1);
    assert.ok(chunks.length >= 1, `${file} has no exported action`);
    for (const chunk of chunks) {
      const name = chunk.match(/^(\w+)/)![1];
      const guard = chunk.search(GUARD);
      assert.ok(guard >= 0, `${file}: ${name} never checks the role`);
      const database = chunk.search(DATABASE);
      assert.ok(database === -1 || guard < database, `${file}: ${name} reaches the database before it checks the role`);
    }
  }
});

/* ---------------------------------------------------------------------------
   API routes
   --------------------------------------------------------------------------- */

const routes = walk("app", (p) => p.endsWith("/route.ts"));

test("every project route needs a signed-in person and turns factories away", () => {
  const projectRoutes = routes.filter((p) => p.startsWith("app/api/projects/"));
  assert.ok(projectRoutes.length >= 12, `found only ${projectRoutes.length} project routes`);

  for (const file of projectRoutes) {
    const source = read(file);
    assert.match(source, /getRouteSupabase\(/, `${file} does not read the session`);
    assert.match(source, /if \(!user\) return unauthorized\(\)/, `${file} does not refuse a signed-out visitor`);
    assert.match(source, /role === "factory"[^\n]*(forbidden|NOT_FOUND)/, `${file} does not turn factories away`);
  }
});

/* Routes that are open on purpose. A new route that is not here and has no session or signature check fails. */
const PUBLIC_ROUTES = [
  "app/api/auth/home/route.ts",
  "app/api/quote-requests/route.ts",
  "app/api/subscribers/route.ts",
  "app/auth/callback/route.ts",
  "app/auth/signout/route.ts",
];

test("the only routes open to everyone are the ones meant to be", () => {
  for (const file of routes) {
    const source = read(file);
    const guarded = /getRouteSupabase\(|handleSquareNotification\(|verifySquareSignature\(/.test(source);
    if (!guarded) assert.ok(PUBLIC_ROUTES.includes(file), `${file} has no session or signature check and is not listed as public`);
  }
  for (const file of PUBLIC_ROUTES) assert.ok(existsSync(file), `${file} is listed as public but does not exist`);
});

test("the public sign-up forms are rate limited", () => {
  for (const file of ["app/api/quote-requests/route.ts", "app/api/subscribers/route.ts"]) {
    assert.match(read(file), /createRateLimiter\(/, `${file} has no rate limit`);
  }
});

test("the Square notification address checks the signature before anything is saved", () => {
  const source = read("app/api/square/webhook/route.ts");
  const check = source.indexOf("handleSquareNotification(");
  assert.ok(check >= 0, "the route does not use the signature check");
  assert.match(source, /x-square-hmacsha256-signature/i);
  const rpc = source.indexOf('.rpc("record_payment_event"');
  assert.ok(rpc === -1 || rpc > check, "the payment is recorded before the signature is checked");
});

/* ---------------------------------------------------------------------------
   The server key, public settings and secrets
   --------------------------------------------------------------------------- */

test("the server database key never reaches the browser", () => {
  assert.ok(read("lib/supabase/admin.ts").includes('import "server-only"'), "lib/supabase/admin.ts must be server-only");

  const files = [...walk("app", (p) => /\.(ts|tsx)$/.test(p)), ...walk("lib", (p) => p.endsWith(".ts"))];
  for (const file of files) {
    const source = read(file);
    if (source.trimStart().startsWith('"use client"')) {
      assert.ok(!/supabase\/admin|SERVICE_ROLE|getServiceRoleSupabase/.test(source), `${file} is a browser file that uses the server key`);
    }
  }
});

test("only three settings are public, and none of them is a secret", () => {
  const files = [...walk("app", (p) => /\.(ts|tsx)$/.test(p)), ...walk("lib", (p) => p.endsWith(".ts")), "proxy.ts", "next.config.ts"];
  const names = new Set<string>();
  for (const file of files) for (const m of read(file).matchAll(/NEXT_PUBLIC_[A-Z0-9_]+/g)) names.add(m[0]);
  assert.deepEqual([...names].sort(), ["NEXT_PUBLIC_SITE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "NEXT_PUBLIC_SUPABASE_URL"]);
  for (const name of names) assert.ok(!/SECRET|SERVICE|TOKEN|PRIVATE/.test(name), `${name} sounds like a secret but is public`);

  const example = existsSync(".env.example") ? read(".env.example") : "";
  for (const m of example.matchAll(/NEXT_PUBLIC_[A-Z0-9_]+/g)) assert.ok(!/SECRET|SERVICE|TOKEN|PRIVATE/.test(m[0]), `${m[0]} in .env.example sounds like a secret`);
});

test("no secret is written in the source", () => {
  const files = [
    ...walk("app", (p) => /\.(ts|tsx|css|json)$/.test(p)),
    ...walk("lib", (p) => p.endsWith(".ts")),
    ...walk("tests", (p) => p.endsWith(".ts") && !p.endsWith("securityScan.test.ts")),
    ...walk("supabase", (p) => p.endsWith(".sql")),
    "proxy.ts",
    "next.config.ts",
  ];
  const patterns: [string, RegExp][] = [
    ["a Brevo key", /xkeysib-[a-z0-9-]{20,}/i],
    ["an OpenAI or Anthropic key", /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{24,}/],
    ["a Square token", /\bEAAA[A-Za-z0-9_-]{40,}/],
    ["a Stripe live key", /\b[sr]k_live_[A-Za-z0-9]{10,}/],
    ["a Supabase secret key", /\bsb_secret_[A-Za-z0-9_-]{10,}/],
    ["a signed token (JWT)", /\beyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/],
    ["a private key", /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],
  ];
  for (const file of files) {
    const source = read(file);
    for (const [label, pattern] of patterns) assert.ok(!pattern.test(source), `${file} looks like it contains ${label}`);
  }
});

test("environment files are kept out of git", () => {
  const ignore = read(".gitignore");
  assert.match(ignore, /^\.env\*?$/m, ".gitignore must ignore .env files");
  assert.ok(!/^!\.env\.local/m.test(ignore), ".env.local must stay ignored");
});

/* ---------------------------------------------------------------------------
   proxy.ts
   --------------------------------------------------------------------------- */

test("the proxy sends signed-out visitors away from every signed-in area, and leaves the entry pages open", () => {
  const source = read("proxy.ts");
  const list = source.match(/SIGNED_IN_ONLY\s*=\s*\[([^\]]*)\]/);
  assert.ok(list, "SIGNED_IN_ONLY not found in proxy.ts");
  const guarded = [...list[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);

  for (const area of ["/account", "/admin", "/factory", "/app", "/project"]) assert.ok(guarded.includes(area), `${area} must need a session`);
  for (const open of ["/", "/signin", "/set-password", "/start", "/privacy", "/terms", "/updates"]) {
    assert.ok(!guarded.includes(open), `${open} must stay open to signed-out visitors`);
  }

  /* every folder that has a role-checked page must be in the list */
  const roleFolders = new Set(
    walk("app", (p) => p.endsWith("/page.tsx") && /requireRole\(/.test(read(p))).map((p) => "/" + p.split("/")[1])
  );
  for (const folder of roleFolders) assert.ok(guarded.includes(folder), `${folder} has role-checked pages but is not in SIGNED_IN_ONLY`);
});

/* ---------------------------------------------------------------------------
   The database
   --------------------------------------------------------------------------- */

const migrations = walk("supabase/migrations", (p) => p.endsWith(".sql")).sort();

test("every table has row level security switched on", () => {
  const created = new Map<string, string>();
  const secured = new Set<string>();

  for (const file of migrations) {
    const sql = sqlCode(file);
    for (const m of sql.matchAll(/create table (?:if not exists )?(?:public\.)?(\w+)/gi)) if (!created.has(m[1])) created.set(m[1], file);
    for (const m of sql.matchAll(/alter table (?:public\.)?(\w+)\s+enable row level security/gi)) secured.add(m[1]);
    /* a loop that secures several tables: foreach t in array array['a','b'] ... enable row level security */
    for (const loop of sql.matchAll(/foreach\s+\w+\s+in\s+array\s+array\[([^\]]*)\]([\s\S]*?)end loop/gi)) {
      if (/enable row level security/i.test(loop[2])) for (const name of loop[1].matchAll(/'(\w+)'/g)) secured.add(name[1]);
    }
  }

  assert.ok(created.size >= 20, `found only ${created.size} tables`);
  const open = [...created.entries()].filter(([name]) => !secured.has(name)).map(([name, file]) => `${name} (${file})`);
  assert.deepEqual(open, [], `tables without row level security: ${open.join(", ")}`);
});

test("no policy lets everyone read or write", () => {
  for (const file of migrations) {
    const sql = sqlCode(file);
    assert.ok(!/using\s*\(\s*true\s*\)/i.test(sql), `${file} has a policy with using (true)`);
    assert.ok(!/with check\s*\(\s*true\s*\)/i.test(sql), `${file} has a policy with with check (true)`);
  }
});

test("a signed-out visitor can only add to the two public sign-up forms", () => {
  let seen = 0;
  for (const file of migrations) {
    const sql = sqlCode(file);
    for (const grant of sql.matchAll(/grant\s+([^;]*?)\s+to\s+([^;]*)\banon\b[^;]*;/gi)) {
      seen += 1;
      const what = grant[1];
      assert.match(what, /^insert\b/i, `${file}: anon is granted more than insert (${what.slice(0, 60)})`);
      assert.match(what, /\b(subscribers|quote_requests)\b/i, `${file}: anon may write to a table that is not a sign-up form`);
    }
  }
  assert.ok(seen >= 2, "expected to find the two public sign-up grants");
});

test("every SQL check rolls itself back, so a check can never leave test data behind", () => {
  const checks = walk("supabase/tests", (p) => p.endsWith(".sql"));
  assert.ok(checks.length >= 15, `found only ${checks.length} SQL checks`);
  for (const file of checks) {
    const sql = sqlCode(file);
    assert.match(sql, /raise exception\s+'[A-Z ]*REPORT \(nothing was saved\)/, `${file} must end with the deliberate error that rolls it back`);
    assert.ok(!/\bcommit\s*;/i.test(sql), `${file} must never commit`);
  }
});

/* ---------------------------------------------------------------------------
   Added in the week 10 security review
   --------------------------------------------------------------------------- */

test("every page is sent with the browser safety headers", () => {
  const config = read("next.config.ts");
  for (const header of ["X-Content-Type-Options", "nosniff", "X-Frame-Options", "DENY", "Referrer-Policy", "Permissions-Policy"]) {
    assert.ok(config.includes(header), `next.config.ts is missing ${header}`);
  }
  assert.ok(config.includes('source: "/:path*"'), "the headers must apply to every path");
});

test("the private bucket stays private and has a size cap", () => {
  const sql = migrations.map(sqlCode).join("\n");
  assert.match(sql, /update storage\.buckets\s+set public = false/i, "the bucket must be switched to private");
  assert.match(sql, /file_size_limit\s*=\s*52428800/, "the bucket must cap a single file at 50 MB");
  assert.ok(!/set public = true/i.test(sql), "no migration may make the bucket public");
});

test("the project update route only writes cleaned text fields and does not reveal database hints", () => {
  const route = read("app/api/projects/[projectId]/route.ts");
  assert.match(route, /cleanProjectPatch\(/, "PATCH must clean the body first");
  assert.ok(!/Row Level Security/i.test(route), "an error answer must not describe the database rules");
  assert.ok(!/body\[field\]/.test(route), "the body must not be copied field by field without checks");
});

test("the error alert email can never carry request headers, cookies or bodies", () => {
  const alert = read("lib/errorAlert.ts") + read("lib/errorReport.ts") + read("instrumentation.ts");
  assert.ok(!/request\.headers|\.cookies|request\.body|\.json\(\)/.test(alert.replace(/\/\*[\s\S]*?\*\//g, "")), "an alert must use only the path, method and a cleaned message");
});
