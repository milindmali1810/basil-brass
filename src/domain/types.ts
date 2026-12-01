// Core domain types. Pure data: everything here must be JSON-serialisable
// because the whole event state is persisted as one JSON document.

export type FinalStatus = "ATTENDING" | "DECLINED" | "WAITLISTED" | "NO_REPLY";

/** Live RSVP state of a guest while the window is open. */
export type RsvpState =
  | "AWAITING" // invited, no reply yet
  | "ATTENDING" // confirmed with a known party size
  | "DECLINED"
  | "OPTED_OUT" // asked not to be contacted; counts as not attending
  | "UNCLEAR"; // replied but intent/party size unknown

export interface DietaryCount {
  label: string; // canonical lowercase, e.g. "vegetarian", "jain"
  count: number;
}

export interface GuestInput {
  guestId: string;
  name: string;
  email: string;
  vip: boolean;
  row: number; // 1-based worksheet row, used for stable ordering
}

export interface EventInput {
  eventId: string; // e.g. "EV-01" — used in every subject
  eventName: string;
  venueCapacity: number;
  hostEmail: string;
  reminderGapMinutes: number;
  rsvpWindowMinutes: number;
}

export interface Guest extends GuestInput {
  token: string; // unguessable reply-routing token
  state: RsvpState;
  partySize: number | null; // includes the guest themself
  dietary: DietaryCount[];
  remindersSent: number;
  clarificationSent: boolean;
  doNotContact: boolean;
  confirmedAt: string | null; // ISO; priority key among non-VIPs
  lastReplyAt: string | null;
  note: string | null; // human-readable reason for the current state
  finalStatus: FinalStatus | null;
  finalSeats: number;
}

export type EmailKind =
  | "INVITATION"
  | "REMINDER"
  | "CLARIFICATION"
  | "WAITLIST"
  | "ESCALATION"
  | "FINAL_REPORT"
  | "VALIDATION_ERROR";

export type DeliveryStatus =
  | "QUEUED"
  | "SENDING"
  | "SENT" // accepted by the mail server
  | "RECORDED" // record-only mode: stored and shown, not delivered
  | "SKIPPED_RESERVED" // reserved/test domain (example.com, .test …) — undeliverable by definition
  | "SKIPPED_NOT_ALLOWED" // outside EMAIL_ALLOWLIST
  | "SKIPPED_CAP" // daily safety cap reached
  | "FAILED"
  | "UNKNOWN"; // crashed mid-send; never retried to avoid duplicates

export interface OutboxEmail {
  id: string; // deterministic: kind:guestId:seq — prevents duplicates
  kind: EmailKind;
  to: string;
  guestId: string | null; // null for host emails
  subject: string;
  body: string;
  replyTo: string | null;
  createdAt: string;
  status: DeliveryStatus;
  statusDetail: string | null;
  sentAt: string | null;
}

export interface AuditEntry {
  at: string;
  type: string;
  guestId?: string;
  detail: string;
}

export interface ReplyRecord {
  messageId: string;
  guestId: string;
  receivedAt: string;
  source: "email" | "simulated";
  text: string; // cleaned reply text (quotes stripped), truncated
  interpretation: Interpretation | null;
  outcome: string;
}

export type Intent = "ATTENDING" | "DECLINED" | "OPT_OUT" | "UNCLEAR";

export interface Interpretation {
  intent: Intent;
  partySize: number | null; // total seats incl. the guest; null if unknown
  dietary: DietaryCount[];
  evidence: string;
  engine: "ai" | "rules";
}

export type EventStatus = "OPEN" | "CLOSED";

export interface EventState {
  schemaVersion: 1;
  id: string; // internal UUID
  event: EventInput;
  status: EventStatus;
  startedAt: string;
  closesAt: string;
  closedAt: string | null;
  guests: Guest[];
  outbox: OutboxEmail[];
  replies: ReplyRecord[];
  audit: AuditEntry[];
  report: string | null;
  warnings: string[];
  mode: "live" | "simulation";
  inbox: { lastUid: number; lastPollAt: string | null; lastError: string | null; mailbox?: string };
}
