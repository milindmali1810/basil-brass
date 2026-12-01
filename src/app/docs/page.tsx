import { Download, ShieldCheck } from "lucide-react";
import { Card, CardHeader, btnSecondary } from "@/components/ui";

export const metadata = { title: "Format & API — Basil & Brass" };

export default function DocsPage() {
  return (
    <div className="wrap py-12">
      <p className="text-sm font-semibold uppercase tracking-widest text-brass-600">Reference</p>
      <h1 className="mt-2 font-display text-4xl font-medium tracking-tight text-ink sm:text-5xl">File format &amp; API</h1>
      <p className="mt-4 max-w-3xl text-lg text-muted">
        What the guest-list workbook must contain, what the host receives at the end, and the JSON API used for automated testing.
      </p>
      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Input format"
            subtitle="One workbook per event. Header names matter; column order doesn't."
            right={
              <a href="/BasilBrass_Input_Template.xlsx" download className={btnSecondary}>
                <Download className="size-4" aria-hidden /> Template
              </a>
            }
          />
          <div className="space-y-4 p-5 text-sm">
            <div>
              <p className="font-semibold text-ink">
                Sheet <code className="rounded bg-cream px-1.5 py-0.5">Guests</code>, one row per guest
              </p>
              <p className="mt-1 font-mono text-xs text-muted">guest_id · name · email · vip (Yes/No)</p>
            </div>
            <div>
              <p className="font-semibold text-ink">
                Sheet <code className="rounded bg-cream px-1.5 py-0.5">Event</code>, one row
              </p>
              <p className="mt-1 font-mono text-xs text-muted">
                event_id · event_name · venue_capacity · host_email · reminder_gap_minutes · rsvp_window_minutes
              </p>
            </div>
            <p className="flex gap-2 text-muted">
              <ShieldCheck className="size-4 shrink-0 text-basil-600" aria-hidden />
              Rejected without contacting anyone: missing sheet, empty guest list, guest with no or invalid email, missing
              host email, duplicate guest IDs, non-numeric capacity or minutes.
            </p>
          </div>
        </Card>

        <Card>
          <CardHeader title="Output format" subtitle="Email to the host when the window closes. Subjects always start with the event ID." />
          <div className="p-5 text-sm">
            <p className="font-mono text-xs text-muted">Subject: [EV-01] Final headcount</p>
            <pre className="mt-2 overflow-x-auto rounded-xl bg-code p-4 font-mono text-xs leading-relaxed text-ink">{`G001 | ATTENDING | 2
G002 | DECLINED | 0
G003 | WAITLISTED | 0
G004 | NO_REPLY | 0

Total headcount: 2
Dietary requirements:
vegetarian: 1
jain: 1`}</pre>
            <p className="mt-3 text-muted">
              The number is seats for the guest&apos;s whole party. A VIP who doesn&apos;t reply also triggers a separate{" "}
              <span className="font-mono text-xs">[EV-01] ESCALATION [G004]</span> email.
            </p>
          </div>
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader title="API for automated testing" subtitle="JSON in, JSON out. The same engine powers the UI." />
        <div className="grid grid-cols-1 gap-4 p-5 text-sm md:grid-cols-2">
          {[
            ["POST /api/simulate", "Multipart: file + optional replies JSON [{guestId, text, atMinute}]. Runs the whole event instantly and returns the exact report and every email."],
            ["POST /api/events", "Multipart: file. Starts a live event: 201 {id, links}, or 422 {error:{code, details[]}} with nothing sent."],
            ["GET /api/events/{id}", "Live status: guests, emails, replies, countdown, and the report once closed."],
            ["GET /api/events/{id}/report", "The exact final headcount as text/plain (409 while the window is open)."],
            ["POST /api/events/{id}/replies", 'JSON {"guestId","text"}: reply as a guest (labelled simulated).'],
            ["GET /api/health", "Service, database, email and AI status, plus the deployed commit."],
          ].map(([route, desc]) => (
            <div key={route} className="rounded-xl border border-line bg-cream/50 p-3">
              <p className="font-mono text-xs font-semibold text-basil-700">{route}</p>
              <p className="mt-1 text-muted">{desc}</p>
            </div>
          ))}
          <pre className="overflow-x-auto rounded-xl bg-code p-4 font-mono text-xs text-ink md:col-span-2">{`curl -F "file=@guests.xlsx" \\
     -F 'replies=[{"guestId":"G001","text":"Yes, I will bring my wife. I am vegetarian","atMinute":3}]' \\
     https://basil-brass.vercel.app/api/simulate`}</pre>
        </div>
      </Card>
    </div>
  );
}
