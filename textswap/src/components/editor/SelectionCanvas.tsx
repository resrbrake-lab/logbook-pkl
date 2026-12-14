"use client";

import { useEffect, useRef, useState } from "react";
import {
  MAX_BOXES,
  boxFromPoints,
  isDrawable,
  moveBox,
  resizeBox,
  roundBox,
  type Box,
  type Handle,
} from "@/lib/selection";

export type CanvasBox = { id: string; box: Box };

type Props = {
  src: string;
  alt: string;
  boxes: CanvasBox[];
  activeId: string | null;
  disabled?: boolean;
  onSelect: (id: string | null) => void;
  onCreate: (box: Box) => void;
  onChange: (id: string, box: Box) => void;
  /** Called when a move/resize/keyboard change is finished (trigger OCR here). */
  onCommit: (id: string) => void;
  onRemove: (id: string) => void;
  onLimit: () => void;
  onImageLoad: (img: HTMLImageElement) => void;
};

type Drag =
  | { kind: "draw"; start: { x: number; y: number } }
  | { kind: "move" | "resize"; id: string; handle?: Handle; start: { x: number; y: number }; orig: Box };

const HANDLES: { h: Handle; left: number; top: number; cursor: string }[] = [
  { h: "nw", left: 0, top: 0, cursor: "nwse-resize" },
  { h: "n", left: 50, top: 0, cursor: "ns-resize" },
  { h: "ne", left: 100, top: 0, cursor: "nesw-resize" },
  { h: "e", left: 100, top: 50, cursor: "ew-resize" },
  { h: "se", left: 100, top: 100, cursor: "nwse-resize" },
  { h: "s", left: 50, top: 100, cursor: "ns-resize" },
  { h: "sw", left: 0, top: 100, cursor: "nesw-resize" },
  { h: "w", left: 0, top: 50, cursor: "ew-resize" },
];

export function SelectionCanvas(props: Props) {
  const { src, alt, boxes, activeId, disabled, onSelect, onCreate, onChange, onCommit, onRemove, onLimit, onImageLoad } =
    props;

  const rootRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const rectRef = useRef<DOMRect | null>(null);
  const pointRef = useRef<{ x: number; y: number } | null>(null);
  const rafRef = useRef(0);
  const [draft, setDraft] = useState<Box | null>(null);

  // Latest props for the pointer handlers, without re-binding them every render.
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });

  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  const toPct = (cx: number, cy: number) => {
    const r = rectRef.current;
    if (!r || r.width === 0 || r.height === 0) return { x: 0, y: 0 };
    return {
      x: Math.min(100, Math.max(0, ((cx - r.left) / r.width) * 100)),
      y: Math.min(100, Math.max(0, ((cy - r.top) / r.height) * 100)),
    };
  };

  /** Apply the latest pointer position. Runs at most once per frame. */
  const apply = (): Box | null => {
    rafRef.current = 0;
    const drag = dragRef.current;
    const pt = pointRef.current;
    if (!drag || !pt) return null;
    const p = toPct(pt.x, pt.y);
    if (drag.kind === "draw") {
      const b = boxFromPoints(drag.start.x, drag.start.y, p.x, p.y);
      setDraft(b);
      return b;
    }
    const dx = p.x - drag.start.x;
    const dy = p.y - drag.start.y;
    const b =
      drag.kind === "move" ? moveBox(drag.orig, dx, dy) : resizeBox(drag.orig, drag.handle ?? "se", dx, dy);
    latest.current.onChange(drag.id, b);
    return b;
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || (e.pointerType === "mouse" && e.button !== 0)) return;
    const root = rootRef.current;
    if (!root) return;
    rectRef.current = root.getBoundingClientRect();
    const start = toPct(e.clientX, e.clientY);
    const target = e.target as HTMLElement;
    const boxEl = target.closest<HTMLElement>("[data-box]");
    const handleEl = target.closest<HTMLElement>("[data-handle]");
    const found = boxEl ? boxes.find((b) => b.id === boxEl.dataset.box) : undefined;

    if (found && boxEl) {
      onSelect(found.id);
      dragRef.current = handleEl
        ? { kind: "resize", id: found.id, handle: handleEl.dataset.handle as Handle, start, orig: found.box }
        : { kind: "move", id: found.id, start, orig: found.box };
    } else {
      if (boxes.length >= MAX_BOXES) {
        onLimit();
        return;
      }
      onSelect(null);
      dragRef.current = { kind: "draw", start };
    }
    pointRef.current = { x: e.clientX, y: e.clientY };
    root.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    pointRef.current = { x: e.clientX, y: e.clientY };
    if (!rafRef.current) rafRef.current = requestAnimationFrame(apply);
  };

  const finish = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const drag = dragRef.current;
    if (!drag) return;
    cancelAnimationFrame(rafRef.current);
    if (!cancelled) pointRef.current = { x: e.clientX, y: e.clientY };
    const last = cancelled ? null : apply();
    dragRef.current = null;
    pointRef.current = null;
    if (rootRef.current?.hasPointerCapture(e.pointerId)) rootRef.current.releasePointerCapture(e.pointerId);

    if (drag.kind === "draw") {
      setDraft(null);
      if (last && isDrawable(last)) onCreate(roundBox(last));
    } else if (!cancelled) {
      onCommit(drag.id);
    } else {
      onChange(drag.id, drag.orig); // cancelled: restore
    }
  };

  const onBoxKeyDown = (e: React.KeyboardEvent<HTMLDivElement>, item: CanvasBox) => {
    if (disabled) return;
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      onRemove(item.id);
      return;
    }
    const step = e.shiftKey ? 5 : 0.5;
    const dx = e.key === "ArrowRight" ? step : e.key === "ArrowLeft" ? -step : 0;
    const dy = e.key === "ArrowDown" ? step : e.key === "ArrowUp" ? -step : 0;
    if (!dx && !dy) return;
    e.preventDefault();
    // Alt + arrows resizes, arrows alone move.
    onChange(item.id, e.altKey ? resizeBox(item.box, "se", dx, dy) : moveBox(item.box, dx, dy));
    onCommit(item.id);
  };

  return (
    <div
      ref={rootRef}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => finish(e, false)}
      onPointerCancel={(e) => finish(e, true)}
      className={`relative mx-auto block w-fit max-w-full select-none touch-none ${
        disabled ? "cursor-not-allowed opacity-70" : "cursor-crosshair"
      }`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        draggable={false}
        onLoad={(e) => onImageLoad(e.currentTarget)}
        className="pointer-events-none block h-auto max-h-[70vh] w-auto max-w-full rounded-lg"
      />

      {boxes.map((item, i) => {
        const active = item.id === activeId;
        const { x, y, w, h } = item.box;
        return (
          <div
            key={item.id}
            data-box={item.id}
            role="group"
            tabIndex={disabled ? -1 : 0}
            aria-label={`Selection ${i + 1}. Arrow keys move, Alt plus arrows resize, Delete removes.`}
            onFocus={() => onSelect(item.id)}
            onKeyDown={(e) => onBoxKeyDown(e, item)}
            className={`absolute cursor-move border-2 shadow-[0_0_0_1px_rgb(0_0_0/0.55),inset_0_0_0_1px_rgb(0_0_0/0.55)] outline-none ${
              active
                ? "z-10 border-hl bg-white/15"
                : "z-0 border-white/80 bg-white/5"
            } focus-visible:ring-2 focus-visible:ring-white`}
            style={{ left: `${x}%`, top: `${y}%`, width: `${w}%`, height: `${h}%` }}
          >
            <span className="pointer-events-none absolute -left-0.5 -top-6 grid h-5 min-w-5 place-items-center rounded bg-brand px-1 text-[11px] font-semibold text-white ring-1 ring-white">
              {i + 1}
            </span>
            {active &&
              !disabled &&
              HANDLES.map((hd) => (
                <span
                  key={hd.h}
                  data-handle={hd.h}
                  className="absolute grid size-7 place-items-center"
                  style={{
                    left: `${hd.left}%`,
                    top: `${hd.top}%`,
                    transform: "translate(-50%, -50%)",
                    cursor: hd.cursor,
                  }}
                >
                  <span className="size-2.5 rounded-sm border border-brand bg-white shadow" />
                </span>
              ))}
          </div>
        );
      })}

      {draft && (
        <div
          className="pointer-events-none absolute z-20 border-2 border-dashed border-hl bg-white/15 shadow-[0_0_0_1px_rgb(0_0_0/0.55)]"
          style={{ left: `${draft.x}%`, top: `${draft.y}%`, width: `${draft.w}%`, height: `${draft.h}%` }}
        />
      )}
    </div>
  );
}
