"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "../../lib/auth/guard";
import { notifyProductionUpdate } from "../../lib/progressAlerts";
import { parseProductionUpdate, productionDatabaseMessage, productionOpen } from "../../lib/productionUpdates";
import { storedProofError } from "../../lib/proofs";
import { createRateLimiter } from "../../lib/rateLimit";
import { getServiceRoleSupabase, isServiceRoleConfigured } from "../../lib/supabase/admin";
import { getServerSupabase } from "../../lib/supabase/server";

/* =========================================================
   The factory's production updates: server action
============================================================
   Same shape as the proofs (app/factory/proofActions.ts). A photo, when there is one, goes straight from
   the factory's browser into the project's private folder with its OWN session. This action then records
   the update:
     1. requireRole(["factory"]): the session decides who is asking
     2. the project is found through the factory's own client (assigned to this factory)
     3. what the browser says it stored is checked again (lib/productionUpdates.ts), and the stored photo's
        real size and type are read back with the server key and must match
     4. the row is saved with the factory's own session. The database checks the project is in Production or
        Quality check, the folder, the type and the size, that a quality check has a photo, and fills in the
        factory, the poster and the time. If it refuses, the uploaded photo is removed again. */

const NUMBER_RE = /^[A-Za-z0-9-]{3,32}$/;
const isWriteLimited = createRateLimiter({ windowMs: 60_000, maxRequests: 20 });

function back(path: string, params: Record<string, string>): never {
  revalidatePath("/factory", "layout");
  revalidatePath("/admin", "layout");
  revalidatePath("/account");
  redirect(`${path}?${new URLSearchParams(params).toString()}`);
}

async function removeStored(path: string | null | undefined) {
  if (!path || !isServiceRoleConfigured()) return;
  const { error } = await getServiceRoleSupabase().storage.from("project-files").remove([path]);
  if (error) console.error("PRODUCTION PHOTO CLEANUP ERROR:", error.message);
}

export async function recordProductionUpdate(formData: FormData) {
  const number = String(formData.get("project_number") ?? "").trim();
  if (!NUMBER_RE.test(number)) back("/factory", { error: "invalid" });
  const path = `/factory/projects/${encodeURIComponent(number)}`;
  const photoPath = String(formData.get("photo_path") ?? "").trim();

  const { user, profile } = await requireRole(["factory"], { next: path });
  if (isWriteLimited(user.id)) {
    await removeStored(photoPath);
    back(path, { error: "rate_limited" });
  }
  if (!profile?.factory_id) back("/factory", { error: "not_found" });

  const supabase = await getServerSupabase();
  const { data: project } = await supabase
    .from("projects")
    .select("id, project_number, status")
    .eq("project_number", number)
    .eq("factory_id", profile.factory_id)
    .maybeSingle();
  if (!project) back("/factory", { error: "not_found" });

  const parsed = parseProductionUpdate(project.project_number, (name) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : null;
  });
  if (!parsed.ok) {
    await removeStored(photoPath);
    back(path, { error: "prod_invalid", why: parsed.message });
  }
  const record = parsed.value;

  if (!productionOpen(project.status)) {
    await removeStored(record.photo?.path);
    back(path, { error: "prod_stage" });
  }

  if (record.photo) {
    if (!isServiceRoleConfigured()) back(path, { error: "no_service_key" });
    /* read the stored photo back: its real size and type must be what the browser said */
    const slash = record.photo.path.lastIndexOf("/");
    const folder = record.photo.path.slice(0, slash);
    const fileName = record.photo.path.slice(slash + 1);
    const { data: listed, error: listError } = await getServiceRoleSupabase().storage.from("project-files").list(folder, { search: fileName, limit: 5 });
    if (listError) console.error("PRODUCTION PHOTO VERIFY ERROR:", listError.message);
    const stored = listed?.find((item) => item.name === fileName);
    const meta = stored?.metadata as { size?: number; mimetype?: string } | null | undefined;
    const mismatch = storedProofError(meta ?? (stored ? {} : null), { type: record.photo.type, size: record.photo.size });
    if (mismatch) {
      await removeStored(record.photo.path);
      back(path, { error: "prod_invalid", why: mismatch });
    }
  }

  const { error } = await supabase.from("production_updates").insert({
    project_id: project.id,
    step: record.step,
    note: record.note,
    photo_path: record.photo?.path ?? null,
    photo_name: record.photo?.name ?? null,
    photo_type: record.photo?.type ?? null,
    photo_size: record.photo?.size ?? null,
  });
  if (error) {
    console.error("FACTORY PRODUCTION UPDATE ERROR:", error.code, error.message);
    await removeStored(record.photo?.path);
    back(path, { error: "prod_invalid", why: productionDatabaseMessage(error) });
  }

  /* Tell the customer a step is done (never blocks or undoes the update). */
  await notifyProductionUpdate({ projectId: project.id, step: record.step, note: record.note, hasPhoto: Boolean(record.photo) });

  back(path, { ok: "prod_sent" });
}
