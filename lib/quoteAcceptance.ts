/* =========================================================
   DYE CUT LAB — "Accept quote", before the 50% deposit
============================================================
   Gilbert, Dec 4, 2026: the customer presses Accept quote first, then pays the 50% deposit.
   The acceptance is stored on the project (quote_accepted_at) by the database function accept_quote(), which
   only the project's owner can call. The deposit is not offered until it is set. Pure functions, covered by
   tests/quoteAcceptance.test.ts. */

/* The Accept button is shown while the quote is approved (or the deposit has been asked for) and not yet accepted. */
export const ACCEPT_OPEN_STATUSES = ["approved", "payment"] as const;

export function acceptOpen(status: string | null | undefined, acceptedAt: string | null | undefined): boolean {
  return !acceptedAt && (ACCEPT_OPEN_STATUSES as readonly string[]).includes((status || "").toLowerCase());
}

/* A database refusal as one plain sentence, never the database's own words. */
export function acceptDatabaseMessage(error: { code?: string } | null | undefined): string {
  switch (error?.code) {
    case "42501":
      return "Only the owner of the project can accept the quote.";
    case "55000":
      return "The quote is not ready to accept yet.";
    default:
      return "The quote could not be accepted. Please try again.";
  }
}
