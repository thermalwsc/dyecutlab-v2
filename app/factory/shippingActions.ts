"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "../../lib/auth/guard";
import { notifyShipped } from "../../lib/progressAlerts";
import { createRateLimiter } from "../../lib/rateLimit";
import { parseShipment, shippingDatabaseMessage, shippingOpen } from "../../lib/shipping";
import { getServerSupabase } from "../../lib/supabase/server";

/* =========================================================
   The factory's shipping details: server action
============================================================
   Recording how an order was sent (carrier, tracking number, optional link and note):
     1. requireRole(["factory"]): the session decides who is asking
     2. the project is found through the factory's OWN client (assigned to this factory)
     3. the order must already be marked as shipped (which the website allows only after the customer's
        final 50% is paid), and what was typed is checked again here (lib/shipping.ts)
     4. the record is saved with the factory's own session. The database checks the stage again and fills in
        the factory, the poster and the time, so none of those can be forged, and a record can never be
        edited or deleted afterwards. Nothing here uses the service role. */

const NUMBER_RE = /^[A-Za-z0-9-]{3,32}$/;
const isWriteLimited = createRateLimiter({ windowMs: 60_000, maxRequests: 20 });

function back(path: string, params: Record<string, string>): never {
  revalidatePath("/factory", "layout");
  revalidatePath("/admin", "layout");
  revalidatePath("/account");
  redirect(`${path}?${new URLSearchParams(params).toString()}`);
}

export async function recordShipment(formData: FormData) {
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

  const parsed = parseShipment((name) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : null;
  });
  if (!parsed.ok) back(path, { error: "ship_invalid", why: parsed.message });
  if (!shippingOpen(project.status)) back(path, { error: "ship_stage" });

  const { error } = await supabase.from("shipments").insert({
    project_id: project.id,
    carrier: parsed.value.carrier,
    carrier_name: parsed.value.carrier_name,
    tracking_number: parsed.value.tracking_number,
    tracking_url: parsed.value.tracking_url,
    note: parsed.value.note,
  });
  if (error) {
    console.error("FACTORY SHIPMENT ERROR:", error.code, error.message);
    back(path, { error: "ship_invalid", why: shippingDatabaseMessage(error) });
  }

  /* Tell the customer the order is on its way (never blocks or undoes the record). */
  await notifyShipped({
    projectId: project.id,
    carrier: parsed.value.carrier,
    carrierName: parsed.value.carrier_name,
    trackingNumber: parsed.value.tracking_number,
    trackingUrl: parsed.value.tracking_url,
    note: parsed.value.note,
  });

  back(path, { ok: "ship_saved" });
}
