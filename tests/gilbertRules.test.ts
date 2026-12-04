import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { qcPhotoMissing } from "../lib/productionUpdates.ts";

/* Rules Gilbert gave on Dec 4, 2026. Each one is pinned here so a later change cannot quietly undo it. */

const read = (path: string) => readFileSync(path, "utf8");

test("QC photo: shipping is refused until a quality check with a photo exists", () => {
  assert.equal(qcPhotoMissing("shipping", []), true, "no updates at all");
  assert.equal(qcPhotoMissing("shipping", [{ step: "packing", photo_path: "DCL-1/production/a.jpg" }]), true, "a photo on another step is not a quality check");
  assert.equal(qcPhotoMissing("shipping", [{ step: "qc", photo_path: null }]), true, "a quality check without a photo");
  assert.equal(qcPhotoMissing("shipping", [{ step: "qc", photo_path: "   " }]), true, "a blank path is not a photo");
  assert.equal(qcPhotoMissing("shipping", [{ step: "printing" }, { step: "qc", photo_path: "DCL-1/production/qc.jpg" }]), false);
});

test("QC photo: the other factory moves are not held back", () => {
  assert.equal(qcPhotoMissing("qc", []), false);
  assert.equal(qcPhotoMissing("production", []), false);
});

test("QC photo: the factory action checks it before the stage is changed, and refuses if it cannot check", () => {
  const action = read("app/factory/actions.ts");
  const gate = action.indexOf('.from("production_updates")');
  const update = action.indexOf(".update({", gate);
  assert.ok(gate >= 0 && update > gate, "the quality check read must come before the stage update");
  const block = action.slice(gate, update);
  assert.match(block, /\.eq\("step", "qc"\)/, "it must look for a quality-check update");
  assert.match(block, /if \(qcError\)[\s\S]*back\(path, \{ error: "save_failed" \}\)/, "if it cannot be read, shipping must be refused");
  assert.match(block, /qcPhotoMissing\(move\.to,[\s\S]*back\(path, \{ error: "qc_photo_missing" \}\)/, "a missing photo must refuse shipping");
});

test("QC photo: the refusal has an English and a Chinese sentence", () => {
  assert.match(read("lib/factoryWork.ts"), /qc_photo_missing:/);
  assert.match(read("lib/factoryI18n.ts"), /qc_photo_missing:/);
});
