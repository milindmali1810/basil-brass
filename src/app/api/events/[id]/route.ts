// GET /api/events/:id — current state. Reading also advances the event (idempotent lazy tick),
// so the event progresses even if the background scheduler were delayed.
import { NextResponse } from "next/server";
import { tick } from "@/services/live";
import { apiError, publicEvent } from "@/lib/http";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const r = await tick(id);
    if (!r) return apiError(404, "NOT_FOUND", "No event with this ID.");
    return NextResponse.json({ ok: true, ...publicEvent(r.state) }, { headers: { "cache-control": "no-store" } });
  } catch (err) {
    console.error("[events/:id]", err);
    return apiError(500, "INTERNAL_ERROR", "Could not load the event.");
  }
}
