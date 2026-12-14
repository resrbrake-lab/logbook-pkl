"use client";

import { useEffect } from "react";
import { getFont } from "@/lib/fonts/catalog";
import { FALLBACK_STACK, googleFontsUrl } from "@/lib/fonts/google";
import { nearestWeight } from "@/lib/fonts/match";
import type { FontChoice } from "@/lib/fonts/types";

const loaded = new Set<string>();

/** Inject the Google Fonts stylesheet for the chosen font once (preview only). */
export function useGoogleFont(choice: FontChoice | null) {
  const family = choice?.family;
  const weight = choice?.weight;
  const italic = choice?.italic;

  useEffect(() => {
    if (!family || weight == null) return;
    const entry = getFont(family);
    if (!entry) return;
    const url = googleFontsUrl(entry, [{ weight: nearestWeight(entry.weights, weight), italic: !!italic && entry.italic }]);
    if (loaded.has(url)) return;
    loaded.add(url);
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = url;
    document.head.appendChild(link);
  }, [family, weight, italic]);
}

export function previewFontStyle(choice: FontChoice): React.CSSProperties {
  const entry = getFont(choice.family);
  const stack = entry ? FALLBACK_STACK[entry.category] : FALLBACK_STACK.sans;
  return {
    fontFamily: `"${choice.family}", ${stack}`,
    fontWeight: entry ? nearestWeight(entry.weights, choice.weight) : choice.weight,
    fontStyle: choice.italic ? "italic" : "normal",
  };
}
