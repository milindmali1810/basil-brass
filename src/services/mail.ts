// Gmail transport (SMTP send) and inbox (IMAP read). Credentials come only from env vars.
// Every outgoing email passes a default-deny gate: the recipient must be the event's host or one
// of its guests; reserved/test domains are never contacted; optional allowlist; daily safety cap.
import nodemailer from "nodemailer";
import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import type { DeliveryStatus, EventState, OutboxEmail } from "@/domain/types";
import { getStore } from "./store";
import { matchReply, messageIdPart, type HeadInfo, type MatchBy, type MatchContext, type MatchResult } from "./reply-match";

const user = () => process.env.GMAIL_USER?.trim() ?? "";
const pass = () => (process.env.GMAIL_APP_PASSWORD ?? "").replace(/\s+/g, "");
export const mailConfigured = () => Boolean(user() && pass());

/** Reply-To address that routes a guest's reply back to them: you+bb-<token>@gmail.com */
export function replyAddressFor(token: string): string | null {
  if (!mailConfigured()) return null;
  const [local, domain] = user().split("@");
  return `${local}+bb-${token}@${domain}`;
}

// RFC 2606 / 6761 reserved names: mail there can never be delivered.
const RESERVED = /(^|\.)(example\.(com|net|org)|example|test|invalid|localhost|local)$/i;
export const isReservedDomain = (email: string) => RESERVED.test(email.split("@")[1] ?? "");

function allowlisted(email: string): boolean {
  const list = (process.env.EMAIL_ALLOWLIST ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!list.length) return true;
  const e = email.toLowerCase();
  return list.some((a) => (a.startsWith("@") ? e.endsWith(a) : e === a));
}

let transporter: ReturnType<typeof nodemailer.createTransport> | null = null;
const smtp = () =>
  (transporter ??= nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    pool: true,
    maxConnections: 2,
    auth: { user: user(), pass: pass() },
  }));

export interface DeliveryResult {
  status: DeliveryStatus;
  detail: string | null;
  sentAt: string | null;
}

export interface DeliveryContext {
  id: string;
  eventId: string;
  recipients: Set<string>; // the ONLY addresses this event may email (host + its guests)
}

export const contextFor = (s: EventState): DeliveryContext => ({
  id: s.id,
  eventId: s.event.eventId,
  recipients: new Set([s.event.hostEmail, ...s.guests.map((g) => g.email)]),
});

export async function deliver(ctx: DeliveryContext, e: OutboxEmail): Promise<DeliveryResult> {
  const now = new Date().toISOString();
  if (!ctx.recipients.has(e.to)) return { status: "FAILED", detail: "Blocked: recipient is not the host or a guest of this event", sentAt: null };
  if (!e.subject.startsWith(`[${ctx.eventId}]`)) return { status: "FAILED", detail: "Blocked: subject missing event ID", sentAt: null };
  if (isReservedDomain(e.to)) return { status: "SKIPPED_RESERVED", detail: "Reserved/test domain — cannot be delivered; recorded only", sentAt: null };
  if (!mailConfigured()) return { status: "RECORDED", detail: "Email delivery not configured — recorded only", sentAt: null };
  if (!allowlisted(e.to)) return { status: "SKIPPED_NOT_ALLOWED", detail: "Not on EMAIL_ALLOWLIST — recorded only", sentAt: null };
  const cap = Number(process.env.EMAIL_DAILY_CAP ?? 400);
  if (!(await getStore().reserveSend(cap))) return { status: "SKIPPED_CAP", detail: `Daily safety cap of ${cap} emails reached`, sentAt: null };
  try {
    const info = await smtp().sendMail({
      from: { name: "Basil & Brass Events", address: user() },
      to: e.to,
      subject: e.subject,
      text: e.body,
      replyTo: e.replyTo ?? undefined,
      messageId: `<${ctx.id}.${messageIdPart(e.id)}@basil-brass.app>`,
      headers: { "X-BB-Event": ctx.eventId, "X-Auto-Response-Suppress": "OOF, AutoReply" },
    });
    return { status: "SENT", detail: `Accepted by Gmail SMTP (${info.response?.slice(0, 60) ?? "ok"})`, sentAt: now };
  } catch (err) {
    return { status: "FAILED", detail: `SMTP error: ${(err as Error).message.slice(0, 200)}`, sentAt: null };
  }
}

let lastCheck: { at: number; result: { smtp: string; imap: string } } | null = null;

/** Log in to Gmail SMTP and IMAP without sending anything. Cached for 60 s. */
export async function checkMailLogin(): Promise<{ smtp: string; imap: string }> {
  if (!mailConfigured()) return { smtp: "not configured", imap: "not configured" };
  if (lastCheck && Date.now() - lastCheck.at < 60_000) return lastCheck.result;
  const result = { smtp: "ok", imap: "ok" };
  try {
    await smtp().verify();
  } catch (e) {
    result.smtp = `failed: ${(e as Error).message.slice(0, 120)}`;
  }
  const client = new ImapFlow({ host: "imap.gmail.com", port: 993, secure: true, auth: { user: user(), pass: pass() }, logger: false });
  try {
    await client.connect();
    await client.logout();
  } catch (e) {
    result.imap = `failed: ${(e as Error).message.slice(0, 120)}`;
  }
  lastCheck = { at: Date.now(), result };
  return result;
}

export interface InboundMessage {
  uid: number;
  messageId: string;
  guestId: string;
  matchedBy: MatchBy;
  from: string;
  subject: string;
  text: string;
  receivedAt: Date;
  headers: Record<string, string>;
}

export interface InboxCandidate {
  uid: number;
  date: string | null;
  from: string;
  to: string[];
  subject: string;
  result: MatchResult;
}

function headerValue(raw: Buffer | undefined, name: string): string {
  if (!raw) return "";
  const unfolded = raw.toString("utf8").replace(/\r?\n[ \t]+/g, " ");
  const m = unfolded.match(new RegExp(`^${name}:[ \\t]*(.*)$`, "im"));
  return m?.[1]?.trim() ?? "";
}

/**
 * Fetch inbox messages newer than `afterUid` (or since `since` on the first poll), decide which are
 * replies from this event's guests (see reply-match.ts), and download only those. Also returns every
 * candidate that mentions the event, with the reason it was or wasn't matched (for diagnostics).
 */
/** Gmail's "All Mail" (found by its special-use flag, so localised names work); falls back to INBOX.
 *  All Mail is needed because a reply you send to your own address from Gmail is filed under
 *  Sent/All Mail, never INBOX — and archived guest replies leave INBOX too. */
async function allMailPath(client: ImapFlow): Promise<string> {
  const boxes = await client.list();
  return boxes.find((b) => b.specialUse === String.raw`\All`)?.path ?? "INBOX";
}

export async function fetchReplies(
  ctx: MatchContext,
  cursor: { mailbox?: string; lastUid: number },
  since: Date,
): Promise<{ messages: InboundMessage[]; maxUid: number; mailbox: string; candidates: InboxCandidate[] }> {
  const client = new ImapFlow({ host: "imap.gmail.com", port: 993, secure: true, auth: { user: user(), pass: pass() }, logger: false });
  await client.connect();
  const mailbox = await allMailPath(client);
  const lock = await client.getMailboxLock(mailbox);
  // UIDs are per-mailbox: a cursor saved for another mailbox is meaningless here.
  const afterUid = cursor.mailbox === mailbox ? cursor.lastUid : 0;
  const messages: InboundMessage[] = [];
  const candidates: InboxCandidate[] = [];
  let maxUid = afterUid;
  try {
    // IMAP SINCE is day-granular; only envelopes + threading headers are fetched for matching.
    const query = afterUid > 0 ? { uid: `${afterUid + 1}:*` } : { since: new Date(since.getTime() - 86_400_000) };
    const uids = ((await client.search(query, { uid: true })) || []).filter((u) => u > afterUid);
    if (!uids.length) return { messages, maxUid, mailbox, candidates };
    const heads = await client.fetchAll(uids, { uid: true, envelope: true, internalDate: true, headers: ["references", "delivered-to"] }, { uid: true });
    const wanted: { uid: number; guestId: string; by: MatchBy }[] = [];
    for (const m of heads) {
      maxUid = Math.max(maxUid, m.uid);
      const env = m.envelope;
      const addr = (list?: { address?: string }[]) => (list ?? []).map((a) => (a.address ?? "").toLowerCase()).filter(Boolean);
      const head: HeadInfo = {
        messageId: env?.messageId ?? "",
        from: addr(env?.from)[0] ?? "",
        to: [...addr(env?.to), ...addr(env?.cc), headerValue(m.headers, "delivered-to").toLowerCase()].filter(Boolean),
        subject: env?.subject ?? "",
        inReplyTo: env?.inReplyTo ?? "",
        references: headerValue(m.headers, "references"),
      };
      const result = matchReply(head, ctx);
      if (result.guestId) wanted.push({ uid: m.uid, guestId: result.guestId, by: result.by });
      const guestEmails = new Set(ctx.guests.map((g) => g.email));
      const involvesGuest = guestEmails.has(head.from) || head.to.some((a) => guestEmails.has(a) || /\+bb-/.test(a));
      if (result.guestId || head.subject.includes(`[${ctx.eventId}]`) || involvesGuest)
        candidates.push({
          uid: m.uid,
          date: m.internalDate ? new Date(m.internalDate).toISOString() : null,
          from: head.from,
          to: head.to,
          subject: head.subject,
          result,
        });
    }
    for (const w of wanted) {
      const msg = await client.fetchOne(String(w.uid), { source: true, internalDate: true }, { uid: true });
      if (!msg || !msg.source) continue;
      const parsed = await simpleParser(msg.source);
      const headers: Record<string, string> = {};
      for (const [k, v] of parsed.headers) headers[k.toLowerCase()] = typeof v === "string" ? v : JSON.stringify(v);
      const internal = msg.internalDate instanceof Date ? msg.internalDate : new Date(msg.internalDate ?? Date.now());
      messages.push({
        uid: w.uid,
        messageId: parsed.messageId ?? `uid-${w.uid}`,
        guestId: w.guestId,
        matchedBy: w.by,
        from: parsed.from?.value?.[0]?.address?.toLowerCase() ?? "",
        subject: parsed.subject ?? "",
        text: parsed.text ?? "",
        receivedAt: internal,
        headers,
      });
    }
  } finally {
    lock.release();
    await client.logout().catch(() => undefined);
  }
  return { messages, maxUid, mailbox, candidates };
}

/** The address emails are sent from (used to recognise the organiser's own test replies). */
export const senderAddress = () => user().toLowerCase();
