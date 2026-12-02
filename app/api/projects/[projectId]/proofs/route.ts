import { NextRequest, NextResponse } from "next/server";
import { reportCaught } from "../../../../../lib/errorReport";
import { notifyProofAnswered } from "../../../../../lib/progressAlerts";
import { proofDatabaseMessage, proofDecisionError, proofsOpen, waitingProof } from "../../../../../lib/proofs";
import { createRateLimiter } from "../../../../../lib/rateLimit";
import { forbidden, getRouteSupabase, unauthorized } from "../../../../../lib/supabase/route";
import { getServiceRoleSupabase, isServiceRoleConfigured } from "../../../../../lib/supabase/admin";

/*
|--------------------------------------------------------------------------
| THE PROOFS OF ONE PROJECT
|--------------------------------------------------------------------------
|
| GET  /api/projects/DCL-00031/proofs   the proofs, with short-lived links to see them
| POST /api/projects/DCL-00031/proofs   the customer's answer: approve, or ask for changes
|
| Read with the caller's own session, so Row Level Security decides what they can see (the
| owner, the team). The answer is applied by the database function decide_proof(), which
| checks again that the caller owns the project and that this is the proof waiting, and, on
| approval, moves the project from Proof to Production in one step. A factory never reaches
| this route: it has its own screen.
|
*/

const LINK_SECONDS = 15 * 60;
const isDecideLimited = createRateLimiter({ windowMs: 60_000, maxRequests: 10 });

async function loadProject(supabase: Awaited<ReturnType<typeof getRouteSupabase>>["supabase"], projectNumber: string) {
  const { data } = await supabase.from("projects").select("id, project_number, status, owner_id").eq("project_number", projectNumber).maybeSingle();
  return data;
}

export async function GET(_request: NextRequest, context: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId } = await context.params;
    const { supabase, user, role } = await getRouteSupabase();
    if (!user) return unauthorized();
    if (role === "factory") return forbidden();

    const project = await loadProject(supabase, projectId);
    if (!project) return NextResponse.json({ error: `Project ${projectId} was not found.` }, { status: 404 });

    const { data, error } = await supabase
      .from("proofs")
      .select("id, version, file_path, file_name, content_type, note, status, customer_comment, created_at, decided_at")
      .eq("project_id", project.id)
      .order("version", { ascending: false })
      .limit(20);
    if (error) console.error("PROOFS LOAD ERROR:", error.code, error.message);
    const rows = data ?? [];

    const proofs = await Promise.all(
      rows.map(async (row) => {
        const { data: link } = await supabase.storage.from("project-files").createSignedUrl(row.file_path, LINK_SECONDS);
        return {
          id: row.id as string,
          version: row.version as number,
          status: row.status as string,
          fileName: row.file_name as string,
          contentType: row.content_type as string,
          note: (row.note as string | null) ?? null,
          customerComment: (row.customer_comment as string | null) ?? null,
          createdAt: row.created_at as string,
          decidedAt: (row.decided_at as string | null) ?? null,
          url: link?.signedUrl ?? null,
        };
      })
    );

    const waiting = waitingProof(proofs);
    return NextResponse.json({
      success: true,
      proofs,
      /* only the project's owner answers, and only while the project is still at the Proof stage */
      canDecide: Boolean(waiting) && project.owner_id === user.id && proofsOpen(project.status),
    });
  } catch (error) {
    console.error("PROJECT PROOFS ROUTE ERROR:", error);
    return NextResponse.json({ error: "Proofs could not be loaded." }, { status: 500 });
  }
}

export async function POST(request: NextRequest, context: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId } = await context.params;
    const { supabase, user, role } = await getRouteSupabase();
    if (!user) return unauthorized();
    if (role === "factory") return forbidden();
    if (isDecideLimited(user.id)) return NextResponse.json({ error: "Too many tries. Wait a moment and try again." }, { status: 429 });

    const body = (await request.json().catch(() => null)) as { proofId?: unknown; decision?: unknown; comment?: unknown } | null;
    const problem = proofDecisionError(body?.decision, body?.comment);
    if (problem) return NextResponse.json({ error: problem }, { status: 400 });
    const proofId = typeof body?.proofId === "string" ? body.proofId : "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(proofId)) {
      return NextResponse.json({ error: "We could not find that proof." }, { status: 400 });
    }
    if (!isServiceRoleConfigured()) return NextResponse.json({ error: "Proofs are not set up yet. Please tell DYE CUT LAB." }, { status: 503 });

    const project = await loadProject(supabase, projectId);
    if (!project) return NextResponse.json({ error: `Project ${projectId} was not found.` }, { status: 404 });
    if (project.owner_id !== user.id) return NextResponse.json({ error: "Only the owner of the project can answer a proof." }, { status: 403 });

    const { data, error } = await getServiceRoleSupabase().rpc("decide_proof", {
      p_proof_id: proofId,
      p_user_id: user.id,
      p_decision: body?.decision,
      p_comment: typeof body?.comment === "string" ? body.comment : null,
    });
    if (error) {
      console.error("DECIDE PROOF ERROR:", error.code, error.message);
      return NextResponse.json({ error: proofDatabaseMessage(error) }, { status: error.code === "42501" ? 403 : 409 });
    }

    const result = (data as { result?: string } | null)?.result ?? null;

    /* Tell the team the customer answered (never blocks or undoes the answer). Only for a new answer, not a repeat. */
    if (result === "approved" || result === "changes_requested") {
      const { data: proof } = await getServiceRoleSupabase().from("proofs").select("version").eq("id", proofId).maybeSingle();
      await notifyProofAnswered({
        projectId: project.id,
        version: (proof?.version as number | undefined) ?? 0,
        decision: result,
        comment: typeof body?.comment === "string" ? body.comment : null,
      });
    }

    return NextResponse.json({ success: true, result });
  } catch (error) {
    console.error("DECIDE PROOF ROUTE ERROR:", error);
    await reportCaught("Answering a proof", error, "/api/projects/:project/proofs", "POST");
    return NextResponse.json({ error: "That could not be saved. Please try again." }, { status: 500 });
  }
}
