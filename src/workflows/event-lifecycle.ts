// Durable per-event timer (Vercel Workflows). The workflow holds no business state: each step
// re-reads the event from Postgres via `tick`, does whatever is due (inbox poll, reminders,
// close + allocation + reports), and returns when to wake next. It survives crashes and
// redeploys, and keeps running with no browser open.
import { sleep } from "workflow";

export async function eventLifecycle(eventId: string) {
  "use workflow";
  for (let i = 0; i < 1000; i++) {
    const wakeAt = await tickStep(eventId);
    if (wakeAt === null) return { eventId, ticks: i + 1, status: "closed" };
    await sleep(new Date(wakeAt));
  }
  return { eventId, status: "tick limit reached" };
}

async function tickStep(eventId: string): Promise<number | null> {
  "use step";
  const { tick } = await import("@/services/live");
  const r = await tick(eventId);
  if (!r) return null; // event deleted/unknown
  if (r.state.status === "CLOSED" && !r.state.outbox.some((e) => e.status === "QUEUED" || e.status === "SENDING")) return null;
  return Math.max(r.nextWakeAt ?? Date.now() + 30_000, Date.now() + 2_000);
}
