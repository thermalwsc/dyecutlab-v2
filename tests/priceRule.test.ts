import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { priceRuleText } from "../lib/priceRule.ts";

test("the price rule forbids guessing and sends the customer to the team's estimate", () => {
  const text = priceRuleText();
  assert.match(text, /Never give, guess/);
  assert.match(text, /price range/);
  assert.match(text, /delivery date/);
  assert.match(text, /estimate comes from the DYE CUT LAB team/);
  assert.match(text, /Never say an estimate or quote has been approved/);
});

test("both DICI prompts carry the price rule", () => {
  for (const file of ["app/api/baba/route.ts", "app/api/projects/[projectId]/baba/route.ts"]) {
    const source = readFileSync(file, "utf8");
    assert.match(source, /priceRuleText\(\)/, file);
    assert.match(source, /import \{ priceRuleText \}/, file);
  }
});
