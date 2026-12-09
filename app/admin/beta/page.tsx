import type { Metadata } from "next";
import { ROLE_LABELS } from "../../../lib/auth/roles";
import { requireRole } from "../../../lib/auth/guard";
import { getServerSupabase } from "../../../lib/supabase/server";
import { computeBetaStats, formatHours, type ActivityEvent } from "../../../lib/betaStats";
import { RoleShell } from "../../updates/RoleShell";
import { AdminTabs } from "../ui";

export const metadata: Metadata = {
  title: "Beta numbers — DYE CUT LAB",
  robots: { index: false },
};

/* The beta numbers for the team: how fast an order moves and how much the team has to touch it.
   Read through the signed-in team member's own client, so RLS decides what shows up. The sums are in
   lib/betaStats.ts. */

export default async function BetaPage() {
  const { profile, user, role } = await requireRole(["dcl_staff", "dcl_admin"], { next: "/admin/beta" });
  const supabase = await getServerSupabase();

  const { data, error } = await supabase
    .from("project_activity")
    .select("project_id, kind, to_status, actor_role, created_at")
    .order("created_at", { ascending: true })
    .limit(20000);
  if (error) console.error("ADMIN BETA READ:", error.message);

  const stats = computeBetaStats((data ?? []) as ActivityEvent[]);
  const name = profile?.full_name || user.email || "there";

  const cards: { label: string; value: string; note: string }[] = [
    {
      label: "Time to estimate",
      value: formatHours(stats.hoursToEstimate),
      note: `From a new project to its first estimate (${stats.samples.estimate} orders counted)`,
    },
    {
      label: "Quote turnaround",
      value: formatHours(stats.hoursQuoteTurnaround),
      note: `From factory review to the quote being approved (${stats.samples.quote} orders counted)`,
    },
    {
      label: "Quote to payment",
      value: formatHours(stats.hoursQuoteToPayment),
      note: `From the approved quote to the deposit paid (${stats.samples.payment} orders counted)`,
    },
    {
      label: "Team actions per order",
      value: stats.teamActionsPerOrder === null ? "Not enough data yet" : String(Math.round(stats.teamActionsPerOrder * 10) / 10),
      note: "Stage changes made by the team, a stand-in for human effort (the site does not record minutes)",
    },
  ];

  return (
    <RoleShell badge={ROLE_LABELS[role]} title={<>Beta numbers.</>} intro={`Signed in as ${name}. ${stats.orders} projects so far.`}>
      <AdminTabs active="/admin/beta" isAdmin={role === "dcl_admin"} />
      {error && (
        <p className="mt-6 rounded-xl bg-zinc-50 px-4 py-5 text-[14px] text-zinc-600">
          The history could not be read just now, so these numbers may be empty. Try again in a moment.
        </p>
      )}
      <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:gap-4">
        {cards.map((card) => (
          <li key={card.label} className="rounded-2xl border-2 border-zinc-200 bg-white px-5 py-4">
            <p className="text-[clamp(26px,6vw,36px)] font-black leading-none tracking-[-0.04em] tabular-nums">{card.value}</p>
            <p className="mt-2 text-[15px] font-bold text-zinc-800">{card.label}</p>
            <p className="mt-1 text-[13px] text-zinc-600">{card.note}</p>
          </li>
        ))}
      </ul>
      <p className="mt-6 text-[13px] text-zinc-500">Times are medians, so one stuck order does not skew them. Test projects count until they are deleted.</p>
    </RoleShell>
  );
}
