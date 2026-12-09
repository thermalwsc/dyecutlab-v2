/* =========================================================
   DYE CUT LAB — the email the FACTORY gets when there is new work for it
============================================================
   Pure pieces, covered by tests/factoryAlert.test.ts:
     - factoryAlertKind: which stage changes need the factory to act
     - buildFactoryAlert: the words (English, short, one clear next step)
   Sending is in lib/brevo.ts; who it goes to is decided in lib/factoryAlerts.ts.
   Changes the factory makes itself never alert the factory. */

import { oneLine } from "./projectAlert.ts";

export type FactoryAlertKind = "quote" | "proof" | "ship";

/* "quote": a project reached factory review, so the factory is asked to quote.
   "proof": the deposit is paid, so the factory makes the proof.
   "ship": the balance is paid, so the factory can ship once the quality photo is in. */
export function factoryAlertKind(toStatus: string | null | undefined): FactoryAlertKind | null {
  const status = (toStatus || "").toLowerCase();
  if (status === "factory_review") return "quote";
  if (status === "proof") return "proof";
  return null;
}

export type FactoryAlertInput = {
  kind: FactoryAlertKind;
  projectNumber: string;
  title?: string | null;
  contactName?: string | null;
  projectUrl: string;
};

const WORDS: Record<FactoryAlertKind, { subject: string; headline: string; detail: string; cta: string }> = {
  quote: {
    subject: "needs your quote",
    headline: "A new project needs your quote",
    detail: "Please open the project, check the details and files, and send your quote.",
    cta: "Open the project",
  },
  proof: {
    subject: "deposit paid: please make the proof",
    headline: "The deposit is paid. Please make the proof",
    detail: "Please upload the proof so the customer can approve it.",
    cta: "Open the project",
  },
  ship: {
    subject: "balance paid: ready to ship",
    headline: "The balance is paid. The order can ship",
    detail: "Please add the quality-check photo, then mark it as shipped and add the tracking number.",
    cta: "Open the project",
  },
};

export function buildFactoryAlert(input: FactoryAlertInput) {
  const words = WORDS[input.kind];
  const name = oneLine(input.contactName, 80).split(" ")[0];
  return {
    subject: `${input.projectNumber} ${words.subject}`,
    eyebrow: name ? `Hi ${name}` : "Hi",
    headline: words.headline,
    rows: [{ label: "Project", value: [input.projectNumber, oneLine(input.title, 100)].filter(Boolean).join(" · ") }],
    detail: words.detail,
    cta: { label: words.cta, url: input.projectUrl },
    footer: "You get this because you are the factory on this project at DYE CUT LAB.",
    wechat: buildWechatLine(input),
  };
}

/* One short plain line the team can paste straight into WeChat (no markup, one link). */
export function buildWechatLine(input: Pick<FactoryAlertInput, "kind" | "projectNumber" | "title" | "projectUrl">) {
  const what: Record<FactoryAlertKind, string> = {
    quote: "please send your quote",
    proof: "deposit paid, please make the proof",
    ship: "balance paid, ready to ship",
  };
  const name = [input.projectNumber, oneLine(input.title, 60)].filter(Boolean).join(" ");
  return `${name}: ${what[input.kind]}. ${input.projectUrl}`;
}
