import { Simulator } from "@/components/Simulator";

export const metadata = { title: "Simulate an event — Basil & Brass" };

export default function SimulatePage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <p className="text-sm font-semibold uppercase tracking-widest text-brass-600">Simulation mode · nothing is sent</p>
      <h1 className="mt-2 font-display text-3xl font-semibold text-basil-900">Run a whole event in seconds</h1>
      <p className="mt-2 max-w-3xl text-muted">
        Upload a guest list and script some guest replies with the minute they arrive. The real engine runs on a simulated
        clock: invitations, reminders, AI reading of replies, clarification, seat allocation, waitlist, VIP escalation and
        the final report. Every email is shown, none is delivered.
      </p>
      <Simulator />
    </div>
  );
}
