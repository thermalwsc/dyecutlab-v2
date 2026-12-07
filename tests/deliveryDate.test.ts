import { test } from "node:test";
import assert from "node:assert/strict";
import { DELIVERY_MAX_DAYS_AHEAD, deliveryDateOpen, formatDeliveryDate, parseDeliveryDate } from "../lib/deliveryDate.ts";

const today = new Date("2026-12-04T15:30:00Z");

test("a date from today to a year ahead is accepted", () => {
  assert.deepEqual(parseDeliveryDate("2026-12-04", today), { ok: true, value: "2026-12-04" });
  assert.deepEqual(parseDeliveryDate("  2027-01-15 ", today), { ok: true, value: "2027-01-15" });
  assert.equal(parseDeliveryDate("2027-12-04", today).ok, true, "exactly a year ahead");
  assert.equal(DELIVERY_MAX_DAYS_AHEAD, 365);
});

test("the past, a typo year and a missing date are refused", () => {
  assert.equal(parseDeliveryDate("2026-12-03", today).ok, false);
  assert.equal(parseDeliveryDate("2062-12-04", today).ok, false);
  assert.equal(parseDeliveryDate("2027-12-05", today).ok, false, "one day over a year");
  for (const bad of ["", "   ", "tomorrow", "12/18/2026", "2026-12-18T10:00", null, undefined]) {
    assert.equal(parseDeliveryDate(bad as string, today).ok, false, String(bad));
  }
});

test("a day that does not exist is refused", () => {
  assert.equal(parseDeliveryDate("2027-02-30", today).ok, false);
  assert.equal(parseDeliveryDate("2026-13-01", today).ok, false);
  assert.equal(parseDeliveryDate("2026-00-10", today).ok, false);
  assert.equal(parseDeliveryDate("2028-02-29", new Date("2027-12-30T00:00:00Z")).ok, true, "a real leap day");
});

test("the day does not shift with the time of day", () => {
  assert.equal(parseDeliveryDate("2026-12-04", new Date("2026-12-04T23:59:59Z")).ok, true);
  assert.equal(parseDeliveryDate("2026-12-04", new Date("2026-12-04T00:00:00Z")).ok, true);
});

test("a date can be set only while the order is made, checked or shipped", () => {
  for (const status of ["production", "qc", "shipping", "QC"]) assert.equal(deliveryDateOpen(status), true, status);
  for (const status of ["lead", "development", "quote_ready", "factory_review", "approved", "payment", "proof", "delivered", "", null, undefined]) {
    assert.equal(deliveryDateOpen(status), false, String(status));
  }
});

test("a stored date reads the same in every time zone", () => {
  assert.equal(formatDeliveryDate("2026-12-18"), "Dec 18, 2026");
  assert.equal(formatDeliveryDate("2027-01-01"), "Jan 1, 2027");
  assert.equal(formatDeliveryDate("2026-12-18T00:00:00+00:00"), "Dec 18, 2026");
  assert.equal(formatDeliveryDate(null), null);
  assert.equal(formatDeliveryDate("soon"), null);
});
