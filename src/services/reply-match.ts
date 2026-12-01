// Decide which guest (if any) an inbox message is a reply from. Pure — unit-tested without a mailbox.
// Strategies, most reliable first:
//   1. reply-address: sent to our per-guest Reply-To (you+bb-<token>@gmail.com)
//   2. thread:        In-Reply-To / References point at one of our own outgoing Message-IDs
//   3. sender:        From is a guest of this event and the subject carries "[EVENT_ID]"
//   4. self-test:     organiser replying from their own address to a guest alias ("Re: [EVENT_ID] …").
//                     Gmail sends a reply to your own message to the original recipient, ignoring Reply-To.

export interface MatchGuest {
  guestId: string;
  email: string;
  token: string;
}

export interface MatchContext {
  eventUuid: string; // internal id, embedded in our outgoing Message-IDs
  eventId: string; // e.g. EV-01, carried in subjects
  self: string; // the sending Gmail address
  guests: MatchGuest[];
}

export interface HeadInfo {
  messageId: string;
  from: string;
  to: string[]; // To + Cc + Delivered-To
  subject: string;
  inReplyTo: string;
  references: string;
}

export type MatchBy = "reply-address" | "thread" | "sender" | "self-test";
export type MatchResult = { guestId: string; by: MatchBy } | { guestId: null; reason: string };

const OUR_DOMAIN = "@basil-brass.app>";
const REPLY_SUBJECT = /^\s*((re|aw|sv|antw|r)\s*(\[\d+\])?\s*:\s*)+/i;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export const messageIdPart = (outboxId: string) => outboxId.replace(/[^A-Za-z0-9.-]/g, "-");

export function matchReply(h: HeadInfo, ctx: MatchContext): MatchResult {
  const self = ctx.self.toLowerCase();
  const from = h.from.toLowerCase();
  const to = h.to.map((a) => a.toLowerCase());
  const isReply = REPLY_SUBJECT.test(h.subject);

  if (h.messageId.trim().toLowerCase().endsWith(OUR_DOMAIN)) return { guestId: null, reason: "our own outgoing email" };

  // 1. Per-guest reply address
  for (const a of to) {
    const token = a.match(/\+bb-([a-z0-9]+)@/)?.[1];
    const g = token ? ctx.guests.find((x) => x.token === token) : undefined;
    if (g) return { guestId: g.guestId, by: "reply-address" };
  }

  // 2. Threading headers referencing one of our emails for this event: <uuid.KIND-GUEST-N@basil-brass.app>
  const refs = `${h.inReplyTo} ${h.references}`;
  const re = new RegExp(`<${esc(ctx.eventUuid)}\\.[A-Z_]+-(.+?)-\\d+@basil-brass\\.app>`, "gi");
  for (const m of refs.matchAll(re)) {
    const g = ctx.guests.find((x) => messageIdPart(x.guestId) === m[1]);
    if (g) return { guestId: g.guestId, by: "thread" };
  }

  if (!h.subject.includes(`[${ctx.eventId}]`)) return { guestId: null, reason: "not about this event" };

  // 3. A guest writing from their own address
  if (from !== self) {
    const g = ctx.guests.find((x) => x.email === from);
    return g ? { guestId: g.guestId, by: "sender" } : { guestId: null, reason: "sender is not a guest of this event" };
  }

  // 4. Organiser testing with their own aliases: a reply ("Re: …") from self to a guest address
  if (!isReply) return { guestId: null, reason: "our own outgoing email" };
  const g = ctx.guests.find((x) => to.includes(x.email));
  return g ? { guestId: g.guestId, by: "self-test" } : { guestId: null, reason: "reply is not addressed to a guest of this event" };
}
