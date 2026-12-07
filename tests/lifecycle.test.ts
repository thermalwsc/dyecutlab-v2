import { test } from "node:test";
import assert from "node:assert/strict";
import { PROJECT_STATUSES } from "../app/admin/statuses.ts";
import { factoryMoveFor } from "../lib/factoryWork.ts";
import {
  BALANCE_OPEN_STATUSES,
  DEPOSIT_OPEN_STATUSES,
  amountFor,
  balancePaid,
  depositPaid,
  nextPayment,
  shippingBlocked,
  splitCents,
  type PaymentRow,
} from "../lib/payments.ts";
import { productionOpen } from "../lib/productionUpdates.ts";
import { proofsOpen } from "../lib/proofs.ts";
import { shippingOpen } from "../lib/shipping.ts";

/* The order's stages and the money, together. Each rule already has its own tests; these check that the rules
   FIT: which stage opens which feature, and that a whole order can go from approved to delivered with the
   customer paying exactly the quote, in two halves, and the factory unable to ship before the second half. */

type Window = {
  deposit: boolean;
  balance: boolean;
  proofs: boolean;
  productionUpdates: boolean;
  shippingDetails: boolean;
  factoryMoveTo: string | null;
};

/* The design, stage by stage. If someone changes a window by accident, this table fails. */
const NOTHING: Window = { deposit: false, balance: false, proofs: false, productionUpdates: false, shippingDetails: false, factoryMoveTo: null };
const WINDOWS: Record<(typeof PROJECT_STATUSES)[number], Window> = {
  lead: NOTHING,
  development: NOTHING,
  quote_ready: NOTHING,
  factory_review: NOTHING,
  approved: { ...NOTHING, deposit: true },
  payment: { ...NOTHING, deposit: true },
  proof: { ...NOTHING, proofs: true },
  production: { ...NOTHING, balance: true, productionUpdates: true, factoryMoveTo: "qc" },
  qc: { ...NOTHING, balance: true, productionUpdates: true, factoryMoveTo: "shipping" },
  shipping: { ...NOTHING, shippingDetails: true },
  delivered: { ...NOTHING, shippingDetails: true },
};

function windowFor(status: string): Window {
  return {
    deposit: (DEPOSIT_OPEN_STATUSES as readonly string[]).includes(status),
    balance: (BALANCE_OPEN_STATUSES as readonly string[]).includes(status),
    proofs: proofsOpen(status),
    productionUpdates: productionOpen(status),
    shippingDetails: shippingOpen(status),
    factoryMoveTo: factoryMoveFor(status)?.to ?? null,
  };
}

test("every stage has exactly the features the design gives it", () => {
  assert.deepEqual(Object.keys(WINDOWS), [...PROJECT_STATUSES], "the table must list every stage, in order");
  for (const status of PROJECT_STATUSES) assert.deepEqual(windowFor(status), WINDOWS[status], `stage ${status}`);
});

test("a stage nobody has heard of opens nothing", () => {
  for (const status of ["", "Archived", "cancelled", "proofs", "PRODUCTION ", null, undefined, "__proto__"]) {
    assert.deepEqual(windowFor(status as string), NOTHING, `${JSON.stringify(status)} must open nothing`);
  }
});

test("the money windows never overlap and never open before their turn", () => {
  const order = [...PROJECT_STATUSES];
  const at = (s: string) => order.indexOf(s as (typeof PROJECT_STATUSES)[number]);
  for (const s of DEPOSIT_OPEN_STATUSES) assert.ok(at(s) < at("proof"), `the deposit (${s}) must be asked for before the proof`);
  for (const s of BALANCE_OPEN_STATUSES) {
    assert.ok(at(s) > at("proof"), `the balance (${s}) must wait until after the proof`);
    assert.ok(at(s) < at("shipping"), `the balance (${s}) must be asked for before shipping`);
  }
  for (const s of DEPOSIT_OPEN_STATUSES) assert.ok(!(BALANCE_OPEN_STATUSES as readonly string[]).includes(s), `${s} cannot open both payments`);
});

test("a feature never opens in a stage that comes before the one it needs", () => {
  const index = (s: string) => PROJECT_STATUSES.indexOf(s as (typeof PROJECT_STATUSES)[number]);
  for (const status of PROJECT_STATUSES) {
    const w = windowFor(status);
    if (w.proofs) assert.ok(index(status) > index("payment"), "proofs open only after the deposit stage");
    if (w.productionUpdates) assert.ok(index(status) > index("proof"), "production updates open only after the proof");
    if (w.shippingDetails) assert.ok(index(status) >= index("shipping"), "shipping details open only once the order is shipped");
  }
});

/* ---------------------------------------------------------------------------
   One order, from approved to delivered
   --------------------------------------------------------------------------- */

const row = (kind: "deposit" | "balance", status: string, amount_cents: number): PaymentRow => ({ kind, status, amount_cents });

for (const total of [2, 3, 101, 12345, 100000, 99999999]) {
  test(`an order of ${total} cents goes from approved to delivered, paid in two halves, shipped only after the second`, () => {
    const { deposit, balance } = splitCents(total);
    assert.equal(deposit + balance, total, "the two halves are exactly the quote");

    let payments: PaymentRow[] = [];

    /* approved: the deposit is asked for, nothing else is open */
    let next = nextPayment("approved", total, payments);
    assert.deepEqual(next, { due: "deposit", amountCents: deposit, resume: false });
    assert.equal(proofsOpen("approved"), false);
    assert.equal(factoryMoveFor("approved"), null);

    /* a deposit link is made: the same link is resumed, never a second one */
    payments = [row("deposit", "pending", deposit)];
    assert.deepEqual(nextPayment("payment", total, payments), { due: "deposit", amountCents: deposit, resume: true });

    /* the deposit is paid (the database moves the project to Proof) */
    payments = [row("deposit", "paid", deposit)];
    assert.equal(depositPaid(payments), true);
    next = nextPayment("proof", total, payments);
    assert.deepEqual(next, { due: null, why: "not_yet" }, "while the proof is being made nothing is due");
    assert.equal(proofsOpen("proof"), true);
    assert.equal(productionOpen("proof"), false, "no production updates before the proof is approved");
    assert.equal(factoryMoveFor("proof"), null, "the factory cannot move a project out of Proof itself");

    /* the proof is approved (the database moves the project to Production): the balance is now due */
    assert.equal(proofsOpen("production"), false);
    next = nextPayment("production", total, payments);
    assert.deepEqual(next, { due: "balance", amountCents: balance, resume: false });
    assert.equal(productionOpen("production"), true);
    assert.equal(factoryMoveFor("production")?.to, "qc");

    /* quality check: the factory may take the next step, but shipping is refused until the balance is paid */
    assert.equal(factoryMoveFor("qc")?.to, "shipping");
    assert.equal(shippingBlocked("shipping", true, payments), true, "deposit only: shipping refused");
    payments = [...payments, row("balance", "pending", balance)];
    assert.equal(shippingBlocked("shipping", true, payments), true, "balance link made but not paid: shipping refused");
    assert.deepEqual(nextPayment("qc", total, payments), { due: "balance", amountCents: balance, resume: true });
    payments = [payments[0], row("balance", "failed", balance)];
    assert.equal(shippingBlocked("shipping", true, payments), true, "balance failed: shipping refused");
    assert.equal(nextPayment("qc", total, payments).due, "balance", "and the customer can try again");

    /* the balance is paid: nothing more is due and shipping is allowed */
    payments = [row("deposit", "paid", deposit), row("balance", "paid", balance)];
    assert.equal(balancePaid(payments), true);
    assert.equal(shippingBlocked("shipping", true, payments), false);
    assert.deepEqual(nextPayment("qc", total, payments), { due: null, why: "all_paid" });
    const paid = payments.filter((p) => p.status === "paid").reduce((sum, p) => sum + p.amount_cents, 0);
    assert.equal(paid, total, "the customer paid exactly the quote, no more and no less");
    assert.equal(amountFor("deposit", total) + amountFor("balance", total), total);

    /* shipped, then delivered: only shipping details are open, and nothing more is asked for */
    for (const status of ["shipping", "delivered"]) {
      assert.equal(shippingOpen(status), true);
      assert.equal(productionOpen(status), false, `no production updates once ${status}`);
      assert.equal(nextPayment(status, total, payments).due, null);
      assert.equal(factoryMoveFor(status), null, "the factory has nothing left to move");
    }
  });
}

test("refunding the balance puts the shipping gate back", () => {
  const payments = [row("deposit", "paid", 500), row("balance", "refunded", 500)];
  assert.equal(balancePaid(payments), false);
  assert.equal(shippingBlocked("shipping", true, payments), true);
});

test("the gate asks only about shipping, and only while payments are on", () => {
  const unpaid = [row("deposit", "paid", 500)];
  for (const status of PROJECT_STATUSES) {
    const move = factoryMoveFor(status);
    if (!move) continue;
    assert.equal(shippingBlocked(move.to, true, unpaid), move.to === "shipping", `moving ${status} to ${move.to}`);
    assert.equal(shippingBlocked(move.to, false, unpaid), false, "with payments off the gate stays open");
  }
});
