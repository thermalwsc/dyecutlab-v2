/* =========================================================
   DYE CUT LAB — the factory's estimated delivery date
============================================================
   Gilbert, Dec 4, 2026: the factory gives an estimated delivery date and DYE CUT LAB marks the order delivered.
   The date is a plain calendar day (YYYY-MM-DD), set while the order is being made, checked or shipped.
   Pure functions, covered by tests/deliveryDate.test.ts. */

export const DELIVERY_OPEN_STATUSES = ["production", "qc", "shipping"] as const;
export function deliveryDateOpen(status: string | null | undefined): boolean {
  return (DELIVERY_OPEN_STATUSES as readonly string[]).includes((status || "").toLowerCase());
}

/* The furthest ahead a date may be: a typo such as 2062 is refused instead of shown to a customer. */
export const DELIVERY_MAX_DAYS_AHEAD = 365;

const DAY = 24 * 60 * 60 * 1000;

function utcDay(date: Date): number {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
}

export type DeliveryDateResult = { ok: true; value: string } | { ok: false; message: string };

/* `today` is passed in so the rule can be tested; callers pass new Date(). A date in the past is refused
   (an estimate is about the future), and so is a date that does not exist, such as 2026-02-30. */
export function parseDeliveryDate(text: string | null | undefined, today: Date): DeliveryDateResult {
  const raw = (text ?? "").trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!match) return { ok: false, message: "Choose a date." };
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const when = new Date(Date.UTC(year, month - 1, day));
  if (when.getUTCFullYear() !== year || when.getUTCMonth() !== month - 1 || when.getUTCDate() !== day) {
    return { ok: false, message: "That date does not exist." };
  }
  const days = Math.round((when.getTime() - utcDay(today)) / DAY);
  if (days < 0) return { ok: false, message: "The date cannot be in the past." };
  if (days > DELIVERY_MAX_DAYS_AHEAD) return { ok: false, message: "That date is more than a year away." };
  return { ok: true, value: raw };
}

/* "Dec 18, 2026" from a stored YYYY-MM-DD, or null when it is not one. Read as a calendar day, never shifted
   by the reader's time zone. */
export function formatDeliveryDate(value: string | null | undefined): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value ?? ""));
  if (!match) return null;
  const when = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (Number.isNaN(when.getTime())) return null;
  return when.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}
