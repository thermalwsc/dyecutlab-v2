import { test } from "node:test";
import assert from "node:assert/strict";
import {
  APP_ROLES,
  ROLE_HOME,
  ROLE_LABELS,
  homePathForRole,
  isAppRole,
  isPathAllowedForRole,
  normalizeRole,
  resolveLandingPath,
  safeInternalPath,
  type AppRole,
} from "../lib/auth/roles.ts";

/* Sign-in and role rules. These are the rules that decide who may open what and where a person lands after
   signing in. They are pure, so they are tested directly. The pages and routes that USE them are checked in
   tests/securityScan.test.ts. */

const SHARED = ["/app", "/app/chat", "/project/DCL-00110", "/project?tab=files"];

test("there are exactly four roles, each with a label and a home page", () => {
  assert.deepEqual([...APP_ROLES], ["customer", "dcl_staff", "dcl_admin", "factory"]);
  for (const role of APP_ROLES) {
    assert.ok(ROLE_LABELS[role], `label for ${role}`);
    assert.ok(ROLE_HOME[role].path.startsWith("/"), `home for ${role}`);
  }
  assert.equal(homePathForRole("customer"), "/account");
  assert.equal(homePathForRole("factory"), "/factory");
  assert.equal(homePathForRole("dcl_staff"), "/admin");
  assert.equal(homePathForRole("dcl_admin"), "/admin");
});

test("a broken or forged role is never promoted: it always becomes customer", () => {
  const junk: unknown[] = [
    undefined, null, "", " ", "admin", "root", "staff", "owner", "DCL_ADMIN", "Dcl_Staff", "FACTORY",
    " dcl_admin", "dcl_admin ", "dcl_admin\n", "dcl_admin;", 0, 1, true, {}, [], ["dcl_admin"], { role: "dcl_admin" },
    "__proto__", "constructor", "toString", "hasOwnProperty",
  ];
  for (const value of junk) {
    assert.equal(normalizeRole(value), "customer", `${JSON.stringify(value)} must become customer`);
    assert.equal(isAppRole(value), false, `${JSON.stringify(value)} is not a role`);
  }
  for (const role of APP_ROLES) assert.equal(normalizeRole(role), role, `${role} stays itself`);
});

test("a customer can reach only their own pages and the shared chat and project pages", () => {
  for (const ok of ["/account", "/account/settings", "/account?x=1", ...SHARED]) assert.equal(isPathAllowedForRole("customer", ok), true, ok);
  for (const no of ["/admin", "/admin/projects", "/admin/accounts", "/factory", "/factory/projects/DCL-00110", "/", "/signin", "", "/start"]) {
    assert.equal(isPathAllowedForRole("customer", no), false, `customer must not land on ${no}`);
  }
});

test("a factory can reach only the factory portal and the shared pages", () => {
  for (const ok of ["/factory", "/factory/projects/DCL-00116", "/factory?lang=en", ...SHARED]) assert.equal(isPathAllowedForRole("factory", ok), true, ok);
  for (const no of ["/admin", "/admin/projects", "/admin/pricing", "/account", "/account/x", "/", ""]) {
    assert.equal(isPathAllowedForRole("factory", no), false, `factory must not land on ${no}`);
  }
});

test("the team can reach the team workspace, and customers' and factories' pages are not theirs to land on", () => {
  for (const role of ["dcl_staff", "dcl_admin"] as AppRole[]) {
    for (const ok of ["/admin", "/admin/projects", "/admin/requests/abc", "/admin?x=1", ...SHARED]) assert.equal(isPathAllowedForRole(role, ok), true, `${role} ${ok}`);
    for (const no of ["/account", "/factory", "/factory/projects/DCL-00110", "/", ""]) assert.equal(isPathAllowedForRole(role, no), false, `${role} must not land on ${no}`);
  }
});

test("a path that only starts with an area's name is not in that area", () => {
  const lookalikes: [AppRole, string][] = [
    ["customer", "/accountant"], ["customer", "/accounts"], ["customer", "/account-admin"],
    ["factory", "/factory-admin"], ["factory", "/factories"],
    ["dcl_staff", "/administrator"], ["dcl_admin", "/admin-panel"], ["dcl_staff", "/administrator/x"],
    ["customer", "/application"], ["customer", "/apps"], ["customer", "/projects"], ["customer", "/project-x/y"],
  ];
  for (const [role, path] of lookalikes) assert.equal(isPathAllowedForRole(role, path), false, `${role} must not land on ${path}`);
});

const HOSTILE = [
  "//evil.com", "//evil.com/account", "///evil.com", "/\\evil.com", "/\\/evil.com", "\\\\evil.com",
  "https://evil.com", "http://evil.com/account", "javascript:alert(1)", "data:text/html,<script>1</script>", "evil.com", " /account",
  "/\t/evil.com", "/\n/evil.com", "/\r/evil.com", "/\r\n/evil.com", "/\u0000/evil.com", "/\u007f/evil.com", "/account\n/\n/evil.com",
  "/account\\evil.com", "", null, undefined,
];

test("a return address that could leave our site is refused", () => {
  for (const value of HOSTILE) assert.equal(safeInternalPath(value as string | null | undefined), null, `${JSON.stringify(value)} must be refused`);
  for (const ok of ["/account", "/app?x=1", "/project/DCL-00110", "/factory/projects/DCL-00116?lang=en", "/%2f/evil.com", "/a b"]) {
    assert.equal(safeInternalPath(ok), ok, `${ok} is one of our own pages`);
  }
});

test("a hostile return address always lands a person on their own home page", () => {
  for (const role of APP_ROLES) {
    for (const value of HOSTILE) assert.equal(resolveLandingPath(role, value as string | null | undefined), homePathForRole(role), `${role} ${JSON.stringify(value)}`);
    assert.equal(resolveLandingPath(role), homePathForRole(role), `${role} with no address`);
  }
});

test("a return address inside the person's own area is kept, and one in another area is not", () => {
  assert.equal(resolveLandingPath("customer", "/account/settings"), "/account/settings");
  assert.equal(resolveLandingPath("customer", "/project/DCL-00110"), "/project/DCL-00110");
  assert.equal(resolveLandingPath("factory", "/factory/projects/DCL-00116"), "/factory/projects/DCL-00116");
  assert.equal(resolveLandingPath("dcl_staff", "/admin/projects"), "/admin/projects");
  assert.equal(resolveLandingPath("customer", "/admin"), "/account");
  assert.equal(resolveLandingPath("customer", "/factory/projects/DCL-00116"), "/account");
  assert.equal(resolveLandingPath("factory", "/admin/accounts"), "/factory");
  assert.equal(resolveLandingPath("factory", "/account"), "/factory");
  assert.equal(resolveLandingPath("dcl_staff", "/account"), "/admin");
  assert.equal(resolveLandingPath("dcl_admin", "/factory"), "/admin");
});

test("whatever address is given, the landing page is a plain path on our own site", () => {
  const inputs: (string | null | undefined)[] = [...HOSTILE as (string | null | undefined)[], "/account", "/admin", "/factory", "/app", "/project/x"];
  for (const role of APP_ROLES) {
    for (const value of inputs) {
      const out = resolveLandingPath(role, value);
      assert.ok(out.startsWith("/") && !out.startsWith("//"), `${role} ${JSON.stringify(value)} -> ${out}`);
      assert.ok(!/[\u0000-\u001f\u007f\\]/.test(out), `${role} ${JSON.stringify(value)} -> control character in ${JSON.stringify(out)}`);
    }
  }
});
