import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

/* Safeguards around money and stages, checked by reading the source. They fail when someone removes a rule
   that keeps payments honest: the browser choosing an amount, the shipping gate going missing, the database
   losing its own check of the amount, or a database function that only the server may call becoming public. */

const read = (path: string) => readFileSync(path, "utf8");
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

const sqlCode = (path: string) =>
  read(path)
    .split(/\r?\n/)
    .map((line) => line.replace(/--.*$/, ""))
    .join("\n");

/* ---------- the browser never chooses what is charged ---------- */

test("the customer's browser sends only which payment, never an amount", () => {
  const card = read("app/project/[projectId]/PaymentCard.tsx");
  const post = card.match(/method:\s*"POST"[\s\S]*?body:\s*JSON\.stringify\(([^)]*)\)/);
  assert.ok(post, "the card's POST was not found");
  assert.match(post[1], /kind/, "the card must send the kind of payment");
  assert.ok(!/amount|cents|total|price/i.test(post[1]), `the card sends ${post[1]}`);

  const route = read("app/api/projects/[projectId]/payments/route.ts");
  assert.match(route, /as \{ kind\?: unknown \} \| null/, "the route must read only `kind` from the request");
  assert.ok(!/body\??\.(amount|cents|total|price)/i.test(route), "the route must never read an amount from the request");
});

test("the amount charged always comes from the verified quote on the server", () => {
  const start = read("lib/paymentStartServer.ts");
  assert.match(start, /amount_cents:\s*next\.amountCents/, "the payment row must be created from the amount the server worked out");
  assert.match(start, /amountCents:\s*payment\.amount_cents/, "the Square link must use the amount stored on the payment row");
  assert.ok(!/opts\.(amount|cents|total)/i.test(start), "no amount may come from the caller");

  const context = read("lib/paymentContext.ts");
  assert.match(context, /\.eq\("kind",\s*"verified"\)/, "only a verified quote may be paid");
  assert.match(context, /\.eq\("shown_to_customer",\s*true\)/, "only a quote the customer was shown may be paid");
});

test("only the owner of the project can start a payment", () => {
  const start = read("lib/paymentStartServer.ts");
  assert.match(start, /context\.project\.owner_id !== opts\.userId/, "the owner check is missing");
  assert.match(start, /status:\s*403/, "a non-owner must get 403");
  const route = read("app/api/projects/[projectId]/payments/route.ts");
  assert.match(route, /role === "factory"\) return forbidden\(\)/, "a factory must never reach the payment route");
});

/* ---------- the shipping gate ---------- */

test("the factory's Mark as shipped is gated on the balance, and the gate fails closed", () => {
  const action = read("app/factory/actions.ts");
  assert.match(action, /import \{[^}]*shippingBlocked[^}]*\} from "..\/..\/lib\/payments"/, "shippingBlocked is not used");
  assert.match(action, /import \{ paymentsEnabled \} from "..\/..\/lib\/squareClient"/, "the gate must follow the payments switch");

  const gate = action.indexOf('move.to === "shipping" && paymentsEnabled()');
  assert.ok(gate >= 0, "the gate condition is missing");
  const update = action.indexOf(".update({", gate);
  assert.ok(update > gate, "the stage update must come after the gate");

  const block = action.slice(gate, update);
  assert.match(block, /getServiceRoleSupabase\(\)[\s\S]*\.from\("payments"\)/, "the gate must read payments with the server key (a factory cannot see them)");
  assert.match(block, /if \(paymentError\)[\s\S]*back\(path, \{ error: "save_failed" \}\)/, "if the payments cannot be read, shipping must be refused");
  assert.match(block, /shippingBlocked\(move\.to, true,[\s\S]*back\(path, \{ error: "balance_unpaid" \}\)/, "an unpaid balance must refuse shipping");
});

test("a factory can reach only its own two floor steps through the action", () => {
  const action = read("app/factory/actions.ts");
  assert.match(action, /factoryMoveFor\(project\.status\)/, "the move must come from the allowed list");
  assert.match(action, /\.eq\("factory_id", profile\.factory_id\)\s*\.eq\("status", project\.status\)/, "the update must repeat the factory and the stage");
});

/* ---------- the database repeats the rules ---------- */

const payments = () => sqlCode("supabase/migrations/20261116000000_payments.sql");

test("the database checks every payment amount itself", () => {
  const sql = payments();
  assert.match(sql, /create trigger payments_check_new\s+before insert on public\.payments/i, "no check on a new payment");
  assert.match(sql, /The deposit must be exactly half of the quote/, "the deposit amount is not checked");
  assert.match(sql, /The balance must be exactly the other half of the quote/, "the balance amount is not checked");
  assert.match(sql, /Only a verified quote that has been shown to the customer can be paid/, "the quote is not checked");
  assert.match(sql, /The balance can only be paid after the deposit for the same quote/, "the order of the two payments is not checked");
  assert.match(sql, /amount_cents\s+integer not null check \(amount_cents > 0\)/i, "amounts must be whole cents above zero");
});

test("a payment can never be edited into something else, and cannot be paid twice", () => {
  const sql = payments();
  assert.match(sql, /create trigger payments_check_change\s+before update on public\.payments/i, "no check on changes to a payment");
  assert.match(sql, /What a payment is for, and its amount, cannot be changed/, "the amount can be edited");
  assert.match(sql, /create unique index if not exists payments_one_live_per_kind[\s\S]*where status in \('pending', 'paid'\)/i, "two live payments of one kind must be impossible");
  assert.match(sql, /create unique index if not exists payments_provider_order_key/i, "one Square order must belong to one payment");
});

test("customers and the public can read payments at most, never write them", () => {
  const sql = payments();
  assert.match(sql, /revoke all on table public\.payments from anon, authenticated/i);
  assert.match(sql, /grant select on table public\.payments to authenticated/i);
  assert.ok(!/grant\s+(insert|update|delete|all)[^;]*on table public\.payments[^;]*to\s+(anon|authenticated)/i.test(sql), "payments must not be writable by customers");
  assert.match(sql, /revoke all on table public\.payment_events from anon, authenticated/i);
});

test("the functions only the server may call are closed to everyone else", () => {
  const fns: [string, string, string][] = [
    ["supabase/migrations/20261116000000_payments.sql", "record_payment_event", "(text, text, text, text, text, integer, text)"],
    ["supabase/migrations/20261123000000_proofs.sql", "decide_proof", "(uuid, uuid, text, text)"],
  ];
  for (const [file, name, args] of fns) {
    const sql = sqlCode(file);
    assert.ok(sql.includes(`revoke all on function public.${name}${args} from public, anon, authenticated`), `${name} must be closed to public, anon and authenticated`);
    assert.ok(sql.includes(`grant execute on function public.${name}${args} to service_role`), `${name} must be callable by the server only`);
    assert.ok(!new RegExp(`grant execute on function public\\.${name}[^;]*to[^;]*\\b(anon|authenticated|public)\\b`, "i").test(sql), `${name} must not be granted to a public role`);
  }
});

test("only the server's own code calls the functions that move money and stages", () => {
  const appFiles = [...walk("app", (p) => /\.(ts|tsx)$/.test(p)), ...walk("lib", (p) => p.endsWith(".ts"))];
  const callers = (needle: string) => appFiles.filter((f) => read(f).includes(needle));
  assert.deepEqual(callers('rpc("record_payment_event"'), ["app/api/square/webhook/route.ts"]);
  assert.deepEqual(callers('rpc("decide_proof"'), ["app/api/projects/[projectId]/proofs/route.ts"]);
  for (const file of [...callers('rpc("record_payment_event"'), ...callers('rpc("decide_proof"')]) {
    assert.ok(!read(file).trimStart().startsWith('"use client"'), `${file} must not be a browser file`);
  }
});

test("a paid deposit moves the project to Proof, and an approved proof moves it to Production, in the database", () => {
  assert.match(payments(), /new_status = 'paid' and pay\.kind = 'deposit'[\s\S]*set status = 'proof'[\s\S]*status in \('approved', 'payment'\)/i);
  const proofs = sqlCode("supabase/migrations/20261123000000_proofs.sql");
  assert.match(proofs, /p_decision = 'approved'[\s\S]*set status = 'production'[\s\S]*status = 'proof'/i);
  assert.match(proofs, /Only the owner of the project can decide on a proof/);
});
