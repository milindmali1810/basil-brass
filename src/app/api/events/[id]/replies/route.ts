// POST /api/events/:id/replies — "Reply as guest": inject a guest reply (for demos and automated
// testing without real inboxes). It goes through exactly the same interpretation and rules as a
// real email reply and is labelled "simulated" in the event history.
import { NextResponse } from "next/server";
import { simulatedReply } from "@/services/live";
import { apiError, publicEvent } from "@/lib/http";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  let body: { guestId?: unknown; text?: unknown };
  try {
    body = await req.json();
  } catch {
    return apiError(400, "BAD_REQUEST", 'Send JSON: {"guestId": "G001", "text": "Yes, coming with my wife"}');
  }
  const guestId = typeof body.guestId === "string" ? body.guestId.trim() : "";
  const text = typeof body.text === "string" ? body.text : "";
  if (!guestId) return apiError(400, "MISSING_GUEST_ID", "guestId is required.");
  if (!text.trim()) return apiError(400, "MISSING_TEXT", "text is required.");
  if (text.length > 4000) return apiError(400, "TEXT_TOO_LONG", "Replies are limited to 4000 characters.");
  try {
    const r = await simulatedReply(id, guestId, text);
    if (!r) return apiError(404, "NOT_FOUND", "No event with this ID.");
    if ("error" in r) return apiError(404, "UNKNOWN_GUEST", r.error);
    const reply = [...r.state.replies].reverse().find((x) => x.guestId === guestId);
    return NextResponse.json({ ok: true, reply: reply ? { ...reply, messageId: undefined } : null, event: publicEvent(r.state) });
  } catch (err) {
    console.error("[replies]", err);
    return apiError(500, "INTERNAL_ERROR", "Could not process the reply.");
  }
}
