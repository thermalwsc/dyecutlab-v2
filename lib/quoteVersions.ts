/* =========================================================
   DYE CUT LAB — quote versions: what is saved, and what a customer reads back
============================================================
   Every estimate is saved as a numbered version of its project (see
   supabase/migrations/20261028000000_quote_versions.sql). Pure functions, no
   server-only imports, covered by tests/quoteVersions.test.ts.

   Two halves, because they have different readers:
   - the CUSTOMER-SAFE half: quantity, total, price per piece, lead time, what is
     included, and the estimate notice. A customer reads it only after the team
     shows that version to them.
   - the PRIVATE half, team only: the full inputs (with the price rows that were
     used, so a later price change never alters an old quote), the cost lines,
     the cost, the margin and the margin rule. */

import { ESTIMATE_NOTICE, type Estimate, type EstimateInput } from "./estimate.ts";

/* The arguments of the database function save_quote_version(). */
export type SaveQuoteVersionArgs = {
  p_project: string;
  p_quantity: number;
  p_sell_total: number;
  p_sell_per_piece: number;
  p_lead_days: number | null;
  p_includes: string[];
  p_excludes: string[];
  p_notice: string;
  p_inputs: unknown;
  p_lines: unknown;
  p_cost: number;
  p_margin: number;
  p_margin_rule: string;
  /* Left out for an estimate (the database then saves an estimate). */
  p_kind?: "estimate" | "verified";
  p_factory_quote?: string | null;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isProjectId(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

/* Turns a finished estimate and the inputs it was worked out from into the
   arguments of save_quote_version(). The inputs are copied as plain data so the
   saved version can never change if the objects are reused afterwards. */
export function buildQuoteVersionArgs(projectId: string, input: EstimateInput, estimate: Estimate): SaveQuoteVersionArgs {
  if (!isProjectId(projectId)) throw new Error("A quote version needs a valid project id.");

  return {
    p_project: projectId,
    p_quantity: estimate.quantity,
    p_sell_total: estimate.sellTotal,
    p_sell_per_piece: estimate.sellPerPiece,
    p_lead_days: estimate.leadDays.total,
    p_includes: [...estimate.includes],
    p_excludes: [...estimate.excludes],
    p_notice: estimate.notice || ESTIMATE_NOTICE,
    p_inputs: JSON.parse(JSON.stringify(input)),
    p_lines: JSON.parse(JSON.stringify(estimate.lines)),
    p_cost: estimate.cost,
    p_margin: estimate.margin,
    p_margin_rule: estimate.marginRule,
  };
}

/* One row of the customer-safe table, as the database returns it. */
export type QuoteVersionRow = {
  version: number;
  kind?: string | null;
  created_at: string;
  quantity: number;
  sell_total: number | string;
  sell_per_piece: number | string;
  lead_days: number | null;
  includes: string[] | null;
  excludes: string[] | null;
  notice: string | null;
};

export type CustomerQuoteVersion = {
  label: "Estimate" | "Quote";
  kind: "estimate" | "verified";
  version: number;
  createdAt: string;
  notice: string;
  quantity: number;
  total: number;
  perPiece: number;
  currency: "USD";
  leadDays: number | null;
  includes: string[];
  excludes: string[];
};

/* The notice on a verified quote, and the one an old row without a notice falls back to. */
export const VERIFIED_NOTICE = "This quote was confirmed by a factory and approved by DYE CUT LAB.";

/* The database returns numeric columns as text; this reads them back as numbers
   and always carries the estimate notice, even if an old row lacks one. A row
   that cannot be read gives null rather than a wrong price. */
export function toCustomerVersion(row: QuoteVersionRow | null | undefined): CustomerQuoteVersion | null {
  if (!row) return null;

  const total = Number(row.sell_total);
  const perPiece = Number(row.sell_per_piece);
  if (!Number.isFinite(total) || total < 0 || !Number.isFinite(perPiece) || perPiece < 0) return null;
  if (!Number.isInteger(row.quantity) || row.quantity <= 0) return null;
  if (!Number.isInteger(row.version) || row.version <= 0) return null;

  const verified = row.kind === "verified";

  return {
    label: verified ? "Quote" : "Estimate",
    kind: verified ? "verified" : "estimate",
    version: row.version,
    createdAt: row.created_at,
    notice: row.notice && row.notice.trim() ? row.notice : verified ? VERIFIED_NOTICE : ESTIMATE_NOTICE,
    quantity: row.quantity,
    total,
    perPiece,
    currency: "USD",
    leadDays: typeof row.lead_days === "number" ? row.lead_days : null,
    includes: Array.isArray(row.includes) ? [...row.includes] : [],
    excludes: Array.isArray(row.excludes) ? [...row.excludes] : [],
  };
}

/* The newest version a customer may see, from the rows the database let them
   read (it already hides versions the team has not shown). */
export function latestCustomerVersion(rows: QuoteVersionRow[] | null | undefined): CustomerQuoteVersion | null {
  const readable = (Array.isArray(rows) ? rows : [])
    .map(toCustomerVersion)
    .filter((version): version is CustomerQuoteVersion => version !== null);
  if (readable.length === 0) return null;
  return readable.reduce((best, version) => (version.version > best.version ? version : best));
}

/* ---------------------------------------------------------------------------
   The words on the customer's estimate card. Plain language only: no codes, and
   shipping is explained, because it is added after the estimate (client, Oct 29). */

const INCLUDED_WORDS: Record<string, string> = {
  product: "the product",
  finishes: "your finishes",
  tooling: "tooling",
  freight: "shipping",
};

function joinWords(words: string[]) {
  if (words.length <= 1) return words.join("");
  return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

export type EstimateCardText = {
  heading: string;
  total: string;
  perPiece: string;
  quantity: string;
  lead: string | null;
  included: string;
  notIncluded: string | null;
  notice: string;
  version: string;
};

const money = (value: number, digits: number, minDigits = digits) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: minDigits, maximumFractionDigits: digits }).format(value);

/* A price under a dollar is shown to four places ($0.0154, not $0.02) so that pieces x price still
   adds up to the total; from a dollar up, cents are exact enough. */
const perPieceMoney = (value: number) => (value < 1 ? money(value, 4, 2) : money(value, 2));

export function describeCustomerVersion(view: CustomerQuoteVersion): EstimateCardText {
  const included = view.includes.map((key) => INCLUDED_WORDS[key]).filter(Boolean);
  const excluded = view.excludes.filter((key) => key === "freight");

  const word = view.kind === "verified" ? "quote" : "estimate";

  return {
    heading: `Your ${word}`,
    total: money(view.total, 2),
    perPiece: `${perPieceMoney(view.perPiece)} per piece`,
    quantity: `${view.quantity.toLocaleString("en-US")} pieces`,
    lead: view.leadDays && view.leadDays > 0 ? `About ${view.leadDays} days from approval` : null,
    included: included.length > 0 ? `Includes ${joinWords(included)}.` : "",
    notIncluded: excluded.length > 0 ? `Shipping is added after the ${word}.` : null,
    notice: view.notice,
    version: `Version ${view.version}`,
  };
}
