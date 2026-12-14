import type { AnalyzeResponse } from "@/lib/analyze-client";
import type { FontChoice } from "@/lib/fonts/types";
import type { Box } from "@/lib/selection";

export type OcrState = "idle" | "reading" | "done" | "error";

export type FontState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "done"; result: AnalyzeResponse; forBox: Box };

export type Selection = {
  id: string;
  box: Box;
  replaceWith: string;
  detected: string;
  ocr: OcrState;
  font: FontState;
  /** Font the user picked by hand. Wins over the detected match. */
  override: FontChoice | null;
};
