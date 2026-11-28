import type { SupabaseClient } from "@supabase/supabase-js";
import { balancePaid, depositPaid, formatCents, kindLabel, paymentStatusLabel, type PaymentRow } from "../../../../lib/payments";
import { Panel, Pill, formatDate } from "../../ui";

type Row = PaymentRow & {
  id: string;
  receipt_url: string | null;
  paid_at: string | null;
  created_at: string;
};

/* What the customer has paid on this project. Read-only: money only moves on Square's own page and
   Square's notification updates these rows, so there is nothing for the team to edit here. The rows
   are read with the team member's own session (Row Level Security: team only). */
export default async function PaymentsPanel({ projectId, supabase }: { projectId: string; supabase: SupabaseClient }) {
  const { data, error } = await supabase
    .from("payments")
    .select("id, kind, status, amount_cents, receipt_url, paid_at, created_at")
    .eq("project_id", projectId)
    .order("created_at", { ascending: true })
    .limit(50);
  if (error) console.error("PAYMENTS PANEL LOAD ERROR:", error.code, error.message);
  const rows = (data ?? []) as Row[];

  const paidCents = rows.filter((r) => r.status === "paid").reduce((sum, r) => sum + r.amount_cents, 0);
  const summary = balancePaid(rows) ? "Fully paid. The factory may ship." : depositPaid(rows) ? "Deposit paid. Balance still due before shipping." : "Nothing paid yet.";

  return (
    <Panel title="Payments" intro="Paid by the customer on Square. Read-only: these update when Square confirms a payment.">
      {rows.length === 0 ? (
        <p className="rounded-xl bg-zinc-50 px-4 py-5 text-[14px] text-zinc-600">No payments started yet.</p>
      ) : (
        <>
          <p className="text-[14px] font-bold">
            {formatCents(paidCents)} received · <span className="font-semibold text-zinc-700">{summary}</span>
          </p>
          <ul className="mt-2 divide-y divide-zinc-200">
            {rows.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 text-[14px]">
                <span className="font-extrabold">{kindLabel(p.kind)}</span>
                <span className="font-bold">{formatCents(p.amount_cents)}</span>
                <Pill>{paymentStatusLabel(p.status)}</Pill>
                <span className="text-[13px] text-zinc-600">{formatDate(p.paid_at ?? p.created_at)}</span>
                {p.receipt_url && (
                  <a href={p.receipt_url} target="_blank" rel="noopener noreferrer" className="font-bold underline underline-offset-2">
                    Receipt
                  </a>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
}
