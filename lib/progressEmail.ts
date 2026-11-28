/* =========================================================
   DYE CUT LAB — the emails about an order's progress
============================================================
   Small pure pieces, covered by tests/progressEmail.test.ts:
     - buildProofReadyEmail:       the CUSTOMER is told a proof is waiting for them
     - buildProductionUpdateEmail: the CUSTOMER is told a production step is done (and whether there is a photo)
     - buildShippedEmail:          the CUSTOMER is told the order is on its way, with the tracking number
     - buildProofAnsweredAlert:    the TEAM is told the customer approved a proof or asked for changes
   Sending is in lib/brevo.ts; who gets it is decided in lib/progressAlerts.ts. The words are kept apart from
   the sending so they can be tested, and a failed email never undoes the step it is about. */

import { carrierDisplay, trackingLinkToShow } from "./shipping.ts";
import { productionStepLabel } from "./productionUpdates.ts";
import { oneLine } from "./projectAlert.ts";

function firstName(name: string | null | undefined) {
  return oneLine(name, 80).split(" ")[0] || "";
}

function projectRow(projectNumber: string, title?: string | null) {
  const t = oneLine(title, 100);
  return { label: "Project", value: t ? `${projectNumber} · ${t}` : projectNumber };
}

/* A link is shown only when it is a secure address. */
function secure(url: string | null | undefined): string | null {
  return url && /^https:\/\//i.test(url) ? url : null;
}

type Base = {
  projectNumber: string;
  title?: string | null;
  customerName?: string | null;
  projectUrl: string;
};

export type CustomerMail = {
  subject: string;
  greeting: string;
  headline: string;
  detail: string;
  rows: { label: string; value: string }[];
  ctaLabel: string;
  ctaUrl: string;
};

/* ---------- the proof is ready ---------- */

export function buildProofReadyEmail(input: Base & { version: number; note?: string | null }): CustomerMail {
  const name = firstName(input.customerName);
  const note = oneLine(input.note, 300);
  const rows = [projectRow(input.projectNumber, input.title), { label: "Proof", value: `Proof ${input.version}` }];
  if (note) rows.push({ label: "From the factory", value: note });
  return {
    subject: `Your proof for ${input.projectNumber} is ready`,
    greeting: name ? `Hi ${name},` : "Hi,",
    headline: input.version > 1 ? "A new proof is ready for you" : "Your proof is ready to review",
    detail:
      input.version > 1
        ? "The factory updated the proof after your comments. Open your project to approve it, or ask for more changes."
        : "The factory prepared a proof of how your order will look. Open your project to approve it, or ask for changes. Production starts once you approve.",
    rows,
    ctaLabel: "Review your proof",
    ctaUrl: input.projectUrl,
  };
}

/* ---------- a production step is done ---------- */

export function buildProductionUpdateEmail(input: Base & { step: string; note?: string | null; hasPhoto: boolean }): CustomerMail {
  const name = firstName(input.customerName);
  const step = productionStepLabel(input.step);
  const note = oneLine(input.note, 300);
  const rows = [projectRow(input.projectNumber, input.title), { label: "Step", value: step }];
  if (note) rows.push({ label: "Note", value: note });
  if (input.hasPhoto) rows.push({ label: "Photo", value: "Added. You can see it on your project page." });
  return {
    subject: `Update on ${input.projectNumber}: ${step}`,
    greeting: name ? `Hi ${name},` : "Hi,",
    headline: input.step === "qc" ? "Your order passed its quality check" : `Your order is moving: ${step}`,
    detail:
      input.step === "qc"
        ? "The factory checked your order and added a photo. It can ship as soon as it is fully paid."
        : "The factory finished another step on your order. You can follow every step on your project page.",
    rows,
    ctaLabel: "See the update",
    ctaUrl: input.projectUrl,
  };
}

/* ---------- the order is on its way ---------- */

export function buildShippedEmail(
  input: Base & { carrier: string; carrierName?: string | null; trackingNumber: string; trackingUrl?: string | null; note?: string | null }
): CustomerMail {
  const name = firstName(input.customerName);
  const carrier = carrierDisplay(input.carrier, input.carrierName);
  const link = secure(trackingLinkToShow({ carrier: input.carrier, tracking_number: input.trackingNumber, tracking_url: input.trackingUrl }));
  const note = oneLine(input.note, 300);
  const rows = [
    projectRow(input.projectNumber, input.title),
    { label: "Carrier", value: carrier },
    { label: "Tracking number", value: oneLine(input.trackingNumber, 100) },
  ];
  if (note) rows.push({ label: "Note", value: note });
  if (link) rows.push({ label: "Track it", value: link });
  return {
    subject: `Your order ${input.projectNumber} is on its way`,
    greeting: name ? `Hi ${name},` : "Hi,",
    headline: "Your order is on its way",
    detail: `It shipped with ${carrier}. Use the tracking number to follow it.`,
    rows,
    ctaLabel: link ? "Track your order" : "View your project",
    ctaUrl: link ?? input.projectUrl,
  };
}

/* ---------- the customer answered a proof (to the team) ---------- */

export type ProofAnsweredInput = {
  projectNumber: string;
  projectTitle?: string | null;
  customerName?: string | null;
  version: number;
  decision: "approved" | "changes_requested";
  comment?: string | null;
};

export function buildProofAnsweredAlert(input: ProofAnsweredInput) {
  const who = oneLine(input.customerName, 80) || "A customer";
  const approved = input.decision === "approved";
  const rows = [
    { label: "Project", value: `${input.projectNumber} · ${oneLine(input.projectTitle, 100) || "Untitled project"}` },
    { label: "Proof", value: `Proof ${input.version}` },
    { label: "Answer", value: approved ? "Approved" : "Asked for changes" },
  ];
  const comment = oneLine(input.comment, 400);
  if (comment) rows.push({ label: "Comment", value: comment });
  return {
    headline: approved
      ? `${who} approved proof ${input.version} on ${input.projectNumber}`
      : `${who} asked for changes on proof ${input.version} of ${input.projectNumber}`,
    rows,
    footer: approved
      ? "The project moved to Production automatically, so the factory can start."
      : "The project stays at Proof. The factory needs to send a new proof.",
  };
}
