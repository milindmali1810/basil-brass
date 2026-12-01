# Test execution report — 2026-11-30

Status legend: **PASS** (executed, evidence below) · **BLOCKED** (dependency missing) · **NOT RUN**

## 1. Automated suite (`npm test`, Vitest 5) — 156/156 PASS (+1 opt-in live AI eval)

| Suite | Tests | Covers |
|---|---|---|
| `tests/workbook.test.ts` | 20 | Official template parses exactly. Unseen shapes: header case/order, unicode, whitespace, hyperlink/`mailto:` cells, numbers as text, formula cached results, blank rows. Exceptions T01–T04: missing sheets, empty list, missing/invalid email, duplicate IDs, missing host, bad capacity/gap/window, bad VIP, missing columns, garbage bytes, >500 guests. |
| `tests/engine.test.ts` | 36 | T05–T23: reminders (max 2, timing, stop on reply, reply at the same minute), clarification limit, opt-out/decline suppression, changed RSVPs, deadline edge cases, duplicate message, idempotent close, grace period. Capacity K1–K6: VIP last, greedy, exact fit, plus-one overflow, more VIPs than seats, tie-break. **Property test: 500 random scenarios, capacity never exceeded, parties never split.** Escalations; exact report text; subject prefix; host/guest-only recipients (no caterer). |
| `tests/interpret.test.ts` | 22 | Rules interpreter on every PDF phrase plus common replies; quote stripping (Gmail/Outlook); auto-reply/bounce detection. |
| `tests/interpret-corpus.test.ts` | 78 | Broad reply corpus, written before the rules were extended: 15 ways to say yes, 16 party-size forms, 14 declines, 5 opt-outs, 11 unclear/edge cases (incl. substitute guest), 9 dietary combinations, Hinglish, and context-aware RSVP updates. |
| `tests/ai-eval.test.ts` | 1 (opt-in) | Live LLM eval, 22 labelled replies including prompt injection and Hinglish. **BLOCKED**: AI Gateway needs a card on file (see §4). |

Expected outcomes for the engine tests were written by an independent reviewer subagent in Phase 0, before the implementation existed.

## 2. Local end-to-end (dev server) — PASS
- `POST /api/simulate` with the official template: NO_REPLY VIP → 2 reminders (t+15, t+30), `[EV-01] ESCALATION [G001]`, `[EV-01] Final headcount`.
- All four invalid samples → `422 INVALID_WORKBOOK`, `guestEmailsSent: 0`; host notified only when a host email exists.
- Non-xlsx → 422 `FILE_UNREADABLE`; no file → 415; unknown event → 404; bad replies JSON → 400. No 500s.
- **Durable workflow, live 6-minute event, no requests during the window**: reminders at T+2:01 and T+4:00, close at deadline+60 s, correct report.

## 3. Production (https://basil-brass.vercel.app, commit `4ef25d8`) — PASS
| Check | Result |
|---|---|
| Public access, no login wall (`/`, `/simulate`, template, `/api/health`) | 200 from a cookie-less client |
| Deployed commit = GitHub `main` | `/api/health.commit` = `4ef25d89…` = local HEAD |
| Database | Neon Postgres `ok` |
| Simulate | Correct report, `[EV-01] Final headcount` |
| Invalid workbooks ×4 | 422, `guestEmailsSent: 0` |
| **Live event (EV-02, cap 5, gap 2, window 6)**, untouched between the replies and the check | Clarification at reply; reminders 17:19:35 / 17:21:34 (T+2:02 / T+4:01) only to non-repliers; closed 17:24:35 (deadline + 61 s); escalation G004; waitlist G005 (party 4 > 3 left); report matched the expectation precomputed before the window closed |

Production report (live event):
```
G001 | ATTENDING | 2
G002 | DECLINED | 0
G003 | NO_REPLY | 0
G004 | NO_REPLY | 0
G005 | WAITLISTED | 0

Total headcount: 2
Dietary requirements:
jain: 1
vegetarian: 1
```

## 4. Real email on production (Gmail), 2026-12-01 — PASS (sending)
Credentials check (`/api/health?check=mail`, sends nothing): SMTP `ok`, IMAP `ok`.

Live event `EV-TEST` (3 guests, G001 VIP, gap 2 min, window 6 min). Recipients were the owner's own Gmail `+` aliases, as approved by the owner.

| Time (UTC) | Email | Delivery |
|---|---|---|
| 04:20:59 | 3 × `[EV-TEST] You're invited…` | Accepted by Gmail SMTP (`250 2.0.0 OK`) |
| 04:23:00 | 3 × reminder 1 | Accepted |
| 04:25:00 | 3 × reminder 2 (no third reminder) | Accepted |
| 04:28:00 | `[EV-TEST] ESCALATION [G001]` → host | Accepted |
| 04:28:00 | `[EV-TEST] Final headcount` → host | Accepted. **Receipt in the host inbox confirmed by the product owner.** |

- The window closed at 04:26:59 and the event closed at 04:28:00 (60 s grace). The inbox was polled every minute with no errors; the last poll was 04:27:58.
- No guest replied, so the report was 3 × `NO_REPLY | 0`, total 0.
- A production deploy happened mid-event (04:26); the event continued without interruption.

## 5. Not yet verified
| Item | Status | Needs |
|---|---|---|
| Real reply received over IMAP and attributed to the right guest | **NOT RUN** | A live event where the owner replies from Gmail within the window |
| LLM interpretation accuracy | **BLOCKED** | AI Gateway returns 403 `customer_verification_required` until a card is on file (free $5/month credit), or another provider key |
| GitHub Actions CI | **NOT RUN** | `gh auth refresh -s workflow`, then restore `docs/ci/github-actions-ci.yml` → `.github/workflows/ci.yml` |
| Demo video | **NOT RUN** | Recorded by the product owner (see `docs/demo-script.md`) |
