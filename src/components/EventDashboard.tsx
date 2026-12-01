"use client";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  CircleDashed,
  Clock,
  Copy,
  Crown,
  Download,
  HelpCircle,
  Hourglass,
  Loader2,
  MessageSquareReply,
  Users,
  Utensils,
  XCircle,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { publicEvent } from "@/lib/http";
import { Badge, btnPrimary, btnSecondary, Card, CardHeader, DeliveryBadge } from "./ui";

type PublicEvent = ReturnType<typeof publicEvent> & { ok: boolean };
type G = PublicEvent["guests"][number];

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", hour12: true }) : "—");
const fmtSec = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", second: "2-digit", hour12: true }) : "—");
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

const QUICK = ["Yes, I'll bring my wife. I'm vegetarian and she's Jain.", "Coming alone, Jain food please", "Maybe, let me check", "Can't make it, sorry", "Please stop emailing me", "Coming with my husband and two kids"];

export function EventDashboard({ id }: { id: string }) {
  const [data, setData] = useState<PublicEvent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const offset = useRef(0);
  const now = useNow();

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/events/${id}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) return setError(json?.error?.message ?? `HTTP ${res.status}`);
      offset.current = Date.parse(json.serverTime) - Date.now();
      setError(null);
      setData(json);
    } catch {
      setError("Connection problem — retrying…");
    }
  }, [id]);

  const pending = data ? data.status === "OPEN" || data.outbox.some((e) => e.status === "QUEUED" || e.status === "SENDING") : true;
  useEffect(() => {
    load();
    if (!pending) return;
    const t = setInterval(load, 4000);
    return () => clearInterval(t);
  }, [load, pending]);

  if (!data)
    return (
      <div className="wrap py-20 text-center text-muted">
        {error ? (
          <div role="alert" className="mx-auto max-w-md rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">
            {error} <Link href="/" className="underline">Start a new event</Link>
          </div>
        ) : (
          <Loader2 className="mx-auto size-6 animate-spin" aria-label="Loading" />
        )}
      </div>
    );

  const closed = data.status === "CLOSED";
  const msLeft = Math.max(0, Date.parse(data.closesAt) - (now + offset.current));
  const countdown = `${String(Math.floor(msLeft / 60000)).padStart(2, "0")}:${String(Math.floor((msLeft % 60000) / 1000)).padStart(2, "0")}`;

  return (
    <div className="wrap space-y-6 py-10">
      {/* 1. What event, what state */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-sm font-semibold text-brass-600">[{data.event.eventId}]</p>
          <h1 className="font-display text-4xl font-medium tracking-tight text-ink sm:text-5xl">{data.event.eventName}</h1>
          <p className="mt-1 text-sm text-muted">
            {plural(data.summary.guests, "guest")} invited · venue holds {data.event.venueCapacity} · host {data.event.hostEmail}
          </p>
        </div>
        <div className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3" aria-live="polite">
          {closed ? (
            <>
              <CheckCircle2 className="size-6 text-basil-600" aria-hidden />
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-muted">RSVPs closed</p>
                <p className="font-semibold text-ink">Final at {fmt(data.closedAt)}</p>
              </div>
            </>
          ) : (
            <>
              <Clock className="size-6 text-brass-600" aria-hidden />
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-muted">RSVPs close in</p>
                <p className="font-mono text-2xl font-semibold tabular-nums text-ink">{msLeft > 0 ? countdown : "closing…"}</p>
              </div>
            </>
          )}
        </div>
      </div>

      {error && <p className="text-sm text-brass-600">{error}</p>}
      {data.warnings.map((w) => (
        <p key={w} className="flex items-start gap-2 rounded-xl border border-brass-100 bg-brass-50 p-3 text-sm text-brass-600">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden /> {w}
        </p>
      ))}
      {data.inbox.lastError && (
        <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">Couldn&apos;t check the inbox: {data.inbox.lastError}. Retrying automatically.</p>
      )}

      {/* 2. The answer: how many people are coming */}
      <HeadcountHero data={data} />

      {/* Live: what happens next. Final: the official output, right under the number. */}
      {closed ? data.report && <ReportCard id={id} report={data.report} data={data} /> : <WindowTimeline data={data} now={now + offset.current} />}

      {/* 3. Who said what */}
      <GuestList data={data} />

      {/* 4. The machinery, for anyone who wants it */}
      <Activity data={data} />
      {!closed && <TestingTools id={id} data={data} onDone={setData} />}
    </div>
  );
}

function HeadcountHero({ data }: { data: PublicEvent }) {
  const h = data.headcount;
  const s = data.summary;
  const closed = h.final;
  const pct = (n: number) => `${Math.min(100, (n / h.capacity) * 100)}%`;
  const free = Math.max(0, h.capacity - h.people);
  const unclear = data.guests.filter((g) => !closed && g.state === "UNCLEAR").length;
  const notComing = data.guests.filter((g) => (closed ? g.finalStatus === "DECLINED" : g.state === "DECLINED" || g.state === "OPTED_OUT")).length;
  const noReply = data.guests.filter((g) => (closed ? g.finalStatus === "NO_REPLY" : g.state === "AWAITING")).length;
  // Live: only parties that fit count as Attending; the rest show under Waitlisted (rows add up to the guest count).
  const comingParties = data.guests.filter((g) => (closed ? g.finalStatus === "ATTENDING" : g.state === "ATTENDING" && g.projectedSeated !== false)).length;
  const silentVips = data.guests.filter((g) => g.vip && (closed ? g.finalStatus === "NO_REPLY" : g.state === "AWAITING")).length;
  const alertsSent = data.outbox.filter((e) => e.kind === "ESCALATION" && e.status === "SENT").length;
  const alertNote = !closed ? "" : alertsSent >= silentVips ? " · host alerted" : alertsSent > 0 ? ` · ${alertsSent} alert${alertsSent > 1 ? "s" : ""} sent` : " · alert not emailed";

  const headline = closed
    ? h.reportStatus === "SENT"
      ? `Done. Final headcount sent to the host (accepted by Gmail at ${fmt(h.reportSentAt)}).`
      : h.reportStatus === "QUEUED" || h.reportStatus === "SENDING"
        ? "Done. Sending the final headcount to the host…"
        : h.reportStatus === "FAILED" || h.reportStatus === "UNKNOWN"
          ? h.reportStatus === "FAILED"
            ? "Done, but sending the final headcount to the host failed. Copy it from the report below."
            : "Done, but we can't confirm the final headcount email went out. Copy it from the report below."
          : `Done. The final headcount is below (not emailed: ${NOT_SENT_REASON[h.reportStatus ?? ""] ?? "email is off"}).`
    : noReply > 0
      ? `Collecting replies. ${plural(noReply, "guest hasn't", "guests haven't")} answered yet${h.nextReminderAt ? `; next reminder at ${fmt(h.nextReminderAt)}` : ""}.`
      : "Everyone has replied. The headcount becomes final when the window closes.";

  const rows: { icon: typeof Users; label: string; value: number; tone: string; hint?: string }[] = [
    // Same words as the required report (Attending / Waitlisted / Declined / No reply) + live-only states.
    {
      icon: CheckCircle2,
      label: "Attending",
      value: comingParties,
      tone: "text-basil-600",
      hint: closed ? `${plural(h.people, "person", "people")} seated` : `${plural(h.people, "person", "people")}, if it closed now`,
    },
    { icon: Hourglass, label: "Waitlisted", value: h.partiesWaitlisted, tone: "text-brass-600", hint: closed ? "didn't fit the venue" : "won't fit if it closed now" },
    { icon: HelpCircle, label: "Unsure", value: unclear, tone: "text-sky-700", hint: "asked to clarify" },
    { icon: XCircle, label: "Declined", value: notComing, tone: "text-red-700" },
    { icon: CircleDashed, label: closed ? "No reply" : "Awaiting reply", value: noReply, tone: "text-stone-500", hint: silentVips ? `${plural(silentVips, "VIP")}${alertNote}` : undefined },
  ].filter((r) => r.value > 0 || r.label === "Attending" || r.label === "No reply" || r.label === "Awaiting reply");

  return (
    <Card className="overflow-hidden">
      <div className={`px-6 py-3 text-sm font-medium ${closed ? "bg-basil-600 text-cream" : "bg-basil-50 text-basil-700"}`}>{headline}</div>
      <div className="grid grid-cols-1 gap-8 p-6 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        {/* The number */}
        <div>
          <p className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-muted">
            {closed ? "Final headcount" : "Provisional seats"}
            {!closed && (
              <span aria-hidden>
                <Badge tone="blue">Provisional</Badge>
              </span>
            )}
          </p>
          <p className="mt-1 flex items-baseline gap-3">
            <span className={`font-display text-7xl font-semibold leading-none tabular-nums ${closed ? "text-basil-900" : "text-basil-700"}`}>{h.people}</span>
            <span className="text-lg text-ink">
              {h.people === 1 ? "person" : "people"} <span className="text-muted">incl. plus-ones</span>
            </span>
          </p>
          <p className="mt-1 text-sm text-muted">
            {closed
              ? "These seats are confirmed."
              : `${plural(h.requested, "seat")} requested so far. Seats are confirmed when RSVPs close (VIPs first, then reply order).`}
          </p>

          {/* Seats vs capacity: bullet bar with text, not colour alone */}
          <div className="mt-6">
            <div className="flex justify-between text-sm">
              <span className="font-medium text-ink">
                {h.people} of {h.capacity} seats {closed ? "filled" : "would be filled"}
              </span>
              <span className="text-muted">{free > 0 ? `${free} free` : "Venue full"}</span>
            </div>
            <div className="relative mt-2 h-4 overflow-hidden rounded-full bg-basil-50 ring-1 ring-inset ring-basil-100" role="img" aria-label={`${h.people} of ${h.capacity} seats taken`}>
              <div className="h-full rounded-full bg-basil-500 transition-[width] duration-700" style={{ width: pct(h.people) }} />
            </div>
            {h.overflowPeople > 0 && (
              <p className="mt-2 flex items-start gap-1.5 text-sm text-brass-600">
                <Hourglass className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>
                  {plural(h.overflowPeople, "more person", "more people")} asked to come but{" "}
                  {free > 0
                    ? `their ${h.partiesWaitlisted === 1 ? "party doesn't" : "parties don't"} fit in the ${free} free ${free === 1 ? "seat" : "seats"} (parties aren't split)`
                    : "the venue is full"}
                  {closed ? ", so they were waitlisted." : ", so they'll be waitlisted."}
                </span>
              </p>
            )}
          </div>

          <div className="mt-6">
            <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
              <Utensils className="size-4 text-basil-600" aria-hidden /> Dietary needs {closed ? "" : "so far"}
            </p>
            {h.dietary.length ? (
              <ul className="mt-2 flex flex-wrap gap-2">
                {h.dietary.map((d) => (
                  <li key={d.label} className="rounded-full border border-line bg-cream px-3 py-1 text-sm">
                    {cap(d.label)} <span className="font-semibold tabular-nums">× {d.count}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-muted">None mentioned yet.</p>
            )}
          </div>
        </div>

        {/* Who has replied */}
        <div className="rounded-2xl border border-line bg-cream/50 p-4">
          <p className="text-sm font-semibold text-ink">
            Answers from {plural(s.guests, "invited guest")}
          </p>
          <ul className="mt-3 divide-y divide-line">
            {rows.map(({ icon: Icon, label, value, tone, hint }) => (
              <li key={label} className="flex items-center gap-3 py-2.5">
                <Icon className={`size-5 shrink-0 ${tone}`} aria-hidden />
                <span className="flex-1">
                  <span className="font-medium text-ink">{label}</span>
                  {hint && <span className="block text-xs text-muted">{hint}</span>}
                </span>
                <span className="text-xl font-semibold tabular-nums text-ink">{value}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Card>
  );
}

/** Invite → reminder 1 → reminder 2 → close, with live progress. */
function WindowTimeline({ data, now }: { data: PublicEvent; now: number }) {
  const start = Date.parse(data.startedAt);
  const close = Date.parse(data.closesAt);
  const span = close - start;
  const gap = data.event.reminderGapMinutes * 60_000;
  const points = [
    { at: start, label: "Invitations" },
    ...[1, 2].map((k) => ({ at: start + k * gap, label: `Reminder ${k}` })).filter((p) => p.at < close),
    { at: close, label: "RSVPs close" },
  ];
  const pct = (t: number) => Math.min(100, Math.max(0, ((t - start) / span) * 100));
  const progress = data.status === "CLOSED" ? 100 : pct(now);
  return (
    <Card>
      <div className="px-5 pb-9 pt-4">
        <p className="mb-4 text-sm font-semibold text-ink">Schedule</p>
        <div className="relative mx-3 h-2 rounded-full bg-basil-50" role="progressbar" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100} aria-label="RSVP window progress">
          <div className="h-2 rounded-full bg-basil-500 transition-[width] duration-1000 ease-linear" style={{ width: `${progress}%` }} />
          {points.map((p, i) => {
            const done = progress >= pct(p.at);
            const align = i === 0 ? "left-0 text-left" : i === points.length - 1 ? "right-0 text-right" : "left-1/2 -translate-x-1/2 text-center";
            return (
              <div key={p.label} className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ left: `${pct(p.at)}%` }}>
                <span className={`block size-4 rounded-full border-2 ${done ? "border-basil-600 bg-basil-600" : "border-line bg-surface"}`} />
                <span className={`absolute top-5 whitespace-nowrap text-[11px] leading-tight text-muted ${align}`}>
                  <span className={`block font-semibold ${done ? "text-basil-700" : ""}`}>{p.label}</span>
                  {fmt(new Date(p.at).toISOString())}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </Card>
  );
}

function ReportCard({ id, report, data }: { id: string; report: string; data: PublicEvent }) {
  const [copied, setCopied] = useState(false);
  const escalations = data.outbox.filter((e) => e.kind === "ESCALATION");
  return (
    <Card>
      <CardHeader
        title="Final headcount report"
        subtitle={`Subject: [${data.event.eventId}] Final headcount${escalations.length ? ` · plus ${plural(escalations.length, "VIP alert")}` : ""}`}
        right={
          <div className="flex gap-2">
            <button className={btnSecondary} onClick={() => navigator.clipboard.writeText(report).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1500)))}>
              <Copy className="size-4" aria-hidden /> {copied ? "Copied" : "Copy"}
            </button>
            <a className={btnSecondary} href={`/api/events/${id}/report`} target="_blank" rel="noreferrer">
              <Download className="size-4" aria-hidden /> .txt
            </a>
          </div>
        }
      />
      <div className="p-5">
        <pre className="overflow-x-auto rounded-xl bg-code p-4 font-mono text-sm leading-relaxed text-ink">{report}</pre>
        {escalations.length > 0 && (
          <p className="mt-3 flex items-center gap-2 text-sm text-muted">
            <Crown className="size-4 text-brass-600" aria-hidden /> Separate VIP alerts:{" "}
            {escalations.map((e) => `${e.subject} (${e.status === "SENT" ? "accepted by Gmail" : "not sent"})`).join(", ")}
          </p>
        )}
      </div>
    </Card>
  );
}

const NOT_SENT_REASON: Record<string, string> = {
  SKIPPED_RESERVED: "the host address is a test address",
  RECORDED: "email is off",
  SKIPPED_NOT_ALLOWED: "the host address isn't on the allowed list",
  SKIPPED_CAP: "today's email limit was reached",
};

function response(g: G, closed: boolean, alerted = false): { icon: typeof Users; text: string; tone: string } {
  if (closed) {
    if (g.finalStatus === "ATTENDING") return { icon: CheckCircle2, text: `Seated · ${plural(g.finalSeats, "person", "people")}`, tone: "text-basil-700" };
    if (g.finalStatus === "WAITLISTED") return { icon: Hourglass, text: `Waitlisted · party of ${g.partySize} didn't fit`, tone: "text-brass-600" };
    if (g.finalStatus === "NO_REPLY")
      return { icon: CircleDashed, text: g.vip ? (alerted ? "Didn't reply · host alerted" : "Didn't reply · VIP alert not emailed") : "Didn't reply", tone: "text-stone-600" };
    if (g.state === "OPTED_OUT") return { icon: XCircle, text: "Declined · asked not to be contacted", tone: "text-red-700" };
    if (g.state === "UNCLEAR") return { icon: XCircle, text: "Declined · reply stayed unclear", tone: "text-red-700" };
    return { icon: XCircle, text: "Declined", tone: "text-red-700" };
  }
  switch (g.state) {
    case "ATTENDING":
      return g.projectedSeated === false
        ? { icon: Hourglass, text: `Attending · party of ${g.partySize} · won't fit right now`, tone: "text-brass-600" }
        : { icon: CheckCircle2, text: g.partySize === 1 ? "Attending · on their own" : `Attending · party of ${g.partySize}`, tone: "text-basil-700" };
    case "DECLINED":
      return { icon: XCircle, text: "Declined", tone: "text-red-700" };
    case "OPTED_OUT":
      return { icon: XCircle, text: "Declined · won't be contacted again", tone: "text-red-700" };
    case "UNCLEAR":
      return { icon: HelpCircle, text: "Unsure · asked to clarify", tone: "text-sky-700" };
    default:
      return { icon: CircleDashed, text: g.remindersSent ? `Awaiting reply · ${plural(g.remindersSent, "reminder")} sent` : "Awaiting reply", tone: "text-stone-600" };
  }
}

function GuestList({ data }: { data: PublicEvent }) {
  const closed = data.status === "CLOSED";
  return (
    <Card className="min-w-0">
      <CardHeader title="Guests" subtitle={closed ? "Final status and seats for each guest" : "Each guest's latest answer"} />
      <ul className="divide-y divide-line">
        {data.guests.map((g) => {
          const r = response(g, closed, data.outbox.some((e) => e.kind === "ESCALATION" && e.guestId === g.guestId && e.status === "SENT"));
          const Icon = r.icon;
          return (
            <li key={g.guestId} className="flex gap-4 px-5 py-4">
              <Icon className={`mt-0.5 size-5 shrink-0 ${r.tone}`} aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="font-semibold text-ink">{g.name}</span>
                  {g.vip && (
                    <Badge tone="brass">
                      <Crown className="size-3" aria-hidden /> VIP
                    </Badge>
                  )}
                  <span className="font-mono text-xs text-muted">{g.guestId}</span>
                  {closed && g.finalStatus && (
                    <span className="ml-auto rounded-md bg-cream px-2 py-0.5 font-mono text-xs text-ink ring-1 ring-inset ring-line">
                      {g.finalStatus} | {g.finalSeats}
                    </span>
                  )}
                </div>
                <p className={`mt-0.5 text-sm font-medium ${r.tone}`}>{r.text}</p>
                {g.lastReply && <p className="mt-1 truncate text-sm italic text-muted">“{g.lastReply.replace(/\s+/g, " ")}”</p>}
                {g.dietary.length > 0 && <p className="mt-1 text-xs text-muted sm:hidden">{g.dietary.map((d) => `${cap(d.label)} × ${d.count}`).join(" · ")}</p>}
              </div>
              {g.dietary.length > 0 && (
                <div className="hidden shrink-0 text-right text-xs text-muted sm:block">
                  {g.dietary.map((d) => (
                    <div key={d.label}>
                      {cap(d.label)} × {d.count}
                    </div>
                  ))}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** Test-only: inject a guest reply without a real inbox. Collapsed; never part of the normal workflow. */
function TestingTools({ id, data, onDone }: { id: string; data: PublicEvent; onDone: (d: PublicEvent) => void }) {
  const [guestId, setGuestId] = useState(data.guests[0]?.guestId ?? "");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const closed = data.status === "CLOSED";

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    setResult(null);
    try {
      const res = await fetch(`/api/events/${id}/replies`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ guestId, text }) });
      const json = await res.json();
      if (!res.ok) setResult({ ok: false, msg: json?.error?.message ?? "Failed" });
      else {
        setResult({ ok: true, msg: cap(json.reply?.outcome ?? "processed") });
        setText("");
        onDone({ ok: true, ...json.event });
      }
    } catch {
      setResult({ ok: false, msg: "Network error" });
    }
    setBusy(false);
  }

  return (
    <details className="group rounded-2xl border border-dashed border-line bg-surface/60">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-5 py-3">
        <span>
          <span className="font-semibold text-ink">Testing tools</span>
          <span className="ml-2 text-sm text-muted">reply as a guest without a real inbox (test only)</span>
        </span>
        <ChevronDown className="size-5 text-muted transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <form onSubmit={send} className="max-w-xl space-y-3 border-t border-line p-5">
        <p className="text-sm text-muted">The reply goes through exactly the same reading and rules as an email reply, and is marked as a test.</p>
        <div>
          <label htmlFor="guest" className="mb-1 block text-sm font-medium">Reply as</label>
          <select id="guest" value={guestId} onChange={(e) => setGuestId(e.target.value)} className="min-h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm">
            {data.guests.map((g) => (
              <option key={g.guestId} value={g.guestId}>
                {g.name}
                {g.vip ? " (VIP)" : ""} · {g.guestId}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="reply" className="mb-1 block text-sm font-medium">Their reply</label>
          <textarea id="reply" value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={4000} placeholder="e.g. Yes, coming with my wife. She is Jain." className="w-full rounded-xl border border-line px-3 py-2 text-sm" />
          <div className="mt-2 flex flex-wrap gap-1.5">
            {QUICK.map((q) => (
              <button type="button" key={q} onClick={() => setText(q)} className="cursor-pointer rounded-full border border-line bg-cream px-2.5 py-1 text-xs hover:border-basil-200">
                {q}
              </button>
            ))}
          </div>
        </div>
        <button className={`${btnPrimary} w-full`} disabled={busy || closed || !text.trim()}>
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <MessageSquareReply className="size-4" aria-hidden />}
          {closed ? "RSVPs are closed" : busy ? "Reading reply…" : "Send reply"}
        </button>
        {result && (
          <p role="status" className={`rounded-lg p-2 text-sm ${result.ok ? "bg-basil-50 text-basil-700" : "bg-red-50 text-red-800"}`}>
            {result.msg}
          </p>
        )}
      </form>
    </details>
  );
}

function understood(i: { intent: string; partySize: number | null; dietary: { label: string; count: number }[] }): string {
  const base =
    i.intent === "ATTENDING" ? (i.partySize ? `attending, ${plural(i.partySize, "person", "people")}` : "attending, number unclear")
    : i.intent === "DECLINED" ? "declined"
    : i.intent === "OPT_OUT" ? "declined, stop emailing"
    : "unclear";
  return i.dietary.length ? `${base} · ${i.dietary.map((d) => `${d.label} ×${d.count}`).join(", ")}` : base;
}

function Activity({ data }: { data: PublicEvent }) {
  const [tab, setTab] = useState<"emails" | "replies">("emails");
  const emails = useMemo(() => [...data.outbox].reverse(), [data.outbox]);
  const sent = data.outbox.filter((e) => e.status === "SENT").length;
  return (
    <details className="group rounded-2xl border border-line bg-surface shadow-sm">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4">
        <span>
          <span className="font-semibold text-ink">Activity</span>
          <span className="ml-2 text-sm text-muted">
            {plural(data.outbox.length, "email")} ({sent} accepted by Gmail) · {plural(data.replies.length, "reply", "replies")}
          </span>
        </span>
        <ChevronDown className="size-5 text-muted transition-transform group-open:rotate-180" aria-hidden />
      </summary>
      <div className="border-t border-line">
        <div className="flex gap-1 px-5 pt-3" role="tablist">
          {(
            [
              ["emails", "Emails"],
              ["replies", "Replies"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={`min-h-11 cursor-pointer rounded-lg px-3 text-sm font-medium ${tab === k ? "bg-basil-50 text-basil-700" : "text-muted hover:text-ink"}`}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "emails" && (
          <ul className="divide-y divide-line">
            {emails.length === 0 && <li className="px-5 py-4 text-sm text-muted">No emails yet.</li>}
            {emails.map((e) => (
              <li key={e.id}>
                <details className="group/m px-5 py-3">
                  <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="min-w-0 flex-1 truncate font-medium text-ink">{e.subject}</span>
                    <span className="text-xs text-muted">to {e.to}</span>
                    <DeliveryBadge value={e.status} />
                    <span className="font-mono text-xs text-muted">{fmtSec(e.sentAt ?? e.createdAt)}</span>
                  </summary>
                  <pre className="mt-3 whitespace-pre-wrap rounded-xl bg-cream p-3 font-mono text-xs text-ink">{e.body}</pre>
                  {e.statusDetail && <p className="mt-1 text-xs text-muted">{e.statusDetail}</p>}
                </details>
              </li>
            ))}
          </ul>
        )}
        {tab === "replies" &&
          (data.replies.length === 0 ? (
            <p className="p-5 text-sm text-muted">No replies yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {[...data.replies].reverse().map((r, i) => (
                <li key={i} className="px-5 py-3 text-sm">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-basil-700">{r.guestId}</span>
                    <Badge tone={r.source === "email" ? "green" : "blue"}>{r.source === "email" ? "real email" : "test reply"}</Badge>
                    {r.interpretation && <Badge>Understood as: {understood(r.interpretation)}</Badge>}
                    <span className="ml-auto font-mono text-xs text-muted">{fmtSec(r.receivedAt)}</span>
                  </div>
                  <p className="mt-1 text-ink">“{r.text.slice(0, 240)}”</p>
                  <p className="mt-0.5 text-xs text-muted">→ {r.outcome}</p>
                </li>
              ))}
            </ul>
          ))}
      </div>
      {data.status === "OPEN" && (
        <p className="flex items-center gap-2 border-t border-line px-5 py-3 text-xs text-muted">
          <AlertTriangle className="size-4" aria-hidden /> You can close this page. The event keeps running on the server.
        </p>
      )}
    </details>
  );
}
