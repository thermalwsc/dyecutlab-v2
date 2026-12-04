"use client";

import { useEffect, useState } from "react";
import { formatDeliveryDate } from "../../../lib/deliveryDate";

/* =========================================================
   The customer's shipping card on their project page
============================================================
   The carrier and the tracking number the factory saved once the order was shipped, with a link to follow it.
   Read only. Hidden until the factory has saved something. The newest record is the current one; older ones
   are kept below it in case a number was corrected. */

type ShipmentView = {
  id: string;
  carrier: string;
  trackingNumber: string;
  trackingLink: string | null;
  note: string | null;
  createdAt: string;
};

function formatDate(value: string) {
  return new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export default function ShippingCard({ projectId }: { projectId: string }) {
  const [shipments, setShipments] = useState<ShipmentView[] | null>(null);
  const [estimated, setEstimated] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/projects/${encodeURIComponent(projectId)}/shipping`, { cache: "no-store" })
      .then((response) => (response.ok ? (response.json() as Promise<{ shipments: ShipmentView[]; estimatedDelivery?: string | null }>) : null))
      .then((next) => {
        if (!cancelled && next) {
          setShipments(next.shipments);
          setEstimated(formatDeliveryDate(next.estimatedDelivery));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  if (!shipments) return null;
  /* before anything has shipped, the card still tells the customer when the factory expects to deliver */
  if (shipments.length === 0) {
    if (!estimated) return null;
    return (
      <section className="mt-5 rounded-[20px] border-2 border-black bg-white p-5" aria-labelledby="shipping-heading">
        <p id="shipping-heading" className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-zinc-500">
          Delivery
        </p>
        <p className="mt-2 text-[18px] font-black leading-tight tracking-[-0.02em]">Estimated delivery: {estimated}</p>
        <p className="mt-1 text-[13px] text-zinc-600">This is the factory&apos;s estimate. We will update it if it changes.</p>
      </section>
    );
  }
  const [current, ...earlier] = shipments;

  return (
    <section className="mt-5 rounded-[20px] border-2 border-black bg-white p-5" aria-labelledby="shipping-heading">
      <p id="shipping-heading" className="text-[11px] font-extrabold uppercase tracking-[0.14em] text-zinc-500">
        Shipping
      </p>
      <p className="mt-2 text-[18px] font-black leading-tight tracking-[-0.02em]">On its way with {current.carrier}</p>
      <p className="mt-1 text-[13px] text-zinc-600">Sent {formatDate(current.createdAt)}</p>
      {estimated && <p className="mt-1 text-[14px] font-bold text-zinc-800">Estimated delivery: {estimated}</p>}

      <div className="mt-3 rounded-2xl bg-zinc-50 p-4">
        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-zinc-500">Tracking number</p>
        <p className="mt-1 break-all text-[17px] font-extrabold">{current.trackingNumber}</p>
        {current.note && <p className="mt-2 text-[14px] text-zinc-800">{current.note}</p>}
        {current.trackingLink && (
          <a
            href={current.trackingLink}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 inline-flex min-h-[48px] items-center rounded-full border-[3px] border-black bg-[var(--dcl-lime,#c2f23a)] px-6 text-[14px] font-extrabold transition active:scale-[0.98]"
          >
            Track your order
          </a>
        )}
      </div>

      {earlier.length > 0 && (
        <ul className="mt-4 divide-y divide-zinc-200 border-t border-zinc-200">
          {earlier.map((s) => (
            <li key={s.id} className="py-2.5 text-[13px]">
              <span className="font-extrabold">{s.carrier}</span> · {s.trackingNumber} <span className="text-zinc-600">(replaced, {formatDate(s.createdAt)})</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
