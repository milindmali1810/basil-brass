// The deterministic RSVP engine. AI never runs here: it only receives an already-validated
// Interpretation. All functions mutate the EventState passed in; callers own cloning/persistence.
// Time is always passed in explicitly so the same code runs live and on a simulated clock.
import * as T from "./emails";
import { normaliseDietary } from "./dietary";
import type { EmailKind, EventInput, EventState, FinalStatus, Guest, GuestInput, Interpretation, ReplyRecord } from "./types";

const MIN = 60_000;
export const MAX_REMINDERS = 2;

export interface CreateOptions {
  id: string;
  now: Date;
  newToken: () => string;
  replyToFor: (token: string) => string | null;
  warnings?: string[];
  mode?: "live" | "simulation";
}

function audit(s: EventState, at: Date, type: string, detail: string, guestId?: string) {
  s.audit.push({ at: at.toISOString(), type, detail, ...(guestId ? { guestId } : {}) });
}

function queue(
  s: EventState,
  now: Date,
  kind: EmailKind,
  to: string,
  guest: Guest | null,
  mail: { subject: string; body: string },
  replyTo: string | null,
) {
  const seq = s.outbox.filter((e) => e.kind === kind && e.guestId === (guest?.guestId ?? null)).length + 1;
  s.outbox.push({
    id: `${kind}:${guest?.guestId ?? "host"}:${seq}`,
    kind,
    to,
    guestId: guest?.guestId ?? null,
    subject: mail.subject,
    body: mail.body,
    replyTo,
    createdAt: now.toISOString(),
    status: "QUEUED",
    statusDetail: null,
    sentAt: null,
  });
  audit(s, now, `EMAIL_${kind}`, `Queued "${mail.subject}" to ${to}`, guest?.guestId);
}

/** May this guest receive any further email? (decline / opt-out suppression, default-deny) */
export function contactable(g: Guest): boolean {
  return !g.doNotContact && g.state !== "DECLINED" && g.state !== "OPTED_OUT";
}

export function createEvent(event: EventInput, guestInputs: GuestInput[], o: CreateOptions): EventState {
  const startedAt = o.now;
  const closesAt = new Date(startedAt.getTime() + event.rsvpWindowMinutes * MIN);
  const s: EventState = {
    schemaVersion: 1,
    id: o.id,
    event,
    status: "OPEN",
    startedAt: startedAt.toISOString(),
    closesAt: closesAt.toISOString(),
    closedAt: null,
    guests: guestInputs.map((g) => ({
      ...g,
      token: o.newToken(),
      state: "AWAITING",
      partySize: null,
      dietary: [],
      remindersSent: 0,
      clarificationSent: false,
      doNotContact: false,
      confirmedAt: null,
      lastReplyAt: null,
      note: null,
      finalStatus: null,
      finalSeats: 0,
    })),
    outbox: [],
    replies: [],
    audit: [],
    report: null,
    warnings: o.warnings ?? [],
    mode: o.mode ?? "simulation",
    inbox: { lastUid: 0, lastPollAt: null, lastError: null },
  };
  audit(s, startedAt, "EVENT_CREATED", `${guestInputs.length} guests, capacity ${event.venueCapacity}, window closes ${s.closesAt}`);
  for (const g of s.guests) queue(s, startedAt, "INVITATION", g.email, g, T.invitation(s, g), o.replyToFor(g.token));
  return s;
}

/** Times at which reminders become due (only those strictly before the window closes). */
export function reminderTimes(s: EventState): Date[] {
  const start = Date.parse(s.startedAt);
  const close = Date.parse(s.closesAt);
  const out: Date[] = [];
  for (let k = 1; k <= MAX_REMINDERS; k++) {
    const t = start + k * s.event.reminderGapMinutes * MIN;
    if (t < close) out.push(new Date(t));
  }
  return out;
}

/**
 * Advance the clock: send reminders that are due and close the window when it is over.
 * `graceMs` lets replies received just before the deadline (but fetched later) still count.
 */
export function advance(s: EventState, now: Date, replyToFor: (token: string) => string | null, graceMs = 0) {
  if (s.status === "CLOSED") return;
  const close = Date.parse(s.closesAt);
  if (now.getTime() < close) {
    const due = reminderTimes(s).filter((t) => t.getTime() <= now.getTime()).length;
    for (const g of s.guests) {
      if (g.state !== "AWAITING" || !contactable(g)) continue;
      if (g.remindersSent < due && g.remindersSent < MAX_REMINDERS) {
        g.remindersSent += 1;
        queue(s, now, "REMINDER", g.email, g, T.reminder(s, g, g.remindersSent), replyToFor(g.token));
      }
    }
    return;
  }
  if (now.getTime() >= close + graceMs) closeEvent(s, now);
}

/** When should the scheduler wake up next? null once closed. */
export function nextWake(s: EventState, now: Date, graceMs = 0): Date | null {
  if (s.status === "CLOSED") return null;
  const future = reminderTimes(s)
    .map((t) => t.getTime())
    .filter((t) => t > now.getTime());
  future.push(Date.parse(s.closesAt) + graceMs);
  return new Date(Math.max(now.getTime(), Math.min(...future)));
}

export interface ReplyMeta {
  messageId: string;
  source: "email" | "simulated";
  text: string;
}

/** Apply one interpreted guest reply. Returns a short outcome description. */
export function applyReply(
  s: EventState,
  guestId: string,
  interp: Interpretation | null,
  receivedAt: Date,
  now: Date,
  meta: ReplyMeta,
  replyToFor: (token: string) => string | null,
): string {
  const record = (outcome: string) => {
    const r: ReplyRecord = {
      messageId: meta.messageId,
      guestId,
      receivedAt: receivedAt.toISOString(),
      source: meta.source,
      text: meta.text.slice(0, 2000),
      interpretation: interp,
      outcome,
    };
    s.replies.push(r);
    audit(s, now, "REPLY", outcome, guestId);
    return outcome;
  };

  if (s.replies.some((r) => r.messageId === meta.messageId)) return "duplicate message ignored";
  const g = s.guests.find((x) => x.guestId === guestId);
  if (!g) return record("ignored: unknown guest");
  if (s.status === "CLOSED" || receivedAt.getTime() > Date.parse(s.closesAt))
    return record("ignored: received after the RSVP window closed");
  if (!interp) return record("ignored: not an RSVP (automatic reply or empty message)");

  g.lastReplyAt = receivedAt.toISOString();
  const at = receivedAt.toISOString();
  const dietary = normaliseDietary(interp.dietary, interp.partySize ?? g.partySize);

  switch (interp.intent) {
    case "OPT_OUT":
      Object.assign(g, { state: "OPTED_OUT", doNotContact: true, confirmedAt: null, note: "Asked not to be contacted" });
      return record("opted out — no further emails");
    case "DECLINED":
      Object.assign(g, { state: "DECLINED", confirmedAt: null, note: "Declined" });
      return record("declined — no further emails");
    case "ATTENDING":
      if (interp.partySize && interp.partySize >= 1) {
        if (g.state !== "ATTENDING") g.confirmedAt = at;
        g.state = "ATTENDING";
        g.partySize = interp.partySize;
        if (dietary.length) g.dietary = dietary;
        else g.dietary = normaliseDietary(g.dietary, g.partySize);
        g.note = `Attending, party of ${g.partySize}`;
        return record(`attending, party of ${g.partySize}`);
      }
      return unclear("you said you're coming, but we couldn't tell how many people will be in your party.");
    case "UNCLEAR":
    default:
      return unclear("we couldn't tell whether you will attend.");
  }

  function unclear(reason: string): string {
    if (dietary.length) g!.dietary = dietary;
    if (!g!.clarificationSent && contactable(g!)) {
      g!.clarificationSent = true;
      if (g!.state !== "ATTENDING") g!.state = "UNCLEAR";
      g!.note = "Unclear reply — clarification sent";
      queue(s, now, "CLARIFICATION", g!.email, g!, T.clarification(s, g!, reason), replyToFor(g!.token));
      return record("unclear — clarification email sent (1 of 1)");
    }
    if (g!.state === "ATTENDING") return record("unclear update — previous confirmation kept");
    Object.assign(g!, { state: "DECLINED", confirmedAt: null, note: "Still unclear after clarification — counted as not attending" });
    return record("still unclear after clarification — counted as not attending");
  }
}

/** Deterministic seat allocation: VIPs first, then by confirmation time, then sheet order; whole parties, greedy first-fit. */
export function allocate(guests: Guest[], capacity: number): Map<string, number> {
  const seated = new Map<string, number>();
  const candidates = guests
    .filter((g) => g.state === "ATTENDING" && (g.partySize ?? 0) >= 1)
    .sort(
      (a, b) =>
        Number(b.vip) - Number(a.vip) ||
        Date.parse(a.confirmedAt ?? "") - Date.parse(b.confirmedAt ?? "") ||
        a.row - b.row,
    );
  let remaining = capacity;
  for (const g of candidates) {
    if (g.partySize! <= remaining) {
      seated.set(g.guestId, g.partySize!);
      remaining -= g.partySize!;
    }
  }
  return seated;
}

export function buildReport(s: EventState): string {
  const lines = [...s.guests].sort((a, b) => a.row - b.row).map((g) => `${g.guestId} | ${g.finalStatus} | ${g.finalSeats}`);
  const total = s.guests.reduce((n, g) => n + g.finalSeats, 0);
  const diet = new Map<string, number>();
  for (const g of s.guests) if (g.finalStatus === "ATTENDING") for (const d of g.dietary) diet.set(d.label, (diet.get(d.label) ?? 0) + d.count);
  const dietLines = [...diet.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([l, c]) => `${l}: ${c}`);
  return [
    ...lines,
    "",
    `Total headcount: ${total}`,
    dietLines.length ? "Dietary requirements:" : "Dietary requirements: none",
    ...dietLines,
  ].join("\n");
}

export function closeEvent(s: EventState, now: Date) {
  if (s.status === "CLOSED") return;
  const seats = allocate(s.guests, s.event.venueCapacity);
  for (const g of s.guests) {
    let status: FinalStatus;
    if (g.state === "ATTENDING") status = seats.has(g.guestId) ? "ATTENDING" : "WAITLISTED";
    else if (g.state === "AWAITING") status = "NO_REPLY";
    else {
      if (g.state === "UNCLEAR") g.note = "Still unclear at close — counted as not attending";
      status = "DECLINED";
    }
    g.finalStatus = status;
    g.finalSeats = status === "ATTENDING" ? seats.get(g.guestId)! : 0;
  }
  s.status = "CLOSED";
  s.closedAt = now.toISOString();
  const total = s.guests.reduce((n, g) => n + g.finalSeats, 0);
  if (total > s.event.venueCapacity) throw new Error("Invariant violated: capacity exceeded"); // never expected
  audit(s, now, "WINDOW_CLOSED", `Allocated ${total}/${s.event.venueCapacity} seats`);

  // 1) VIPs who never replied → host hears straight away (separate email each).
  for (const g of s.guests.filter((x) => x.vip && x.finalStatus === "NO_REPLY"))
    queue(s, now, "ESCALATION", s.event.hostEmail, g, T.escalation(s, g), null);
  // 2) Waitlisted guests are told clearly (unless they asked not to be contacted).
  for (const g of s.guests.filter((x) => x.finalStatus === "WAITLISTED"))
    if (!g.doNotContact) queue(s, now, "WAITLIST", g.email, g, T.waitlist(s, g), null);
  // 3) Exactly one final report to the host.
  s.report = buildReport(s);
  queue(s, now, "FINAL_REPORT", s.event.hostEmail, null, T.finalReport(s, s.report), null);
}
