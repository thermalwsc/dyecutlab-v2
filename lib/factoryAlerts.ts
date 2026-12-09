import "server-only";

import { sendFactoryWorkEmail } from "./brevo";
import { type FactoryAlertKind, factoryAlertKind } from "./factoryAlert";
import { getServiceRoleSupabase, isServiceRoleConfigured } from "./supabase/admin";

/* =========================================================
   DYE CUT LAB — telling the factory there is new work
============================================================
   Called by the places where the team or a payment moves a project: the team's project form (a project
   reaches factory review) and the payment alert (a deposit is paid, so make the proof; the balance is
   paid, so ship). The factory's own moves never come here.

   It never throws and never blocks the change: if anything is missing or the email fails, it is logged
   and the change stands. It emails only the factory assigned to the project, only when that factory is
   active and has a contact email on file. */

export async function notifyFactoryOfWork(input: { projectId: string; kind: FactoryAlertKind }) {
  try {
    if (!isServiceRoleConfigured()) return;
    const admin = getServiceRoleSupabase();

    const { data: project } = await admin
      .from("projects")
      .select("project_number, title, factory_id")
      .eq("id", input.projectId)
      .maybeSingle();
    if (!project?.factory_id) return;

    const { data: factory } = await admin
      .from("factories")
      .select("contact_name, contact_email, active")
      .eq("id", project.factory_id)
      .maybeSingle();
    if (!factory?.contact_email || factory.active === false) return;

    const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://dyecutlab.com").replace(/\/$/, "");
    const projectNumber = project.project_number as string;

    const result = await sendFactoryWorkEmail({
      to: factory.contact_email as string,
      kind: input.kind,
      projectNumber,
      title: project.title as string | null,
      contactName: factory.contact_name as string | null,
      projectUrl: `${siteUrl}/factory/projects/${encodeURIComponent(projectNumber)}`,
    });
    if (result.status === "failed") console.error("FACTORY WORK EMAIL NOT SENT:", { project: projectNumber, result });
  } catch (error) {
    console.error("FACTORY WORK EMAIL ERROR:", error);
  }
}

/* For a stage change made by the team: only some stages are work for the factory. */
export async function notifyFactoryOfStageChange(input: {
  projectId: string;
  fromStatus: string | null | undefined;
  toStatus: string | null | undefined;
}) {
  if (input.fromStatus === input.toStatus) return;
  const kind = factoryAlertKind(input.toStatus);
  if (kind) await notifyFactoryOfWork({ projectId: input.projectId, kind });
}
