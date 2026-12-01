"use client";
import { Loader2, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { FileDrop } from "./FileDrop";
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
      <FileDrop id="live-file" file={file} onFile={(f) => (setFile(f), setError(null))} />
      {error && <ValidationErrors {...error} />}
      <button type="submit" className={`${btnPrimary} w-full`} disabled={busy}>
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />}
        {busy ? "Validating and starting…" : "Validate & start RSVP"}
      </button>
      <p className="text-center text-xs text-muted">
        Real emails go to your guests. If the file has a problem, nothing is sent and you&apos;ll see exactly what to fix.
      </p>
    </form>
  );
}
