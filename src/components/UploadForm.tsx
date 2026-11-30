"use client";
import { Loader2, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FileDrop, SampleButtons } from "./FileDrop";
import { btnPrimary, ValidationErrors, type ApiIssue } from "./ui";

interface ErrorState {
  message: string;
  details: ApiIssue[];
  hostNotification?: { sent?: boolean; status?: string; to?: string; reason?: string };
}

export function UploadForm() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ErrorState | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return setError({ message: "Choose the guest list file first.", details: [] });
    setBusy(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/events", { method: "POST", body: fd });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) return router.push(`/events/${data.id}`);
      setError({
        message: data?.error?.message ?? `Upload failed (HTTP ${res.status}).`,
        details: data?.error?.details ?? [],
        hostNotification: data?.error?.hostNotification,
      });
    } catch {
      setError({ message: "Network error: the file could not be uploaded. Please try again.", details: [] });
    }
    setBusy(false);
  }

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div>
        <FileDrop id="live-file" file={file} onFile={(f) => (setFile(f), setError(null))} />
        <SampleButtons disabled={busy} onFile={(f) => (setFile(f), setError(null))} />
      </div>
      {error && <ValidationErrors {...error} />}
      <button type="submit" className={`${btnPrimary} w-full`} disabled={busy}>
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />}
        {busy ? "Validating and starting…" : "Validate & start RSVP"}
      </button>
      <p className="text-xs text-muted">
        The whole file is checked first. If anything is wrong, no guest is contacted and the host is told what to fix.
      </p>
    </form>
  );
}
