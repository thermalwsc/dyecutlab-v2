import { test } from "node:test";
import assert from "node:assert/strict";
import { PROJECT_FIELD_MAX_CHARS, cleanProjectPatch } from "../lib/projectFields.ts";

test("plain text fields are accepted and trimmed", () => {
  const r = cleanProjectPatch({ material: "  Kraft  ", finish: "Matte" });
  assert.deepEqual(r, { ok: true, updates: { material: "Kraft", finish: "Matte" } });
});

test("a field can be cleared with null", () => {
  assert.deepEqual(cleanProjectPatch({ closure: null }), { ok: true, updates: { closure: null } });
});

test("fields that are not on the list are dropped, never written", () => {
  const r = cleanProjectPatch({ material: "Kraft", status: "delivered", owner_id: "x", factory_id: "y", project_number: "DCL-1", quantity: 5 });
  assert.deepEqual(r, { ok: true, updates: { material: "Kraft" } });
  assert.equal(cleanProjectPatch({ status: "delivered" }).ok, false);
});

test("anything that is not text is refused", () => {
  for (const value of [5, true, {}, ["a"], { $gt: "" }]) {
    const r = cleanProjectPatch({ material: value });
    assert.equal(r.ok, false, JSON.stringify(value));
  }
});

test("long text is refused at the limit", () => {
  assert.equal(cleanProjectPatch({ size: "x".repeat(PROJECT_FIELD_MAX_CHARS) }).ok, true);
  assert.equal(cleanProjectPatch({ size: "x".repeat(PROJECT_FIELD_MAX_CHARS + 1) }).ok, false);
});

test("a body that is not an object is refused", () => {
  for (const body of [null, undefined, "text", 5, [], [{ material: "x" }]]) assert.equal(cleanProjectPatch(body).ok, false);
  assert.equal(cleanProjectPatch({}).ok, false);
});

test("an inherited property is not read as a field", () => {
  const body = Object.create({ material: "Kraft" });
  assert.equal(cleanProjectPatch(body).ok, false);
});
