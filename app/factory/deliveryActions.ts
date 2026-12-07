"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "../../lib/auth/guard";
import { deliveryDateOpen, parseDeliveryDate } from "../../lib/deliveryDate";
import { createRateLimiter } from "../../lib/rateLimit";
import { getServiceRoleSupabase, isServiceRoleConfigured } from "../../lib/supabase/admin";
import { getServerSupabase } from "../../lib/supabase/server";

/* =========================================================
   The factory's estimated delivery date: server action
============================================================
   Gilbert, Dec 4, 2026: the factory gives an estimated delivery date. A factory account cannot update projects,
   so the write is done here with the service role, and only after:
     1. requireRole(["factory"]): the session decides who is asking
     2. the project is found through the factory's OWN client (assigned to this factory)
     3. the order is being made, checked or shipped, and the date is a real day within the next year
     4. the update repeats the factory in its WHERE clause, and changes only estimated_delivery. */

const NUMBER_RE = /^[A-Za-z0-9-]{3,32}$/;
const isWriteLimited = createRateLimiter({ windowMs: 60_000, maxRequests: 20 });

function back(path: string, params: Record<string, string>): never {
  revalidatePath("/factory", "layout");
  revalidatePath("/admin", "layout");
  revalidatePath("/account");
  redirect(`${path}?${new URLSearchParams(params).toString()}`);
}

export async function setEstimatedDelivery(formData: FormData) {
  const number = String(formData.get("project_number") ?? "").trim();
  if (!NUMBER_RE.test(number)) back("/factory", { error: "invalid" });
  const path = `/factory/projects/${encodeURIComponent(number)}`;

  const { user, profile } = await requireRole(["factory"], { next: path });
  if (isWriteLimited(user.id)) back(path, { error: "rate_limited" });
  if (!profile?.factory_id) back("/factory", { error: "not_found" });

  const supabase = await getServerSupabase();
  const { data: project } = await supabase
    .from("projects")
    .select("id, status")
    .eq("project_number", number)
    .eq("factory_id", profile.factory_id)
    .maybeSingle();
  if (!project) back("/factory", { error: "not_found" });

  if (!deliveryDateOpen(project.status)) back(path, { error: "delivery_stage" });

  const parsed = parseDeliveryDate(String(formData.get("estimated_delivery") ?? ""), new Date());
  if (!parsed.ok) back(path, { error: "delivery_invalid", why: parsed.message });

  if (!isServiceRoleConfigured()) back(path, { error: "no_service_key" });
  const { data: updated, error } = await getServiceRoleSupabase()
    .from("projects")
    .update({ estimated_delivery: parsed.value })
    .eq("id", project.id)
    .eq("factory_id", profile.factory_id)
    .select("id");
  if (error || !updated?.length) {
    if (error) console.error("FACTORY DELIVERY DATE ERROR:", error.code, error.message);
    back(path, { error: "save_failed" });
  }

  back(path, { ok: "delivery_saved" });
}
