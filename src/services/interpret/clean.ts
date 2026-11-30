// Prepare a raw email reply for interpretation: keep only what the guest newly wrote.

const QUOTE_HEADERS = [
  /^on\s.+wrote:\s*$/i, // Gmail / Apple Mail
  /^-{2,}\s*original message\s*-{2,}/i, // Outlook
  /^-{2,}\s*forwarded message/i,
  /^from:\s.+$/i, // Outlook header block
  /^_{10,}$/,
  /^sent from my (iphone|ipad|android|phone|samsung)/i,
];

export function cleanReply(raw: string): string {
  const text = raw.replace(/\r\n?/g, "\n");
  // Gmail sometimes wraps "On <date>, <name> wrote:" over two lines.
  const joined = text.replace(/\nOn ([^\n]{0,200})\n([^\n]{0,200})wrote:/gi, "\nOn $1 $2wrote:");
  const out: string[] = [];
  for (const line of joined.split("\n")) {
    const l = line.trim();
    if (QUOTE_HEADERS.some((re) => re.test(l))) break;
    if (l === "--" || l === "-- ") break; // signature delimiter
    if (l.startsWith(">")) continue; // quoted line
    out.push(line);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 1500);
}

const AUTO_SUBJECT = /(out of (the )?office|automatic reply|auto[- ]?reply|autoreply|away from (the )?office|on (annual )?leave|delivery status notification|undeliverable|mail delivery (failed|subsystem)|returned mail)/i;

/** Detect auto-responders and bounces from headers/subject/body. */
export function isAutomatic(opts: { subject?: string; headers?: Record<string, string>; from?: string; text?: string }): boolean {
  const h = opts.headers ?? {};
  const autoSubmitted = (h["auto-submitted"] ?? "").toLowerCase();
  if (autoSubmitted && autoSubmitted !== "no") return true;
  if (h["x-autoreply"] || h["x-autorespond"] || /^(bulk|junk|auto_reply)$/i.test(h["precedence"] ?? "")) return true;
  if (/^(mailer-daemon|postmaster)@/i.test(opts.from ?? "")) return true;
  if (AUTO_SUBJECT.test(opts.subject ?? "")) return true;
  if (/^(i am|i'm) (currently )?(out of (the )?office|away|on leave)/i.test((opts.text ?? "").trim())) return true;
  return false;
}
