import Link from "next/link";
import { BellRing, Bot, ClipboardCheck, Download, FlaskConical, MailCheck, Users } from "lucide-react";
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
            <CardHeader
              title="Start a live event"
              subtitle="Real emails go to guests and the host. The window runs on the minutes in your file."
              right={
                <a href="/BasilBrass_Input_Template.xlsx" download className="inline-flex items-center gap-1.5 text-sm font-semibold text-basil-700 underline underline-offset-2 hover:text-basil-900">
                  <Download className="size-4" aria-hidden /> Template
                </a>
              }
            />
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

    </div>
  );
}
