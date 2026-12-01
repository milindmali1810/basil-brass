import type { Metadata } from "next";
import Link from "next/link";
import { Inter, Playfair_Display } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const playfair = Playfair_Display({ subsets: ["latin"], variable: "--font-playfair" });

export const metadata: Metadata = {
  title: "Basil & Brass — RSVP & Headcount",
  description: "Upload a guest list. Get a reliable headcount and dietary summary — without chasing a single guest.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${playfair.variable}`}>
      <body className="min-h-screen flex flex-col">
        <header className="border-b border-line bg-white/80 backdrop-blur sticky top-0 z-20">
          <nav className="mx-auto max-w-6xl px-4 h-16 flex items-center justify-between gap-4" aria-label="Main">
            <Link href="/" className="flex items-center gap-2 font-display text-xl font-semibold text-basil-700">
              <span aria-hidden className="inline-block size-3 rounded-full bg-basil-600 ring-4 ring-brass-100" />
              Basil <span className="text-brass-600">&amp;</span> Brass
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
