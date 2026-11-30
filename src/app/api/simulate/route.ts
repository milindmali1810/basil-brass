// POST /api/simulate — run a complete event instantly on a simulated clock.
// Input: multipart/form-data with "file" (the workbook) and optional "replies" (JSON array of
// {guestId, text, atMinute}). Output: the exact final report and every email the system would send.
// Same engine and interpreter as live mode; nothing is delivered.
import { NextResponse } from "next/server";
import { parseWorkbook } from "@/domain/workbook";
import { simulateEvent, type ScriptedReply } from "@/domain/simulate";
import { validationError } from "@/domain/emails";
import { interpretReply } from "@/services/interpret";
import { apiError, MAX_UPLOAD_BYTES, readUpload } from "@/lib/http";

export const runtime = "nodejs";
export const maxDuration = 300;

const MAX_REPLIES = 300;

function parseReplies(raw: FormDataEntryValue | null): ScriptedReply[] | string {
  if (raw === null || raw === "") return [];
  let data: unknown;
  try {
    data = JSON.parse(String(raw));
  } catch {
    return '"replies" must be a JSON array like [{"guestId":"G001","text":"Yes, with my wife","atMinute":5}]';
  }
  if (!Array.isArray(data)) return '"replies" must be a JSON array.';
  if (data.length > MAX_REPLIES) return `At most ${MAX_REPLIES} replies per simulation.`;
  const out: ScriptedReply[] = [];
  for (const [i, r] of data.entries()) {
    const o = r as Record<string, unknown>;
    const guestId = typeof o.guestId === "string" ? o.guestId.trim() : typeof o.guest_id === "string" ? o.guest_id.trim() : "";
    const text = typeof o.text === "string" ? o.text : typeof o.reply === "string" ? o.reply : "";
    const atMinute = Number(o.atMinute ?? o.at_minute ?? o.minute ?? 0);
    if (!guestId || !text.trim()) return `Reply #${i + 1} needs "guestId" and "text".`;
    if (!Number.isFinite(atMinute) || atMinute < 0) return `Reply #${i + 1}: "atMinute" must be a number ≥ 0.`;
    if (text.length > 4000) return `Reply #${i + 1} is longer than 4000 characters.`;
    out.push({ guestId, text, atMinute });
  }
  return out;
}

/** Accepts multipart (file + replies) or JSON ({ workbook: "<base64 .xlsx>", replies: [...] }). */
async function readInput(req: Request): Promise<{ bytes: Uint8Array; replies: ScriptedReply[] } | { error: Response }> {
  if ((req.headers.get("content-type") ?? "").includes("application/json")) {
    let body: { workbook?: unknown; file?: unknown; replies?: unknown };
    try {
      body = await req.json();
    } catch {
      return { error: apiError(400, "BAD_REQUEST", "Body is not valid JSON.") };
    }
    const b64 = typeof body.workbook === "string" ? body.workbook : typeof body.file === "string" ? body.file : "";
    if (!b64) return { error: apiError(400, "NO_FILE", 'Send {"workbook": "<base64 of the .xlsx>", "replies": [...]}, or use multipart/form-data.') };
    const bytes = Uint8Array.from(Buffer.from(b64.replace(/^data:[^,]*,/, ""), "base64"));
    if (bytes.length > MAX_UPLOAD_BYTES) return { error: apiError(413, "FILE_TOO_LARGE", "The file is larger than 2 MB.") };
    const replies = parseReplies(body.replies === undefined ? null : JSON.stringify(body.replies));
    if (typeof replies === "string") return { error: apiError(400, "INVALID_REPLIES", replies) };
    return { bytes, replies };
  }
  const up = await readUpload(req);
  if ("error" in up) return up;
  const replies = parseReplies(up.form.get("replies"));
  if (typeof replies === "string") return { error: apiError(400, "INVALID_REPLIES", replies) };
  return { bytes: up.bytes, replies };
}

export function GET() {
  return apiError(405, "METHOD_NOT_ALLOWED", "Use POST.", {
    usage: {
      multipart: 'file=@guests.xlsx, replies=[{"guestId":"G001","text":"Yes, with my wife","atMinute":5}]',
      json: '{"workbook":"<base64 .xlsx>","replies":[{"guestId":"G001","text":"Yes","atMinute":5}]}',
    },
  });
}

export async function POST(req: Request) {
  try {
    const input = await readInput(req);
    if ("error" in input) return input.error;
    const { replies } = input;

    const parsed = await parseWorkbook(input.bytes);
    if (!parsed.ok) {
      const { eventId, hostEmail } = parsed.partialEvent;
      return apiError(422, "INVALID_WORKBOOK", `The guest list cannot be used (${parsed.errors.length} problem${parsed.errors.length > 1 ? "s" : ""}). No emails were sent to guests.`, {
        details: parsed.errors,
        warnings: parsed.warnings,
        guestEmailsSent: 0,
        hostNotification:
          eventId && hostEmail
            ? { sent: false, status: "RECORDED", to: hostEmail, ...validationError(eventId, parsed.errors.map((e) => e.message)) }
            : { sent: false, reason: hostEmail ? "No usable event_id for the subject line" : "No valid host email in the file" },
      });
    }

    const s = await simulateEvent(parsed.event, parsed.guests, replies, (text, g) => interpretReply(text, { state: g.state, partySize: g.partySize }), {
      warnings: parsed.warnings,
    });
    const minute = (iso: string) => Math.round((Date.parse(iso) - Date.parse(s.startedAt)) / 60_000);
    return NextResponse.json({
      ok: true,
      mode: "simulation",
      eventId: s.event.eventId,
      event: s.event,
      warnings: s.warnings,
      finalReport: { to: s.event.hostEmail, subject: `[${s.event.eventId}] Final headcount`, body: s.report },
      report: s.report,
      totalHeadcount: s.guests.reduce((n, g) => n + g.finalSeats, 0),
      guests: s.guests.map((g) => ({
        guestId: g.guestId,
        name: g.name,
        vip: g.vip,
        finalStatus: g.finalStatus,
        seats: g.finalSeats,
        partySize: g.partySize,
        dietary: g.dietary,
        remindersSent: g.remindersSent,
        clarificationSent: g.clarificationSent,
        note: g.note,
      })),
      emails: s.outbox.map((e) => ({ atMinute: minute(e.createdAt), kind: e.kind, to: e.to, guestId: e.guestId, subject: e.subject, body: e.body })),
      replies: s.replies.map((r) => ({ atMinute: minute(r.receivedAt), guestId: r.guestId, text: r.text, interpretation: r.interpretation, outcome: r.outcome })),
    });
  } catch (err) {
    console.error("[simulate]", err);
    return apiError(500, "INTERNAL_ERROR", "The simulation failed unexpectedly.");
  }
}
