"use client";

import { useState } from "react";
import { localizeWhy } from "../../../../lib/factoryI18n";
import { PRODUCTION_STEPS, productionPhotoError, productionPhotoPath } from "../../../../lib/productionUpdates";
import { getBrowserSupabase } from "../../../../lib/supabase/browser";
import type { Lang } from "../../../../lib/translationGuard";
import { ArrowIcon } from "../../../updates/Icons";
import { recordProductionUpdate } from "../../productionActions";

/* The factory's production update form. A photo, when chosen, goes straight from the browser into the
   project's private folder with the factory's own session; then the server records the update and checks
   what was stored. The quality check needs a photo. Words are passed in by the page so they follow the
   portal language. */

export type ProductionFormLabels = {
  step: string;
  choose: string;
  note: string;
  noteHint: string;
  photo: string;
  photoQc: string;
  send: string;
  sending: string;
  stepNames: Record<string, string>;
};

export default function ProductionForm({
  projectNumber,
  labels,
  uploadFailed,
  lang,
}: {
  projectNumber: string;
  labels: ProductionFormLabels;
  uploadFailed: string;
  lang: Lang;
}) {
  const [step, setStep] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const note = (form.elements.namedItem("note") as HTMLTextAreaElement | null)?.value ?? "";
    const file = (form.elements.namedItem("photo") as HTMLInputElement | null)?.files?.[0];

    if (!step) {
      setError(localizeWhy(lang, "Choose which step this is."));
      return;
    }
    if (step === "qc" && !file) {
      setError(localizeWhy(lang, "A quality check needs a photo."));
      return;
    }
    if (file) {
      const problem = productionPhotoError({ name: file.name, type: file.type, size: file.size });
      if (problem) {
        setError(localizeWhy(lang, problem));
        return;
      }
    }

    setBusy(true);
    setError("");
    const data = new FormData();
    data.set("project_number", projectNumber);
    data.set("step", step);
    data.set("note", note);

    if (file) {
      const path = productionPhotoPath(projectNumber, file.name, Date.now());
      const { error: uploadError } = await getBrowserSupabase()
        .storage.from("project-files")
        .upload(path, file, { contentType: file.type, upsert: false });
      if (uploadError) {
        console.error("PRODUCTION PHOTO UPLOAD ERROR:", uploadError.message);
        setError(uploadFailed);
        setBusy(false);
        return;
      }
      data.set("photo_path", path);
      data.set("photo_name", file.name);
      data.set("photo_type", file.type);
      data.set("photo_size", String(file.size));
    }

    /* the server action answers with a redirect back to this page, with the result in the address. The
       address can be the same one as before, so this form is not remounted: clear it here so the factory
       can post the next update straight away. */
    try {
      await recordProductionUpdate(data);
    } finally {
      form.reset();
      setStep("");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-4 grid gap-4">
      <label className="block text-[12px] font-bold uppercase tracking-[0.1em] text-zinc-600">
        {labels.step}
        <select
          name="step"
          value={step}
          onChange={(e) => setStep(e.target.value)}
          required
          className="mt-1.5 h-12 w-full rounded-xl border-2 border-zinc-300 bg-white px-3 text-[15px] font-semibold text-zinc-900 outline-none transition focus:border-black"
        >
          <option value="" disabled>
            {labels.choose}
          </option>
          {PRODUCTION_STEPS.map((key) => (
            <option key={key} value={key}>
              {labels.stepNames[key] ?? key}
            </option>
          ))}
        </select>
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
      <label className="block text-[12px] font-bold uppercase tracking-[0.1em] text-zinc-600">
        {step === "qc" ? labels.photoQc : labels.photo}
        <input
          name="photo"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="mt-1.5 block w-full rounded-xl border-2 border-zinc-300 bg-white px-3 py-2.5 text-[14px] font-semibold text-zinc-900 file:mr-3 file:rounded-full file:border-2 file:border-black file:bg-white file:px-3 file:py-1 file:text-[13px] file:font-extrabold"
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
