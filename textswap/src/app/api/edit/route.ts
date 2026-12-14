import { NextResponse } from "next/server";
import { editRequestSchema } from "@/lib/edit-schema";

const MAX_BODY_BYTES = 20_000;

/** Stage 2 stub: validates the request, the edit engine arrives in Stage 4. */
export async function POST(req: Request) {
  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "payload_too_large", message: "Request is too large." }, { status: 413 });
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "invalid_json", message: "Invalid request." }, { status: 400 });
  }
  const parsed = editRequestSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_request", message: "Check your selections and text." }, { status: 400 });
  }
  return NextResponse.json(
    { error: "not_implemented", message: "Editing isn't available yet. The editor works, the engine is coming next." },
    { status: 501 },
  );
}
