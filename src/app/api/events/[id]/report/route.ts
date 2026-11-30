// GET /api/events/:id/report — the exact final headcount report (text/plain), once closed.
import { NextResponse } from "next/server";
import { tick } from "@/services/live";
import { apiError } from "@/lib/http";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await tick(id).catch(() => null);
  if (!r) return apiError(404, "NOT_FOUND", "No event with this ID.");
  if (r.state.status !== "CLOSED" || !r.state.report)
    return apiError(409, "NOT_CLOSED", `The RSVP window is still open; it closes at ${r.state.closesAt}.`, { closesAt: r.state.closesAt });
  return new NextResponse(r.state.report + "\n", {
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "x-subject": `[${r.state.event.eventId}] Final headcount`,
      "cache-control": "no-store",
    },
  });
}
