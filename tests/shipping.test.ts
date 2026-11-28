import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CARRIER_LABELS,
  SHIPPING_CARRIERS,
  carrierDisplay,
  cleanTrackingUrl,
  isShippingCarrier,
  latestShipment,
  parseShipment,
  shippingDatabaseMessage,
  shippingOpen,
  trackingLinkFor,
  trackingLinkToShow,
} from "../lib/shipping.ts";

const form = (fields: Record<string, string>) => (name: string) => fields[name] ?? null;

test("the carriers are the ones the database knows, each with a label", () => {
  assert.deepEqual([...SHIPPING_CARRIERS], ["ups", "fedex", "dhl", "usps", "sf_express", "other"]);
  for (const carrier of SHIPPING_CARRIERS) assert.ok(CARRIER_LABELS[carrier], `label for ${carrier}`);
  assert.equal(isShippingCarrier("ups"), true);
  assert.equal(isShippingCarrier("pigeon"), false);
  assert.equal(isShippingCarrier(null), false);
  assert.equal(carrierDisplay("ups"), "UPS");
  assert.equal(carrierDisplay("other", " Local courier "), "Local courier");
  assert.equal(carrierDisplay("other", ""), "Other carrier");
  assert.equal(carrierDisplay("odd"), "odd");
  assert.equal(carrierDisplay(undefined), "");
});

test("shipping details open once the order is shipped", () => {
  assert.equal(shippingOpen("shipping"), true);
  assert.equal(shippingOpen("DELIVERED"), true);
  for (const status of ["lead", "approved", "proof", "production", "qc", "", null, undefined]) {
    assert.equal(shippingOpen(status as string | null | undefined), false, `${status} must not allow shipping details`);
  }
});

test("the carrier's own tracking page is built from the number, and encoded", () => {
  assert.equal(trackingLinkFor("ups", "1Z999AA10123456784"), "https://www.ups.com/track?tracknum=1Z999AA10123456784");
  assert.match(trackingLinkFor("fedex", "794644790138") ?? "", /^https:\/\/www\.fedex\.com\//);
  assert.match(trackingLinkFor("dhl", "JD014600003SE") ?? "", /^https:\/\/www\.dhl\.com\//);
  assert.match(trackingLinkFor("usps", "9400111899223197428490") ?? "", /^https:\/\/tools\.usps\.com\//);
  assert.match(trackingLinkFor("sf_express", "SF1234567890") ?? "", /^https:\/\/www\.sf-express\.com\//);
  assert.equal(trackingLinkFor("other", "LOCAL-12345"), null);
  assert.equal(trackingLinkFor("ups", "   "), null);
  assert.ok(!trackingLinkFor("ups", "A B&C=1")?.includes(" "), "spaces and symbols are encoded");
  assert.ok(trackingLinkFor("ups", "A B&C=1")?.endsWith("A%20B%26C%3D1"));
});

test("a tracking link typed by the factory must be a plain https address", () => {
  assert.equal(cleanTrackingUrl("https://example.com/track/123"), "https://example.com/track/123");
  assert.equal(cleanTrackingUrl("  https://example.com/a  "), "https://example.com/a");
  for (const bad of ["http://example.com", "javascript:alert(1)", "ftp://example.com", "https://localhost", "not a link", "", null, undefined, "https://exa mple.com", "https://" + "a".repeat(600) + ".com"]) {
    assert.equal(cleanTrackingUrl(bad as string | null | undefined), null, `${bad} must be refused`);
  }
});

test("the link shown prefers a safe typed link, else the carrier's page", () => {
  assert.equal(trackingLinkToShow({ carrier: "ups", tracking_number: "1Z999AA10123456784", tracking_url: "https://example.com/t" }), "https://example.com/t");
  assert.match(trackingLinkToShow({ carrier: "ups", tracking_number: "1Z999AA10123456784", tracking_url: null }) ?? "", /ups\.com/);
  assert.match(trackingLinkToShow({ carrier: "ups", tracking_number: "1Z999AA10123456784", tracking_url: "javascript:alert(1)" }) ?? "", /ups\.com/, "an unsafe address is never shown");
  assert.equal(trackingLinkToShow({ carrier: "other", tracking_number: "LOCAL-12345", tracking_url: null }), null);
});

test("a shipment can be recorded with a carrier and a tracking number", () => {
  const ok = parseShipment(form({ carrier: "ups", tracking_number: "  1Z999AA10123456784  ", note: "  Left today  " }));
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.value.tracking_number, "1Z999AA10123456784");
    assert.equal(ok.value.note, "Left today");
    assert.equal(ok.value.carrier_name, null);
    assert.equal(ok.value.tracking_url, null);
  }
  const withLink = parseShipment(form({ carrier: "dhl", tracking_number: "JD014600003SE", tracking_url: "https://example.com/t/1" }));
  assert.equal(withLink.ok && withLink.value.tracking_url, "https://example.com/t/1");
  const other = parseShipment(form({ carrier: "other", carrier_name: " Local courier ", tracking_number: "LOCAL-12345" }));
  assert.equal(other.ok && other.value.carrier_name, "Local courier");
  const named = parseShipment(form({ carrier: "ups", carrier_name: "ignored", tracking_number: "1Z999AA10123456784" }));
  assert.equal(named.ok && named.value.carrier_name, null, "a name is kept only for Other");
  const spaced = parseShipment(form({ carrier: "ups", tracking_number: "1Z  999   AA1" }));
  assert.equal(spaced.ok && spaced.value.tracking_number, "1Z 999 AA1");
});

test("a refused shipment comes back with a plain sentence", () => {
  const bad = (fields: Record<string, string>) => parseShipment(form(fields));
  assert.equal(bad({}).ok, false, "no carrier");
  assert.equal(bad({ carrier: "pigeon", tracking_number: "123456" }).ok, false);
  assert.equal(bad({ carrier: "ups" }).ok, false, "no tracking number");
  assert.equal(bad({ carrier: "ups", tracking_number: "   " }).ok, false);
  assert.equal(bad({ carrier: "ups", tracking_number: "123" }).ok, false, "too short");
  assert.equal(bad({ carrier: "ups", tracking_number: "9".repeat(101) }).ok, false, "too long");
  assert.equal(bad({ carrier: "ups", tracking_number: "<script>1234" }).ok, false, "odd characters");
  assert.equal(bad({ carrier: "other", tracking_number: "LOCAL-12345" }).ok, false, "Other needs a name");
  assert.equal(bad({ carrier: "other", carrier_name: "x".repeat(81), tracking_number: "LOCAL-12345" }).ok, false);
  assert.equal(bad({ carrier: "ups", tracking_number: "1Z999AA10123456784", tracking_url: "http://example.com" }).ok, false);
  assert.equal(bad({ carrier: "ups", tracking_number: "1Z999AA10123456784", tracking_url: "javascript:alert(1)" }).ok, false);
  assert.equal(bad({ carrier: "ups", tracking_number: "1Z999AA10123456784", note: "x".repeat(501) }).ok, false);
});

test("the newest shipping record is the current one", () => {
  const rows = [
    { id: "a", created_at: "2026-11-26T08:00:00Z" },
    { id: "c", created_at: "2026-11-28T08:00:00Z" },
    { id: "b", created_at: "2026-11-27T08:00:00Z" },
  ];
  assert.equal(latestShipment(rows)?.id, "c");
  assert.equal(latestShipment([]), null);
});

test("a database refusal becomes one plain sentence, never the database's own words", () => {
  for (const code of ["23514", "42501", "XX000", undefined]) {
    const message = shippingDatabaseMessage(code ? { code } : null);
    assert.ok(message.length > 10);
    assert.ok(!/violates|constraint|policy|row-level|trigger/i.test(message), `${code} leaks database wording`);
  }
});
