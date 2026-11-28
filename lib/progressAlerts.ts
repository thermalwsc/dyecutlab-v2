import "server-only";

import { sendCustomerProgressEmail, sendStaffProofAnsweredEmail } from "./brevo";
import {
  buildProductionUpdateEmail,
  buildProofReadyEmail,
  buildShippedEmail,
} from "./progressEmail";
import { getServiceRoleSupabase, isServiceRoleConfigured } from "./supabase/admin";

/* =========================================================
   DYE CUT LAB — telling the customer (and the team) about an order's progress
============================================================
   Called right after a step is saved: a proof is sent, a production update is posted, shipping details are
   saved, or the customer answers a proof.

   It never throws and never blocks or undoes the step: if anything is missing or an email fails, it is
   logged and the step stands. The customer's email goes only to the project's owner, and only when the owner
   is an active customer with an email. */

type Context = {
  projectNumber: string;
  title: string | null;
  ownerEmail: string | null;
  ownerName: string | null;
  projectUrl: string;
  adminUrl: string;
};

async function loadContext(projectId: string): Promise<Context | null> {
  if (!isServiceRoleConfigured()) return null;
  const admin = getServiceRoleSupabase();

  const { data: project } = await admin.from("projects").select("project_number, title, owner_id").eq("id", projectId).maybeSingle();
  if (!project) return null;

  const { data: owner } = project.owner_id
    ? await admin.from("profiles").select("full_name, email, role, disabled_at").eq("id", project.owner_id).maybeSingle()
    : { data: null };

  const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://dyecutlab.com").replace(/\/$/, "");
  const projectNumber = project.project_number as string;
  const emailable = owner?.email && owner.role === "customer" && !owner.disabled_at;
  return {
    projectNumber,
    title: (project.title as string | null) ?? null,
    ownerEmail: emailable ? (owner?.email as string) : null,
    ownerName: (owner?.full_name as string | null) ?? null,
    projectUrl: `${siteUrl}/project/${encodeURIComponent(projectNumber)}`,
    adminUrl: `${siteUrl}/admin/projects/${projectId}`,
  };
}

function log(label: string, project: string, result: { status: string }) {
  if (result.status === "failed") console.error(label, { project, result });
}

export async function notifyProofSent(input: { projectId: string; version: number; note?: string | null }) {
  try {
    const ctx = await loadContext(input.projectId);
    if (!ctx?.ownerEmail) return;
    const mail = buildProofReadyEmail({
      projectNumber: ctx.projectNumber,
      title: ctx.title,
      customerName: ctx.ownerName,
      projectUrl: ctx.projectUrl,
      version: input.version,
      note: input.note,
    });
    log("CUSTOMER PROOF EMAIL NOT SENT:", ctx.projectNumber, await sendCustomerProgressEmail(mail, ctx.ownerEmail, "customer_proof_ready"));
  } catch (error) {
    console.error("PROOF ALERT ERROR:", error);
  }
}

export async function notifyProductionUpdate(input: { projectId: string; step: string; note?: string | null; hasPhoto: boolean }) {
  try {
    const ctx = await loadContext(input.projectId);
    if (!ctx?.ownerEmail) return;
    const mail = buildProductionUpdateEmail({
      projectNumber: ctx.projectNumber,
      title: ctx.title,
      customerName: ctx.ownerName,
      projectUrl: ctx.projectUrl,
      step: input.step,
      note: input.note,
      hasPhoto: input.hasPhoto,
    });
    log("CUSTOMER PRODUCTION EMAIL NOT SENT:", ctx.projectNumber, await sendCustomerProgressEmail(mail, ctx.ownerEmail, "customer_production_update"));
  } catch (error) {
    console.error("PRODUCTION ALERT ERROR:", error);
  }
}

export async function notifyShipped(input: {
  projectId: string;
  carrier: string;
  carrierName?: string | null;
  trackingNumber: string;
  trackingUrl?: string | null;
  note?: string | null;
}) {
  try {
    const ctx = await loadContext(input.projectId);
    if (!ctx?.ownerEmail) return;
    const mail = buildShippedEmail({
      projectNumber: ctx.projectNumber,
      title: ctx.title,
      customerName: ctx.ownerName,
      projectUrl: ctx.projectUrl,
      carrier: input.carrier,
      carrierName: input.carrierName,
      trackingNumber: input.trackingNumber,
      trackingUrl: input.trackingUrl,
      note: input.note,
    });
    log("CUSTOMER SHIPPED EMAIL NOT SENT:", ctx.projectNumber, await sendCustomerProgressEmail(mail, ctx.ownerEmail, "customer_shipped"));
  } catch (error) {
    console.error("SHIPPED ALERT ERROR:", error);
  }
}

export async function notifyProofAnswered(input: { projectId: string; version: number; decision: "approved" | "changes_requested"; comment?: string | null }) {
  try {
    const ctx = await loadContext(input.projectId);
    if (!ctx) return;
    const result = await sendStaffProofAnsweredEmail({
      projectNumber: ctx.projectNumber,
      projectTitle: ctx.title,
      customerName: ctx.ownerName,
      version: input.version,
      decision: input.decision,
      comment: input.comment,
      projectUrl: ctx.adminUrl,
    });
    log("STAFF PROOF ANSWERED EMAIL NOT SENT:", ctx.projectNumber, result);
  } catch (error) {
    console.error("PROOF ANSWERED ALERT ERROR:", error);
  }
}
