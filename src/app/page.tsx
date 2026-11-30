import Link from "next/link";
import { BellRing, Bot, ClipboardCheck, Download, FlaskConical, MailCheck, ShieldCheck, Users } from "lucide-react";
import { UploadForm } from "@/components/UploadForm";
import { Card, CardHeader, btnSecondary } from "@/components/ui";

const STEPS = [
  { icon: MailCheck, title: "Invite", text: "Every guest gets one email asking: attending? bringing anyone? dietary needs?" },
  { icon: BellRing, title: "Chase", text: "Non-repliers get up to 2 reminders at the event's gap. Decliners and opt-outs are never emailed again." },
  { icon: Bot, title: "Understand", text: "AI reads replies in plain words (“will bring my wife”, “maybe”). Unclear replies get one clarifying email." },
  { icon: Users, title: "Seat", text: "At close, code allocates seats: capacity counts plus-ones, VIPs first, then reply order. Overflow is waitlisted and told." },
  { icon: ClipboardCheck, title: "Report", text: "The host gets “Final headcount” with one line per guest, total and dietary counts. Silent VIPs are escalated." },
];

export default function Home() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:py-14">
      <div className="grid gap-10 lg:grid-cols-[1.1fr_1fr] lg:items-start">
        <div>
          <p className="text-sm font-semibold uppercase tracking-widest text-brass-600">Basil &amp; Brass Events · Pune</p>
          <h1 className="mt-3 font-display text-4xl font-semibold leading-tight text-basil-900 sm:text-5xl">
            Get the headcount right, without chasing a single guest.
          </h1>
          <p className="mt-4 max-w-xl text-lg text-muted">
            Upload one Excel guest list. The system emails every guest, reads their replies, sends reminders, respects
            capacity and VIP priority, and sends the host one reliable final headcount and dietary summary.
          </p>
          <ol className="mt-8 space-y-4">
            {STEPS.map(({ icon: Icon, title, text }, i) => (
              <li key={title} className="flex gap-4">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-basil-50 text-basil-600 ring-1 ring-basil-100">
                  <Icon className="size-5" aria-hidden />
                </span>
                <div>
                  <p className="font-semibold text-ink">
                    {i + 1}. {title}
                  </p>
                  <p className="text-sm text-muted">{text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Start a live event" subtitle="Real emails go to guests and the host. The window runs on the minutes in your file." />
            <div className="p-5">
              <UploadForm />
            </div>
          </Card>
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3 p-5">
              <div className="flex items-start gap-3">
                <FlaskConical className="mt-0.5 size-5 text-brass-600" aria-hidden />
                <div>
                  <p className="font-semibold text-ink">Try it instantly</p>
                  <p className="text-sm text-muted">Simulate a whole event with scripted replies. Nothing is sent.</p>
                </div>
              </div>
              <Link href="/simulate" className={btnSecondary}>
                Open simulator
              </Link>
            </div>
          </Card>
        </div>
      </div>

      <div className="mt-14 grid gap-6 lg:grid-cols-2">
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
            <pre className="mt-2 overflow-x-auto rounded-xl bg-basil-900 p-4 font-mono text-xs leading-relaxed text-basil-50">{`G001 | ATTENDING | 2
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

      <Card className="mt-6" >
        <div id="api" className="scroll-mt-20" />
        <CardHeader title="API for automated testing" subtitle="JSON in, JSON out. The same engine powers the UI." />
        <div className="grid gap-4 p-5 text-sm md:grid-cols-2">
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
          <pre className="overflow-x-auto rounded-xl bg-basil-900 p-4 font-mono text-xs text-basil-50 md:col-span-2">{`curl -F "file=@guests.xlsx" \\
     -F 'replies=[{"guestId":"G001","text":"Yes, I will bring my wife. I am vegetarian","atMinute":3}]' \\
     https://<this-site>/api/simulate`}</pre>
        </div>
      </Card>
    </div>
  );
}
