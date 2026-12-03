/* The few spec fields a customer or the team may change through PATCH /api/projects/[projectId].
   Only these, only plain text (or empty), and never long: a number, a list or a whole document
   is refused instead of being written into the database. Covered by tests/projectFields.test.ts. */

export const PROJECT_PATCH_FIELDS = ["pouch_size", "box_dimensions", "material", "finish", "closure", "artwork_status", "size"] as const;
export const PROJECT_FIELD_MAX_CHARS = 200;

export type PatchResult = { ok: true; updates: Record<string, string | null> } | { ok: false; error: string };

export function cleanProjectPatch(body: unknown): PatchResult {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, error: "No valid project fields were provided." };
  const source = body as Record<string, unknown>;
  const updates: Record<string, string | null> = {};

  for (const field of PROJECT_PATCH_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(source, field)) continue;
    const value = source[field];
    if (value === undefined) continue;
    if (value === null) {
      updates[field] = null;
      continue;
    }
    if (typeof value !== "string") return { ok: false, error: `${field} must be text.` };
    const text = value.trim();
    if (text.length > PROJECT_FIELD_MAX_CHARS) return { ok: false, error: `${field} must be ${PROJECT_FIELD_MAX_CHARS} characters or fewer.` };
    updates[field] = text;
  }

  if (Object.keys(updates).length === 0) return { ok: false, error: "No valid project fields were provided." };
  return { ok: true, updates };
}
