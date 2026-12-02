/* =========================================================
   DYE CUT LAB — proofs: what the factory sends and how the customer answers
============================================================
   The table and its rules are supabase/migrations/20261123000000_proofs.sql, and the database re-checks
   everything below (file type, size, folder, who may decide). These functions only decide what to ASK
   for and what to SHOW, so a person gets a plain message before the database has to refuse.
   Pure functions, no server-only imports, covered by tests/proofs.test.ts. */

export const PROOF_STATUSES = ["waiting", "approved", "changes_requested", "replaced"] as const;
export type ProofStatus = (typeof PROOF_STATUSES)[number];

export const PROOF_DECISIONS = ["approved", "changes_requested"] as const;
export type ProofDecision = (typeof PROOF_DECISIONS)[number];

export const PROOF_TYPES = ["image/png", "image/jpeg", "image/webp", "application/pdf"] as const;
export const PROOF_MAX_BYTES = 52_428_800; // 50 MB, the same limit as the database
export const PROOF_COMMENT_MAX = 1000;
export const PROOF_NOTE_MAX = 1000;

export function isProofStatus(value: unknown): value is ProofStatus {
  return typeof value === "string" && (PROOF_STATUSES as readonly string[]).includes(value);
}

export function isProofDecision(value: unknown): value is ProofDecision {
  return typeof value === "string" && (PROOF_DECISIONS as readonly string[]).includes(value);
}

/* What the customer sees. */
export const PROOF_STATUS_LABELS: Record<ProofStatus, string> = {
  waiting: "Waiting for your answer",
  approved: "Approved",
  changes_requested: "Changes requested",
  replaced: "Replaced by a newer proof",
};

/* What the factory and the team see. */
export const PROOF_STATUS_LABELS_TEAM: Record<ProofStatus, string> = {
  waiting: "Waiting for the customer",
  approved: "Approved by the customer",
  changes_requested: "Customer asked for changes",
  replaced: "Replaced by a newer proof",
};

export function proofStatusLabel(status: string | null | undefined, team = false): string {
  if (!isProofStatus(status)) return String(status ?? "");
  return (team ? PROOF_STATUS_LABELS_TEAM : PROOF_STATUS_LABELS)[status];
}

/* ---------------------------------------------------------------------------
   The file
   --------------------------------------------------------------------------- */

/* Proofs are sent and answered only while the project is at the Proof stage (the database checks this too). */
export function proofsOpen(status: string | null | undefined): boolean {
  return (status || "").toLowerCase() === "proof";
}

/* A plain sentence when the chosen file cannot be a proof, or null when it can. */
export function proofFileError(file: { name?: string | null; type?: string | null; size?: number | null }): string | null {
  const name = (file.name ?? "").trim();
  if (!name) return "Choose a file for the proof.";
  if (name.length > 200) return "That file name is too long. Rename it and try again.";
  if (!(PROOF_TYPES as readonly string[]).includes((file.type ?? "").toLowerCase())) {
    return "A proof must be a PNG, JPG or WebP picture, or a PDF.";
  }
  const size = file.size ?? 0;
  if (!Number.isFinite(size) || size <= 0) return "That file looks empty.";
  if (size > PROOF_MAX_BYTES) return "That file is over 50 MB. Make it smaller and try again.";
  return null;
}

/* The file name made safe to store: letters, digits, dots, dashes and underscores only. */
export function safeProofName(name: string): string {
  const cleaned = name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/-+\./g, ".")
    .replace(/^[-.]+|[-.]+$/g, "");
  return (cleaned || "proof").slice(0, 120);
}

/* Where a proof is stored: inside the project's own folder of the private bucket. The database refuses any
   path that does not start with the project number and a slash. */
export function proofStoragePath(projectNumber: string, fileName: string, stamp: number): string {
  return `${projectNumber}/proofs/${stamp}-${safeProofName(fileName)}`;
}

export function proofPathBelongsTo(projectNumber: string, path: string): boolean {
  return Boolean(projectNumber) && path.startsWith(`${projectNumber}/`);
}

export type ProofRecord = {
  file_path: string;
  file_name: string;
  content_type: string;
  size_bytes: number;
  note: string | null;
};

/* What the factory's browser says it stored, checked again on the server before the proof is recorded.
   `read` gives the text of a form field, or null. */
export function parseProofRecord(
  projectNumber: string,
  read: (name: string) => string | null
): { ok: true; value: ProofRecord } | { ok: false; message: string } {
  const filePath = (read("file_path") ?? "").trim();
  const fileName = (read("file_name") ?? "").trim();
  const contentType = (read("content_type") ?? "").trim().toLowerCase();
  const size = Number(read("size_bytes") ?? "");
  const note = (read("note") ?? "").trim();

  if (!proofPathBelongsTo(projectNumber, filePath) || filePath.includes("..") || filePath.length > 300) {
    return { ok: false, message: "That file was not stored in this project's folder." };
  }
  const fileProblem = proofFileError({ name: fileName, type: contentType, size });
  if (fileProblem) return { ok: false, message: fileProblem };
  if (note.length > PROOF_NOTE_MAX) return { ok: false, message: "That note is too long. Please shorten it." };

  return { ok: true, value: { file_path: filePath, file_name: fileName, content_type: contentType, size_bytes: Math.round(size), note: note || null } };
}

/* The file really stored must be what the browser said it was. Returns a sentence, or null when it matches. */
export function storedProofError(
  stored: { size?: number | null; mimetype?: string | null } | null | undefined,
  claimed: { type: string; size: number }
): string | null {
  if (!stored) return "We could not find the uploaded file. Please try again.";
  if (typeof stored.size === "number" && stored.size !== claimed.size) return "The uploaded file did not match. Please try again.";
  const mime = (stored.mimetype ?? "").toLowerCase();
  if (mime && mime !== claimed.type) return "The uploaded file did not match. Please try again.";
  return null;
}

/* ---------------------------------------------------------------------------
   The customer's answer
   --------------------------------------------------------------------------- */

/* A plain sentence when the answer cannot be saved, or null when it can. */
export function proofDecisionError(decision: unknown, comment: unknown): string | null {
  if (!isProofDecision(decision)) return "Choose Approve or Request changes.";
  const text = typeof comment === "string" ? comment.trim() : "";
  if (text.length > PROOF_COMMENT_MAX) return "That comment is too long. Please shorten it.";
  if (decision === "changes_requested" && !text) return "Tell the factory what should change.";
  return null;
}

/* ---------------------------------------------------------------------------
   Which proof is "the" proof
   --------------------------------------------------------------------------- */

export type ProofRow = { id: string; version: number; status: string };

/* The newest proof, which is the only one that can still be decided. */
export function latestProof<T extends ProofRow>(proofs: T[]): T | null {
  let best: T | null = null;
  for (const p of proofs) if (!best || p.version > best.version) best = p;
  return best;
}

/* The proof the customer is being asked about now, or null when nothing is waiting. */
export function waitingProof<T extends ProofRow>(proofs: T[]): T | null {
  const latest = latestProof(proofs);
  return latest && latest.status === "waiting" ? latest : null;
}

/* True when the project's stage has been passed with a proof the customer approved. */
export function proofApproved(proofs: ProofRow[]): boolean {
  return proofs.some((p) => p.status === "approved");
}

/* A database refusal turned into one plain sentence, never the database's own words. */
export function proofDatabaseMessage(error: { code?: string } | null | undefined): string {
  switch (error?.code) {
    case "23514":
      return "That could not be saved. The project may no longer be at the proof stage.";
    case "23505":
      return "Another proof was sent at the same moment. Refresh and try again.";
    case "42501":
      return "You can't do that on this project.";
    default:
      return "That could not be saved. Please try again.";
  }
}
