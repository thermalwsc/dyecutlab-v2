import { test } from "node:test";
import assert from "node:assert/strict";
import { PROJECT_STATUSES } from "../app/admin/statuses.ts";
import {
  BALANCE_OPEN_STATUSES,
  DEPOSIT_OPEN_STATUSES,
  amountFor,
  balancePaid,
  formatCents,
  nextPayment,
  shippingBlocked,
  splitCents,
  toCents,
  type PaymentRow,
} from "../lib/payments.ts";

/* Payment rules, tried exhaustively instead of by example. Money is the part of the site where one wrong case
   costs real money or blocks a real order, so these loop over every amount and every combination. */

/* ---------- amounts ---------- */

test("every amount from one cent to 2,500 dollars survives dollars and back without a slip", () => {
  for (let cents = 1; cents <= 250_000; cents++) {
    const dollars = cents / 100;
    assert.equal(toCents(dollars), cents, `${dollars} dollars`);
    assert.equal(toCents(dollars.toFixed(2)), cents, `"${dollars.toFixed(2)}" dollars`);
  }
});

test("float noise in a quote total is read as the amount the team meant", () => {
  assert.equal(toCents(0.1 + 0.2), 30);
  assert.equal(toCents(1.1 * 3), 330);
  assert.equal(toCents(19.99 * 3), 5997);
  assert.equal(toCents(1000.0000000000001), 100000);
  assert.equal(toCents(" 12.30 "), 1230);
});

test("the two halves always add up to the total, and the deposit is never smaller than the balance", () => {
  const totals: number[] = [];
  for (let c = 2; c <= 250_000; c++) totals.push(c);
  /* a fixed seed, so a failure can be repeated */
  let seed = 123456789;
  for (let i = 0; i < 5000; i++) {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    totals.push(2 + (seed % 1_999_999_998));
  }
  for (const total of totals) {
    const { deposit, balance } = splitCents(total);
    assert.equal(deposit + balance, total, `${total}`);
    assert.ok(Number.isInteger(deposit) && Number.isInteger(balance), `${total} whole cents`);
    assert.ok(deposit > 0 && balance > 0, `${total} both halves are real payments`);
    assert.ok(deposit >= balance && deposit - balance <= 1, `${total} halves differ by at most one cent`);
    assert.equal(amountFor("deposit", total), deposit);
    assert.equal(amountFor("balance", total), balance);
  }
});

test("a one cent quote is all deposit, with nothing left for a balance", () => {
  assert.deepEqual(splitCents(1), { deposit: 1, balance: 0 });
});

test("amounts are shown as dollars and cents for a person", () => {
  assert.equal(formatCents(100), "$1.00");
  assert.equal(formatCents(50000), "$500.00");
  assert.equal(formatCents(123456), "$1,234.56");
  assert.equal(formatCents(1), "$0.01");
});

/* ---------- what is due, for every stage and every state of the two payments ---------- */

const STAGES: (string | null)[] = [...PROJECT_STATUSES, "", "archived", "PROOF", null];
const STATES = [undefined, "pending", "paid", "failed", "canceled", "refunded"] as const;
const TOTALS: (number | null)[] = [null, 1, 2, 100_000, 99_999_999];

function rows(deposit: (typeof STATES)[number], balance: (typeof STATES)[number], total: number | null): PaymentRow[] {
  const base = total ?? 100_000;
  const out: PaymentRow[] = [];
  if (deposit) out.push({ kind: "deposit", status: deposit, amount_cents: splitCents(base).deposit });
  if (balance) out.push({ kind: "balance", status: balance, amount_cents: splitCents(base).balance });
  return out;
}

test("whatever the stage and whatever has been paid, the customer is never asked for the wrong thing", () => {
  let combinations = 0;
  for (const stage of STAGES) {
    for (const deposit of STATES) {
      for (const balance of STATES) {
        for (const total of TOTALS) {
          combinations++;
          const payments = rows(deposit, balance, total);
          const result = nextPayment(stage, total, payments);
          const label = `stage=${stage} deposit=${deposit} balance=${balance} total=${total}`;
          const s = (stage || "").toLowerCase();

          if (total === null) {
            assert.deepEqual(result, { due: null, why: "no_quote" }, label);
            continue;
          }
          if (deposit === "paid" && balance === "paid") {
            assert.deepEqual(result, { due: null, why: "all_paid" }, label);
            continue;
          }
          if (result.due === "deposit") {
            assert.notEqual(deposit, "paid", `${label}: asked for a deposit that is already paid`);
            assert.ok((DEPOSIT_OPEN_STATUSES as readonly string[]).includes(s), `${label}: deposit asked for outside its stages`);
            assert.equal(result.amountCents, amountFor("deposit", total), label);
            assert.equal(result.resume, deposit === "pending", `${label}: resume must mean a waiting link exists`);
          }
          if (result.due === "balance") {
            assert.equal(deposit, "paid", `${label}: balance asked for before the deposit was paid`);
            assert.notEqual(balance, "paid", `${label}: asked for a balance that is already paid`);
            assert.ok((BALANCE_OPEN_STATUSES as readonly string[]).includes(s), `${label}: balance asked for outside its stages`);
            assert.equal(result.amountCents, amountFor("balance", total), label);
            assert.equal(result.resume, balance === "pending", `${label}: resume must mean a waiting link exists`);
          }
          if (result.due !== null) {
            assert.ok(Number.isInteger(result.amountCents) && result.amountCents >= 0, `${label}: amount must be whole cents`);
          } else {
            assert.ok(["not_yet", "all_paid", "no_quote"].includes(result.why), label);
          }
        }
      }
    }
  }
  assert.ok(combinations >= 2000, `only ${combinations} combinations were tried`);
});

test("a paid deposit is never asked for again, and a balance is never asked for before it", () => {
  for (const stage of PROJECT_STATUSES) {
    const afterDeposit = nextPayment(stage, 100_000, rows("paid", undefined, 100_000));
    assert.notEqual(afterDeposit.due, "deposit", `${stage}: deposit asked for again`);
    const beforeDeposit = nextPayment(stage, 100_000, rows(undefined, undefined, 100_000));
    assert.notEqual(beforeDeposit.due, "balance", `${stage}: balance asked for before the deposit`);
  }
});

test("a failed or cancelled payment frees the customer to try again at every stage that asks", () => {
  for (const state of ["failed", "canceled"] as const) {
    for (const stage of DEPOSIT_OPEN_STATUSES) {
      assert.deepEqual(nextPayment(stage, 100_000, rows(state, undefined, 100_000)), { due: "deposit", amountCents: 50_000, resume: false });
    }
    for (const stage of BALANCE_OPEN_STATUSES) {
      assert.deepEqual(nextPayment(stage, 100_000, rows("paid", state, 100_000)), { due: "balance", amountCents: 50_000, resume: false });
    }
  }
});

/* ---------- the shipping gate, for every mix ---------- */

test("shipping is allowed only when the balance is paid, whatever else has happened", () => {
  const moves = ["qc", "shipping", "delivered", "production"];
  for (const deposit of STATES) {
    for (const balance of STATES) {
      for (const on of [true, false]) {
        for (const moveTo of moves) {
          const payments = rows(deposit, balance, 100_000);
          const expected = moveTo === "shipping" && on && balance !== "paid";
          assert.equal(shippingBlocked(moveTo, on, payments), expected, `deposit=${deposit} balance=${balance} on=${on} to=${moveTo}`);
        }
      }
    }
  }
});

test("only a paid balance counts as the balance being paid", () => {
  for (const status of ["pending", "failed", "canceled", "refunded"]) {
    assert.equal(balancePaid([{ kind: "balance", status, amount_cents: 1 }]), false, status);
  }
  assert.equal(balancePaid([{ kind: "balance", status: "paid", amount_cents: 1 }]), true);
  assert.equal(balancePaid([{ kind: "deposit", status: "paid", amount_cents: 1 }]), false, "a paid deposit is not a paid balance");
  assert.equal(balancePaid([]), false);
});
