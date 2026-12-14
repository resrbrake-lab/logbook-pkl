import type { SelectionReport } from "@/lib/edit/pipeline";
import type { EditRequest } from "./edit-schema";

export type EditSuccess = {
  png: string; // base64
  width: number;
  height: number;
  selections: SelectionReport[];
  warnings: string[];
  engine: { name: string; quality: "basic" | "ai" };
  credits: { charged: number; balance: number };
};

export class EditError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly suggestions: { index: number; text: string }[] = [],
    readonly balance?: number,
  ) {
    super(message);
    this.name = "EditError";
  }
}

/** Send the original file and the selections. Throws EditError with a user-safe message. */
export async function requestEdit(file: File, request: EditRequest): Promise<EditSuccess> {
  const body = new FormData();
  body.set("image", file);
  body.set("request", JSON.stringify(request));

  let res: Response;
  try {
    res = await fetch("/api/edit", { method: "POST", body });
  } catch {
    throw new EditError("Network error. You were not charged. Please try again.", "network");
  }
  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok) {
    const message = typeof data?.message === "string" ? data.message : "Something went wrong. You were not charged.";
    const code = typeof data?.error === "string" ? data.error : "unknown";
    const suggestions = Array.isArray(data?.suggestions) ? (data.suggestions as { index: number; text: string }[]) : [];
    const balance = typeof (data?.credits as { balance?: unknown } | undefined)?.balance === "number"
      ? (data!.credits as { balance: number }).balance
      : typeof data?.balance === "number" ? (data.balance as number) : undefined;
    throw new EditError(message, code, suggestions, balance);
  }
  return data as unknown as EditSuccess;
}
