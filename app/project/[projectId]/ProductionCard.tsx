"use client";

import { useEffect, useState } from "react";
import { productionStepLabel } from "../../../lib/productionUpdates";

/* =========================================================
   The customer's production timeline on their project page
============================================================
   What the factory has posted while the order is being made: each step as it is done, and the photo of
   the quality check before it ships. Read only. Hidden until the factory has posted something. */

type UpdateView = {
  id: string;
  step: string;
  note: string | null;
  photoUrl: string | null;
  photoName: string | null;
  createdAt: string;
};

function formatDate(value: string) {
  return new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export default function ProductionCard({ projectId }: { projectId: string }) {
  const [updates, setUpdates] = useState<UpdateView[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/projects/${encodeURIComponent(projectId)}/production`, { cache: "no-store" })
      .then((response) => (response.ok ? (response.json() as Promise<{ updates: UpdateView[] }>) : null))
      .then((next) => {
        if (!cancelled && next) setUpdates(next.updates);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  if (!updates || updates.length === 0) return null;

  return (
    <section className="mt-5 rounded-[20px] border-2 border-black bg-white p-5" aria-labelledby="production-heading">
      <p id="production-heading" className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-zinc-500">
        Production updates
      </p>
      <p className="mt-2 text-[18px] font-black leading-tight tracking-[-0.02em]">Latest: {productionStepLabel(updates[0].step)}</p>

      <ol className="mt-4 grid gap-3">
        {updates.map((update) => (
          <li key={update.id} className="rounded-2xl bg-zinc-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
              <p className="text-[15px] font-extrabold">{productionStepLabel(update.step)}</p>
              <p className="text-[13px] text-zinc-600">{formatDate(update.createdAt)}</p>
            </div>
            {update.note && <p className="mt-1 text-[14px] text-zinc-800">{update.note}</p>}
            {update.photoUrl && (
              <a href={update.photoUrl} target="_blank" rel="noopener noreferrer" className="mt-3 block overflow-hidden rounded-xl border-2 border-black bg-white">
                {/* the link is a short-lived private link, so a plain img is used */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={update.photoUrl} alt={`${productionStepLabel(update.step)}${update.photoName ? `: ${update.photoName}` : ""}`} className="mx-auto max-h-[360px] w-full object-contain" />
              </a>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
