"use client";

import { useId, useState } from "react";

export function BeforeAfter() {
  const id = useId();
  const [pos, setPos] = useState(50);

  return (
    <div className="mx-auto w-full max-w-md">
      <div className="relative aspect-[4/5] select-none overflow-hidden rounded-2xl border border-line bg-panel shadow-[0_12px_40px_-16px_rgb(28_33_30/0.3)]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/samples/sample-menu.png"
          alt="Menu poster reading Sunday Brunch, every Sunday 9 AM to 2 PM, with original prices"
          className="absolute inset-0 size-full object-cover"
          draggable={false}
          width={800}
          height={1000}
        />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/samples/sample-menu-edited.png"
          alt="The same poster edited to read Saturday Brunch, every Saturday 8 AM to 1 PM, with new prices"
          className="absolute inset-0 size-full object-cover"
          style={{ clipPath: `inset(0 0 0 ${pos}%)` }}
          draggable={false}
          width={800}
          height={1000}
        />
        <span className="absolute left-3 top-3 rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium text-white">
          Original
        </span>
        <span className="absolute right-3 top-3 rounded-full bg-brand px-2.5 py-1 text-xs font-medium text-white">
          Edited
        </span>
        <div
          className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_6px_rgb(0_0_0/0.4)]"
          style={{ left: `${pos}%` }}
          aria-hidden="true"
        />
        <input
          id={id}
          type="range"
          min={0}
          max={100}
          step={1}
          value={pos}
          onChange={(e) => setPos(Number(e.target.value))}
          aria-label="Compare original and edited image"
          aria-valuetext={`${pos}% original`}
          className="ba-range absolute inset-0 size-full"
        />
      </div>
    </div>
  );
}
