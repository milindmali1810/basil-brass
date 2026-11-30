// Runs a whole event on a simulated clock using exactly the same engine as live mode.
// Nothing is delivered: every email is RECORDED. Used by POST /api/simulate and the tests.
import { advance, applyReply, createEvent, reminderTimes } from "./engine";
import type { EventInput, EventState, GuestInput, Interpretation } from "./types";

export interface ScriptedReply {
  guestId: string;
  text: string;
  atMinute: number; // minutes after the invitations went out
}

export type Interpreter = (text: string, guest: { partySize: number | null; state: string }) => Promise<Interpretation | null>;

export const SIM_EPOCH = new Date("2026-01-01T04:30:00.000Z"); // 10:00 IST — fixed so output is reproducible

export async function simulateEvent(
  event: EventInput,
  guests: GuestInput[],
  replies: ScriptedReply[],
  interpret: Interpreter,
  opts: { id?: string; warnings?: string[] } = {},
): Promise<EventState> {
  let n = 0;
  const s = createEvent(event, guests, {
    id: opts.id ?? "simulation",
    now: SIM_EPOCH,
    newToken: () => `sim${++n}`,
    replyToFor: () => null,
    warnings: opts.warnings,
  });
  const at = (m: number) => new Date(SIM_EPOCH.getTime() + m * 60_000);
  const reminders = reminderTimes(s);
  // Tick the clock through every reminder time up to `target`, then to `target` itself.
  const advanceTo = (target: Date) => {
    for (const t of reminders) if (t.getTime() <= target.getTime()) advance(s, t, () => null);
    advance(s, target, () => null);
  };
  const ordered = replies.map((r, i) => ({ ...r, i })).sort((a, b) => a.atMinute - b.atMinute || a.i - b.i);
  for (const r of ordered) {
    const t = at(r.atMinute);
    advanceTo(new Date(t.getTime() - 1)); // a reply at the same minute beats a reminder
    const g = s.guests.find((x) => x.guestId === r.guestId);
    const interp = g && s.status === "OPEN" && t.getTime() <= Date.parse(s.closesAt) ? await interpret(r.text, g) : null;
    applyReply(s, r.guestId, interp, t, t, { messageId: `sim-${r.i}`, source: "simulated", text: r.text }, () => null);
  }
  advanceTo(new Date(s.closesAt));
  for (const e of s.outbox) {
    e.status = "RECORDED";
    e.statusDetail = "Simulation — not delivered";
  }
  return s;
}
