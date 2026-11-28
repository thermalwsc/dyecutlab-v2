import { test } from "node:test";
import assert from "node:assert/strict";
import { buildProductionUpdateEmail, buildProofAnsweredAlert, buildProofReadyEmail, buildShippedEmail } from "../lib/progressEmail.ts";

const base = { projectNumber: "DCL-00110", title: "Sneaker boxes", customerName: "Ghian Ladislao", projectUrl: "https://dyecutlab.com/project/DCL-00110" };
const rowOf = (mail: { rows: { label: string; value: string }[] }, label: string) => mail.rows.find((r) => r.label === label)?.value;

test("the proof-ready email tells the customer what to do", () => {
  const first = buildProofReadyEmail({ ...base, version: 1, note: "Foil and spot UV as agreed" });
  assert.equal(first.subject, "Your proof for DCL-00110 is ready");
  assert.equal(first.greeting, "Hi Ghian,");
  assert.equal(first.headline, "Your proof is ready to review");
  assert.match(first.detail, /Production starts once you approve/);
  assert.equal(rowOf(first, "Project"), "DCL-00110 · Sneaker boxes");
  assert.equal(rowOf(first, "Proof"), "Proof 1");
  assert.equal(rowOf(first, "From the factory"), "Foil and spot UV as agreed");
  assert.equal(first.ctaUrl, base.projectUrl);

  const second = buildProofReadyEmail({ ...base, version: 2 });
  assert.equal(second.headline, "A new proof is ready for you");
  assert.match(second.detail, /after your comments/);
  assert.equal(rowOf(second, "From the factory"), undefined, "no note, no row");
});

test("a missing name or title never leaves a gap", () => {
  const mail = buildProofReadyEmail({ projectNumber: "DCL-00110", projectUrl: "https://x.test/p", version: 1, customerName: "  ", title: null });
  assert.equal(mail.greeting, "Hi,");
  assert.equal(rowOf(mail, "Project"), "DCL-00110");
});

test("the production email names the step and mentions a photo", () => {
  const printing = buildProductionUpdateEmail({ ...base, step: "printing", note: "Started", hasPhoto: false });
  assert.equal(printing.subject, "Update on DCL-00110: Printing");
  assert.equal(printing.headline, "Your order is moving: Printing");
  assert.equal(rowOf(printing, "Step"), "Printing");
  assert.equal(rowOf(printing, "Note"), "Started");
  assert.equal(rowOf(printing, "Photo"), undefined);

  const withPhoto = buildProductionUpdateEmail({ ...base, step: "assembly", hasPhoto: true });
  assert.match(rowOf(withPhoto, "Photo") ?? "", /Added/);

  const qc = buildProductionUpdateEmail({ ...base, step: "qc", hasPhoto: true });
  assert.equal(qc.headline, "Your order passed its quality check");
  assert.match(qc.detail, /fully paid/);
});

test("the shipped email has the carrier, the number and a safe tracking link", () => {
  const ups = buildShippedEmail({ ...base, carrier: "ups", trackingNumber: "1Z999AA10123456784", note: "1 carton" });
  assert.equal(ups.subject, "Your order DCL-00110 is on its way");
  assert.equal(rowOf(ups, "Carrier"), "UPS");
  assert.equal(rowOf(ups, "Tracking number"), "1Z999AA10123456784");
  assert.equal(rowOf(ups, "Track it"), "https://www.ups.com/track?tracknum=1Z999AA10123456784");
  assert.equal(ups.ctaLabel, "Track your order");
  assert.equal(ups.ctaUrl, "https://www.ups.com/track?tracknum=1Z999AA10123456784");

  const own = buildShippedEmail({ ...base, carrier: "dhl", trackingNumber: "JD014600003SE", trackingUrl: "https://example.com/t/1" });
  assert.equal(own.ctaUrl, "https://example.com/t/1", "the factory's own https link wins");

  const unsafe = buildShippedEmail({ ...base, carrier: "ups", trackingNumber: "1Z999AA10123456784", trackingUrl: "javascript:alert(1)" });
  assert.ok(!JSON.stringify(unsafe).includes("javascript:"), "an unsafe link never reaches the email");

  const local = buildShippedEmail({ ...base, carrier: "other", carrierName: "Local courier", trackingNumber: "LOCAL-12345" });
  assert.equal(rowOf(local, "Carrier"), "Local courier");
  assert.equal(rowOf(local, "Track it"), undefined, "no known link, no row");
  assert.equal(local.ctaLabel, "View your project");
  assert.equal(local.ctaUrl, base.projectUrl);
});

test("the team alert says who answered which proof and what happens next", () => {
  const approved = buildProofAnsweredAlert({ projectNumber: "DCL-00110", projectTitle: "Sneaker boxes", customerName: "Ghian Ladislao", version: 2, decision: "approved" });
  assert.equal(approved.headline, "Ghian Ladislao approved proof 2 on DCL-00110");
  assert.equal(rowOf(approved, "Answer"), "Approved");
  assert.equal(rowOf(approved, "Comment"), undefined);
  assert.match(approved.footer, /Production/);

  const changes = buildProofAnsweredAlert({ projectNumber: "DCL-00110", version: 1, decision: "changes_requested", comment: "Please make the logo bigger." });
  assert.equal(changes.headline, "A customer asked for changes on proof 1 of DCL-00110");
  assert.equal(rowOf(changes, "Answer"), "Asked for changes");
  assert.equal(rowOf(changes, "Comment"), "Please make the logo bigger.");
  assert.equal(rowOf(changes, "Project"), "DCL-00110 · Untitled project");
  assert.match(changes.footer, /new proof/);
});

test("customer text is trimmed to one line so it cannot break the email", () => {
  const mail = buildProductionUpdateEmail({ ...base, step: "printing", note: "line one\nline two   with   spaces " + "x".repeat(500), hasPhoto: false });
  const note = rowOf(mail, "Note") ?? "";
  assert.ok(!note.includes("\n"));
  assert.ok(note.length <= 300);
});
