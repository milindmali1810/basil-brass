"use client";
import { AlertTriangle, CheckCircle2, ChevronDown, Clock, Copy, Crown, Download, Loader2, Mail, MessageSquareReply, Utensils } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { publicEvent } from "@/lib/http";
import { Badge, btnPrimary, btnSecondary, Card, CardHeader, DeliveryBadge, Stat, StatusBadge } from "./ui";

type PublicEvent = ReturnType<typeof publicEvent> & { ok: boolean };

const fmt = (iso: string | null) =>
  iso ? new Date(iso).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true }) : "—";

function useCountdown(target: string | undefined, serverTime: string | undefined) {
  const offset = useRef(0);
  useEffect(() => {
    if (serverTime) offset.current = Date.parse(serverTime) - Date.now();
  }, [serverTime]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (!target) return null;
  const ms = Math.max(0, Date.parse(target) - (now + offset.current));
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  return { ms, label: `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` };
}

const QUICK = ["Yes, I'll bring my wife. I'm vegetarian and she's Jain.", "Coming alone, Jain food please", "Maybe, let me check", "Can't make it, sorry", "Please stop emailing me", "Coming with my husband and two kids"];

export function EventDashboard({ id }: { id: string }) {
  const [data, setData] = useState<PublicEvent | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/events/${id}`, { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) return setError(json?.error?.message ?? `HTTP ${res.status}`);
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

  const countdown = useCountdown(data?.closesAt, data?.serverTime);

  if (!data)
    return (
      <div className="mx-auto max-w-6xl px-4 py-20 text-center text-muted">
        {error ? (
          <div role="alert" className="mx-auto max-w-md rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">
            {error} <Link href="/" className="underline">Start a new event</Link>
          </div>
        ) : (
          <Loader2 className="mx-auto size-6 animate-spin" aria-label="Loading" />
        )}
      </div>
    );

  const s = data.summary;
  const closed = data.status === "CLOSED";
  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-sm font-semibold text-brass-600">[{data.event.eventId}]</p>
          <h1 className="font-display text-3xl font-semibold text-basil-900">{data.event.eventName}</h1>
          <p className="mt-1 text-sm text-muted">
            Capacity {data.event.venueCapacity} · reminders every {data.event.reminderGapMinutes} min (max 2) · window{" "}
            {data.event.rsvpWindowMinutes} min · host {data.event.hostEmail}
          </p>
        </div>
        <div className="flex items-center gap-3 rounded-2xl border border-line bg-white px-4 py-3" aria-live="polite">
          {closed ? (
            <>
              <CheckCircle2 className="size-6 text-basil-600" aria-hidden />
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-muted">RSVP window</p>
                <p className="font-semibold text-ink">Closed at {fmt(data.closedAt)}</p>
              </div>
            </>
          ) : (
            <>
              <Clock className="size-6 text-brass-600" aria-hidden />
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-muted">Closes in</p>
                <p className="font-mono text-2xl font-semibold tabular-nums text-ink">{countdown?.ms ? countdown.label : "closing…"}</p>
              </div>
            </>
          )}
        </div>
      </div>

      {error && <p className="text-sm text-brass-600">{error}</p>}
      {data.warnings.length > 0 && (
        <div className="rounded-xl border border-brass-100 bg-brass-50 p-3 text-sm text-brass-600">
          {data.warnings.map((w) => (
            <p key={w} className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden /> {w}
            </p>
          ))}
        </div>
      )}
      {data.inbox.lastError && (
        <p className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">Inbox check failed: {data.inbox.lastError}. Retrying automatically.</p>
      )}

      {/* Stats */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
        <Stat label="Guests" value={s.guests} hint={`${s.vips} VIP`} />
        <Stat label={closed ? "No reply" : "Awaiting reply"} value={s.awaiting} />
        <Stat label={closed ? "Final headcount" : "Seats requested"} value={closed ? s.finalHeadcount : s.requestedSeats} hint={`of ${data.event.venueCapacity} capacity${closed ? "" : " · provisional"}`} />
        <Stat label="Declined / opted out" value={s.declined} hint={closed ? "incl. still-unclear" : undefined} />
        {closed ? <Stat label="Waitlisted" value={s.waitlisted} hint="told by email" /> : <Stat label="Unclear" value={s.unclear} hint="clarification sent" />}
        <Stat label="Emails" value={s.emailsSent} hint={`sent · ${s.emailsRecorded} total`} />
      </div>

      <WindowTimeline data={data} />

      {closed && data.report && <ReportCard id={id} eventId={data.event.eventId} report={data.report} data={data} />}

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <GuestTable data={data} />
        <ReplyPanel id={id} data={data} onDone={setData} />
      </div>

      <Outbox data={data} />
      <Activity data={data} />
    </div>
  );
}

/** Invite → reminder 1 → reminder 2 → close, with live progress. */
function WindowTimeline({ data }: { data: PublicEvent }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const start = Date.parse(data.startedAt);
  const close = Date.parse(data.closesAt);
  const span = close - start;
  const gap = data.event.reminderGapMinutes * 60_000;
  const points = [
    { at: start, label: "Invitations" },
    ...[1, 2].map((k) => ({ at: start + k * gap, label: `Reminder ${k}` })).filter((p) => p.at < close),
    { at: close, label: "Window closes" },
  ];
  const pct = (t: number) => Math.min(100, Math.max(0, ((t - start) / span) * 100));
  const progress = data.status === "CLOSED" ? 100 : pct(now + (Date.parse(data.serverTime) - Date.now()));
  return (
    <Card>
      <div className="px-5 pb-9 pt-5">
        <p className="mb-4 text-sm font-semibold text-ink">RSVP window</p>
        <div className="relative mx-3 h-2 rounded-full bg-basil-50" role="progressbar" aria-valuenow={Math.round(progress)} aria-valuemin={0} aria-valuemax={100} aria-label="RSVP window progress">
          <div className="h-2 rounded-full bg-basil-500 transition-[width] duration-1000 ease-linear" style={{ width: `${progress}%` }} />
          {points.map((p, i) => {
            const done = progress >= pct(p.at);
            const align = i === 0 ? "left-0 text-left" : i === points.length - 1 ? "right-0 text-right" : "left-1/2 -translate-x-1/2 text-center";
            return (
              <div key={p.label} className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ left: `${pct(p.at)}%` }}>
                <span className={`block size-4 rounded-full border-2 ${done ? "border-basil-600 bg-basil-600" : "border-line bg-white"}`} />
                <span className={`absolute top-5 whitespace-nowrap text-[11px] leading-tight text-muted ${align}`}>
                  <span className={`block font-semibold ${done ? "text-basil-700" : ""}`}>{p.label}</span>
                  {fmt(new Date(p.at).toISOString()).replace(/:\d\d (?=[ap]m)/i, " ")}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </Card>
  );
}

function ReportCard({ id, eventId, report, data }: { id: string; eventId: string; report: string; data: PublicEvent }) {
  const [copied, setCopied] = useState(false);
  const escalations = data.outbox.filter((e) => e.kind === "ESCALATION");
  return (
    <Card className="border-basil-200">
      <CardHeader
        title="Final headcount report"
        subtitle={`Emailed to the host · Subject: [${eventId}] Final headcount`}
        right={
          <div className="flex gap-2">
            <button
              className={btnSecondary}
              onClick={() => navigator.clipboard.writeText(report).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1500)))}
            >
              <Copy className="size-4" aria-hidden /> {copied ? "Copied" : "Copy"}
            </button>
            <a className={btnSecondary} href={`/api/events/${id}/report`} target="_blank" rel="noreferrer">
              <Download className="size-4" aria-hidden /> .txt
            </a>
          </div>
        }
      />
      <div className="grid gap-4 p-5 md:grid-cols-[1fr_280px]">
        <pre className="overflow-x-auto rounded-xl bg-basil-900 p-4 font-mono text-sm leading-relaxed text-basil-50">{report}</pre>
        <div className="space-y-3 text-sm">
          <div className="rounded-xl border border-line p-3">
            <p className="flex items-center gap-2 font-semibold text-ink">
              <Crown className="size-4 text-brass-600" aria-hidden /> VIP escalations
            </p>
            {escalations.length ? (
              <ul className="mt-1 space-y-1 text-muted">
                {escalations.map((e) => (
                  <li key={e.id} className="font-mono text-xs">{e.subject}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-muted">None: every VIP replied.</p>
            )}
          </div>
          <div className="rounded-xl border border-line p-3">
            <p className="flex items-center gap-2 font-semibold text-ink">
              <Utensils className="size-4 text-basil-600" aria-hidden /> Venue use
            </p>
            <p className="mt-1 text-muted">
              {data.summary.finalHeadcount} / {data.event.venueCapacity} seats ·{" "}
              {data.guests.filter((g) => g.finalStatus === "WAITLISTED").length} party(ies) waitlisted
            </p>
          </div>
        </div>
      </div>
    </Card>
  );
}

function GuestTable({ data }: { data: PublicEvent }) {
  const closed = data.status === "CLOSED";
  return (
    <Card className="min-w-0">
      <CardHeader title="Guests" subtitle={closed ? "Final status after seat allocation" : "Live RSVP status — seats are allocated when the window closes"} />
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-cream/70 text-xs uppercase tracking-wide text-muted">
            <tr>
              <th scope="col" className="px-4 py-2.5">Guest</th>
              <th scope="col" className="px-4 py-2.5">Status</th>
              <th scope="col" className="px-4 py-2.5 text-right">{closed ? "Seats" : "Party"}</th>
              <th scope="col" className="px-4 py-2.5">Dietary</th>
              <th scope="col" className="px-4 py-2.5">Follow-ups</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {data.guests.map((g) => (
              <tr key={g.guestId} className="align-top">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-basil-700">{g.guestId}</span>
                    {g.vip && (
                      <Badge tone="brass">
                        <Crown className="size-3" aria-hidden /> VIP
                      </Badge>
                    )}
                  </div>
                  <div className="font-medium text-ink">{g.name}</div>
                  <div className="text-xs text-muted">{g.email}</div>
                </td>
                <td className="px-4 py-3">
                  <StatusBadge value={g.finalStatus ?? g.state} />
                  {g.note && <div className="mt-1 max-w-56 text-xs text-muted">{g.note}</div>}
                </td>
                <td className="px-4 py-3 text-right font-semibold tabular-nums">{closed ? g.finalSeats : (g.partySize ?? "—")}</td>
                <td className="px-4 py-3 text-xs">{g.dietary.length ? g.dietary.map((d) => `${d.label} ×${d.count}`).join(", ") : <span className="text-muted">—</span>}</td>
                <td className="px-4 py-3 text-xs text-muted">
                  {g.remindersSent}/2 reminders
                  {g.clarificationSent && <div>clarification sent</div>}
                  {g.doNotContact && <div className="text-red-700">do not contact</div>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function ReplyPanel({ id, data, onDone }: { id: string; data: PublicEvent; onDone: (d: PublicEvent) => void }) {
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
        const i = json.reply?.interpretation;
        setResult({
          ok: true,
          msg: `${json.reply?.outcome ?? "processed"}${i ? ` · read by ${i.engine === "ai" ? "AI" : "rules"} as ${i.intent}${i.partySize ? `, party ${i.partySize}` : ""}` : ""}`,
        });
        setText("");
        onDone({ ok: true, ...json.event });
      }
    } catch {
      setResult({ ok: false, msg: "Network error" });
    }
    setBusy(false);
  }

  return (
    <Card>
      <CardHeader title="Reply as a guest" subtitle="Test without a real inbox. Same AI reading and rules as an email reply; marked as simulated." />
      <form onSubmit={send} className="space-y-3 p-5">
        <div>
          <label htmlFor="guest" className="mb-1 block text-sm font-medium">Guest</label>
          <select id="guest" value={guestId} onChange={(e) => setGuestId(e.target.value)} className="min-h-11 w-full rounded-xl border border-line bg-white px-3 text-sm">
            {data.guests.map((g) => (
              <option key={g.guestId} value={g.guestId}>
                {g.guestId} · {g.name}
                {g.vip ? " (VIP)" : ""}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="reply" className="mb-1 block text-sm font-medium">Reply text</label>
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
          {closed ? "Window closed" : busy ? "Reading reply…" : "Send reply"}
        </button>
        {result && (
          <p role="status" className={`rounded-lg p-2 text-sm ${result.ok ? "bg-basil-50 text-basil-700" : "bg-red-50 text-red-800"}`}>
            {result.msg}
          </p>
        )}
      </form>
    </Card>
  );
}

function Outbox({ data }: { data: PublicEvent }) {
  const emails = useMemo(() => [...data.outbox].reverse(), [data.outbox]);
  return (
    <Card>
      <CardHeader
        title="Emails"
        subtitle="Everything the system sends: newest first. Test addresses (example.com, .test) are recorded but cannot be delivered."
        right={<Badge tone="green"><Mail className="size-3" aria-hidden /> {emails.length}</Badge>}
      />
      <ul className="divide-y divide-line">
        {emails.map((e) => (
          <li key={e.id}>
            <details className="group px-5 py-3">
              <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1">
                <ChevronDown className="size-4 text-muted transition-transform group-open:rotate-180" aria-hidden />
                <span className="w-24 text-xs font-semibold text-muted">{e.kind.replace("_", " ")}</span>
                <span className="min-w-0 flex-1 truncate font-medium text-ink">{e.subject}</span>
                <span className="text-xs text-muted">to {e.to}</span>
                <DeliveryBadge value={e.status} />
                <span className="font-mono text-xs text-muted">{fmt(e.sentAt ?? e.createdAt)}</span>
              </summary>
              <pre className="mt-3 whitespace-pre-wrap rounded-xl bg-cream p-3 font-mono text-xs text-ink">{e.body}</pre>
              {e.statusDetail && <p className="mt-1 text-xs text-muted">{e.statusDetail}</p>}
            </details>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Activity({ data }: { data: PublicEvent }) {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader title="Replies received" subtitle="How each reply was read and what the rules did" />
        {data.replies.length === 0 ? (
          <p className="p-5 text-sm text-muted">No replies yet.</p>
        ) : (
          <ul className="divide-y divide-line">
            {[...data.replies].reverse().map((r, i) => (
              <li key={i} className="px-5 py-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-basil-700">{r.guestId}</span>
                  <Badge tone={r.source === "email" ? "green" : "blue"}>{r.source === "email" ? "email" : "simulated"}</Badge>
                  {r.interpretation && <Badge>{r.interpretation.engine === "ai" ? "AI" : "rules"}: {r.interpretation.intent}{r.interpretation.partySize ? ` · ${r.interpretation.partySize}` : ""}</Badge>}
                  <span className="ml-auto font-mono text-xs text-muted">{fmt(r.receivedAt)}</span>
                </div>
                <p className="mt-1 text-ink">“{r.text.slice(0, 240)}”</p>
                <p className="mt-0.5 text-xs text-muted">→ {r.outcome}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card>
        <CardHeader title="Audit trail" subtitle="Every automated decision, with its reason" />
        <ol className="max-h-96 divide-y divide-line overflow-y-auto">
          {[...data.audit].reverse().map((a, i) => (
            <li key={i} className="flex gap-3 px-5 py-2 text-xs">
              <span className="shrink-0 font-mono text-muted">{fmt(a.at)}</span>
              <span className="shrink-0 font-semibold text-basil-700">{a.type.replace(/_/g, " ").toLowerCase()}</span>
              <span className="text-ink">{a.detail}</span>
            </li>
          ))}
        </ol>
      </Card>
      {data.status === "OPEN" && (
        <p className="flex items-center gap-2 text-xs text-muted lg:col-span-2">
          <AlertTriangle className="size-4" aria-hidden /> This page refreshes automatically. You can close it: the event keeps running on the server.
        </p>
      )}
    </div>
  );
}
