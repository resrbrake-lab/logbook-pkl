"use client";

import { previewFontStyle, useGoogleFont } from "@/hooks/useGoogleFont";
import { FONT_CATALOG, getFont } from "@/lib/fonts/catalog";
import { nearestWeight } from "@/lib/fonts/match";
import type { FontChoice } from "@/lib/fonts/types";
import type { Box } from "@/lib/selection";
import type { Selection } from "./types";

const WEIGHT_NAMES: Record<number, string> = {
  100: "Thin",
  200: "ExtraLight",
  300: "Light",
  400: "Regular",
  500: "Medium",
  600: "SemiBold",
  700: "Bold",
  800: "ExtraBold",
  900: "Black",
};
const CLASS_LABEL = { serif: "Serif", sans: "Sans", script: "Script", display: "Display", mono: "Mono" } as const;

const sameBox = (a: Box, b: Box) =>
  Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.w - b.w) < 0.5 && Math.abs(a.h - b.h) < 0.5;

type Props = {
  selection: Selection;
  disabled?: boolean;
  canDetect: boolean;
  onDetect: () => void;
  onOverride: (choice: FontChoice | null) => void;
};

export function FontPanel({ selection, disabled, canDetect, onDetect, onOverride }: Props) {
  const { font, override, box, replaceWith, detected } = selection;
  const done = font.status === "done" ? font : null;
  const result = done?.result;
  const detectedChoice: FontChoice | null = result
    ? { family: result.match.family, weight: result.match.weight, italic: result.match.italic }
    : null;
  const effective = override ?? detectedChoice;
  useGoogleFont(effective);

  const loading = font.status === "loading";
  const stale = done ? !sameBox(done.forBox, box) : false;
  const a = result?.analysis;
  const g = result?.geometry;
  const entry = effective ? getFont(effective.family) : undefined;
  const sampleText = (replaceWith || a?.text || detected || "Aa Bb 123").split("\n")[0]!.slice(0, 40);

  return (
    <div className="mt-3 rounded-lg border border-line bg-white p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted">Font</span>
        <button
          type="button"
          onClick={onDetect}
          disabled={disabled || loading || !canDetect}
          className="inline-flex items-center gap-1.5 rounded-md border border-line px-2.5 py-1 text-xs font-medium hover:bg-panel disabled:opacity-50"
        >
          {loading && (
            <span
              className="size-3 animate-spin rounded-full border-2 border-brand border-t-transparent motion-reduce:animate-none"
              aria-hidden="true"
            />
          )}
          {loading ? "Detecting…" : done ? "Detect again" : "Detect font"}
        </button>
      </div>

      {font.status === "idle" && (
        <p className="mt-2 text-xs text-muted">Detect the font, color and spacing of the original text.</p>
      )}
      {font.status === "error" && (
        <p role="alert" className="mt-2 rounded-md bg-red-50 px-2.5 py-2 text-xs text-danger">
          {font.message}
        </p>
      )}

      {result && a && g && effective && (
        <div className="mt-3 space-y-3">
          {stale && (
            <p className="rounded-md bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800">
              This selection moved since the last detection. Detect again for accurate results.
            </p>
          )}

          {/* Live preview in the detected colors */}
          <div
            className="overflow-hidden rounded-md border border-line px-3 py-3 text-xl leading-tight"
            style={{
              background: a.backgroundColor,
              color: a.textColor,
              ...previewFontStyle(effective),
              letterSpacing: `${a.letterSpacingEm}em`,
              textTransform: a.allCaps ? "uppercase" : "none",
              textAlign: a.alignment,
            }}
            aria-label={`Preview in ${effective.family}`}
          >
            <span className="block truncate">{sampleText}</span>
          </div>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-sm font-medium">{effective.family}</span>
            <span className="text-xs text-muted">
              {WEIGHT_NAMES[nearestWeight(entry?.weights ?? [effective.weight], effective.weight)] ?? effective.weight}
              {effective.italic ? " Italic" : ""} · {entry ? CLASS_LABEL[entry.category] : ""}
            </span>
            {override ? (
              <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-brand">Your choice</span>
            ) : (
              <>
                <span className="rounded-full bg-panel px-2 py-0.5 text-[11px] font-medium tabular-nums">
                  {Math.round(result.match.score * 100)}% match
                </span>
                {result.match.approximate && (
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                    Approximate
                  </span>
                )}
              </>
            )}
          </div>
          {!override && <p className="text-xs text-muted">{result.match.reason}</p>}
          {effective.italic && entry && !entry.italic && (
            <p className="text-xs text-muted">This font has no true italic. It will be slanted.</p>
          )}

          <dl className="flex flex-wrap gap-1.5 text-[11px] text-muted">
            <Chip>
              Text <Swatch color={a.textColor} /> {a.textColor}
            </Chip>
            <Chip>
              Background <Swatch color={a.backgroundColor} /> {a.backgroundColor}
            </Chip>
            <Chip>Align {a.alignment}</Chip>
            <Chip>Spacing {a.letterSpacingEm >= 0 ? "+" : ""}{a.letterSpacingEm}em</Chip>
            <Chip>Line height {a.lineHeight}</Chip>
            <Chip>~{result.fontSizePx}px</Chip>
            {a.lineCount > 1 && <Chip>{a.lineCount} lines</Chip>}
            {a.allCaps && <Chip>All caps</Chip>}
            {Math.abs(g.rotationDeg) >= 1.5 && <Chip>Rotated {g.rotationDeg}°</Chip>}
            {g.hasPerspective && <Chip>Perspective</Chip>}
            {a.quadEstimated && <Chip>Corners estimated</Chip>}
          </dl>

          <div>
            <p className="text-[11px] font-medium text-muted">Seen as</p>
            <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs">
              {a.candidates.map((c) => (
                <li key={c.name} className="tabular-nums">
                  {c.name} <span className="text-muted">{Math.round(c.confidence * 100)}%</span>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="text-[11px] font-medium text-muted">Free alternatives</p>
            <ul className="mt-1 flex flex-wrap gap-1.5">
              {result.match.alternatives.map((alt) => (
                <li key={alt.family}>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() =>
                      onOverride({
                        family: alt.family,
                        weight: nearestWeight(getFont(alt.family)?.weights ?? [effective.weight], effective.weight),
                        italic: effective.italic,
                      })
                    }
                    className="rounded-full border border-line px-2.5 py-1 text-xs hover:border-brand hover:bg-brand-soft disabled:opacity-50"
                  >
                    {alt.family}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <OverrideControls effective={effective} override={override} disabled={disabled} onOverride={onOverride} />
        </div>
      )}
    </div>
  );
}

function Chip({ children }: { children: React.ReactNode }) {
  return <div className="inline-flex items-center gap-1 rounded-md bg-panel px-1.5 py-0.5">{children}</div>;
}

function Swatch({ color }: { color: string }) {
  return <span className="inline-block size-3 rounded-sm border border-black/15" style={{ background: color }} aria-hidden="true" />;
}

function OverrideControls({
  effective,
  override,
  disabled,
  onOverride,
}: {
  effective: FontChoice;
  override: FontChoice | null;
  disabled?: boolean;
  onOverride: (c: FontChoice | null) => void;
}) {
  const entry = getFont(effective.family);
  const classes = ["sans", "serif", "display", "script", "mono"] as const;
  return (
    <details className="group">
      <summary className="cursor-pointer list-none text-xs font-medium text-muted hover:text-ink [&::-webkit-details-marker]:hidden">
        <span className="mr-1 inline-block transition-transform group-open:rotate-90" aria-hidden="true">
          ›
        </span>
        Choose a font manually
      </summary>
      <div className="mt-2 grid grid-cols-[1fr_auto] gap-2">
        <label className="text-[11px] font-medium text-muted">
          Family
          <select
            value={effective.family}
            disabled={disabled}
            onChange={(e) => {
              const next = getFont(e.target.value);
              if (next) onOverride({ family: next.family, weight: nearestWeight(next.weights, effective.weight), italic: effective.italic });
            }}
            className="mt-1 w-full rounded-md border border-line bg-white px-2 py-1.5 text-sm text-ink"
          >
            {classes.map((c) => (
              <optgroup key={c} label={CLASS_LABEL[c]}>
                {FONT_CATALOG.filter((f) => f.category === c).map((f) => (
                  <option key={f.family} value={f.family}>
                    {f.family}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <label className="text-[11px] font-medium text-muted">
          Weight
          <select
            value={entry ? nearestWeight(entry.weights, effective.weight) : effective.weight}
            disabled={disabled}
            onChange={(e) => onOverride({ ...effective, weight: Number(e.target.value) })}
            className="mt-1 w-full rounded-md border border-line bg-white px-2 py-1.5 text-sm text-ink"
          >
            {(entry?.weights ?? [effective.weight]).map((w) => (
              <option key={w} value={w}>
                {WEIGHT_NAMES[w] ?? w}
              </option>
            ))}
          </select>
        </label>
        <label className="col-span-2 flex items-center gap-2 text-xs text-ink">
          <input
            type="checkbox"
            checked={effective.italic}
            disabled={disabled}
            onChange={(e) => onOverride({ ...effective, italic: e.target.checked })}
          />
          Italic
        </label>
        {override && (
          <button
            type="button"
            onClick={() => onOverride(null)}
            className="col-span-2 justify-self-start text-xs font-medium text-brand underline-offset-4 hover:underline"
          >
            Reset to detected font
          </button>
        )}
      </div>
    </details>
  );
}
