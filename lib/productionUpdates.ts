import { proofPathBelongsTo, safeProofName } from "./proofs.ts";

/* =========================================================
   DYE CUT LAB — production milestones and quality-check photos
============================================================
   The table and its rules are supabase/migrations/20261125000000_production_updates.sql, and the
   database re-checks everything below (the step, the photo's type, size and folder, and that a quality
   check has a photo). These functions only decide what to ASK for and what to SHOW, so a person gets a
   plain message before the database has to refuse. Pure functions, covered by tests/productionUpdates.test.ts. */

export const PRODUCTION_STEPS = ["materials", "printing", "finishing", "assembly", "packing", "qc"] as const;
export type ProductionStep = (typeof PRODUCTION_STEPS)[number];

export const PRODUCTION_PHOTO_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;
export const PRODUCTION_PHOTO_MAX_BYTES = 26_214_400; // 25 MB, the same limit as the database
export const PRODUCTION_NOTE_MAX = 1000;

/* What the customer and the team read. */
export const PRODUCTION_STEP_LABELS: Record<ProductionStep, string> = {
  materials: "Materials ready",
  printing: "Printing",
  finishing: "Finishing",
  assembly: "Cutting, folding and assembly",
  packing: "Packed",
  qc: "Quality check",
};

export function isProductionStep(value: unknown): value is ProductionStep {
  return typeof value === "string" && (PRODUCTION_STEPS as readonly string[]).includes(value);
}

export function productionStepLabel(step: string | null | undefined): string {
  return isProductionStep(step) ? PRODUCTION_STEP_LABELS[step] : String(step ?? "");
}

/* Updates may be posted only while the order is being made or checked. */
export const PRODUCTION_OPEN_STATUSES = ["production", "qc"] as const;
export function productionOpen(status: string | null | undefined): boolean {
  return (PRODUCTION_OPEN_STATUSES as readonly string[]).includes((status || "").toLowerCase());
}

/* Gilbert, Dec 4: the factory must upload a quality-check photo before it can mark an order as shipped.
   True when "Mark as shipped" must be refused because no quality-check update with a photo exists yet.
   The database already makes every quality-check update carry a photo, so one such row is enough. */
export function qcPhotoMissing(moveTo: string, updates: { step: string; photo_path?: string | null }[]): boolean {
  if (moveTo !== "shipping") return false;
  return !updates.some((u) => u.step === "qc" && !!(u.photo_path || "").trim());
}

/* A plain sentence when the chosen photo cannot be used, or null when it can. */
export function productionPhotoError(file: { name?: string | null; type?: string | null; size?: number | null }): string | null {
  const name = (file.name ?? "").trim();
  if (name.length > 200) return "That file name is too long. Rename it and try again.";
  if (!(PRODUCTION_PHOTO_TYPES as readonly string[]).includes((file.type ?? "").toLowerCase())) {
    return "That photo must be a PNG, JPG or WebP picture.";
  }
  const size = file.size ?? 0;
  if (!Number.isFinite(size) || size <= 0) return "That photo looks empty.";
  if (size > PRODUCTION_PHOTO_MAX_BYTES) return "That photo is over 25 MB. Make it smaller and try again.";
  return null;
}

/* Where a photo is stored: inside the project's own folder of the private bucket. */
export function productionPhotoPath(projectNumber: string, fileName: string, stamp: number): string {
  return `${projectNumber}/production/${stamp}-${safeProofName(fileName)}`;
}

export type ProductionUpdateRecord = {
  step: ProductionStep;
  note: string | null;
  photo: { path: string; name: string; type: string; size: number } | null;
};

/* What the factory's browser says it posted, checked again on the server. `read` gives the text of a form
   field, or null. A photo is all or nothing, and a quality check always has one. */
export function parseProductionUpdate(
  projectNumber: string,
  read: (name: string) => string | null
): { ok: true; value: ProductionUpdateRecord } | { ok: false; message: string } {
  const step = (read("step") ?? "").trim();
  if (!isProductionStep(step)) return { ok: false, message: "Choose which step this is." };

  const note = (read("note") ?? "").trim();
  if (note.length > PRODUCTION_NOTE_MAX) return { ok: false, message: "That note is too long. Please shorten it." };

  const path = (read("photo_path") ?? "").trim();
  const name = (read("photo_name") ?? "").trim();
  const type = (read("photo_type") ?? "").trim().toLowerCase();
  const sizeText = (read("photo_size") ?? "").trim();
  const anyPhoto = Boolean(path || name || type || sizeText);

  if (!anyPhoto) {
    if (step === "qc") return { ok: false, message: "A quality check needs a photo." };
    return { ok: true, value: { step, note: note || null, photo: null } };
  }

  if (!path || !name || !type || !sizeText) return { ok: false, message: "That photo could not be read. Please try again." };
  if (!proofPathBelongsTo(projectNumber, path) || path.includes("..") || path.length > 300) {
    return { ok: false, message: "That file was not stored in this project's folder." };
  }
  const size = Number(sizeText);
  const problem = productionPhotoError({ name, type, size });
  if (problem) return { ok: false, message: problem };

  return { ok: true, value: { step, note: note || null, photo: { path, name, type, size: Math.round(size) } } };
}

/* A database refusal turned into one plain sentence, never the database's own words. */
export function productionDatabaseMessage(error: { code?: string } | null | undefined): string {
  switch (error?.code) {
    case "23514":
      return "That could not be saved. The order may no longer be in production.";
    case "42501":
      return "You can't do that on this project.";
    default:
      return "That could not be saved. Please try again.";
  }
}

export type ProductionUpdateRow = { id: string; step: string; created_at: string };

/* Newest first, whatever order they came in. */
export function sortUpdatesNewestFirst<T extends ProductionUpdateRow>(rows: T[]): T[] {
  return [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at));
}
