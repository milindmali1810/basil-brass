// GET /api/events/:id/inbox — diagnostics: which inbox messages mention this event and whether each
// was recognised as a guest reply (and how). Read-only: nothing is applied. Addresses are masked.
import { NextResponse } from "next/server";
import { fetchReplies, mailConfigured } from "@/services/mail";
import { matchContextFor } from "@/services/live";
import { getStore } from "@/services/store";
import { apiError, maskEmail } from "@/lib/http";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const row = await getStore().get(id);
  if (!row) return apiError(404, "NOT_FOUND", "No event with this ID.");
  if (!mailConfigured()) return apiError(409, "EMAIL_OFF", "Email is not configured, so there is no inbox to check.");
  try {
    const s = row.state;
    const { candidates, mailbox } = await fetchReplies(matchContextFor(s), { lastUid: 0 }, new Date(s.startedAt));
    return NextResponse.json({
      ok: true,
      eventId: s.event.eventId,
      window: { startedAt: s.startedAt, closesAt: s.closesAt },
      mailbox,
      recordedReplies: s.replies.length,
      candidates: candidates.map((c) => ({
        date: c.date,
        from: maskEmail(c.from),
        to: c.to.map(maskEmail),
        subject: c.subject,
        receivedBeforeDeadline: c.date ? Date.parse(c.date) <= Date.parse(s.closesAt) : null,
        ...c.result,
      })),
    });
  } catch (err) {
    return apiError(502, "INBOX_ERROR", `Could not read the inbox: ${(err as Error).message.slice(0, 150)}`);
  }
}
