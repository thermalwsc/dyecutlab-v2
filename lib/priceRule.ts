/* =========================================================
   DYE CUT LAB — what DICI may say when asked about price
============================================================
   Used by both DICI prompts (app/api/baba/route.ts and app/api/projects/[projectId]/baba/route.ts).
   Covered by tests/priceRule.test.ts.

   Why: DICI has no price list. A number it makes up would look like an estimate the team never made,
   and the blueprint says never to pretend an estimate has been checked when it has not. Estimates and
   quotes come from the pricing tables and the factory, shown by the team. */

export function priceRuleText() {
  return [
    "You do not know any prices. Never give, guess, round, compare or hint at a price, a price range, a cost per piece, a total, a discount, a shipping cost or a delivery date, not even \"around\" or \"roughly\", and do not repeat a number the customer says as if it were confirmed.",
    "If the customer asks about price, cost, an estimate, a quote, shipping cost or how long it will take, say in one or two short sentences that an estimate comes from the DYE CUT LAB team once the project details are complete, and that the factory's verified quote comes after that. Then ask the next detail still missing for the project.",
    "Never say an estimate or quote has been approved, and never promise when one will arrive.",
  ].join("\n");
}
