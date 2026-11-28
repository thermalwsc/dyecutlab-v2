import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PROOF_DECISIONS,
  PROOF_MAX_BYTES,
  PROOF_STATUSES,
  PROOF_STATUS_LABELS,
  PROOF_STATUS_LABELS_TEAM,
  isProofDecision,
  isProofStatus,
  latestProof,
  proofApproved,
  proofDatabaseMessage,
  proofDecisionError,
  proofFileError,
  parseProofRecord,
  proofPathBelongsTo,
  proofStatusLabel,
  proofStoragePath,
  safeProofName,
  storedProofError,
  waitingProof,
} from "../lib/proofs.ts";

test("the statuses and decisions are the ones the database knows", () => {
  assert.deepEqual([...PROOF_STATUSES], ["waiting", "approved", "changes_requested", "replaced"]);
  assert.deepEqual([...PROOF_DECISIONS], ["approved", "changes_requested"]);
  assert.equal(isProofStatus("waiting"), true);
  assert.equal(isProofStatus("Waiting"), false);
  assert.equal(isProofStatus(null), false);
  assert.equal(isProofDecision("approved"), true);
  assert.equal(isProofDecision("replaced"), false, "a customer cannot choose replaced");
});

test("every status has wording for the customer and for the team", () => {
  for (const status of PROOF_STATUSES) {
    assert.ok(PROOF_STATUS_LABELS[status], `customer label for ${status}`);
    assert.ok(PROOF_STATUS_LABELS_TEAM[status], `team label for ${status}`);
  }
  assert.equal(proofStatusLabel("approved"), "Approved");
  assert.equal(proofStatusLabel("approved", true), "Approved by the customer");
  assert.equal(proofStatusLabel("odd"), "odd");
  assert.equal(proofStatusLabel(undefined), "");
});

test("a proof file must be a picture or a PDF, not empty, and not over 50 MB", () => {
  assert.equal(proofFileError({ name: "box.png", type: "image/png", size: 1000 }), null);
  assert.equal(proofFileError({ name: "box.PDF", type: "application/pdf", size: 1000 }), null);
  assert.equal(proofFileError({ name: "box.jpg", type: "IMAGE/JPEG", size: 1000 }), null);
  assert.match(proofFileError({ name: "", type: "image/png", size: 1000 }) ?? "", /Choose a file/);
  assert.match(proofFileError({ name: "run.exe", type: "application/x-msdownload", size: 1000 }) ?? "", /PNG, JPG or WebP/);
  assert.match(proofFileError({ name: "a.png", type: "", size: 1000 }) ?? "", /PNG, JPG or WebP/);
  assert.match(proofFileError({ name: "a.png", type: "image/png", size: 0 }) ?? "", /empty/);
  assert.match(proofFileError({ name: "a.png", type: "image/png", size: PROOF_MAX_BYTES + 1 }) ?? "", /50 MB/);
  assert.equal(proofFileError({ name: "a.png", type: "image/png", size: PROOF_MAX_BYTES }), null);
  assert.match(proofFileError({ name: "x".repeat(201), type: "image/png", size: 10 }) ?? "", /too long/);
});

test("a stored name keeps only safe characters", () => {
  assert.equal(safeProofName("Box v1 (final).png"), "Box-v1-final.png");
  assert.equal(safeProofName("../../etc/passwd"), "etc-passwd");
  assert.equal(safeProofName("café logo.pdf"), "cafe-logo.pdf");
  assert.equal(safeProofName("   "), "proof");
  assert.equal(safeProofName("盒子.png"), "png");
  assert.ok(safeProofName("a".repeat(300)).length <= 120);
});

test("a proof is stored inside the project's own folder", () => {
  const path = proofStoragePath("DCL-00110", "Box v1.png", 1700000000000);
  assert.equal(path, "DCL-00110/proofs/1700000000000-Box-v1.png");
  assert.equal(proofPathBelongsTo("DCL-00110", path), true);
  assert.equal(proofPathBelongsTo("DCL-00111", path), false);
  assert.equal(proofPathBelongsTo("DCL-0011", "DCL-00110/x.png"), false, "a longer number is not a match");
  assert.equal(proofPathBelongsTo("", "/x.png"), false);
  assert.ok(!proofStoragePath("DCL-00110", "../../x.png", 1).includes(".."));
});

test("the customer's answer needs a choice, and a reason when asking for changes", () => {
  assert.equal(proofDecisionError("approved", ""), null);
  assert.equal(proofDecisionError("approved", "Looks great"), null);
  assert.equal(proofDecisionError("changes_requested", "Make the logo bigger"), null);
  assert.match(proofDecisionError("changes_requested", "   ") ?? "", /what should change/);
  assert.match(proofDecisionError("changes_requested", undefined) ?? "", /what should change/);
  assert.match(proofDecisionError("maybe", "x") ?? "", /Approve or Request changes/);
  assert.match(proofDecisionError(undefined, "x") ?? "", /Approve or Request changes/);
  assert.match(proofDecisionError("approved", "x".repeat(1001)) ?? "", /too long/);
  assert.equal(proofDecisionError("approved", "x".repeat(1000)), null);
});

test("the newest proof is the one that can still be decided", () => {
  const proofs = [
    { id: "a", version: 1, status: "replaced" },
    { id: "c", version: 3, status: "waiting" },
    { id: "b", version: 2, status: "changes_requested" },
  ];
  assert.equal(latestProof(proofs)?.id, "c");
  assert.equal(waitingProof(proofs)?.id, "c");
  assert.equal(latestProof([]), null);
  assert.equal(waitingProof([]), null);
  assert.equal(waitingProof([{ id: "x", version: 1, status: "approved" }]), null, "an approved proof is not waiting");
  assert.equal(waitingProof([{ id: "x", version: 1, status: "changes_requested" }]), null);
  assert.equal(proofApproved(proofs), false);
  assert.equal(proofApproved([...proofs, { id: "d", version: 4, status: "approved" }]), true);
});

test("a database refusal becomes one plain sentence, never the database's own words", () => {
  for (const code of ["23514", "23505", "42501", "XX000", undefined]) {
    const message = proofDatabaseMessage(code ? { code } : null);
    assert.ok(message.length > 10);
    assert.ok(!/violates|constraint|policy|row-level|trigger/i.test(message), `${code} leaks database wording`);
  }
  assert.match(proofDatabaseMessage({ code: "23505" }), /same moment/);
});

test("the factory's record of a stored proof is checked again on the server", () => {
  const form = (fields: Record<string, string>) => (name: string) => fields[name] ?? null;
  const good = {
    file_path: "DCL-00110/proofs/1700000000000-box.png",
    file_name: "box.png",
    content_type: "image/png",
    size_bytes: "120000",
    note: "  First proof  ",
  };
  const ok = parseProofRecord("DCL-00110", form(good));
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.value.note, "First proof");
    assert.equal(ok.value.size_bytes, 120000);
  }
  const noNote = parseProofRecord("DCL-00110", form({ ...good, note: "" }));
  assert.equal(noNote.ok && noNote.value.note, null);

  const bad = (fields: Record<string, string>) => parseProofRecord("DCL-00110", form({ ...good, ...fields }));
  assert.equal(bad({ file_path: "DCL-00111/proofs/x.png" }).ok, false, "another project's folder");
  assert.equal(bad({ file_path: "DCL-00110/../DCL-00111/x.png" }).ok, false, "path tricks");
  assert.equal(bad({ content_type: "text/html" }).ok, false);
  assert.equal(bad({ size_bytes: "0" }).ok, false);
  assert.equal(bad({ size_bytes: "abc" }).ok, false);
  assert.equal(bad({ file_name: "" }).ok, false);
  assert.equal(bad({ note: "x".repeat(1001) }).ok, false);
});

test("the file really stored must match what the browser said", () => {
  const claimed = { type: "image/png", size: 1000 };
  assert.equal(storedProofError({ size: 1000, mimetype: "image/png" }, claimed), null);
  assert.equal(storedProofError({ size: 1000 }, claimed), null, "no mimetype reported is not a mismatch");
  assert.match(storedProofError(null, claimed) ?? "", /could not find/);
  assert.match(storedProofError({ size: 999, mimetype: "image/png" }, claimed) ?? "", /did not match/);
  assert.match(storedProofError({ size: 1000, mimetype: "text/html" }, claimed) ?? "", /did not match/);
});
