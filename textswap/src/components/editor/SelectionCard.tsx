"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useAutoGrow } from "@/hooks/useAutoGrow";
import { MAX_TEXT_LEN } from "@/lib/edit-schema";
import type { FontChoice } from "@/lib/fonts/types";
import { round2, setBoxField, type Box, type BoxField } from "@/lib/selection";
import { FontPanel } from "./FontPanel";
import type { Selection } from "./types";

type Props = {
  index: number;
  selection: Selection;
  active: boolean;
  disabled?: boolean;
  onActivate: () => void;
  onText: (text: string) => void;
  onBox: (box: Box) => void;
  onRemove: () => void;
  canDetect: boolean;
  onDetect: () => void;
  onOverride: (choice: FontChoice | null) => void;
};

const FIELDS: { field: BoxField; label: string }[] = [
  { field: "x", label: "Left %" },
  { field: "y", label: "Top %" },
  { field: "w", label: "Width %" },
  { field: "h", label: "Height %" },
];

function NumberField({
  label,
  value,
  disabled,
  onValue,
}: {
  label: string;
  value: number;
  disabled?: boolean;
  onValue: (v: number) => void;
}) {
  const id = useId();
  const [text, setText] = useState(String(round2(value)));
  const [focused, setFocused] = useState(false);

  // Mirror the box while it changes on the image, but never fight the user's typing.
  useEffect(() => {
    if (!focused) setText(String(round2(value)));
  }, [value, focused]);

  return (
    <div>
      <label htmlFor={id} className="block text-[11px] font-medium text-muted">
        {label}
      </label>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        min={0}
        max={100}
        step={0.5}
        disabled={disabled}
        value={text}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          setText(String(round2(value)));
        }}
        onChange={(e) => {
          setText(e.target.value);
          const n = e.target.valueAsNumber;
          if (Number.isFinite(n)) onValue(n);
        }}
        className="mt-1 w-full rounded-md border border-line bg-white px-2 py-1.5 text-sm tabular-nums focus:border-brand focus:outline-none"
      />
    </div>
  );
}

export function SelectionCard({
  index,
  selection,
  active,
  disabled,
  onActivate,
  onText,
  onBox,
  onRemove,
  canDetect,
  onDetect,
  onOverride,
}: Props) {
  const { box, replaceWith, detected, ocr } = selection;
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const areaId = useId();
  useAutoGrow(areaRef, replaceWith);

  const placeholder =
    ocr === "reading"
      ? "Reading the original text…"
      : detected
        ? detected
        : ocr === "done" || ocr === "error"
          ? "No text found. Type the new text."
          : "Type the new text";

  return (
    <li
      onFocusCapture={onActivate}
      onPointerDownCapture={onActivate}
      className={`rounded-xl border p-4 transition-colors ${active ? "border-brand bg-brand-soft/40" : "border-line bg-white"}`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="grid size-6 place-items-center rounded-md bg-brand text-xs font-semibold text-white">
            {index + 1}
          </span>
          <h3 className="text-sm font-medium">Selection {index + 1}</h3>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-muted" aria-live="polite">
            {ocr === "reading" ? "Reading…" : ocr === "done" && detected ? "Original detected" : ""}
          </span>
          <button
            type="button"
            onClick={onRemove}
            disabled={disabled}
            aria-label={`Delete selection ${index + 1}`}
            className="grid size-8 place-items-center rounded-md text-muted transition-colors hover:bg-panel hover:text-danger disabled:opacity-50"
          >
            <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-12M9 7V4h6v3" />
            </svg>
          </button>
        </div>
      </div>

      <label htmlFor={areaId} className="mt-3 block text-xs font-medium text-muted">
        Replace with
      </label>
      <textarea
        id={areaId}
        ref={areaRef}
        rows={2}
        value={replaceWith}
        maxLength={MAX_TEXT_LEN}
        disabled={disabled}
        onChange={(e) => onText(e.target.value)}
        placeholder={placeholder}
        className="mt-1.5 w-full resize-none overflow-hidden rounded-lg border border-line bg-white p-3 text-sm placeholder:text-muted/70 focus:border-brand focus:outline-none"
      />
      {detected && !replaceWith && (
        <button
          type="button"
          onClick={() => onText(detected)}
          disabled={disabled}
          className="mt-1.5 text-xs font-medium text-brand underline-offset-4 hover:underline"
        >
          Start from original text
        </button>
      )}

      <FontPanel selection={selection} disabled={disabled} canDetect={canDetect} onDetect={onDetect} onOverride={onOverride} />

      <details className="mt-3 group">
        <summary className="cursor-pointer list-none text-xs font-medium text-muted hover:text-ink [&::-webkit-details-marker]:hidden">
          <span className="mr-1 inline-block transition-transform group-open:rotate-90" aria-hidden="true">
            ›
          </span>
          Adjust selection precisely
        </summary>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {FIELDS.map(({ field, label }) => (
            <NumberField
              key={field}
              label={label}
              value={box[field]}
              disabled={disabled}
              onValue={(v) => onBox(setBoxField(box, field, v))}
            />
          ))}
        </div>
      </details>
    </li>
  );
}
