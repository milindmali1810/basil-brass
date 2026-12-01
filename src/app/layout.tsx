import type { Metadata } from "next";
import Link from "next/link";
import { Mona_Sans } from "next/font/google";
import "./globals.css";

const mona = Mona_Sans({ subsets: ["latin"], variable: "--font-mona" });

export const metadata: Metadata = {
  title: "Basil & Brass — RSVP & Headcount",
  description: "Upload a guest list. Get a reliable headcount and dietary summary — without chasing a single guest.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={mona.variable}>
      <body className="min-h-screen flex flex-col">
        <header className="border-b border-line bg-cream/90 backdrop-blur sticky top-0 z-20">
          <nav className="mx-auto max-w-6xl px-4 h-16 flex items-center justify-between gap-4" aria-label="Main">
            <Link href="/" className="flex items-center gap-2 font-display text-xl text-ink">
              <span aria-hidden className="inline-grid size-6 place-items-center rounded-md bg-basil-600 text-sm text-cream">B</span>
              Basil &amp; Brass
            </Link>
            <Link href="/simulate" className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-ink hover:bg-basil-50">
              Test run
            </Link>
          </nav>
        </header>
        <main className="flex-1">{children}</main>
        <footer className="border-t border-line px-4 py-6 text-center text-xs text-muted">
          Basil &amp; Brass Events, Pune · Emails go to guests and the host only, never the caterer. ·{" "}
          <Link href="/docs" className="underline underline-offset-2 hover:text-ink">File format &amp; API</Link>
        </footer>
      </body>
    </html>
  );
}
