"use client";

import { useState } from "react";
import { localizeWhy } from "../../../../lib/factoryI18n";
import type { Lang } from "../../../../lib/translationGuard";
import { proofFileError, proofStoragePath } from "../../../../lib/proofs";
import { getBrowserSupabase } from "../../../../lib/supabase/browser";
import { ArrowIcon } from "../../../updates/Icons";
import { recordFactoryProof } from "../../proofActions";

/* The factory's proof form. The file goes straight from the browser into the project's private folder with
   the factory's own session (so a big file never passes through our server), then the server records it and
   checks what was stored. Words are passed in by the page so they follow the portal language. */

export type ProofFormLabels = {
  file: string;
  note: string;
  noteHint: string;
  send: string;
  sending: string;
};

export default function ProofForm({
  projectNumber,
  labels,
  uploadFailed,
  lang,
}: {
  projectNumber: string;
  labels: ProofFormLabels;
  uploadFailed: string;
  lang: Lang;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const input = form.elements.namedItem("file") as HTMLInputElement | null;
    const note = (form.elements.namedItem("note") as HTMLTextAreaElement | null)?.value ?? "";
    const file = input?.files?.[0];

    const problem = proofFileError({ name: file?.name, type: file?.type, size: file?.size });
    if (problem || !file) {
      setError(problem ? localizeWhy(lang, problem) : "");
      return;
    }

    setBusy(true);
    setError("");
    const path = proofStoragePath(projectNumber, file.name, Date.now());
    const { error: uploadError } = await getBrowserSupabase()
      .storage.from("project-files")
      .upload(path, file, { contentType: file.type, upsert: false });
    if (uploadError) {
      console.error("PROOF UPLOAD ERROR:", uploadError.message);
      setError(uploadFailed);
      setBusy(false);
      return;
    }

    const data = new FormData();
    data.set("project_number", projectNumber);
    data.set("file_path", path);
    data.set("file_name", file.name);
    data.set("content_type", file.type);
    data.set("size_bytes", String(file.size));
    data.set("note", note);
    /* the server action answers with a redirect back to this page, with the result in the address. The
       address can be the same one as before, so this form is not remounted: clear it here so the factory
       can send the next proof straight away. */
    try {
      await recordFactoryProof(data);
    } finally {
      form.reset();
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-4 grid gap-4">
      <label className="block text-[12px] font-bold uppercase tracking-[0.1em] text-zinc-600">
        {labels.file}
        <input
          name="file"
          type="file"
          required
          accept="image/png,image/jpeg,image/webp,application/pdf"
          className="mt-1.5 block w-full rounded-xl border-2 border-zinc-300 bg-white px-3 py-2.5 text-[14px] font-semibold text-zinc-900 file:mr-3 file:rounded-full file:border-2 file:border-black file:bg-white file:px-3 file:py-1 file:text-[13px] file:font-extrabold"
        />
      </label>
      <label className="block text-[12px] font-bold uppercase tracking-[0.1em] text-zinc-600">
        {labels.note}
        <textarea
          name="note"
          rows={2}
          maxLength={1000}
          placeholder={labels.noteHint}
          className="mt-1.5 w-full rounded-xl border-2 border-zinc-300 bg-white px-3 py-2.5 text-[15px] font-medium leading-relaxed text-zinc-900 outline-none transition focus:border-black"
        />
      </label>
      {error && (
        <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-[13px] font-semibold text-red-800">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={busy}
        className="group flex min-h-[52px] w-full items-center justify-between rounded-full border-[3px] border-black bg-[var(--dcl-lime)] px-5 text-[15px] font-extrabold transition active:scale-[0.98] disabled:opacity-60 sm:w-auto sm:min-w-[240px]"
      >
        {busy ? labels.sending : labels.send}
        <ArrowIcon className="h-5 w-5 transition-transform group-hover:translate-x-1" />
      </button>
    </form>
  );
}
