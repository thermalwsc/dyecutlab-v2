import { NextRequest, NextResponse } from "next/server";
import { carrierDisplay, trackingLinkToShow } from "../../../../../lib/shipping";
import { forbidden, getRouteSupabase, unauthorized } from "../../../../../lib/supabase/route";

/*
|--------------------------------------------------------------------------
| THE SHIPPING DETAILS OF ONE PROJECT
|--------------------------------------------------------------------------
|
| GET /api/projects/DCL-00031/shipping   the carrier and tracking number the factory saved, newest first
|
| Read with the caller's own session, so Row Level Security decides what they can see (the
| project's owner, the team). Read only: the factory saves these on its own screen. The tracking
| link is the factory's own address only if it is a plain https address, else the carrier's
| own tracking page. A factory never reaches this route.
|
*/

export async function GET(_request: NextRequest, context: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId } = await context.params;
    const { supabase, user, role } = await getRouteSupabase();
    if (!user) return unauthorized();
    if (role === "factory") return forbidden();

    const { data: project } = await supabase.from("projects").select("id").eq("project_number", projectId).maybeSingle();
    if (!project) return NextResponse.json({ error: `Project ${projectId} was not found.` }, { status: 404 });

    const { data, error } = await supabase
      .from("shipments")
      .select("id, carrier, carrier_name, tracking_number, tracking_url, note, created_at")
      .eq("project_id", project.id)
      .order("created_at", { ascending: false })
      .limit(20);
    if (error) console.error("SHIPMENTS LOAD ERROR:", error.code, error.message);

    const shipments = (data ?? []).map((row) => ({
      id: row.id as string,
      carrier: carrierDisplay(row.carrier as string, row.carrier_name as string | null),
      trackingNumber: row.tracking_number as string,
      trackingLink: trackingLinkToShow({
        carrier: row.carrier as string,
        tracking_number: row.tracking_number as string,
        tracking_url: row.tracking_url as string | null,
      }),
      note: (row.note as string | null) ?? null,
      createdAt: row.created_at as string,
    }));

    /* Gilbert, Dec 4: the factory's estimated delivery day. Read on its own so this route still works
       before the migration that adds the column is applied. */
    const { data: dateRow, error: dateError } = await supabase.from("projects").select("estimated_delivery").eq("id", project.id).maybeSingle();
    if (dateError && dateError.code !== "42703") console.error("SHIPPING DELIVERY DATE ERROR:", dateError.code, dateError.message);
    const estimatedDelivery = (dateRow as { estimated_delivery?: string | null } | null)?.estimated_delivery ?? null;

    return NextResponse.json({ success: true, shipments, estimatedDelivery });
  } catch (error) {
    console.error("PROJECT SHIPPING ROUTE ERROR:", error);
    return NextResponse.json({ error: "Shipping details could not be loaded." }, { status: 500 });
  }
}
