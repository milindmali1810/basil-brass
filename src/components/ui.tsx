import type { ReactNode } from "react";

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-line bg-surface shadow-sm ${className}`}>{children}</section>;
}

export function CardHeader({ title, subtitle, right }: { title: string; subtitle?: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
      <div>
        <h2 className="font-semibold text-ink">{title}</h2>
        {subtitle && <p className="text-sm text-muted mt-0.5">{subtitle}</p>}
      </div>
      {right}
    </div>
  );
}

const TONES: Record<string, string> = {
  green: "bg-basil-50 text-basil-700 ring-basil-200",
  brass: "bg-brass-50 text-brass-600 ring-brass-100",
  red: "bg-red-50 text-red-700 ring-red-200",
  gray: "bg-stone-100 text-stone-700 ring-stone-200",
  blue: "bg-sky-50 text-sky-800 ring-sky-200",
};

export function Badge({ tone = "gray", children }: { tone?: keyof typeof TONES | string; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${TONES[tone] ?? TONES.gray}`}>
      {children}
    </span>
  );
}

const STATE_TONE: Record<string, string> = {
  ATTENDING: "green",
  DECLINED: "red",
  OPTED_OUT: "red",
  WAITLISTED: "brass",
  NO_REPLY: "gray",
  AWAITING: "gray",
  UNCLEAR: "blue",
};
const STATE_LABEL: Record<string, string> = { AWAITING: "Awaiting reply", OPTED_OUT: "Opted out", NO_REPLY: "No reply", UNCLEAR: "Unclear" };

export function StatusBadge({ value }: { value: string }) {
  return <Badge tone={STATE_TONE[value] ?? "gray"}>{STATE_LABEL[value] ?? value.charAt(0) + value.slice(1).toLowerCase()}</Badge>;
}

const DELIVERY_TONE: Record<string, string> = {
  SENT: "green",
  RECORDED: "gray",
  SKIPPED_RESERVED: "gray",
  SKIPPED_NOT_ALLOWED: "gray",
  QUEUED: "blue",
  SENDING: "blue",
  SKIPPED_CAP: "brass",
  FAILED: "red",
  UNKNOWN: "brass",
};
// Honest delivery wording: SENT means Gmail accepted it — inbox delivery is not observable.
const DELIVERY_LABEL: Record<string, string> = {
  SENT: "Accepted by Gmail",
  RECORDED: "Not sent · email off",
  SKIPPED_RESERVED: "Not sent · test address",
  SKIPPED_NOT_ALLOWED: "Not sent · not allowed",
  SKIPPED_CAP: "Not sent · daily limit",
  QUEUED: "Queued",
  SENDING: "Sending",
  FAILED: "Failed",
  UNKNOWN: "Unknown",
};
export function DeliveryBadge({ value }: { value: string }) {
  return <Badge tone={DELIVERY_TONE[value] ?? "gray"}>{DELIVERY_LABEL[value] ?? value}</Badge>;
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-surface px-4 py-3">
      <div className="text-xs font-medium uppercase tracking-wide text-muted">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums text-ink">{value}</div>
      {hint && <div className="text-xs text-muted mt-0.5">{hint}</div>}
    </div>
  );
}

export interface ApiIssue {
  code: string;
  message: string;
  row?: number;
  sheet?: string;
}

type HostNote = { sent?: boolean; status?: string; to?: string; reason?: string };

/** What happened to the host's copy of the problem list, in plain words. */
function hostNoteText(n: HostNote): string {
  if (!n.to)
    return /event_id/i.test(n.reason ?? "")
      ? "The file has no usable event ID, so the host couldn't be emailed (every email subject must start with it)."
      : "The file has no usable host email, so this page is the only place the problem is shown.";
  switch (n.status) {
    case "SENT":
      return `We've also emailed this list to the host (${n.to}).`;
    case "SKIPPED_RESERVED":
      return `The host address (${n.to}) is a test address, so no email was sent to the host.`;
    case "SKIPPED_NOT_ALLOWED":
      return `The host address (${n.to}) isn't on the allowed list, so no email was sent to the host.`;
    case "SKIPPED_CAP":
      return "Today's email limit has been reached, so the host wasn't emailed.";
    case "FAILED":
      return `Emailing the host (${n.to}) failed. Please share this list with them.`;
    default:
      return "Email is switched off, so the host wasn't emailed.";
  }
}

/** Shows a workbook validation failure: what's wrong, and that nothing went to guests. */
export function ValidationErrors({ message, details, hostNotification }: { message: string; details: ApiIssue[]; hostNotification?: HostNote }) {
  return (
    <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm">
      <p className="font-semibold text-red-800">{message}</p>
      {details.length > 0 && (
        <ul className="mt-2 list-disc space-y-1 pl-5 text-red-800">
          {details.map((d, i) => (
            <li key={i}>{d.message}</li>
          ))}
        </ul>
      )}
      {hostNotification && <p className="mt-3 text-red-800/90">{hostNoteText(hostNotification)}</p>}
    </div>
  );
}

export const btn =
  "inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors duration-200 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 min-h-11";
export const btnPrimary = `${btn} bg-basil-600 text-cream hover:bg-basil-700`;
export const btnSecondary = `${btn} border border-line bg-surface text-ink hover:bg-basil-50`;
