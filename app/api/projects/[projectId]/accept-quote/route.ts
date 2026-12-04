import { NextRequest, NextResponse } from "next/server";
import { reportCaught } from "../../../../../lib/errorReport";
import { acceptDatabaseMessage } from "../../../../../lib/quoteAcceptance";
import { createRateLimiter } from "../../../../../lib/rateLimit";
import { forbidden, getRouteSupabase, unauthorized } from "../../../../../lib/supabase/route";

/*
|--------------------------------------------------------------------------
| ACCEPT THE QUOTE
|--------------------------------------------------------------------------
|
| POST /api/projects/[projectId]/accept-quote
|
| Gilbert, Dec 4, 2026: the customer presses "Accept quote" first, then pays the 50% deposit.
|
| The browser sends nothing but the click. The database function accept_quote() (migration
| 20261204000000) does the work with the CALLER'S OWN session: only the project's owner, only while
| the quote is approved, and pressing it twice is harmless. The deposit is not offered until it is
| done (lib/payments.ts, nextPayment). A factory never reaches this route.
|
*/

const isLimited = createRateLimiter({ windowMs: 60_000, maxRequests: 10 });

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ projectId: string }> }
) {
  try {
    const { projectId } = await context.params;
    const { supabase, user, role } = await getRouteSupabase();
    if (!user) return unauthorized();
    if (role === "factory") return forbidden();
    if (isLimited(user.id)) return NextResponse.json({ error: "Too many tries. Wait a moment and try again." }, { status: 429 });

    const { data, error } = await supabase.rpc("accept_quote", { p_project_number: projectId });
    if (error) {
      const status = error.code === "42501" ? 403 : error.code === "55000" ? 409 : 500;
      if (status === 500) console.error("ACCEPT QUOTE ERROR:", error.code, error.message);
      return NextResponse.json({ error: acceptDatabaseMessage(error) }, { status });
    }

    return NextResponse.json({ success: true, acceptedAt: data ?? null });
  } catch (error) {
    console.error("ACCEPT QUOTE ROUTE ERROR:", error);
    await reportCaught("Accepting a quote", error, "/api/projects/:project/accept-quote", "POST");
    return NextResponse.json({ error: "The quote could not be accepted. Please try again." }, { status: 500 });
  }
}
