import type { AnalyzeResult } from "@/lib/analysis/analyze";
import { buildAnalyzeForm } from "./crop";
import type { Box } from "./selection";

export type AnalyzeResponse = AnalyzeResult;

/** Ask the server to detect the font in a selection. Throws an Error with a user-safe message. */
export async function requestAnalysis(img: HTMLImageElement, box: Box): Promise<AnalyzeResponse> {
  let body: FormData;
  try {
    body = await buildAnalyzeForm(img, box);
  } catch (e) {
    throw new Error(e instanceof Error ? e.message : "Could not prepare the selection.");
  }

  let res: Response;
  try {
    res = await fetch("/api/analyze", { method: "POST", body });
  } catch {
    throw new Error("Network error. Check your connection and try again.");
  }

  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const message =
      data && typeof data === "object" && "message" in data && typeof data.message === "string"
        ? data.message
        : "Font detection failed. Try again.";
    throw new Error(message);
  }
  return data as AnalyzeResponse;
}
