// POST /api/events — upload a guest-list workbook and start a live event.
import { NextResponse } from "next/server";
import { start } from "workflow/api";
import { randomUUID } from "node:crypto";
import { parseWorkbook } from "@/domain/workbook";
import { validationError } from "@/domain/emails";
import { createLiveEvent, hashIp } from "@/services/live";
import { deliver } from "@/services/mail";
import { getStore } from "@/services/store";
import { eventLifecycle } from "@/workflows/event-lifecycle";
import { apiError, clientIp, maskEmail, readUpload } from "@/lib/http";

export const runtime = "nodejs";
export const maxDuration = 60;

const UPLOADS_PER_HOUR = 20;

export function GET() {
  return apiError(405, "METHOD_NOT_ALLOWED", 'Use POST with multipart/form-data and a "file" field containing the .xlsx guest list.');
}

export async function POST(req: Request) {
  try {
    const up = await readUpload(req);
    if ("error" in up) return up.error;

    const ipHash = hashIp(clientIp(req));
    const store = getStore();
    if ((await store.countRecentByIp(ipHash, 60)) >= UPLOADS_PER_HOUR)
      return apiError(429, "RATE_LIMITED", `Too many events started from your network (max ${UPLOADS_PER_HOUR} per hour). Try again later or use /api/simulate.`);

    const parsed = await parseWorkbook(up.bytes);
    if (!parsed.ok) {
      // Nothing goes to guests. Tell the host by email if we have a usable host address and event ID.
      let hostNotification: Record<string, unknown> = {
        sent: false,
        reason: parsed.partialEvent.hostEmail ? "No usable event_id for the subject line" : "No valid host email in the file",
      };
      const { eventId, hostEmail } = parsed.partialEvent;
      if (eventId && hostEmail) {
        const mail = validationError(eventId, parsed.errors.map((e) => e.message));
        const r = await deliver(
          { id: `invalid-${randomUUID()}`, eventId, recipients: new Set([hostEmail]) },
          { id: "VALIDATION_ERROR:host:1", kind: "VALIDATION_ERROR", to: hostEmail, guestId: null, replyTo: null, createdAt: new Date().toISOString(), status: "QUEUED", statusDetail: null, sentAt: null, ...mail },
        );
        hostNotification = { sent: r.status === "SENT", status: r.status, detail: r.detail, to: maskEmail(hostEmail), subject: mail.subject, body: mail.body };
      }
      return apiError(422, "INVALID_WORKBOOK", `The guest list cannot be used (${parsed.errors.length} problem${parsed.errors.length > 1 ? "s" : ""}). No emails were sent to guests.`, {
        details: parsed.errors,
        warnings: parsed.warnings,
        guestEmailsSent: 0,
        hostNotification,
      });
    }

    const state = await createLiveEvent(parsed.event, parsed.guests, parsed.warnings, ipHash);
    let scheduler = "workflow";
    try {
      await start(eventLifecycle, [state.id]);
    } catch (err) {
      // The event still progresses: every status read advances it (lazy tick).
      console.error("[events] workflow start failed:", (err as Error).message);
      scheduler = "on-read (workflow unavailable)";
    }
    return NextResponse.json(
      {
        ok: true,
        id: state.id,
        eventId: state.event.eventId,
        eventName: state.event.eventName,
        guests: state.guests.length,
        venueCapacity: state.event.venueCapacity,
        startedAt: state.startedAt,
        closesAt: state.closesAt,
        warnings: state.warnings,
        scheduler,
        links: {
          dashboard: `/events/${state.id}`,
          status: `/api/events/${state.id}`,
          report: `/api/events/${state.id}/report`,
          replies: `/api/events/${state.id}/replies`,
        },
      },
      { status: 201 },
    );
  } catch (err) {
    console.error("[events] unexpected:", err);
    return apiError(500, "INTERNAL_ERROR", "Something went wrong while starting the event. Nothing was sent to guests.");
  }
}
