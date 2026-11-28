import { NextRequest, NextResponse } from "next/server";
import { forbidden, getRouteSupabase, unauthorized } from "../../../../../lib/supabase/route";

/*
|--------------------------------------------------------------------------
| THE PRODUCTION UPDATES OF ONE PROJECT
|--------------------------------------------------------------------------
|
| GET /api/projects/DCL-00031/production   the milestones and quality-check photos, newest first,
|                                          with short-lived links to the photos
|
| Read with the caller's own session, so Row Level Security decides what they can see (the
| project's owner, the team). Read only: updates are posted by the factory on its own screen.
| A factory never reaches this route.
|
*/

const LINK_SECONDS = 15 * 60;

export async function GET(_request: NextRequest, context: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId } = await context.params;
    const { supabase, user, role } = await getRouteSupabase();
    if (!user) return unauthorized();
    if (role === "factory") return forbidden();

    const { data: project } = await supabase.from("projects").select("id, status").eq("project_number", projectId).maybeSingle();
    if (!project) return NextResponse.json({ error: `Project ${projectId} was not found.` }, { status: 404 });

    const { data, error } = await supabase
      .from("production_updates")
      .select("id, step, note, photo_path, photo_name, photo_type, created_at")
      .eq("project_id", project.id)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) console.error("PRODUCTION UPDATES LOAD ERROR:", error.code, error.message);

    const updates = await Promise.all(
      (data ?? []).map(async (row) => {
        let photoUrl: string | null = null;
        if (row.photo_path) {
          const { data: link } = await supabase.storage.from("project-files").createSignedUrl(row.photo_path, LINK_SECONDS);
          photoUrl = link?.signedUrl ?? null;
        }
        return {
          id: row.id as string,
          step: row.step as string,
          note: (row.note as string | null) ?? null,
          photoUrl,
          photoName: (row.photo_name as string | null) ?? null,
          createdAt: row.created_at as string,
        };
      })
    );

    return NextResponse.json({ success: true, updates });
  } catch (error) {
    console.error("PROJECT PRODUCTION ROUTE ERROR:", error);
    return NextResponse.json({ error: "Production updates could not be loaded." }, { status: 500 });
  }
}
