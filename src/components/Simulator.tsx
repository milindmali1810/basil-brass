"use client";
import { Loader2, Play, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { FileDrop, SampleButtons } from "./FileDrop";
import { Badge, btnPrimary, btnSecondary, Card, CardHeader, StatusBadge, ValidationErrors, type ApiIssue } from "./ui";

interface Row {
  guestId: string;
  atMinute: number;
  text: string;
}

interface SimResult {
  eventId: string;
  event: { eventName: string; venueCapacity: number; rsvpWindowMinutes: number; reminderGapMinutes: number };
  report: string;
  totalHeadcount: number;
  warnings: string[];
  guests: { guestId: string; name: string; vip: boolean; finalStatus: string; seats: number; partySize: number | null; note: string | null; remindersSent: number; clarificationSent: boolean }[];
  emails: { atMinute: number; kind: string; to: string; subject: string; body: string }[];
  replies: { atMinute: number; guestId: string; text: string; outcome: string; interpretation: { engine: string; intent: string; partySize: number | null } | null }[];
}

// Timed for the 6-minute demo list (capacity 5, G001 and G004 are VIPs).
const EXAMPLE: Row[] = [
  { guestId: "G001", atMinute: 1, text: "Yes, I'll bring my wife. I'm vegetarian and she's Jain." },
  { guestId: "G002", atMinute: 1, text: "Maybe, let me check" },
  { guestId: "G003", atMinute: 2, text: "Please stop emailing me" },
  { guestId: "G002", atMinute: 3, text: "Coming with my husband and two kids" },
  { guestId: "G005", atMinute: 4, text: "Coming alone, Jain food please" },
];

export function Simulator() {
  const [file, setFile] = useState<File | null>(null);
  const [rows, setRows] = useState<Row[]>(EXAMPLE);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SimResult | null>(null);
  const [error, setError] = useState<{ message: string; details: ApiIssue[]; hostNotification?: Record<string, never> } | null>(null);

  const set = (i: number, patch: Partial<Row>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  async function run(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return setError({ message: "Choose the guest list file first.", details: [] });
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("replies", JSON.stringify(rows.filter((r) => r.guestId.trim() && r.text.trim())));
      const res = await fetch("/api/simulate", { method: "POST", body: fd });
      const json = await res.json().catch(() => null);
      if (res.ok && json?.ok) setResult(json);
      else setError({ message: json?.error?.message ?? `Simulation failed (HTTP ${res.status})`, details: json?.error?.details ?? [], hostNotification: json?.error?.hostNotification });
    } catch {
      setError({ message: "Network error. Please try again.", details: [] });
    }
    setBusy(false);
  }

  return (
    <div className="mt-8 space-y-6">
      <Card>
        <form onSubmit={run} className="grid grid-cols-1 gap-6 p-5 lg:grid-cols-[320px_minmax(0,1fr)]">
          <div>
            <FileDrop id="sim-file" file={file} onFile={(f) => (setFile(f), setError(null))} />
            <SampleButtons disabled={busy} onFile={(f) => (setFile(f), setError(null))} />
          </div>
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium text-ink">Scripted guest replies</legend>
            <div className="space-y-2">
              {rows.length > 0 && (
                <div className="grid grid-cols-[64px_64px_minmax(0,1fr)_44px] sm:grid-cols-[80px_80px_minmax(0,1fr)_44px] gap-2 text-xs font-medium text-muted" aria-hidden>
                  <span>Guest ID</span>
                  <span>Minute</span>
                  <span>Reply in the guest's words</span>
                  <span />
                </div>
              )}
              {rows.map((r, i) => (
                <div key={i} className="grid grid-cols-[64px_64px_minmax(0,1fr)_44px] sm:grid-cols-[80px_80px_minmax(0,1fr)_44px] items-center gap-2">
                  <input aria-label={`Reply ${i + 1} guest ID`} value={r.guestId} onChange={(e) => set(i, { guestId: e.target.value })} placeholder="G001" className="min-h-11 rounded-lg border border-line px-2 font-mono text-sm" />
                  <input aria-label={`Reply ${i + 1} minute`} type="number" min={0} value={r.atMinute} onChange={(e) => set(i, { atMinute: Number(e.target.value) })} className="min-h-11 rounded-lg border border-line px-2 text-sm" />
                  <input aria-label={`Reply ${i + 1} text`} value={r.text} onChange={(e) => set(i, { text: e.target.value })} placeholder="Reply in the guest's own words" className="min-h-11 rounded-lg border border-line px-3 text-sm" />
                  <button type="button" aria-label={`Remove reply ${i + 1}`} onClick={() => setRows((x) => x.filter((_, j) => j !== i))} className="flex size-11 cursor-pointer items-center justify-center rounded-lg text-muted hover:bg-red-50 hover:text-red-700">
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </div>
              ))}
              <p className="text-xs text-muted">Minute = minutes after the invitations go out. Guests without a row never reply.</p>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" className={btnSecondary} onClick={() => setRows((r) => [...r, { guestId: "", atMinute: 10, text: "" }])}>
                <Plus className="size-4" aria-hidden /> Add reply
              </button>
              <button type="button" className={btnSecondary} onClick={() => setRows([])}>Clear</button>
              <button type="submit" className={`${btnPrimary} ml-auto`} disabled={busy}>
                {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Play className="size-4" aria-hidden />}
                {busy ? "Running…" : "Run simulation"}
              </button>
            </div>
          </fieldset>
        </form>
        {error && (
          <div className="px-5 pb-5">
            <ValidationErrors {...error} />
          </div>
        )}
      </Card>

      {result && (
        <>
          <Card className="border-basil-200">
            <CardHeader title={`[${result.eventId}] Final headcount`} subtitle={`${result.event.eventName} · total ${result.totalHeadcount} of ${result.event.venueCapacity} seats`} />
            <div className="grid grid-cols-1 gap-5 p-5 lg:grid-cols-2">
              <pre className="overflow-x-auto rounded-xl bg-code p-4 font-mono text-sm leading-relaxed text-ink">{result.report}</pre>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs uppercase text-muted">
                    <tr>
                      <th className="px-2 py-1.5">Guest</th>
                      <th className="px-2 py-1.5">Final</th>
                      <th className="px-2 py-1.5 text-right">Seats</th>
                      <th className="px-2 py-1.5">Why</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {result.guests.map((g) => (
                      <tr key={g.guestId} className="align-top">
                        <td className="px-2 py-2 font-mono text-xs">
                          {g.guestId} {g.vip && <Badge tone="brass">VIP</Badge>}
                        </td>
                        <td className="px-2 py-2"><StatusBadge value={g.finalStatus} /></td>
                        <td className="px-2 py-2 text-right font-semibold tabular-nums">{g.seats}</td>
                        <td className="px-2 py-2 text-xs text-muted">{g.note ?? `${g.remindersSent} reminder(s), no reply`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </Card>
          <Card>
            <CardHeader title="Timeline" subtitle="Every email (none delivered) and every reply, by minute" />
            <ol className="divide-y divide-line">
              {[
                ...result.emails.map((e) => ({ t: e.atMinute, kind: "email" as const, e })),
                ...result.replies.map((r) => ({ t: r.atMinute, kind: "reply" as const, r })),
              ]
                .sort((a, b) => a.t - b.t || (a.kind === "reply" ? -1 : 1))
                .map((item, i) => (
                  <li key={i} className="px-5 py-2.5 text-sm">
                    {item.kind === "email" ? (
                      <details>
                        <summary className="flex cursor-pointer flex-wrap items-center gap-2">
                          <span className="w-14 shrink-0 font-mono text-xs text-muted">t+{item.t}m</span>
                          <span className="w-32 shrink-0"><Badge tone="green">{item.e.kind.replace("_", " ")}</Badge></span>
                          <span className="font-medium">{item.e.subject}</span>
                          <span className="text-xs text-muted">to {item.e.to}</span>
                        </summary>
                        <pre className="mt-2 whitespace-pre-wrap rounded-xl bg-cream p-3 font-mono text-xs">{item.e.body}</pre>
                      </details>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="w-14 shrink-0 font-mono text-xs text-muted">t+{item.t}m</span>
                        <span className="w-32 shrink-0"><Badge tone="blue">REPLY {item.r.guestId}</Badge></span>
                        <span>“{item.r.text}”</span>
                        <span className="text-xs text-muted">
                          → {item.r.interpretation ? `${item.r.interpretation.engine === "ai" ? "AI" : "rules"}: ${item.r.interpretation.intent}${item.r.interpretation.partySize ? ` ×${item.r.interpretation.partySize}` : ""} · ` : ""}
                          {item.r.outcome}
                        </span>
                      </div>
                    )}
                  </li>
                ))}
            </ol>
          </Card>
        </>
      )}
    </div>
  );
}
