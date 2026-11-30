# Decision register

| ID | Decision | Why | Source |
|---|---|---|---|
| D1 | The caterer is never contacted; there is no caterer field. | Explicit PDF constraint ("never contacts the caterer") overrides the owner's wish. | PDF p.1 |
| D2 | The count column is seats for the whole party (guest + plus-ones). 0 if not seated. | The example `G001 \| ATTENDING \| 2`, and "total headcount including plus-ones". | Product owner, 2026-11-30 |
| D3 | Still unclear after one clarification, or silent after it → `DECLINED`. | PDF: "counted as not attending". The guest did reply, so `NO_REPLY` is wrong. | Product owner |
| D4 | Opt-out → `DECLINED`, and never contacted again. | Not attending, and asked to be left alone. | Product owner |
| D5 | Seats are allocated once, at close. | VIP priority can't be honoured live without bumping guests who were already confirmed. | Product owner |
| D6 | Priority: VIP, then the time of the reply that confirmed attendance, then sheet order. | PDF: "VIPs… first, then the others in the order they replied". | Product owner |
| D7 | Whole parties only; greedy first-fit (a later, smaller party may take leftover seats). | A party is never split. Seats are used as fully as possible within priority order. | Product owner |
| D8 | Report footer: a blank line, then `Total headcount: N`, then `Dietary requirements:` with one `label: count` line each (or `Dietary requirements: none`). | The PDF gives no exact format; this one is simple and machine-parseable. | Product owner |
| D9 | Subjects: `[EV] Final headcount` and `[EV] ESCALATION [Gxxx]`. Every other subject also starts with `[EV] `. | PDF examples plus the prefix rule. | PDF p.2 |
| D10 | Reminders at `gap` and `2×gap` after the invitations, only while the window is open and the guest hasn't replied. An unclear reply stops reminders (clarification instead). | "reminder after the gap… no more than two". | PDF + engineering |
| D11 | A reply counts if received at or before `closes_at`. The window closes 60 s later (grace) so that mail can still be fetched. | Deterministic deadline-race rule. | Engineering |
| D12 | A reply after close is ignored and logged; no email. | The final report has already gone out. | Engineering |
| D13 | Changed RSVPs: the latest reply wins. The guest keeps their original confirmation time unless they stop attending and later re-confirm. An unclear update from an already-confirmed guest keeps their confirmation. | Avoids penalising small corrections, and avoids guessing. | Engineering |
| D14 | Dietary counts only what is written, normalised (veg → vegetarian), counted for seated people only, and never more than the party size. | "count of each dietary requirement"; anti-hallucination rule. | Engineering |
| D15 | The whole file is rejected on any error, and every error is listed. The host is emailed only if `host_email` and `event_id` are usable. | PDF: "nothing should go out to guests". | PDF p.2 |
| D16 | Email goes through the owner's Gmail (SMTP + IMAP, app password). | Resend's sandbox can only email the account owner, and no domain is available. | Product owner |
| D17 | Scheduling uses Vercel Workflows (durable `sleep`). Every status read also advances the event idempotently. | Vercel Hobby cron runs once a day at most. | Vercel docs, 2026-11-30 |
| D18 | Database is Neon Postgres, not Supabase. | Supabase free projects pause after a week of inactivity, and grading may come later than that. | Vendor pricing pages, 2026-11-30 |
| D19 | Reserved/test domains are processed but never delivered to (recorded). | They can never receive mail, and sending to them harms the sender's reputation. | RFC 2606 / 6761 |
| D20 | `POST /api/simulate` runs the same engine on a simulated clock. | A grading script can't read inboxes or wait 45 minutes. | Phase 0 review |
