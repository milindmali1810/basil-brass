// Live event orchestration. Every entry point (workflow tick, page view, simulated reply) funnels
// through `tick`, which is idempotent: it re-reads state from Postgres, applies only what is due,
// claims queued emails atomically (so two concurrent ticks can never send the same email twice),
// delivers them, and records the outcome.
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { advance, applyReply, createEvent, nextWake } from "@/domain/engine";
import type { EventInput, EventState, GuestInput, Interpretation } from "@/domain/types";
import { interpretReply } from "./interpret";
import { contextFor, deliver, fetchReplies, mailConfigured, replyAddressFor, senderAddress } from "./mail";
import type { MatchContext } from "./reply-match";
import { getStore, mutate } from "./store";

export const GRACE_MS = 60_000; // replies received before the deadline but fetched slightly later still count
const POLL_MS = 60_000; // inbox poll cadence while the window is open
const STALE_SENDING_MS = 5 * 60_000;

export const newToken = () => randomBytes(9).toString("base64url").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 12).padEnd(12, "0");
export const hashIp = (ip: string) => createHash("sha256").update(`bb:${ip}`).digest("hex").slice(0, 32);

export async function createLiveEvent(event: EventInput, guests: GuestInput[], warnings: string[], ipHash: string | null): Promise<EventState> {
  const state = createEvent(event, guests, {
    id: randomUUID(),
    now: new Date(),
    newToken,
    replyToFor: replyAddressFor,
    warnings,
    mode: "live",
  });
  await getStore().create(state, ipHash);
  return state;
}

/** Deliver every email this caller managed to claim, then record results. */
async function deliverClaimed(id: string, state: EventState, ids: string[]) {
  if (!ids.length) return state;
  const results = new Map<string, Awaited<ReturnType<typeof deliver>>>();
  const ctx = contextFor(state);
  for (const eid of ids) {
    const e = state.outbox.find((x) => x.id === eid)!;
    results.set(eid, await deliver(ctx, e));
  }
  const saved = await mutate(id, (s) => {
    for (const [eid, r] of results) {
      const e = s.outbox.find((x) => x.id === eid);
      if (!e || e.status !== "SENDING") continue;
      Object.assign(e, { status: r.status, statusDetail: r.detail, sentAt: r.sentAt });
      s.audit.push({ at: new Date().toISOString(), type: `DELIVERY_${r.status}`, detail: `${e.subject} → ${e.to}${r.detail ? ` (${r.detail})` : ""}`, ...(e.guestId ? { guestId: e.guestId } : {}) });
    }
  });
  return saved?.state ?? state;
}

/** Claim QUEUED emails (QUEUED → SENDING) inside the same atomic write as the state change. */
function claimQueued(s: EventState): string[] {
  const now = Date.now();
  for (const e of s.outbox)
    if (e.status === "SENDING" && now - Date.parse(e.createdAt) > STALE_SENDING_MS)
      Object.assign(e, { status: "UNKNOWN", statusDetail: "Interrupted while sending; not retried to avoid a duplicate" });
  const claimed = s.outbox.filter((e) => e.status === "QUEUED");
  for (const e of claimed) e.status = "SENDING";
  return claimed.map((e) => e.id);
}

interface Inbound {
  messageId: string;
  guestId: string;
  text: string;
  receivedAt: Date;
  interp: Interpretation | null;
  source: "email" | "simulated";
}

export const matchContextFor = (s: EventState): MatchContext => ({
  eventUuid: s.id,
  eventId: s.event.eventId,
  self: senderAddress(),
  guests: s.guests.map((g) => ({ guestId: g.guestId, email: g.email, token: g.token })),
});

async function pollInbox(s: EventState): Promise<{ inbound: Inbound[]; lastUid: number; mailbox?: string; error: string | null }> {
  if (!mailConfigured() || s.status !== "OPEN") return { inbound: [], lastUid: s.inbox.lastUid, mailbox: s.inbox.mailbox, error: null };
  try {
    const { messages, maxUid, mailbox } = await fetchReplies(matchContextFor(s), { mailbox: s.inbox.mailbox, lastUid: s.inbox.lastUid }, new Date(s.startedAt));
    const seen = new Set(s.replies.map((r) => r.messageId));
    const inbound: Inbound[] = [];
    for (const m of messages.sort((a, b) => a.receivedAt.getTime() - b.receivedAt.getTime())) {
      const g = s.guests.find((x) => x.guestId === m.guestId);
      if (!g || seen.has(m.messageId)) continue;
      const interp = await interpretReply(m.text, { state: g.state, partySize: g.partySize }, { subject: m.subject, headers: m.headers, from: m.from });
      inbound.push({ messageId: m.messageId, guestId: g.guestId, text: m.text, receivedAt: m.receivedAt, interp, source: "email" });
    }
    return { inbound, lastUid: maxUid, mailbox, error: null };
  } catch (err) {
    console.error("[inbox] poll failed:", (err as Error).message);
    return { inbound: [], lastUid: s.inbox.lastUid, mailbox: s.inbox.mailbox, error: (err as Error).message.slice(0, 200) };
  }
}

export interface TickResult {
  state: EventState;
  nextWakeAt: number | null;
}

/** Advance one live event. Safe to call any number of times, from anywhere, concurrently. */
export async function tick(id: string, opts: { pollInbox?: boolean; extra?: Inbound[] } = {}): Promise<TickResult | null> {
  const row = await getStore().get(id);
  if (!row) return null;
  let state = row.state;
  const now0 = Date.now();
  const lastPoll = state.inbox.lastPollAt ? Date.parse(state.inbox.lastPollAt) : 0;
  const shouldPoll = (opts.pollInbox ?? true) && state.status === "OPEN" && now0 - lastPoll >= 20_000;
  const polled = shouldPoll ? await pollInbox(state) : null;
  const inbound = [...(polled?.inbound ?? []), ...(opts.extra ?? [])].sort((a, b) => a.receivedAt.getTime() - b.receivedAt.getTime());

  const hasWork =
    inbound.length > 0 || polled !== null || state.outbox.some((e) => e.status === "QUEUED" || e.status === "SENDING") || state.status === "OPEN";
  if (!hasWork) return { state, nextWakeAt: null };

  const saved = await mutate(id, (s) => {
    const now = new Date();
    if (polled)
      s.inbox = {
        lastUid: polled.mailbox === s.inbox.mailbox ? Math.max(s.inbox.lastUid, polled.lastUid) : polled.lastUid,
        lastPollAt: now.toISOString(),
        lastError: polled.error,
        mailbox: polled.mailbox,
      };
    // Advance reminders up to each reply's time first, so ordering is faithful.
    for (const m of inbound) {
      if (m.receivedAt.getTime() <= Date.parse(s.closesAt)) advance(s, new Date(Math.min(m.receivedAt.getTime(), now.getTime()) - 1), replyAddressFor, GRACE_MS);
      applyReply(s, m.guestId, m.interp, m.receivedAt, now, { messageId: m.messageId, source: m.source, text: m.text }, replyAddressFor);
    }
    advance(s, now, replyAddressFor, GRACE_MS);
    return claimQueued(s);
  });
  if (!saved) return null;
  state = await deliverClaimed(id, saved.state, saved.result);

  let wake = nextWake(state, new Date(), GRACE_MS)?.getTime() ?? null;
  if (wake !== null && mailConfigured() && state.status === "OPEN") wake = Math.min(wake, Date.now() + POLL_MS);
  return { state, nextWakeAt: wake };
}

/** "Reply as guest" — same pipeline as a real email reply, labelled as simulated. */
export async function simulatedReply(id: string, guestId: string, text: string): Promise<TickResult | { error: string } | null> {
  const row = await getStore().get(id);
  if (!row) return null;
  const g = row.state.guests.find((x) => x.guestId === guestId);
  if (!g) return { error: `Unknown guest ${guestId}` };
  const interp = await interpretReply(text, { state: g.state, partySize: g.partySize });
  return tick(id, {
    pollInbox: false,
    extra: [{ messageId: `sim-${randomUUID()}`, guestId, text, receivedAt: new Date(), interp, source: "simulated" }],
  });
}
