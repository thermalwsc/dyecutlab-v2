import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PRODUCTION_PHOTO_MAX_BYTES,
  PRODUCTION_STEPS,
  PRODUCTION_STEP_LABELS,
  isProductionStep,
  parseProductionUpdate,
  productionDatabaseMessage,
  productionOpen,
  productionPhotoError,
  productionPhotoPath,
  productionStepLabel,
  sortUpdatesNewestFirst,
} from "../lib/productionUpdates.ts";

const form = (fields: Record<string, string>) => (name: string) => fields[name] ?? null;

test("the steps are the ones the database knows, each with a label", () => {
  assert.deepEqual([...PRODUCTION_STEPS], ["materials", "printing", "finishing", "assembly", "packing", "qc"]);
  for (const step of PRODUCTION_STEPS) assert.ok(PRODUCTION_STEP_LABELS[step], `label for ${step}`);
  assert.equal(isProductionStep("qc"), true);
  assert.equal(isProductionStep("shipping"), false);
  assert.equal(isProductionStep(null), false);
  assert.equal(productionStepLabel("qc"), "Quality check");
  assert.equal(productionStepLabel("odd"), "odd");
  assert.equal(productionStepLabel(undefined), "");
});

test("updates can be posted only while the order is made or checked", () => {
  assert.equal(productionOpen("production"), true);
  assert.equal(productionOpen("QC"), true);
  for (const status of ["lead", "approved", "payment", "proof", "shipping", "delivered", "", null, undefined]) {
    assert.equal(productionOpen(status as string | null | undefined), false, `${status} must not allow updates`);
  }
});

test("a photo must be a picture, not empty, and not over 25 MB", () => {
  assert.equal(productionPhotoError({ name: "a.jpg", type: "image/jpeg", size: 1000 }), null);
  assert.equal(productionPhotoError({ name: "a.PNG", type: "IMAGE/PNG", size: 1000 }), null);
  assert.equal(productionPhotoError({ name: "a.webp", type: "image/webp", size: PRODUCTION_PHOTO_MAX_BYTES }), null);
  assert.match(productionPhotoError({ name: "a.pdf", type: "application/pdf", size: 1000 }) ?? "", /PNG, JPG or WebP/);
  assert.match(productionPhotoError({ name: "a.jpg", type: "", size: 1000 }) ?? "", /PNG, JPG or WebP/);
  assert.match(productionPhotoError({ name: "a.jpg", type: "image/jpeg", size: 0 }) ?? "", /empty/);
  assert.match(productionPhotoError({ name: "a.jpg", type: "image/jpeg", size: PRODUCTION_PHOTO_MAX_BYTES + 1 }) ?? "", /25 MB/);
  assert.match(productionPhotoError({ name: "x".repeat(201), type: "image/jpeg", size: 10 }) ?? "", /too long/);
});

test("a photo is stored inside the project's own folder", () => {
  const path = productionPhotoPath("DCL-00110", "QC shot 1.jpg", 1700000000000);
  assert.equal(path, "DCL-00110/production/1700000000000-QC-shot-1.jpg");
  assert.ok(!productionPhotoPath("DCL-00110", "../../x.jpg", 1).includes(".."));
});

test("a milestone can be posted with or without a photo", () => {
  const plain = parseProductionUpdate("DCL-00110", form({ step: "printing", note: "  Started  " }));
  assert.equal(plain.ok, true);
  if (plain.ok) {
    assert.equal(plain.value.step, "printing");
    assert.equal(plain.value.note, "Started");
    assert.equal(plain.value.photo, null);
  }
  const bare = parseProductionUpdate("DCL-00110", form({ step: "packing" }));
  assert.equal(bare.ok && bare.value.note, null);

  const withPhoto = parseProductionUpdate(
    "DCL-00110",
    form({ step: "assembly", photo_path: "DCL-00110/production/1-a.jpg", photo_name: "a.jpg", photo_type: "image/jpeg", photo_size: "5000" })
  );
  assert.equal(withPhoto.ok, true);
  if (withPhoto.ok) assert.equal(withPhoto.value.photo?.size, 5000);
});

test("a quality check always needs a photo", () => {
  const without = parseProductionUpdate("DCL-00110", form({ step: "qc", note: "All good" }));
  assert.equal(without.ok, false);
  if (!without.ok) assert.match(without.message, /needs a photo/);
  const withPhoto = parseProductionUpdate(
    "DCL-00110",
    form({ step: "qc", photo_path: "DCL-00110/production/1-qc.jpg", photo_name: "qc.jpg", photo_type: "image/jpeg", photo_size: "5000" })
  );
  assert.equal(withPhoto.ok, true);
});

test("a refused update comes back with a plain sentence", () => {
  const photo = { photo_path: "DCL-00110/production/1-a.jpg", photo_name: "a.jpg", photo_type: "image/jpeg", photo_size: "5000" };
  const bad = (fields: Record<string, string>) => parseProductionUpdate("DCL-00110", form(fields));
  assert.equal(bad({}).ok, false, "no step");
  assert.equal(bad({ step: "shipping" }).ok, false, "a step that is not on the list");
  assert.equal(bad({ step: "printing", note: "x".repeat(1001) }).ok, false);
  assert.equal(bad({ step: "printing", ...photo, photo_path: "DCL-00111/production/x.jpg" }).ok, false, "another project's folder");
  assert.equal(bad({ step: "printing", ...photo, photo_path: "DCL-00110/../x.jpg" }).ok, false, "path tricks");
  assert.equal(bad({ step: "printing", ...photo, photo_type: "application/pdf" }).ok, false);
  assert.equal(bad({ step: "printing", ...photo, photo_size: "0" }).ok, false);
  assert.equal(bad({ step: "printing", ...photo, photo_size: "" }).ok, false, "a half-filled photo");
  assert.equal(bad({ step: "printing", photo_name: "a.jpg" }).ok, false, "a photo with details missing");
});

test("a database refusal becomes one plain sentence, never the database's own words", () => {
  for (const code of ["23514", "42501", "XX000", undefined]) {
    const message = productionDatabaseMessage(code ? { code } : null);
    assert.ok(message.length > 10);
    assert.ok(!/violates|constraint|policy|row-level|trigger/i.test(message), `${code} leaks database wording`);
  }
});

test("updates are listed newest first", () => {
  const rows = [
    { id: "a", step: "materials", created_at: "2026-11-25T08:00:00Z" },
    { id: "c", step: "packing", created_at: "2026-11-27T08:00:00Z" },
    { id: "b", step: "printing", created_at: "2026-11-26T08:00:00Z" },
  ];
  assert.deepEqual(sortUpdatesNewestFirst(rows).map((r) => r.id), ["c", "b", "a"]);
  assert.deepEqual(rows.map((r) => r.id), ["a", "c", "b"], "the original order is not changed");
});
