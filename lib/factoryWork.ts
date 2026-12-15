/* =========================================================
   DYE CUT LAB — the factory's view of a project
============================================================
   Same blueprint stages as the customer journey (lib/projectJourney.ts), but
   phrased as "what is on you right now" for a partner factory. No server-only
   imports so pages and components can share it. */

import { nextStepZh } from "./factoryI18n.ts";

export type FactoryNext = {
  headline: string;
  detail: string;
  /* action  = the factory has something to do
     waiting = DYE CUT LAB or the customer is working
     done    = finished */
  tone: "action" | "waiting" | "done";
  cta?: string;
};

const FACTORY_NEXT: Record<string, FactoryNext> = {
  lead: {
    headline: "Not ready yet",
    detail: "DYE CUT LAB is still gathering details from the customer.",
    tone: "waiting",
  },
  development: {
    headline: "Not ready yet",
    detail: "DYE CUT LAB is still shaping the brief with the customer.",
    tone: "waiting",
  },
  quote_ready: {
    headline: "With DYE CUT LAB",
    detail: "An estimate is with the customer. You'll be asked to review it if it moves forward.",
    tone: "waiting",
  },
  factory_review: {
    headline: "Review the brief",
    detail: "Check the specs, then confirm price and lead time with DYE CUT LAB.",
    tone: "action",
    cta: "Open brief",
  },
  approved: {
    headline: "Quote approved",
    detail: "Waiting for the customer's payment before production starts.",
    tone: "waiting",
  },
  payment: {
    headline: "Waiting for payment",
    detail: "Production starts once the customer has paid.",
    tone: "waiting",
  },
  proof: {
    headline: "Proof stage",
    detail: "Prepare the proof for the customer to approve.",
    tone: "action",
    cta: "Open brief",
  },
  production: {
    headline: "In production",
    detail: "Keep DYE CUT LAB updated as it moves forward.",
    tone: "action",
    cta: "Open brief",
  },
  qc: {
    headline: "Quality check",
    detail: "Final checks and photos before it ships.",
    tone: "action",
    cta: "Open brief",
  },
  shipping: {
    headline: "Shipped",
    detail: "On its way. DYE CUT LAB is tracking delivery.",
    tone: "waiting",
  },
  delivered: {
    headline: "Delivered",
    detail: "Nothing more to do on this one.",
    tone: "done",
  },
};

const FALLBACK: FactoryNext = {
  headline: "In progress",
  detail: "Open the project to see the latest.",
  tone: "waiting",
};

export function factoryNextFor(status: string | null | undefined, lang: "en" | "zh" = "en"): FactoryNext {
  const english = FACTORY_NEXT[(status || "").toLowerCase()] ?? FALLBACK;
  if (lang !== "zh") return english;
  /* same tone (what is on whom) in the other language */
  return { ...nextStepZh(status), tone: english.tone };
}

/* Brief fields shown to a factory, in reading order. Anything empty is hidden.
   Deliberately no customer name, email or phone: the factory gets the
   manufacturing brief, not the customer relationship. */
export const BRIEF_FIELDS: { key: string; label: string }[] = [
  { key: "product_type", label: "Product" },
  { key: "quantity", label: "Quantity" },
  { key: "units", label: "Units" },
  { key: "size", label: "Size" },
  { key: "box_dimensions", label: "Box dimensions" },
  { key: "pouch_size", label: "Pouch size" },
  { key: "closure", label: "Closure" },
  { key: "material", label: "Material" },
  { key: "finish", label: "Finish" },
  { key: "flavor_count", label: "Designs" },
  { key: "flavor_split", label: "Pieces per design" },
  { key: "use_type", label: "Use" },
  { key: "artwork_status", label: "Artwork" },
];

export const FILE_CATEGORY_LABELS: Record<string, string> = {
  artwork: "Artwork",
  reference: "Reference",
  production: "Production",
  sample: "Sample",
  other: "Other",
};

/* ---------------------------------------------------------------------------
   What a factory may change itself. Only the two steps that happen on the
   factory floor; everything else (quote approval, payment, proofs, delivery)
   stays with DYE CUT LAB so a factory can never skip a stage or mark a project
   paid. Used by the project page (to show the button) and re-checked by the
   server action. */

export const FACTORY_MOVES: Record<string, { to: string; button: string; note: string; ok: string }> = {
  production: {
    to: "qc",
    button: "Move to quality check",
    note: "Production is finished and you're checking it before it ships.",
    ok: "moved_qc",
  },
  qc: {
    to: "shipping",
    button: "Mark as shipped",
    note: "Quality check passed and the order has left your factory.",
    ok: "moved_shipping",
  },
};

export function factoryMoveFor(status: string | null | undefined) {
  return FACTORY_MOVES[(status || "").toLowerCase()] ?? null;
}

/* Copy for the ?ok= / ?error= codes on the factory pages. */
export const FACTORY_MESSAGES: Record<string, string> = {
  moved_qc: "Moved to quality check. DYE CUT LAB and the customer can see the update.",
  moved_shipping: "Marked as shipped. DYE CUT LAB and the customer can see the update.",
  change_recorded: "Change recorded. DYE CUT LAB keeps it so the team can learn from it.",
  change_invalid: "That note could not be saved. Check what you typed and try again.",
  thread_sent: "Message sent. DYE CUT LAB reads it in English.",
  thread_flagged: "Message sent. The translation may have changed a detail, so DYE CUT LAB will check it against your original.",
  thread_untranslated: "Message sent, but the translation did not finish. DYE CUT LAB sees your original until it does.",
  thread_failed: "That message could not be sent.",
  correction_corrected: "Correction saved. The corrected words replace the translation, and the correction is kept to improve future translations.",
  correction_flagged: "Correction saved, but it changed or dropped a number from the original. DYE CUT LAB will see a warning to check it.",
  correction_failed: "That correction could not be saved.",
  quote_sent: "Quote sent. DYE CUT LAB will review it before anything goes to the customer.",
  quote_closed: "This project is no longer open for quotes.",
  quote_approved: "This project already has an approved quote.",
  quote_invalid: "That quote could not be sent. Check the values and try again.",
  qc_photo_missing: "Not shipped yet: add a quality check update with a photo first, then mark the order as shipped.",
  balance_unpaid: "Not shipped yet: the customer's final payment has not arrived. DYE CUT LAB will tell you when you can ship.",
  proof_sent: "Proof sent. The customer will see it and reply.",
  proof_invalid: "That proof could not be sent.",
  proof_stage: "This project is not at the Proof stage, so a proof cannot be sent.",
  prod_sent: "Update posted. The customer and DYE CUT LAB can see it.",
  prod_invalid: "That update could not be posted.",
  prod_stage: "This project is not in production, so an update cannot be posted.",
  delivery_saved: "Estimated delivery date saved. The customer can see it.",
  delivery_invalid: "That date could not be saved.",
  delivery_stage: "A delivery date can be set once the order is in production.",
  ship_saved: "Shipping details saved. The customer and DYE CUT LAB can see them.",
  ship_invalid: "Those shipping details could not be saved.",
  ship_stage: "This order is not marked as shipped yet, so shipping details cannot be added.",
  stale: "This project's status changed in the meantime. Check it below and try again.",
  save_failed: "That didn't save. Please try again.",
  not_found: "We couldn't find that project.",
  invalid: "That link looks broken. Please open the project from your list.",
  rate_limited: "Too many changes in a minute. Wait a moment and try again.",
  no_service_key: "Status updates aren't switched on yet. Please tell DYE CUT LAB.",
};
