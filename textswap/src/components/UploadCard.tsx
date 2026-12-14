"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { CREDITS_PER_EDIT } from "@/lib/site";
import { ALLOWED_TYPES, MAX_BYTES, validateUpload, type Plan } from "@/lib/upload";

type Picked = { name: string; url: string };

const SAMPLE_URL = "/samples/sample-menu.png";

export function UploadCard({ plan = "free" }: { plan?: Plan }) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [instruction, setInstruction] = useState("");

  const limitMb = MAX_BYTES[plan] / (1024 * 1024);

  // Free the object URL when it is replaced or the card unmounts.
  useEffect(() => {
    return () => {
      if (picked) URL.revokeObjectURL(picked.url);
    };
  }, [picked]);

  const accept = useCallback(
    async (files: FileList | File[] | null | undefined) => {
      setNotice(null);
      const list = files ? Array.from(files) : [];
      const file = list[0];
      if (!file) return;
      if (list.length > 1) {
        setError("Upload one image at a time.");
        return;
      }
      setBusy(true);
      try {
        const result = await validateUpload(file, plan);
        if (!result.ok) {
          setError(result.message);
          return;
        }
        setError(null);
        setPicked({ name: file.name, url: URL.createObjectURL(file) });
      } catch {
        setError("Could not read that file. Try another image.");
      } finally {
        setBusy(false);
        if (inputRef.current) inputRef.current.value = "";
      }
    },
    [plan],
  );

  const useSample = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(SAMPLE_URL);
      if (!res.ok) throw new Error("sample unavailable");
      const blob = await res.blob();
      await accept([new File([blob], "sample-menu.png", { type: "image/png" })]);
    } catch {
      setError("Could not load the sample image. Please try again.");
      setBusy(false);
    }
  }, [accept]);

  const canEdit = Boolean(picked) && !busy;

  return (
    <div className="mt-12">
      <div className="mb-3 flex items-center justify-between px-1 text-[11px] font-medium uppercase tracking-[0.14em] text-muted">
        <span>Your image, a little better</span>
        <span>PNG, JPG, WebP · up to {limitMb} MB</span>
      </div>

      <div className="grid overflow-hidden rounded-2xl border border-line bg-white shadow-[0_1px_0_rgb(0_0_0/0.02),0_12px_40px_-16px_rgb(28_33_30/0.18)] md:grid-cols-2">
        {/* Left: dropzone */}
        <div className="p-3 sm:p-4">
          <div
            onDragEnter={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragOver={(e) => e.preventDefault()}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              void accept(e.dataTransfer.files);
            }}
            className={`relative flex min-h-[25rem] flex-col items-center justify-center rounded-xl border border-dashed p-6 text-center transition-colors ${
              dragging ? "border-brand bg-brand-soft" : "border-line bg-panel"
            }`}
          >
            {picked ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={picked.url}
                  alt={`Preview of ${picked.name}`}
                  className="max-h-64 w-auto max-w-full rounded-lg border border-line object-contain shadow-sm"
                />
                <p className="mt-3 max-w-full truncate text-xs text-muted" title={picked.name}>
                  {picked.name}
                </p>
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="mt-2 text-sm font-medium text-brand underline-offset-4 hover:underline"
                >
                  Replace image
                </button>
              </>
            ) : (
              <>
                <div className="relative mb-5 size-16" aria-hidden="true">
                  <span className="absolute left-0 top-1 size-12 -rotate-6 rounded-lg border border-line bg-white/70" />
                  <span className="absolute left-3 top-0 grid size-12 rotate-3 place-items-center rounded-lg border border-line bg-white font-serif text-xl italic shadow-sm">
                    Aa
                  </span>
                  <span className="absolute -right-1 -top-1 text-brand">✦</span>
                </div>
                <h2 className="text-lg font-medium tracking-tight">Start with your image.</h2>
                <p className="mt-1.5 max-w-[16rem] text-sm text-muted">
                  A menu, a poster, a little typo. Drop it here and let’s fix the words.
                </p>
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  disabled={busy}
                  className="mt-5 inline-flex items-center gap-2 rounded-lg bg-ink px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-black disabled:opacity-60"
                >
                  <span aria-hidden="true">↑</span>
                  {busy ? "Checking…" : "Upload an image"}
                </button>
                <button
                  type="button"
                  onClick={() => void useSample()}
                  disabled={busy}
                  className="mt-3 text-sm text-muted underline-offset-4 transition-colors hover:text-ink hover:underline disabled:opacity-60"
                >
                  Or try sample image ↗
                </button>
                <p className="mt-5 text-xs text-muted">Your original is never published.</p>
              </>
            )}

            <input
              ref={inputRef}
              id={inputId}
              type="file"
              accept={ALLOWED_TYPES.join(",")}
              className="sr-only"
              aria-label="Upload an image"
              tabIndex={-1}
              onChange={(e) => void accept(e.target.files)}
            />
          </div>

          <p role="alert" aria-live="assertive" className={`mt-3 px-1 text-sm text-danger ${error ? "" : "hidden"}`}>
            {error}
          </p>
        </div>

        {/* Right: instruction panel */}
        <div className="flex flex-col border-t border-line p-5 sm:p-6 md:border-l md:border-t-0">
          <div className="flex items-start gap-3">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-panel text-[11px] font-semibold text-muted">
              02
            </span>
            <div>
              <h2 className="font-medium leading-tight tracking-tight">Give it the right words.</h2>
              <p className="mt-0.5 text-sm text-muted">Same design. A fresh little detail.</p>
            </div>
          </div>

          <label htmlFor="instruction" className="mt-5 block text-xs font-medium text-muted">
            Describe your edit
          </label>
          <textarea
            id="instruction"
            value={instruction}
            onChange={(e) => setInstruction(e.target.value)}
            rows={4}
            maxLength={500}
            placeholder={`e.g. Change “Sunday brunch” to “Saturday brunch”.`}
            className="mt-1.5 w-full resize-none rounded-lg border border-line bg-white p-3 text-sm placeholder:text-muted/70 focus:border-brand focus:outline-none"
          />
          <p className="mt-2 text-xs leading-relaxed text-muted">
            No box needed? Describe the change in a sentence. Prefer precision? Draw a box around the text once
            your image is open in the editor.
          </p>

          <div className="mt-auto pt-6">
            <button
              type="button"
              disabled={!canEdit}
              onClick={() =>
                setNotice("The editor opens in the next build. Your image stays in this browser until then.")
              }
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-ink px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-black disabled:cursor-not-allowed disabled:bg-ink/45"
            >
              Edit text <span aria-hidden="true">↗</span>
            </button>
            <p className="mt-2 text-center text-xs text-muted">
              {CREDITS_PER_EDIT} credits per edit · 1 free edit when you sign up
            </p>
            <p aria-live="polite" className={`mt-2 text-center text-xs text-brand ${notice ? "" : "hidden"}`}>
              {notice}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
