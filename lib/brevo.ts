/* =========================================================
   BREVO (formerly Sendinblue) — server-side client
=========================================================

   EMAIL ONLY. Sendblue (lib/sendblue.ts) is the SMS / iMessage
   provider — no text message goes through Brevo any more.
   BREVO_API_KEY is still used for email and for the contact mirror.

   Uses the official REST API directly with fetch (no SDK
   dependency). Server-only: never import this from a
   "use client" component.

   Docs:
   - https://developers.brevo.com/docs/send-a-transactional-email
   - https://developers.brevo.com/reference/create-contact

   Every function resolves with a status instead of throwing so a
   provider failure can never block the user-facing success state.
*/

import { type ChannelResult, errorMessage } from "./channels";
import { type NewProjectAlert, buildProjectAlertEmail } from "./projectAlert";
import { buildStageEmail } from "./stageEmail";
import { renderEmail } from "./emailLayout";
import { CONTACT } from "./contact";
import { type FactoryQuoteAlertInput, buildFactoryQuoteAlert } from "./factoryQuoteAlert";
import { type FactoryAlertInput, buildFactoryAlert } from "./factoryAlert";
import { type PaymentReceiptInput, type StaffPaymentAlertInput, buildPaymentReceipt, buildStaffPaymentAlert } from "./paymentEmail";
import { type CustomerMail, type ProofAnsweredInput, buildProofAnsweredAlert } from "./progressEmail";

const BREVO_API_BASE = "https://api.brevo.com/v3";
const BREVO_TIMEOUT_MS = 8000;

const CONFIRMATION_SUBJECT = "You're on the DYE CUT LAB update list";

type EmailConfig = {
  apiKey: string | null;
  senderEmail: string | null;
  senderName: string;
};

function getEmailConfig(): EmailConfig {
  return {
    apiKey: process.env.BREVO_API_KEY?.trim() || null,
    senderEmail: process.env.BREVO_SENDER_EMAIL?.trim() || null,
    senderName: process.env.BREVO_SENDER_NAME?.trim() || "DYE CUT LAB",
  };
}

function getListId(): number | null {
  const parsed = Number.parseInt(process.env.BREVO_LIST_ID ?? "", 10);

  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function brevoPost(path: string, apiKey: string, body: unknown) {
  const response = await fetch(`${BREVO_API_BASE}${path}`, {
    method: "POST",
    headers: {
      "api-key": apiKey,
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(BREVO_TIMEOUT_MS),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(
      `Brevo ${path} responded ${response.status}: ${text.slice(0, 400)}`
    );
  }

  return response;
}


/* Brevo contacts are only a mirror of our Supabase `subscribers` table;
   Supabase stays the source of truth. A missing BREVO_LIST_ID still
   syncs the contact, it just does not join a list. Blacklist flags are
   intentionally never set here so a STOP opt-out owned by Brevo is
   never overwritten by this form. */
export async function syncBrevoContact(input: {
  email: string | null;
  phone: string | null;
  name: string | null;
}): Promise<ChannelResult> {
  const { apiKey } = getEmailConfig();

  if (!apiKey) {
    return { status: "skipped", detail: "BREVO_API_KEY is not configured." };
  }

  if (!input.email && !input.phone) {
    return { status: "skipped", detail: "No email or phone to sync." };
  }

  const attributes: Record<string, string> = {};

  if (input.name) {
    attributes.FNAME = input.name.slice(0, 100);
  }

  if (input.phone) {
    attributes.SMS = input.phone;
  }

  const listId = getListId();
  const body: Record<string, unknown> = { updateEnabled: true };

  if (input.email) {
    body.email = input.email;
  }

  if (Object.keys(attributes).length > 0) {
    body.attributes = attributes;
  }

  if (listId) {
    body.listIds = [listId];
  }

  try {
    await brevoPost("/contacts", apiKey, body);
    return { status: "sent" };
  } catch (error) {
    console.error("BREVO CONTACT SYNC ERROR:", error);
    return { status: "failed", detail: errorMessage(error) };
  }
}

export async function sendBrevoConfirmationEmail(input: {
  email: string;
  name: string | null;
}): Promise<ChannelResult> {
  const { apiKey, senderEmail, senderName } = getEmailConfig();

  if (!apiKey) {
    return { status: "skipped", detail: "BREVO_API_KEY is not configured." };
  }

  if (!senderEmail) {
    return {
      status: "skipped",
      detail: "BREVO_SENDER_EMAIL is not configured.",
    };
  }

  const to = input.name
    ? { email: input.email, name: input.name }
    : { email: input.email };

  try {
    await brevoPost("/smtp/email", apiKey, {
      sender: { name: senderName, email: senderEmail },
      to: [to],
      subject: CONFIRMATION_SUBJECT,
      htmlContent: buildConfirmationEmail(input.name),
      textContent: buildConfirmationText(input.name),
      tags: ["landing_page_signup"],
    });

    return { status: "sent" };
  } catch (error) {
    console.error("BREVO EMAIL SEND ERROR:", error);
    return { status: "failed", detail: errorMessage(error) };
  }
}

/* On-brand HTML confirmation — white background, black type,
   lime accent and the same wordmark used on the site. */
function buildConfirmationEmail(name: string | null) {
  const greeting = name ? `Hi ${escapeHtml(name)},` : "Hi there,";

  return `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:0;background:#ffffff;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;">
      <tr>
        <td align="center" style="padding:32px 20px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;font-family:Arial,Helvetica,sans-serif;color:#090909;">
            <tr>
              <td style="font-size:22px;font-weight:900;line-height:0.9;letter-spacing:-0.06em;">DYE CUT<br />LAB</td>
            </tr>
            <tr>
              <td style="padding-top:28px;font-size:10px;letter-spacing:0.12em;color:#65a30d;">YOU&#39;RE ON THE LIST</td>
            </tr>
            <tr>
              <td style="padding-top:12px;font-size:30px;font-weight:500;line-height:1;letter-spacing:-0.045em;">Thanks for signing up.</td>
            </tr>
            <tr>
              <td style="padding-top:18px;font-size:15px;line-height:22px;color:#3f3f46;">
                ${greeting} We&#39;ll email you when DYE CUT LAB drops new packaging and when new DICI features go live.
              </td>
            </tr>
            <tr>
              <td style="padding-top:24px;border-top:1px solid #e4e4e7;font-size:11px;line-height:18px;color:#a1a1aa;">
                You&#39;re receiving this because you signed up for product updates at dyecutlab.com/updates.
                <br />Reply to this email to unsubscribe at any time.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

function buildConfirmationText(name: string | null) {
  const greeting = name ? `Hi ${name},` : "Hi there,";

  return `${greeting}

Thanks for signing up for DYE CUT LAB updates. We'll let you know when new packaging drops and when new DICI features go live.

You're receiving this because you signed up for product updates at dyecutlab.com/updates. Reply to this email to unsubscribe at any time.`;
}


/* =========================================================
   STAFF NOTIFICATIONS — /start quote requests
=========================================================

   Sent to the team (not the customer) the moment a quote request is
   saved, so someone can text the customer back directly. Email is the
   searchable record; the SMS ping is sent by Sendblue, which resolves
   STAFF_NOTIFY_PHONE itself (see lib/sendblue.ts).

   The staff email defaults to the business contact email in
   lib/contact.ts and can be overridden per environment with
   STAFF_NOTIFY_EMAIL. The staff SMS phone (STAFF_NOTIFY_PHONE,
   resolved in lib/sendblue.ts) has no default and must never fall
   back to the public business number.
*/

export type QuoteNotification = {
  description: string;
  phone: string;
  /** Set when a signed-in customer sent the request. */
  customer?: { name: string; email: string } | null;
};

function getStaffDestinations() {
  return {
    email: process.env.STAFF_NOTIFY_EMAIL?.trim() || CONTACT.email,
  };
}

export async function sendStaffQuoteEmail(
  input: QuoteNotification
): Promise<ChannelResult> {
  const { apiKey, senderEmail, senderName } = getEmailConfig();
  const { email: staffEmail } = getStaffDestinations();

  if (!apiKey) {
    return { status: "skipped", detail: "BREVO_API_KEY is not configured." };
  }

  if (!senderEmail) {
    return {
      status: "skipped",
      detail: "BREVO_SENDER_EMAIL is not configured.",
    };
  }

  const phone = escapeHtml(input.phone);
  const description = escapeHtml(input.description).replace(/\n/g, "<br />");
  const customer = input.customer ?? null;
  const customerHtml = customer
    ? `<p style="margin:0 0 18px;font-size:15px;"><b>${escapeHtml(customer.name)}</b> · <a href="mailto:${escapeHtml(customer.email)}" style="color:#0a0a0a;">${escapeHtml(customer.email)}</a> <span style="color:#71717a;">(signed-in customer)</span></p>`
    : "";
  const customerText = customer ? `From: ${customer.name} <${customer.email}> (signed-in customer)\n\n` : "";

  try {
    await brevoPost("/smtp/email", apiKey, {
      sender: { name: senderName, email: senderEmail },
      to: [{ email: staffEmail }],
      subject: `New quote request${customer ? ` from ${customer.name}` : ""} — text ${input.phone}`,
      htmlContent: `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background:#ffffff;font-family:Arial,Helvetica,sans-serif;color:#0a0a0a;">
    <p style="margin:0 0 6px;font-size:12px;font-weight:700;letter-spacing:0.12em;color:#65a30d;">HI ${escapeHtml(CONTACT.personName.toUpperCase())} — NEW QUOTE REQUEST</p>
    <p style="margin:0 0 ${customer ? "8px" : "18px"};font-size:24px;font-weight:900;">Text them back: <a href="sms:${phone}" style="color:#0a0a0a;">${phone}</a></p>
    ${customerHtml}
    <p style="margin:0 0 6px;font-size:12px;font-weight:700;color:#71717a;">WHAT THEY WANT MADE</p>
    <p style="margin:0;padding:14px 16px;border-radius:14px;background:#f2fadf;font-size:15px;line-height:22px;">${description}</p>
    <p style="margin:18px 0 0;font-size:11px;color:#a1a1aa;">Sent from the /start page. Saved in Supabase → quote_requests.</p>
  </body>
</html>`,
      textContent: `Hi ${CONTACT.personName} — new quote request\n\n${customerText}Text them back: ${input.phone}\n\nWhat they want made:\n${input.description}\n\nSaved in Supabase → quote_requests.`,
      tags: ["quote_request_staff"],
    });

    return { status: "sent" };
  } catch (error) {
    console.error("BREVO STAFF EMAIL ERROR:", error);
    return { status: "failed", detail: errorMessage(error) };
  }
}

/* Team alert for a NEW beta sign-up (repeat sign-ups are not re-sent).
   Email only — the team asked for an inbox record, not a text. */
export async function sendStaffSignupEmail(input: {
  name: string | null;
  email: string | null;
  phone: string | null;
}): Promise<ChannelResult> {
  const { apiKey, senderEmail, senderName } = getEmailConfig();
  const { email: staffEmail } = getStaffDestinations();

  if (!apiKey) {
    return { status: "skipped", detail: "BREVO_API_KEY is not configured." };
  }

  if (!senderEmail) {
    return {
      status: "skipped",
      detail: "BREVO_SENDER_EMAIL is not configured.",
    };
  }

  const who = input.name || input.email || input.phone || "Someone";
  const { html, text } = renderEmail({
    eyebrow: `Hi ${CONTACT.personName} — new beta sign-up`,
    headline: `${who} joined the beta list.`,
    rows: [
      { label: "Name", value: input.name ?? "" },
      { label: "Email", value: input.email ?? "" },
      { label: "Mobile", value: input.phone ?? "" },
    ],
    footer: "Sent from the landing page sign-up form. Saved in Supabase → subscribers and added to Brevo contacts.",
  });

  try {
    await brevoPost("/smtp/email", apiKey, {
      sender: { name: senderName, email: senderEmail },
      to: [{ email: staffEmail }],
      subject: `New beta sign-up — ${who}`,
      htmlContent: html,
      textContent: text,
      tags: ["beta_signup_staff"],
    });

    return { status: "sent" };
  } catch (error) {
    console.error("BREVO STAFF SIGNUP EMAIL ERROR:", error);
    return { status: "failed", detail: errorMessage(error) };
  }
}

/* Team alert when a customer's chat creates a project. Email is the record; the
   matching text is in lib/sendblue.ts. Everything the customer typed is escaped. */
export async function sendStaffProjectEmail(input: NewProjectAlert): Promise<ChannelResult> {
  const { apiKey, senderEmail, senderName } = getEmailConfig();
  const { email: staffEmail } = getStaffDestinations();

  if (!apiKey) {
    return { status: "skipped", detail: "BREVO_API_KEY is not configured." };
  }

  if (!senderEmail) {
    return {
      status: "skipped",
      detail: "BREVO_SENDER_EMAIL is not configured.",
    };
  }

  const alert = buildProjectAlertEmail(input);
  const { html, text } = renderEmail({
    eyebrow: `Hi ${CONTACT.personName} — new project from the chat`,
    headline: alert.who,
    rows: [
      { label: "Project", value: [alert.projectNumber, alert.title, alert.size].filter(Boolean).join(" · ") },
      { label: "Email", value: alert.email },
      { label: "Phone", value: alert.phone },
    ],
    quote: alert.request ? { label: "Their first message", text: alert.request } : undefined,
    cta: { label: "Open it in the team workspace", url: alert.projectUrl },
    footer: "The customer can keep chatting with DICI; the whole conversation is saved on the project.",
  });

  try {
    await brevoPost("/smtp/email", apiKey, {
      sender: { name: senderName, email: senderEmail },
      to: [{ email: staffEmail }],
      subject: alert.subject,
      htmlContent: html,
      textContent: text,
      tags: ["new_project_staff"],
    });

    return { status: "sent" };
  } catch (error) {
    console.error("BREVO NEW PROJECT EMAIL ERROR:", error);
    return { status: "failed", detail: errorMessage(error) };
  }
}

/* Customer email when their project moves to a new stage. Transactional: it is
   about their own order, so it needs no marketing consent. The words come from
   lib/stageEmail.ts; everything is escaped here. */
export async function sendCustomerStageEmail(
  input: ReturnType<typeof buildStageEmail> & { to: string }
): Promise<ChannelResult> {
  const { apiKey, senderEmail, senderName } = getEmailConfig();

  if (!apiKey) {
    return { status: "skipped", detail: "BREVO_API_KEY is not configured." };
  }

  if (!senderEmail) {
    return {
      status: "skipped",
      detail: "BREVO_SENDER_EMAIL is not configured.",
    };
  }

  const { html, text } = renderEmail({
    eyebrow: "Your project update",
    greeting: input.greeting,
    headline: input.headline,
    intro: input.detail,
    rows: [
      { label: "Project", value: input.title ? `${input.projectNumber} · ${input.title}` : input.projectNumber },
      { label: "Stage", value: input.stage },
    ],
    cta: { label: input.ctaLabel, url: input.projectUrl },
    footer: "You are getting this because you started a project at DYE CUT LAB. Questions? Just reply to this email.",
  });

  try {
    await brevoPost("/smtp/email", apiKey, {
      sender: { name: senderName, email: senderEmail },
      /* "Just reply to this email" has to reach a real inbox */
      replyTo: { name: "DYE CUT LAB", email: CONTACT.email },
      to: [{ email: input.to }],
      subject: input.subject,
      htmlContent: html,
      textContent: text,
      tags: ["customer_stage_update"],
    });

    return { status: "sent" };
  } catch (error) {
    console.error("BREVO CUSTOMER STAGE EMAIL ERROR:", error);
    return { status: "failed", detail: errorMessage(error) };
  }
}

/* Team alert when a FACTORY moves a project (production → quality check →
   shipped). Email is the record; the matching text is in lib/sendblue.ts. */
export async function sendStaffFactoryUpdateEmail(input: {
  projectNumber: string;
  projectTitle: string;
  factoryName: string;
  toLabel: string;
  projectUrl: string;
}): Promise<ChannelResult> {
  const { apiKey, senderEmail, senderName } = getEmailConfig();
  const { email: staffEmail } = getStaffDestinations();

  if (!apiKey) {
    return { status: "skipped", detail: "BREVO_API_KEY is not configured." };
  }

  if (!senderEmail) {
    return {
      status: "skipped",
      detail: "BREVO_SENDER_EMAIL is not configured.",
    };
  }

  const headline = `${input.factoryName} moved ${input.projectNumber} to ${input.toLabel}`;
  const { html, text } = renderEmail({
    eyebrow: `Hi ${CONTACT.personName} — factory update`,
    headline,
    rows: [{ label: "Project", value: `${input.projectNumber} · ${input.projectTitle}` }],
    cta: { label: "Open it in the team workspace", url: input.projectUrl },
    footer: "The customer's dashboard already shows the new status.",
  });

  try {
    await brevoPost("/smtp/email", apiKey, {
      sender: { name: senderName, email: senderEmail },
      to: [{ email: staffEmail }],
      subject: headline,
      htmlContent: html,
      textContent: text,
      tags: ["factory_update_staff"],
    });

    return { status: "sent" };
  } catch (error) {
    console.error("BREVO FACTORY UPDATE EMAIL ERROR:", error);
    return { status: "failed", detail: errorMessage(error) };
  }
}

/* Team alert when a FACTORY sends a quote. The words come from
   lib/factoryQuoteAlert.ts; nothing here blocks or undoes the quote if it fails. */
export async function sendStaffFactoryQuoteEmail(input: FactoryQuoteAlertInput & { projectUrl: string }): Promise<ChannelResult> {
  const { apiKey, senderEmail, senderName } = getEmailConfig();
  const { email: staffEmail } = getStaffDestinations();

  if (!apiKey) {
    return { status: "skipped", detail: "BREVO_API_KEY is not configured." };
  }

  if (!senderEmail) {
    return { status: "skipped", detail: "BREVO_SENDER_EMAIL is not configured." };
  }

  const alert = buildFactoryQuoteAlert(input);
  const { html, text } = renderEmail({
    eyebrow: `Hi ${CONTACT.personName} — factory quote`,
    headline: alert.headline,
    rows: alert.rows,
    cta: { label: "Review it in the team workspace", url: input.projectUrl },
    footer: alert.footer,
  });

  try {
    await brevoPost("/smtp/email", apiKey, {
      sender: { name: senderName, email: senderEmail },
      to: [{ email: staffEmail }],
      subject: alert.headline,
      htmlContent: html,
      textContent: text,
      tags: ["factory_quote_staff"],
    });

    return { status: "sent" };
  } catch (error) {
    console.error("BREVO FACTORY QUOTE EMAIL ERROR:", error);
    return { status: "failed", detail: errorMessage(error) };
  }
}

/* Email to the FACTORY when there is new work for it (a quote to give, a proof to make, an order to ship).
   The words come from lib/factoryAlert.ts; nothing here blocks or undoes the change if it fails. */
export async function sendFactoryWorkEmail(input: FactoryAlertInput & { to: string }): Promise<ChannelResult> {
  const { apiKey, senderEmail, senderName } = getEmailConfig();

  if (!apiKey) {
    return { status: "skipped", detail: "BREVO_API_KEY is not configured." };
  }

  if (!senderEmail) {
    return { status: "skipped", detail: "BREVO_SENDER_EMAIL is not configured." };
  }

  const alert = buildFactoryAlert(input);
  const { html, text } = renderEmail({
    eyebrow: alert.eyebrow,
    headline: alert.headline,
    intro: alert.detail,
    rows: alert.rows,
    cta: alert.cta,
    footer: alert.footer,
  });

  try {
    await brevoPost("/smtp/email", apiKey, {
      sender: { name: senderName, email: senderEmail },
      to: [{ email: input.to }],
      subject: alert.subject,
      htmlContent: html,
      textContent: text,
      tags: ["factory_work"],
    });

    return { status: "sent" };
  } catch (error) {
    console.error("BREVO FACTORY WORK EMAIL ERROR:", error);
    return { status: "failed", detail: errorMessage(error) };
  }
}

/* Copy of a factory alert for the TEAM, with the one-line message to paste into WeChat for the factory
   (Frank prefers WeChat). Nothing here blocks or undoes the change if it fails. */
export async function sendStaffFactoryForwardEmail(input: FactoryAlertInput & { factoryName: string }): Promise<ChannelResult> {
  const { apiKey, senderEmail, senderName } = getEmailConfig();
  const { email: staffEmail } = getStaffDestinations();

  if (!apiKey) {
    return { status: "skipped", detail: "BREVO_API_KEY is not configured." };
  }

  if (!senderEmail) {
    return { status: "skipped", detail: "BREVO_SENDER_EMAIL is not configured." };
  }

  const alert = buildFactoryAlert(input);
  const { html, text } = renderEmail({
    eyebrow: `Hi ${CONTACT.personName} — send to ${input.factoryName}`,
    headline: alert.headline,
    intro: "The factory was emailed too. If they prefer WeChat, copy this line and paste it to them:",
    quote: { label: "Paste into WeChat", text: alert.wechat },
    rows: alert.rows,
    cta: { label: "Open it in the team workspace", url: input.projectUrl },
    footer: "Only the line above needs to be sent.",
  });

  try {
    await brevoPost("/smtp/email", apiKey, {
      sender: { name: senderName, email: senderEmail },
      to: [{ email: staffEmail }],
      subject: `WeChat for ${input.factoryName}: ${alert.subject}`,
      htmlContent: html,
      textContent: text,
      tags: ["factory_work_forward"],
    });

    return { status: "sent" };
  } catch (error) {
    console.error("BREVO FACTORY FORWARD EMAIL ERROR:", error);
    return { status: "failed", detail: errorMessage(error) };
  }
}

/* Customer receipt when a payment is received. It is about their own order, so it needs no marketing
   consent. The words come from lib/paymentEmail.ts; nothing here undoes the payment if it fails. */
export async function sendCustomerPaymentEmail(input: PaymentReceiptInput & { to: string }): Promise<ChannelResult> {
  const { apiKey, senderEmail, senderName } = getEmailConfig();

  if (!apiKey) {
    return { status: "skipped", detail: "BREVO_API_KEY is not configured." };
  }

  if (!senderEmail) {
    return { status: "skipped", detail: "BREVO_SENDER_EMAIL is not configured." };
  }

  const mail = buildPaymentReceipt(input);
  const { html, text } = renderEmail({
    eyebrow: "Your payment",
    greeting: mail.greeting,
    headline: mail.headline,
    intro: mail.detail,
    rows: mail.rows,
    cta: { label: mail.ctaLabel, url: mail.projectUrl },
    footer: "You are getting this because you paid for a project at DYE CUT LAB. Questions? Just reply to this email.",
  });

  try {
    await brevoPost("/smtp/email", apiKey, {
      sender: { name: senderName, email: senderEmail },
      replyTo: { name: "DYE CUT LAB", email: CONTACT.email },
      to: [{ email: input.to }],
      subject: mail.subject,
      htmlContent: html,
      textContent: text,
      tags: ["customer_payment_receipt"],
    });

    return { status: "sent" };
  } catch (error) {
    console.error("BREVO CUSTOMER PAYMENT EMAIL ERROR:", error);
    return { status: "failed", detail: errorMessage(error) };
  }
}

/* Team alert when a customer pays. The words come from lib/paymentEmail.ts. */
export async function sendStaffPaymentEmail(input: StaffPaymentAlertInput & { projectUrl: string }): Promise<ChannelResult> {
  const { apiKey, senderEmail, senderName } = getEmailConfig();
  const { email: staffEmail } = getStaffDestinations();

  if (!apiKey) {
    return { status: "skipped", detail: "BREVO_API_KEY is not configured." };
  }

  if (!senderEmail) {
    return { status: "skipped", detail: "BREVO_SENDER_EMAIL is not configured." };
  }

  const alert = buildStaffPaymentAlert(input);
  const { html, text } = renderEmail({
    eyebrow: `Hi ${CONTACT.personName} — payment received`,
    headline: alert.headline,
    rows: alert.rows,
    cta: { label: "Open it in the team workspace", url: input.projectUrl },
    footer: alert.footer,
  });

  try {
    await brevoPost("/smtp/email", apiKey, {
      sender: { name: senderName, email: senderEmail },
      to: [{ email: staffEmail }],
      subject: alert.headline,
      htmlContent: html,
      textContent: text,
      tags: ["payment_received_staff"],
    });

    return { status: "sent" };
  } catch (error) {
    console.error("BREVO STAFF PAYMENT EMAIL ERROR:", error);
    return { status: "failed", detail: errorMessage(error) };
  }
}

/* Customer email about their order's progress (a proof is ready, a production step is done, the order shipped).
   It is about their own order, so it needs no marketing consent. The words come from lib/progressEmail.ts;
   nothing here undoes the step it is about if it fails. `tag` names the kind in Brevo's logs. */
export async function sendCustomerProgressEmail(mail: CustomerMail, to: string, tag: string): Promise<ChannelResult> {
  const { apiKey, senderEmail, senderName } = getEmailConfig();

  if (!apiKey) {
    return { status: "skipped", detail: "BREVO_API_KEY is not configured." };
  }

  if (!senderEmail) {
    return { status: "skipped", detail: "BREVO_SENDER_EMAIL is not configured." };
  }

  const { html, text } = renderEmail({
    eyebrow: "Your order",
    greeting: mail.greeting,
    headline: mail.headline,
    intro: mail.detail,
    rows: mail.rows,
    cta: { label: mail.ctaLabel, url: mail.ctaUrl },
    footer: "You are getting this because you have a project at DYE CUT LAB. Questions? Just reply to this email.",
  });

  try {
    await brevoPost("/smtp/email", apiKey, {
      sender: { name: senderName, email: senderEmail },
      replyTo: { name: "DYE CUT LAB", email: CONTACT.email },
      to: [{ email: to }],
      subject: mail.subject,
      htmlContent: html,
      textContent: text,
      tags: [tag],
    });

    return { status: "sent" };
  } catch (error) {
    console.error("BREVO CUSTOMER PROGRESS EMAIL ERROR:", error);
    return { status: "failed", detail: errorMessage(error) };
  }
}

/* Team alert when the customer answers a proof. The words come from lib/progressEmail.ts. */
export async function sendStaffProofAnsweredEmail(input: ProofAnsweredInput & { projectUrl: string }): Promise<ChannelResult> {
  const { apiKey, senderEmail, senderName } = getEmailConfig();
  const { email: staffEmail } = getStaffDestinations();

  if (!apiKey) {
    return { status: "skipped", detail: "BREVO_API_KEY is not configured." };
  }

  if (!senderEmail) {
    return { status: "skipped", detail: "BREVO_SENDER_EMAIL is not configured." };
  }

  const alert = buildProofAnsweredAlert(input);
  const { html, text } = renderEmail({
    eyebrow: `Hi ${CONTACT.personName} — proof answered`,
    headline: alert.headline,
    rows: alert.rows,
    cta: { label: "Open it in the team workspace", url: input.projectUrl },
    footer: alert.footer,
  });

  try {
    await brevoPost("/smtp/email", apiKey, {
      sender: { name: senderName, email: senderEmail },
      to: [{ email: staffEmail }],
      subject: alert.headline,
      htmlContent: html,
      textContent: text,
      tags: ["proof_answered_staff"],
    });

    return { status: "sent" };
  } catch (error) {
    console.error("BREVO STAFF PROOF ANSWERED EMAIL ERROR:", error);
    return { status: "failed", detail: errorMessage(error) };
  }
}

/* Team alert when the live site hits an unexpected error. The words come from lib/errorAlert.ts and hold nothing private.
   Called only from lib/errorReport.ts, which limits how often it is sent. */
export async function sendStaffErrorEmail(alert: { subject: string; headline: string; rows: { label: string; value: string }[]; footer: string }): Promise<ChannelResult> {
  const { apiKey, senderEmail, senderName } = getEmailConfig();
  const { email: staffEmail } = getStaffDestinations();

  if (!apiKey) return { status: "skipped", detail: "BREVO_API_KEY is not configured." };
  if (!senderEmail) return { status: "skipped", detail: "BREVO_SENDER_EMAIL is not configured." };

  const { html, text } = renderEmail({
    eyebrow: `Hi ${CONTACT.personName} — site error`,
    headline: alert.headline,
    rows: alert.rows,
    footer: alert.footer,
  });

  try {
    await brevoPost("/smtp/email", apiKey, {
      sender: { name: senderName, email: senderEmail },
      to: [{ email: staffEmail }],
      subject: alert.subject,
      htmlContent: html,
      textContent: text,
      tags: ["site_error_staff"],
    });
    return { status: "sent" };
  } catch (error) {
    console.error("BREVO STAFF ERROR EMAIL ERROR:", error);
    return { status: "failed", detail: errorMessage(error) };
  }
}
