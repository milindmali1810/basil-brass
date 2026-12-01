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
        <header className="sticky top-0 z-20 border-b border-line bg-cream/90 backdrop-blur">
          <nav className="wrap flex h-14 items-center justify-between gap-4 sm:h-[72px]" aria-label="Main">
            <Link href="/" className="flex items-center gap-2.5 font-display text-xl text-ink">
              <span aria-hidden className="inline-grid size-[26px] place-items-center rounded-md bg-basil-600 text-[15px] text-cream">B</span>
              Basil &amp; Brass
            </Link>
            <div className="flex items-center gap-2">
              <Link href="/simulate" className="inline-flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-ink hover:bg-basil-50">
                Test run
              </Link>
              <Link href="/#upload" className="hidden min-h-11 items-center rounded-lg bg-basil-600 px-5 text-sm font-medium text-cream hover:bg-basil-700 sm:inline-flex">
                Upload a guest list
              </Link>
            </div>
          </nav>
        </header>
        <main className="flex-1">{children}</main>
        <footer className="border-t border-line">
          <div className="wrap flex flex-col gap-2 py-6 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
            <p>Basil &amp; Brass Events, Pune · Emails go to guests and the host only, never the caterer.</p>
            <Link href="/docs" className="underline underline-offset-2 hover:text-ink">File format &amp; API</Link>
          </div>
        </footer>
      </body>
    </html>
  );
}
