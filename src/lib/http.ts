import { NextResponse } from "next/server";
import type { EventState, OutboxEmail } from "@/domain/types";
import { allocate, reminderTimes } from "@/domain/engine";

export function apiError(status: number, code: string, message: string, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ ok: false, error: { code, message, ...extra } }, { status });
}

export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
}

export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

/** Read the uploaded workbook from multipart form data (field "file", or the first file part). */
export async function readUpload(req: Request): Promise<{ bytes: Uint8Array; form: FormData } | { error: Response }> {
  const ct = req.headers.get("content-type") ?? "";
  if (!ct.includes("multipart/form-data"))
    return { error: apiError(415, "UNSUPPORTED_MEDIA_TYPE", 'Send the workbook as multipart/form-data with a "file" field.') };
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_UPLOAD_BYTES + 64_000) return { error: apiError(413, "FILE_TOO_LARGE", "The file is larger than 2 MB.") };
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return { error: apiError(400, "BAD_REQUEST", "Could not read the uploaded form data.") };
  }
  const file = (form.get("file") ?? [...form.values()].find((v) => typeof v !== "string")) as File | null;
  if (!file || typeof file === "string") return { error: apiError(400, "NO_FILE", 'No file uploaded. Use the form field "file".') };
  if (file.size === 0) return { error: apiError(422, "INVALID_WORKBOOK", "The uploaded file is empty.", { details: [{ code: "FILE_UNREADABLE", message: "The uploaded file is empty." }] }) };
  if (file.size > MAX_UPLOAD_BYTES) return { error: apiError(413, "FILE_TOO_LARGE", "The file is larger than 2 MB.") };
  return { bytes: new Uint8Array(await file.arrayBuffer()), form };
}

export const maskEmail = (e: string) => {
  const [l, d] = e.split("@");
  return l && d ? `${l.slice(0, 2)}${"•".repeat(Math.max(1, Math.min(6, l.length - 2)))}@${d}` : e;
};

const publicEmail = (e: OutboxEmail) => ({
  id: e.id,
  kind: e.kind,
  to: maskEmail(e.to),
  guestId: e.guestId,
  subject: e.subject,
  body: e.body.replace(/\b[\w.+-]+@[\w-]+(\.[\w-]+)+/g, (m) => maskEmail(m)),
  status: e.status,
  statusDetail: e.statusDetail,
  createdAt: e.createdAt,
  sentAt: e.sentAt,
});

/** Public view of an event: no reply tokens, emails masked. */
export function publicEvent(s: EventState) {
  const count = (pred: (g: EventState["guests"][number]) => boolean) => s.guests.filter(pred).length;
  const closed = s.status === "CLOSED";
  // Live projection = exactly what the final allocation would be if the window closed now.
  const projected = closed ? null : allocate(s.guests, s.event.venueCapacity);
  const seated = (g: EventState["guests"][number]) => (closed ? g.finalStatus === "ATTENDING" : projected!.has(g.guestId));
  const people = closed ? s.guests.reduce((n, g) => n + g.finalSeats, 0) : [...projected!.values()].reduce((a, b) => a + b, 0);
  const requested = s.guests.reduce((n, g) => n + (g.state === "ATTENDING" ? (g.partySize ?? 0) : 0), 0);
  const diet = new Map<string, number>();
  for (const g of s.guests) if (seated(g)) for (const d of g.dietary) diet.set(d.label, (diet.get(d.label) ?? 0) + d.count);
  const nextReminder = closed ? null : (reminderTimes(s).find((t) => t.getTime() > Date.now()) ?? null);
  return {
    id: s.id,
    mode: s.mode,
    status: s.status,
    event: { ...s.event, hostEmail: maskEmail(s.event.hostEmail) },
    startedAt: s.startedAt,
    closesAt: s.closesAt,
    closedAt: s.closedAt,
    serverTime: new Date().toISOString(),
    warnings: s.warnings,
    summary: {
      guests: s.guests.length,
      vips: count((g) => g.vip),
      awaiting: count((g) => (closed ? g.finalStatus === "NO_REPLY" : g.state === "AWAITING")),
      attending: count((g) => (closed ? g.finalStatus === "ATTENDING" : g.state === "ATTENDING")),
      waitlisted: count((g) => g.finalStatus === "WAITLISTED"),
      requestedSeats: s.guests.reduce((n, g) => n + (g.state === "ATTENDING" ? (g.partySize ?? 0) : 0), 0),
      declined: count((g) => (closed ? g.finalStatus === "DECLINED" : g.state === "DECLINED" || g.state === "OPTED_OUT")),
      unclear: closed ? 0 : count((g) => g.state === "UNCLEAR"),
      emailsSent: s.outbox.filter((e) => e.status === "SENT").length,
      emailsRecorded: s.outbox.length,
      finalHeadcount: s.status === "CLOSED" ? s.guests.reduce((n, g) => n + g.finalSeats, 0) : null,
    },
    headcount: {
      final: closed,
      people, // seated people incl. plus-ones (final, or projected if the window closed now)
      capacity: s.event.venueCapacity,
      requested, // everyone who said yes, before applying capacity
      overflowPeople: Math.max(0, requested - people),
      partiesSeated: count(seated),
      partiesWaitlisted: count((g) => (closed ? g.finalStatus === "WAITLISTED" : g.state === "ATTENDING" && !projected!.has(g.guestId))),
      dietary: [...diet.entries()].sort((a, b) => b[1] - a[1]).map(([label, n]) => ({ label, count: n })),
      nextReminderAt: nextReminder?.toISOString() ?? null,
      reportSentAt: s.outbox.find((e) => e.kind === "FINAL_REPORT")?.sentAt ?? null,
      reportStatus: s.outbox.find((e) => e.kind === "FINAL_REPORT")?.status ?? null,
    },
    guests: s.guests.map((g) => ({
      guestId: g.guestId,
      projectedSeated: !closed && g.state === "ATTENDING" ? projected!.has(g.guestId) : null,
      lastReply: [...s.replies].reverse().find((r) => r.guestId === g.guestId)?.text.slice(0, 160) ?? null,
      name: g.name,
      email: maskEmail(g.email),
      vip: g.vip,
      state: g.state,
      partySize: g.partySize,
      dietary: g.dietary,
      remindersSent: g.remindersSent,
      clarificationSent: g.clarificationSent,
      doNotContact: g.doNotContact,
      confirmedAt: g.confirmedAt,
      lastReplyAt: g.lastReplyAt,
      note: g.note,
      finalStatus: g.finalStatus,
      finalSeats: g.finalSeats,
    })),
    outbox: s.outbox.map(publicEmail),
    replies: s.replies.map((r) => ({ ...r, messageId: undefined })),
    audit: s.audit.slice(-300),
    inbox: { lastPollAt: s.inbox.lastPollAt, lastError: s.inbox.lastError },
    report: s.report,
  };
}
