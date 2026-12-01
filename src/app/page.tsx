import { Download } from "lucide-react";
import { UploadForm } from "@/components/UploadForm";
import { Card } from "@/components/ui";

// Landing = one job: upload the guest list. (Test runs and reference docs live behind the header/footer.)
export default function Home() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-12 sm:py-20">
      <h1 className="text-balance text-center font-display text-4xl font-semibold leading-tight text-basil-900 sm:text-5xl">
        Get the headcount right, without chasing a single guest.
      </h1>
      <p className="mx-auto mt-4 max-w-xl text-center text-lg text-muted">
        Upload your guest list. We email every guest, read their replies and send you one final headcount with a dietary summary.
      </p>

      <Card className="mt-10">
        <div className="flex items-start justify-between gap-4 border-b border-line px-6 py-4">
          <div>
            <h2 className="font-semibold text-ink">Start an RSVP</h2>
            <p className="mt-0.5 text-sm text-muted">One Excel file with a Guests sheet and an Event sheet.</p>
          </div>
          <a
            href="/BasilBrass_Input_Template.xlsx"
            download
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 text-sm font-semibold text-basil-700 underline underline-offset-2 hover:text-basil-900"
          >
            <Download className="size-4" aria-hidden /> Template
          </a>
        </div>
        <div className="p-6">
          <UploadForm />
        </div>
      </Card>
    </div>
  );
}
