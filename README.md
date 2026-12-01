# Basil & Brass — automated RSVP, headcount and dietary summary

Upload one Excel guest list. The system handles the rest:
- emails every guest and reads their free-text replies (AI);
- sends reminders and clarification emails;
- applies venue capacity with VIP priority;
- waitlists overflow and escalates silent VIPs;
- sends the host one **Final headcount** email.

It never contacts the caterer.

**Live app:** https://basil-brass.vercel.app · **Stack:** Next.js 16 (App Router, TypeScript strict) on Vercel · Vercel Workflows (durable timers) · Neon Postgres · Gmail SMTP/IMAP · Vercel AI Gateway + AI SDK 7 (structured output) · ExcelJS · Vitest

> Governing principle: **AI understands. Code decides. Automation executes. Tests verify.**
> The LLM only turns a reply into a validated structure. Deterministic code decides everything else:
> seats, statuses, who gets emailed and when, and the report.

---

## 1. Input — one `.xlsx` per event ([template](public/BasilBrass_Input_Template.xlsx))

| Sheet | Columns (header row; order and case don't matter) |
|---|---|
| `Guests` | `guest_id`, `name`, `email`, `vip` (Yes/No; Y/N, True/False, 1/0 and blank = No also accepted) |
| `Event` (one row) | `event_id`, `event_name`, `venue_capacity`, `host_email`, `reminder_gap_minutes`, `rsvp_window_minutes` |

The **whole file is validated before anything is sent**. Any of these problems rejects the file:
- a missing sheet or column;
- an empty guest list;
- a guest with no email or an invalid email;
- a duplicate `guest_id`;
- an invalid `vip` value;
- a missing `event_id` or `host_email`;
- a capacity that is not a whole number ≥ 1;
- a gap or window that is not > 0;
- an unreadable file, or a file over 2 MB or over 500 guests.

When a file is rejected:
- **no guest is contacted**;
- the API returns `422` with every problem listed;
- the host is emailed the problem list, if the file has a usable host email and event ID.

## 2. Output

When the RSVP window closes, the host receives **exactly one** email:

```
Subject: [EV-01] Final headcount

G001 | ATTENDING | 2
G002 | DECLINED | 0
G003 | WAITLISTED | 0
G004 | NO_REPLY | 0

Total headcount: 2
Dietary requirements:
vegetarian: 1
jain: 1
```

- The report has one line per guest, in sheet order. The number is the seats for the guest's whole party (guest + plus-ones), and is 0 if they are not seated.
- `Total headcount` includes plus-ones.
- Dietary lines count **seated** people only. With none, the line reads `Dietary requirements: none`.
- A VIP with no reply at close gets a **separate** email to the host: `[EV-01] ESCALATION [G004]`.
- **Every** subject starts with `[<event_id>]`.

## 3. Business rules (decision register in [docs/decisions.md](docs/decisions.md))

| Situation | Behaviour |
|---|---|
| Start | Every guest gets one invitation asking: attending? bringing anyone? dietary needs? |
| No reply | Reminder at `gap`, then at `2×gap`, only while the window is still open. **Max 2.** |
| Declined / "stop emailing me" | Never emailed again (reminders and waitlist notices included). Reported as `DECLINED`. |
| Unclear ("maybe", "coming with my family") | **One** clarification email. Still unclear afterwards, or silent → counted as not attending (`DECLINED`). |
| Changed RSVP | The latest reply before close wins ("my husband can't come anymore" → party 2 → 1). Declining frees the seat. |
| Reply after close | Ignored for the headcount; logged. |
| Capacity | Applied once, at close. Includes plus-ones and is never exceeded. **VIPs first**, then by the time of the confirming reply (sheet order breaks ties). **Whole parties only**, greedy (a later, smaller party may take seats left over). |
| Overflow | `WAITLISTED`, and the guest is emailed clearly that their seat is not confirmed. |
| Silent VIP | `NO_REPLY \| 0`, not counted, separate ESCALATION email to the host straight away at close. |
| Recipients | Default-deny: only the event's host and its guests. Never the caterer, and never an address taken from a reply. |

## 4. How it runs

```
Upload ─▶ POST /api/events ─▶ validate whole file ─▶ save event (Postgres) ─▶ start durable workflow
Workflow (per event): tick ─▶ sleep until next due time ─▶ tick … (survives crashes, redeploys, closed browsers)
  tick = poll Gmail inbox for replies (+bb-<token> address) → AI interpretation (schema-validated)
       → deterministic engine: reminders / clarifications / close → allocate seats → waitlist,
         escalations, final report → claim-then-send emails (no duplicates under concurrency)
Any status read also runs an idempotent tick, so the event progresses even if a timer is late.
```

- **State:** one JSONB row per event with optimistic versioning. Concurrent writers retry on fresh state, so no update is lost or applied twice. Duplicate replies are de-duplicated by Message-ID.
- **Reply routing:** each guest's emails carry a unique Reply-To (`you+bb-<token>@gmail.com`). Replies are matched to the guest and event by that token, not by the subject line.
- **Deadline rule:** a reply counts if the mailbox received it at or before the deadline. The window closes 60 s after the deadline so those replies can be fetched.
- **Undeliverable test addresses** (`example.com`, `*.test`, `*.invalid`, …) can never receive mail. They are processed normally, and their emails are recorded and shown, but not sent.
- **Email delivery status** is tracked honestly: `SENT` means accepted by Gmail SMTP, not "read by guest".
- **Reading replies:** an LLM via AI Gateway reads each reply into a strict, validated schema. If the model is unavailable, a deterministic rules reader takes over. The rules reader is tested on a 100-phrase corpus covering numbers and "+2", "me and my partner", declines like "out of town", opt-outs, Hinglish, and updates such as "my husband can't come anymore". It uses the guest's current RSVP for updates. Anything uncertain gets one clarification email, never a guess.
- **No file handy?** The **Test run** page (header link) has one-click buttons for a bundled 6-minute demo list and a deliberately broken file. The landing page stays upload-only.

## 5. API (for automated testing)

| Method & path | Purpose |
|---|---|
| `POST /api/simulate` | multipart: `file` and optional `replies` = JSON `[{guestId, text, atMinute}]`, **or** JSON body `{"workbook": "<base64 .xlsx>", "replies": [...]}`. Runs the **whole event instantly on a simulated clock** (same engine) and returns `report`, `finalReport{subject,body}`, `guests[]`, and every `emails[]` and `replies[]`. Nothing is sent. |
| `POST /api/events` | multipart `file` → `201 {id, links}` (live event started) or `422 {error:{code:"INVALID_WORKBOOK", details[], hostNotification}}` |
| `GET /api/events/{id}` | live state: guests, emails with delivery status, replies with their interpretation, audit trail, report |
| `GET /api/events/{id}/report` | `text/plain` final report (`409` while the window is open) |
| `POST /api/events/{id}/replies` | JSON `{guestId, text}`: reply as a guest (same pipeline, labelled *simulated*) |
| `GET /api/health` | database / email / AI status and deployed commit |

```bash
curl -F "file=@samples/valid-demo-6min.xlsx" \
     -F 'replies=[{"guestId":"G001","text":"Yes, with my wife. I am vegetarian","atMinute":1}]' \
     https://<app>/api/simulate
```

Errors always use the shape `{ok:false, error:{code, message, details?}}` with a proper HTTP status. The app never returns an unhandled 500 for bad input.

## 6. Run locally

```bash
npm install
npm run dev          # http://localhost:3000 — in-memory store, record-only email, rules-only AI
npm test             # unit + acceptance tests
npm run build
node scripts/make-samples.mjs   # regenerate sample workbooks in ./samples
```

Environment variables ([.env.example](.env.example)). All are optional locally:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Neon Postgres. Tables are created automatically (see `scripts/migrate.mjs`). |
| `GMAIL_USER`, `GMAIL_APP_PASSWORD` | Real sending and reply reading. Without them, emails are *recorded only*. |
| `EMAIL_ALLOWLIST`, `EMAIL_DAILY_CAP` | Safety limits for the public deployment (default cap 400/day). |
| `AI_MODEL` | AI Gateway model id (default `openai/gpt-4o-mini`). On Vercel, auth is automatic (OIDC). |

## 7. Tests

`npm test` runs the Vitest suites:
- **workbook** — the template, unseen shapes, and every exception;
- **engine** — reminders, clarification, opt-out, capacity/VIP/waitlist, escalation, the exact report format, and a 500-case property test that capacity is never exceeded;
- **interpreter** — the PDF's example phrases, quote stripping, auto-reply detection.

The results are in [docs/test-report.md](docs/test-report.md).

## 8. Known limitations

- Gmail free accounts allow about 500 recipients/day. The app has its own daily cap (`EMAIL_DAILY_CAP`).
- `SENT` means accepted by Gmail's SMTP server. Inbox delivery is outside the app's control.
- Reply polling runs every minute while a window is open, so live reactions (clarifications) can take up to about 1 minute.
- If the AI Gateway is unavailable, a conservative rules engine reads replies. Anything uncertain gets a clarification email, never a guess.
- The public upload is protected by a per-network rate limit, a guest-count limit, recipient default-deny, reserved-domain blocking and a daily cap. There is no login, by design (the grading link must open without one).
