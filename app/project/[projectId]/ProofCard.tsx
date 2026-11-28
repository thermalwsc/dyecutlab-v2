"use client";

import { useEffect, useState } from "react";
import { latestProof, proofDecisionError, proofStatusLabel } from "../../../lib/proofs";

/* =========================================================
   The customer's proof card on their project page
============================================================
   Shows the proof the factory sent, and lets the owner approve it or ask for changes. Nothing is decided
   in the browser: this card only sends the answer, and the server and the database check who is asking and
   whether this is the proof that is waiting. Approving moves the project on to Production, so the page is
   reloaded afterwards to show the new stage. Hidden until a proof exists. */

type ProofView = {
  id: string;
  version: number;
  status: string;
  fileName: string;
  contentType: string;
  note: string | null;
  customerComment: string | null;
  createdAt: string;
  decidedAt: string | null;
  url: string | null;
};

type Loaded = { proofs: ProofView[]; canDecide: boolean };

function formatDate(value: string) {
  return new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export default function ProofCard({ projectId }: { projectId: string }) {
  const [data, setData] = useState<Loaded | null>(null);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [comment, setComment] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/projects/${encodeURIComponent(projectId)}/proofs`, { cache: "no-store" })
      .then((response) => (response.ok ? (response.json() as Promise<Loaded>) : null))
      .then((next) => {
        if (!cancelled && next) setData(next);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [projectId, done]);

  async function decide(decision: "approved" | "changes_requested", proofId: string) {
    if (busy) return;
    const problem = proofDecisionError(decision, comment);
    if (problem) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch(`/api/projects/${encodeURIComponent(projectId)}/proofs`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ proofId, decision, comment }),
      });
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(body?.error || "That could not be saved. Please try again.");
        setBusy(false);
        return;
      }
      if (decision === "approved") {
        /* the project moved to Production: reload so the whole page shows the new stage */
        window.location.reload();
        return;
      }
      setAsking(false);
      setComment("");
      setDone(`asked-${Date.now()}`);
      setBusy(false);
    } catch {
      setError("That could not be saved. Please try again.");
      setBusy(false);
    }
  }

  const proofs = data?.proofs ?? [];
  const current = latestProof(proofs);
  if (!current) return null;
  const earlier = proofs.filter((p) => p.id !== current.id);
  const waiting = current.status === "waiting";
  const isImage = current.contentType.startsWith("image/");

  return (
    <section className="mt-5 rounded-[20px] border-2 border-black bg-white p-5" aria-labelledby="proof-heading">
      <p id="proof-heading" className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-zinc-500">
        Proof
      </p>
      <p className="mt-2 text-[18px] font-black leading-tight tracking-[-0.02em]">
        Proof {current.version} · {proofStatusLabel(current.status)}
      </p>
      <p className="mt-1 text-[13px] text-zinc-600">
        Sent {formatDate(current.createdAt)}
        {current.decidedAt ? ` · answered ${formatDate(current.decidedAt)}` : ""}
      </p>

      {current.url && isImage && (
        <a href={current.url} target="_blank" rel="noopener noreferrer" className="mt-3 block overflow-hidden rounded-2xl border-2 border-black bg-zinc-50">
          {/* the link is a short-lived private link, so a plain img is used */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={current.url} alt={`Proof ${current.version}: ${current.fileName}`} className="mx-auto max-h-[480px] w-full object-contain" />
        </a>
      )}
      {current.url && !isImage && (
        <a
          href={current.url}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 inline-flex min-h-[48px] items-center rounded-full border-[3px] border-black bg-white px-5 text-[14px] font-extrabold transition hover:bg-black hover:text-white"
        >
          Open the proof (PDF)
        </a>
      )}
      {!current.url && <p className="mt-3 text-[13px] font-semibold text-red-700">The proof could not be opened. Refresh the page.</p>}

      {current.note && <p className="mt-3 rounded-xl bg-zinc-100 px-4 py-3 text-[14px] text-zinc-800">From the factory: {current.note}</p>}
      {current.customerComment && <p className="mt-3 rounded-xl bg-amber-50 px-4 py-3 text-[14px] font-semibold text-amber-900">Your comment: {current.customerComment}</p>}

      {done && !waiting && (
        <p role="status" className="mt-3 rounded-xl bg-zinc-100 px-4 py-3 text-[14px] font-semibold text-zinc-800">
          Thank you! We sent your changes to the factory. You will see the new proof here.
        </p>
      )}

      {waiting && data?.canDecide && (
        <div className="mt-4">
          {!asking ? (
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => decide("approved", current.id)}
                disabled={busy}
                className="min-h-[48px] rounded-full border-[3px] border-black bg-[var(--dcl-lime,#c2f23a)] px-6 text-[14px] font-extrabold transition active:scale-[0.98] disabled:opacity-60"
              >
                {busy ? "Saving…" : "Approve this proof"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAsking(true);
                  setError("");
                }}
                disabled={busy}
                className="min-h-[48px] rounded-full border-[3px] border-black bg-white px-6 text-[14px] font-extrabold transition hover:bg-black hover:text-white active:scale-[0.98] disabled:opacity-60"
              >
                Request changes
              </button>
            </div>
          ) : (
            <div className="grid gap-3">
              <label className="block text-[12px] font-bold uppercase tracking-[0.1em] text-zinc-600">
                What should change?
                <textarea
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  rows={3}
                  maxLength={1000}
                  placeholder="For example: make the logo bigger"
                  className="mt-1.5 w-full rounded-xl border-2 border-zinc-300 bg-white px-3 py-2.5 text-[15px] font-medium leading-relaxed text-zinc-900 outline-none transition focus:border-black"
                />
              </label>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => decide("changes_requested", current.id)}
                  disabled={busy}
                  className="min-h-[48px] rounded-full border-[3px] border-black bg-[var(--dcl-lime,#c2f23a)] px-6 text-[14px] font-extrabold transition active:scale-[0.98] disabled:opacity-60"
                >
                  {busy ? "Saving…" : "Send changes"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAsking(false);
                    setError("");
                  }}
                  disabled={busy}
                  className="min-h-[48px] rounded-full px-4 text-[14px] font-extrabold underline underline-offset-4"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
          <p className="mt-2 text-[12px] text-zinc-600">Approving this proof tells the factory to start production.</p>
          {error && (
            <p role="alert" className="mt-3 rounded-xl bg-red-50 px-4 py-3 text-[13px] font-semibold text-red-800">
              {error}
            </p>
          )}
        </div>
      )}

      {earlier.length > 0 && (
        <ul className="mt-4 divide-y divide-zinc-200 border-t border-zinc-200">
          {earlier.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5 text-[13px]">
              <span className="font-extrabold">Proof {p.version}</span>
              <span className="text-zinc-600">{proofStatusLabel(p.status)}</span>
              {p.customerComment && <span className="w-full text-zinc-700">Your comment: {p.customerComment}</span>}
              {p.url && (
                <a href={p.url} target="_blank" rel="noopener noreferrer" className="font-bold underline underline-offset-2">
                  Open
                </a>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
