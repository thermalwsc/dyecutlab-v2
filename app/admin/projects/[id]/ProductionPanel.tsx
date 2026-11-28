import type { SupabaseClient } from "@supabase/supabase-js";
import { productionStepLabel } from "../../../../lib/productionUpdates";
import { proofStatusLabel } from "../../../../lib/proofs";
import { carrierDisplay, trackingLinkToShow } from "../../../../lib/shipping";
import { Panel, Pill, formatDate } from "../../ui";

type Update = { id: string; step: string; note: string | null; photo_path: string | null; photo_name: string | null; created_at: string };
type Shipment = { id: string; carrier: string; carrier_name: string | null; tracking_number: string; tracking_url: string | null; note: string | null; created_at: string };
type Proof = { id: string; version: number; status: string; file_path: string; file_name: string; note: string | null; customer_comment: string | null; created_at: string };

const LINK_SECONDS = 15 * 60;

/* What the factory has sent while the order is made: the proofs and the customer's answers, then each
   production step with its photos. Read only; the team reads these with their own session. */
export default async function ProductionPanel({ projectId, supabase }: { projectId: string; supabase: SupabaseClient }) {
  const [updateResult, proofResult, shipResult] = await Promise.all([
    supabase
      .from("production_updates")
      .select("id, step, note, photo_path, photo_name, created_at")
      .eq("project_id", projectId)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase
      .from("proofs")
      .select("id, version, status, file_path, file_name, note, customer_comment, created_at")
      .eq("project_id", projectId)
      .order("version", { ascending: false })
      .limit(20),
    supabase
      .from("shipments")
      .select("id, carrier, carrier_name, tracking_number, tracking_url, note, created_at")
      .eq("project_id", projectId)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);
  if (shipResult.error) console.error("SHIPMENTS PANEL LOAD ERROR:", shipResult.error.code, shipResult.error.message);
  const shipments = (shipResult.data ?? []) as Shipment[];
  if (updateResult.error) console.error("PRODUCTION PANEL LOAD ERROR:", updateResult.error.code, updateResult.error.message);
  if (proofResult.error) console.error("PROOFS PANEL LOAD ERROR:", proofResult.error.code, proofResult.error.message);
  const updates = (updateResult.data ?? []) as Update[];
  const proofs = (proofResult.data ?? []) as Proof[];

  const link = async (path: string | null, name: string | null) => {
    if (!path) return null;
    const { data } = await supabase.storage.from("project-files").createSignedUrl(path, LINK_SECONDS, { download: name ?? undefined });
    return data?.signedUrl ?? null;
  };
  const updateLinks = await Promise.all(updates.map((u) => link(u.photo_path, u.photo_name)));
  const proofLinks = await Promise.all(proofs.map((p) => link(p.file_path, p.file_name)));

  return (
    <Panel title="Proofs, production and shipping" intro="What the factory sent and the customer's answers. Read-only.">
      {proofs.length === 0 && updates.length === 0 && shipments.length === 0 ? (
        <p className="rounded-xl bg-zinc-50 px-4 py-5 text-[14px] text-zinc-600">No proofs, production updates or shipping details yet.</p>
      ) : (
        <div className="grid gap-5">
          {proofs.length > 0 && (
            <div>
              <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-zinc-500">Proofs</p>
              <ul className="mt-2 divide-y divide-zinc-200">
                {proofs.map((p, index) => (
                  <li key={p.id} className="py-2.5 text-[14px]">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-extrabold">Proof {p.version}</span>
                      <Pill>{proofStatusLabel(p.status, true)}</Pill>
                      <span className="text-[13px] text-zinc-600">{formatDate(p.created_at)}</span>
                      {proofLinks[index] && (
                        <a href={proofLinks[index] ?? undefined} className="font-bold underline underline-offset-2">
                          Open
                        </a>
                      )}
                    </div>
                    {p.note && <p className="mt-1 text-[13px] text-zinc-700">Factory: {p.note}</p>}
                    {p.customer_comment && <p className="mt-1 text-[13px] font-semibold text-amber-900">Customer: {p.customer_comment}</p>}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {shipments.length > 0 && (
            <div>
              <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-zinc-500">Shipping</p>
              <ul className="mt-2 divide-y divide-zinc-200">
                {shipments.map((sh, index) => {
                  const link = trackingLinkToShow(sh);
                  return (
                    <li key={sh.id} className="py-2.5 text-[14px]">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="font-extrabold">{carrierDisplay(sh.carrier, sh.carrier_name)}</span>
                        <span className="font-bold">{sh.tracking_number}</span>
                        {index === 0 && <Pill>Current</Pill>}
                        <span className="text-[13px] text-zinc-600">{formatDate(sh.created_at)}</span>
                        {link && (
                          <a href={link} target="_blank" rel="noopener noreferrer" className="font-bold underline underline-offset-2">
                            Track
                          </a>
                        )}
                      </div>
                      {sh.note && <p className="mt-1 text-[13px] text-zinc-700">{sh.note}</p>}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {updates.length > 0 && (
            <div>
              <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-zinc-500">Production updates</p>
              <ul className="mt-2 divide-y divide-zinc-200">
                {updates.map((u, index) => (
                  <li key={u.id} className="py-2.5 text-[14px]">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="font-extrabold">{productionStepLabel(u.step)}</span>
                      <span className="text-[13px] text-zinc-600">{formatDate(u.created_at)}</span>
                      {updateLinks[index] && (
                        <a href={updateLinks[index] ?? undefined} className="font-bold underline underline-offset-2">
                          Photo
                        </a>
                      )}
                    </div>
                    {u.note && <p className="mt-1 text-[13px] text-zinc-700">{u.note}</p>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}
