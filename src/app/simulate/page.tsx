import { Simulator } from "@/components/Simulator";

export const metadata = { title: "Test run — Basil & Brass" };

export default function SimulatePage() {
  return (
    <div className="wrap py-12">
      <h1 className="font-display text-4xl font-medium tracking-tight text-ink sm:text-5xl">Test run</h1>
      <p className="mt-4 max-w-2xl text-lg text-muted">
        Run a whole event in seconds with scripted guest replies. It uses the same rules as a live event, on a simulated clock. Nothing is emailed.
      </p>
      <Simulator />
    </div>
  );
}
