"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useImageFile } from "@/hooks/useImageFile";
import { requestAnalysis } from "@/lib/analyze-client";
import type { FontChoice } from "@/lib/fonts/types";
import { MAX_INSTRUCTION_LEN, type EditRequest } from "@/lib/edit-schema";
import { canAfford, MOCK_AVAILABLE_CREDITS } from "@/lib/credits";
import { EditError, requestEdit, type EditSuccess } from "@/lib/edit-client";
import { toEditStyle } from "@/lib/edit/style";
import { readTextInBox } from "@/lib/ocr";
import { clearPendingImage, peekPendingImage } from "@/lib/pending-image";
import { MAX_BOXES, defaultBox, type Box } from "@/lib/selection";
import { CREDITS_PER_EDIT } from "@/lib/site";
import { ALLOWED_TYPES, MAX_BYTES } from "@/lib/upload";
import { SelectionCanvas } from "./SelectionCanvas";
import { SelectionCard } from "./SelectionCard";
import type { Selection } from "./types";

type Mode = "boxes" | "instruction";
type Status =
  | { kind: "idle" }
  | { kind: "processing" }
  | { kind: "error"; message: string; suggestions?: { index: number; text: string }[] };

const OCR_DELAY_MS = 600;

export function Editor() {
  const { picked, error, busy, accept, loadSample } = useImageFile("free");
  const fileInputId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);

  const [mode, setMode] = useState<Mode>("boxes");
  const [selections, setSelections] = useState<Selection[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [instruction, setInstruction] = useState("");
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const [hint, setHint] = useState<string | null>(null);

  const [balance, setBalance] = useState<number | null>(null);
  const [result, setResult] = useState<EditSuccess | null>(null);
  const available = balance ?? MOCK_AVAILABLE_CREDITS;
  const processing = status.kind === "processing";

  // --- bookkeeping for async OCR ------------------------------------------
  const selRef = useRef(selections);
  useEffect(() => {
    selRef.current = selections;
  });
  const timers = useRef(new Map<string, number>());
  const tokens = useRef(new Map<string, number>());
  const fontTokens = useRef(new Map<string, number>());
  const counter = useRef(0);

  const patch = useCallback((id: string, p: Partial<Selection>) => {
    setSelections((prev) => prev.map((s) => (s.id === id ? { ...s, ...p } : s)));
  }, []);

  const runOcr = useCallback(
    async (id: string) => {
      const img = imgRef.current;
      const sel = selRef.current.find((s) => s.id === id);
      if (!img || !img.naturalWidth || !sel) return;
      const token = (tokens.current.get(id) ?? 0) + 1;
      tokens.current.set(id, token);
      patch(id, { ocr: "reading" });
      try {
        const r = await readTextInBox(img, sel.box);
        if (tokens.current.get(id) !== token) return;
        // The vision model reads text better than OCR: never overwrite its result.
        const hasVision = selRef.current.find((s) => s.id === id)?.font.status === "done";
        patch(id, hasVision ? { ocr: "done" } : { detected: r.text, ocr: "done" });
      } catch {
        if (tokens.current.get(id) === token) patch(id, { ocr: "error" });
      }
    },
    [patch],
  );

  const scheduleOcr = useCallback(
    (id: string, delay = OCR_DELAY_MS) => {
      window.clearTimeout(timers.current.get(id));
      timers.current.set(id, window.setTimeout(() => void runOcr(id), delay));
    },
    [runOcr],
  );

  useEffect(() => {
    const t = timers.current;
    return () => t.forEach((h) => window.clearTimeout(h));
  }, []);

  // --- hand-off from the home page -----------------------------------------
  useEffect(() => {
    const pending = peekPendingImage();
    if (!pending) return;
    clearPendingImage();
    void accept([pending.file]);
    if (pending.instruction) {
      setInstruction(pending.instruction);
      setMode("instruction");
    }
  }, [accept]);

  // --- selection actions ------------------------------------------------------
  const addBox = useCallback(
    (box?: Box) => {
      if (selRef.current.length >= MAX_BOXES) {
        setHint(`You can edit up to ${MAX_BOXES} areas at once. Delete one to add another.`);
        return;
      }
      const id = `sel-${++counter.current}`;
      setHint(null);
      setStatus({ kind: "idle" });
      setSelections((prev) => [
        ...prev,
        {
          id,
          box: box ?? defaultBox(prev.length),
          replaceWith: "",
          detected: "",
          ocr: "idle",
          font: { status: "idle" },
          override: null,
        },
      ]);
      setActiveId(id);
      scheduleOcr(id, 80);
    },
    [scheduleOcr],
  );

  const removeBox = useCallback((id: string) => {
    window.clearTimeout(timers.current.get(id));
    tokens.current.delete(id);
    fontTokens.current.delete(id);
    setHint(null);
    setSelections((prev) => prev.filter((s) => s.id !== id));
    setActiveId((cur) => (cur === id ? null : cur));
  }, []);

  const changeBox = useCallback(
    (id: string, box: Box) => {
      patch(id, { box });
    },
    [patch],
  );

  const detectFont = useCallback(
    async (id: string) => {
      const img = imgRef.current;
      const sel = selRef.current.find((s) => s.id === id);
      if (!img || !img.naturalWidth || !sel) return;
      const forBox = sel.box;
      const token = (fontTokens.current.get(id) ?? 0) + 1;
      fontTokens.current.set(id, token);
      patch(id, { font: { status: "loading" } });
      try {
        const result = await requestAnalysis(img, forBox);
        if (fontTokens.current.get(id) !== token) return;
        patch(id, {
          font: { status: "done", result, forBox },
          ...(result.analysis.text ? { detected: result.analysis.text, ocr: "done" as const } : {}),
        });
      } catch (e) {
        if (fontTokens.current.get(id) !== token) return;
        patch(id, { font: { status: "error", message: e instanceof Error ? e.message : "Font detection failed." } });
      }
    },
    [patch],
  );

  const resetForNewImage = () => {
    fontTokens.current.clear();
    timers.current.forEach((h) => window.clearTimeout(h));
    timers.current.clear();
    tokens.current.clear();
    setSelections([]);
    setActiveId(null);
    setStatus({ kind: "idle" });
    setResult(null);
    setHint(null);
  };

  const onReplace = async (files: FileList | null) => {
    const ok = await accept(files);
    if (ok) resetForNewImage();
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // --- submit ---------------------------------------------------------------
  const ready =
    mode === "boxes"
      ? selections.length > 0 && selections.every((s) => s.replaceWith.trim().length > 0)
      : instruction.trim().length >= 3;
  const affordable = canAfford(available);
  const canSubmit = Boolean(picked) && ready && affordable && !processing;

  const submit = async () => {
    if (!canSubmit || !picked) return;
    if (mode === "instruction") {
      setStatus({ kind: "error", message: "Describing the edit in words is not available yet. Switch to Boxes and draw around the text." });
      return;
    }
    const payload: EditRequest = {
      mode: "boxes",
      selections: selections.map((s) => {
        // Reuse the detection only while the box still matches what was analyzed.
        const f = s.font;
        const fresh =
          f.status === "done" &&
          Math.abs(f.forBox.x - s.box.x) < 0.01 && Math.abs(f.forBox.y - s.box.y) < 0.01 &&
          Math.abs(f.forBox.w - s.box.w) < 0.01 && Math.abs(f.forBox.h - s.box.h) < 0.01;
        return {
          box: s.box,
          replaceWith: s.replaceWith.trim(),
          ...(s.override ? { font: s.override } : {}),
          ...(fresh ? { style: toEditStyle(f.result, s.override) } : {}),
        };
      }),
    };
    setStatus({ kind: "processing" });
    setResult(null);
    try {
      const done = await requestEdit(picked.file, payload);
      setResult(done);
      setBalance(done.credits.balance);
      setStatus({ kind: "idle" });
    } catch (e) {
      if (e instanceof EditError) {
        if (e.balance !== undefined) setBalance(e.balance);
        setStatus({ kind: "error", message: e.message, suggestions: e.suggestions });
      } else {
        setStatus({ kind: "error", message: "Something went wrong. You were not charged." });
      }
    }
  };

  // --- empty state ------------------------------------------------------------
  const fileInput = (
    <input
      ref={fileInputRef}
      id={fileInputId}
      type="file"
      accept={ALLOWED_TYPES.join(",")}
      className="sr-only"
      aria-label="Choose an image"
      tabIndex={-1}
      onChange={(e) => void onReplace(e.target.files)}
    />
  );

  if (!picked) {
    return (
      <div className="mx-auto max-w-md rounded-2xl border border-line bg-white p-8 text-center">
        <h2 className="text-xl font-medium tracking-tight">Open an image to edit</h2>
        <p className="mt-2 text-sm text-muted">
          PNG, JPG or WebP · up to {MAX_BYTES.free / (1024 * 1024)} MB
        </p>
        <div className="mt-5 flex flex-col items-center gap-3">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={busy}
            className="rounded-lg bg-ink px-5 py-2.5 text-sm font-medium text-white hover:bg-black disabled:opacity-60"
          >
            {busy ? "Checking…" : "Upload an image"}
          </button>
          <button
            type="button"
            onClick={() => void loadSample()}
            disabled={busy}
            className="text-sm text-muted underline-offset-4 hover:text-ink hover:underline"
          >
            Or try sample image ↗
          </button>
          <Link href="/" className="text-xs text-muted hover:text-ink">
            ← Back to home
          </Link>
        </div>
        <p role="alert" className={`mt-4 text-sm text-danger ${error ? "" : "hidden"}`}>
          {error}
        </p>
        {fileInput}
      </div>
    );
  }

  const boxesMode = mode === "boxes";

  return (
    <div className="grid gap-5 lg:grid-cols-[1.15fr_1fr] lg:items-start">
      {/* Left: original image */}
      <section aria-labelledby="orig-title" className="rounded-2xl border border-line bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="orig-title" className="font-medium tracking-tight">
            Original image
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={processing || busy}
              className="rounded-lg border border-line px-3 py-1.5 text-sm hover:bg-panel disabled:opacity-50"
            >
              Replace image
            </button>
            <button
              type="button"
              onClick={() => addBox()}
              disabled={!boxesMode || processing || selections.length >= MAX_BOXES}
              className="rounded-lg bg-ink px-3 py-1.5 text-sm font-medium text-white hover:bg-black disabled:opacity-50"
            >
              + Add box
            </button>
          </div>
        </div>

        <div className="mt-4 rounded-xl bg-panel p-3">
          <SelectionCanvas
            src={picked.url}
            alt={`Your image: ${picked.name}`}
            boxes={selections.map((s) => ({ id: s.id, box: s.box }))}
            activeId={activeId}
            disabled={!boxesMode || processing}
            onSelect={setActiveId}
            onCreate={addBox}
            onChange={changeBox}
            onCommit={(id) => scheduleOcr(id)}
            onRemove={removeBox}
            onLimit={() => setHint(`You can edit up to ${MAX_BOXES} areas at once. Delete one to draw another.`)}
            onImageLoad={(img) => {
              imgRef.current = img;
            }}
          />
        </div>

        <p className="mt-3 text-sm text-muted">Describe your edit, or draw a box to replace text.</p>
        <p role="status" className={`mt-1 text-sm text-danger ${hint ? "" : "hidden"}`}>
          {hint}
        </p>
        <p role="alert" className={`mt-1 text-sm text-danger ${error ? "" : "hidden"}`}>
          {error}
        </p>
        {fileInput}
      </section>

      {/* Right: words */}
      <section aria-labelledby="words-title" className="rounded-2xl border border-line bg-white p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="words-title" className="font-medium tracking-tight">
              Give it the right words
            </h2>
            <p className="mt-0.5 text-sm text-muted">Same design. A fresh little detail.</p>
          </div>
          <div className="flex shrink-0 rounded-lg border border-line p-0.5 text-xs font-medium" role="group" aria-label="Edit mode">
            {(
              [
                ["boxes", "Boxes"],
                ["instruction", "Describe"],
              ] as const
            ).map(([m, label]) => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                disabled={processing}
                onClick={() => setMode(m)}
                className={`rounded-md px-3 py-1.5 transition-colors ${
                  mode === m ? "bg-ink text-white" : "text-muted hover:text-ink"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5">
          {boxesMode ? (
            selections.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line bg-panel/60 p-6 text-center text-sm text-muted">
                Drag on the image to draw a box around the text you want to change.
                <br />
                Or tap <span className="font-medium text-ink">+ Add box</span>.
              </div>
            ) : (
              <ul className="space-y-3">
                {selections.map((s, i) => (
                  <SelectionCard
                    key={s.id}
                    index={i}
                    selection={s}
                    active={s.id === activeId}
                    disabled={processing}
                    onActivate={() => setActiveId(s.id)}
                    onText={(t) => patch(s.id, { replaceWith: t })}
                    onBox={(b) => {
                      changeBox(s.id, b);
                      scheduleOcr(s.id, 800);
                    }}
                    onRemove={() => removeBox(s.id)}
                    canDetect={Boolean(imgRef.current)}
                    onDetect={() => void detectFont(s.id)}
                    onOverride={(choice: FontChoice | null) => patch(s.id, { override: choice })}
                  />
                ))}
              </ul>
            )
          ) : (
            <div>
              <label htmlFor="instruction" className="block text-xs font-medium text-muted">
                Describe your edit
              </label>
              <textarea
                id="instruction"
                rows={4}
                value={instruction}
                maxLength={MAX_INSTRUCTION_LEN}
                disabled={processing}
                onChange={(e) => setInstruction(e.target.value)}
                placeholder="e.g. Change “Sunday brunch” to “Saturday brunch”."
                className="mt-1.5 w-full resize-y rounded-lg border border-line bg-white p-3 text-sm placeholder:text-muted/70 focus:border-brand focus:outline-none"
              />
              <p className="mt-2 text-xs text-muted">
                No box needed. Be specific about the text and where it is. For exact results, use Boxes.
              </p>
            </div>
          )}
        </div>

        <div className="mt-6">
          {processing ? (
            <div role="status" className="flex items-center gap-3 rounded-lg bg-panel px-4 py-3">
              <span
                className="size-5 shrink-0 animate-spin rounded-full border-2 border-brand border-t-transparent motion-reduce:animate-none"
                aria-hidden="true"
              />
              <div className="text-sm">
                <p className="font-medium">Editing your image...</p>
                <p className="text-muted">Matching the lettering. Keeping the rest.</p>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void submit()}
              disabled={!canSubmit}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-ink px-4 py-3 text-sm font-medium text-white transition-colors hover:bg-black disabled:cursor-not-allowed disabled:bg-ink/45"
            >
              Edit text <span aria-hidden="true">↗</span>
            </button>
          )}

          <p role="alert" className={`mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-danger ${status.kind === "error" ? "" : "hidden"}`}>
            {status.kind === "error" ? status.message : ""}
          </p>
          {status.kind === "error" && status.suggestions && status.suggestions.length > 0 && (
            <ul className="mt-2 space-y-1 text-sm text-muted">
              {status.suggestions.map((sg) => (
                <li key={sg.index}>
                  Selection {sg.index + 1} would fit: <span className="font-medium text-ink">“{sg.text}”</span>{" "}
                  <button
                    type="button"
                    className="text-brand underline underline-offset-2"
                    onClick={() => {
                      const target = selections[sg.index];
                      if (target) patch(target.id, { replaceWith: sg.text });
                      setStatus({ kind: "idle" });
                    }}
                  >
                    Use it
                  </button>
                </li>
              ))}
            </ul>
          )}

          {result && (
            <div className="mt-4 rounded-lg border border-line bg-white p-3">
              <p className="text-sm font-medium">Your edit</p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`data:image/png;base64,${result.png}`} alt="Edited image" className="mt-2 w-full rounded-md border border-line" />
              <p className="mt-2 text-xs text-muted">
                {result.engine.quality === "basic"
                  ? "Basic background fill (no AI model configured). Flat colors and gradients work best."
                  : "Background rebuilt with the AI image model."}
              </p>
              {result.warnings.length > 0 && (
                <ul className="mt-2 list-disc pl-5 text-xs text-muted">
                  {result.warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <p className="mt-3 text-center text-xs text-muted">
            {CREDITS_PER_EDIT} credits per edit · {available} available
            {!affordable && " · not enough credits"}
          </p>
        </div>
      </section>
    </div>
  );
}
