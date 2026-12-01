import { Simulator } from "@/components/Simulator";

export const metadata = { title: "Test run — Basil & Brass" };

export default function SimulatePage() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="font-display text-3xl font-semibold text-basil-900">Test run</h1>
      <p className="mt-2 max-w-2xl text-muted">
        Run a whole event in seconds with scripted guest replies. It uses the same rules as a live event, on a simulated clock. Nothing is emailed.
      </p>
      <Simulator />
    </div>
  );
}
