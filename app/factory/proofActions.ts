"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "../../lib/auth/guard";
import { notifyProofSent } from "../../lib/progressAlerts";
import { parseProofRecord, proofDatabaseMessage, proofsOpen, storedProofError } from "../../lib/proofs";
import { createRateLimiter } from "../../lib/rateLimit";
import { getServiceRoleSupabase, isServiceRoleConfigured } from "../../lib/supabase/admin";
import { getServerSupabase } from "../../lib/supabase/server";

/* =========================================================
   The factory's proofs: server action
============================================================
   The factory's browser uploads the proof file straight into the private bucket with its OWN session
   (so there is no server size limit, and the storage rules for assigned projects apply). This action then
   records it:
     1. requireRole(["factory"]): the session decides who is asking
     2. the project is found through the factory's own client (assigned to this factory)
     3. what the browser says it stored is checked again (lib/proofs.ts), and the stored file's real size
        and type are read back with the server key and must match
     4. the proof row is saved with the factory's own session. The database checks the project is at the
        Proof stage, the folder, the type and the size, and fills in the version, the factory and the
        sender. If it refuses, the uploaded file is removed again so nothing is left behind. */

const NUMBER_RE = /^[A-Za-z0-9-]{3,32}$/;
const isWriteLimited = createRateLimiter({ windowMs: 60_000, maxRequests: 10 });

function back(path: string, params: Record<string, string>): never {
  revalidatePath("/factory", "layout");
  revalidatePath("/admin", "layout");
  revalidatePath("/account");
  redirect(`${path}?${new URLSearchParams(params).toString()}`);
}

async function removeStored(path: string) {
  if (!isServiceRoleConfigured()) return;
  const { error } = await getServiceRoleSupabase().storage.from("project-files").remove([path]);
  if (error) console.error("PROOF CLEANUP ERROR:", error.message);
}

export async function recordFactoryProof(formData: FormData) {
  const number = String(formData.get("project_number") ?? "").trim();
  if (!NUMBER_RE.test(number)) back("/factory", { error: "invalid" });
  const path = `/factory/projects/${encodeURIComponent(number)}`;

  const { user, profile } = await requireRole(["factory"], { next: path });
  if (isWriteLimited(user.id)) back(path, { error: "rate_limited" });
  if (!profile?.factory_id) back("/factory", { error: "not_found" });

  const supabase = await getServerSupabase();
  const { data: project } = await supabase
    .from("projects")
    .select("id, project_number, status")
    .eq("project_number", number)
    .eq("factory_id", profile.factory_id)
    .maybeSingle();
  if (!project) back("/factory", { error: "not_found" });

  const parsed = parseProofRecord(project.project_number, (name) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : null;
  });
  if (!parsed.ok) back(path, { error: "proof_invalid", why: parsed.message });
  const record = parsed.value;

  if (!proofsOpen(project.status)) {
    await removeStored(record.file_path);
    back(path, { error: "proof_stage" });
  }
  if (!isServiceRoleConfigured()) back(path, { error: "no_service_key" });

  /* read the stored file back: its real size and type must be what the browser said */
  const slash = record.file_path.lastIndexOf("/");
  const folder = record.file_path.slice(0, slash);
  const fileName = record.file_path.slice(slash + 1);
  const { data: listed, error: listError } = await getServiceRoleSupabase().storage.from("project-files").list(folder, { search: fileName, limit: 5 });
  if (listError) console.error("PROOF VERIFY ERROR:", listError.message);
  const stored = listed?.find((item) => item.name === fileName);
  const meta = stored?.metadata as { size?: number; mimetype?: string } | null | undefined;
  const mismatch = storedProofError(meta ?? (stored ? {} : null), { type: record.content_type, size: record.size_bytes });
  if (mismatch) {
    await removeStored(record.file_path);
    back(path, { error: "proof_invalid", why: mismatch });
  }

  const { data: inserted, error } = await supabase
    .from("proofs")
    .insert({
      project_id: project.id,
      file_path: record.file_path,
      file_name: record.file_name,
      content_type: record.content_type,
      size_bytes: record.size_bytes,
      note: record.note,
    })
    .select("version")
    .single();
  if (error) {
    console.error("FACTORY PROOF ERROR:", error.code, error.message);
    await removeStored(record.file_path);
    back(path, { error: "proof_invalid", why: proofDatabaseMessage(error) });
  }

  /* Tell the customer a proof is waiting (never blocks or undoes the proof). */
  if (inserted?.version) await notifyProofSent({ projectId: project.id, version: inserted.version as number, note: record.note });

  back(path, { ok: "proof_sent" });
}
