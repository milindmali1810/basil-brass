# UX redesign spec — Agent 6 (Product Experience & UX)

Status: **PROPOSED, awaiting product-owner approval.** Nothing in this document has been implemented yet.

Method:
- Read the PDF, the workbook template and the rubric.
- Read every route, component and API contract in `src/`.
- Walked the **production** app in the built-in browser (2026-12-01): landing, upload, invalid upload, simulator, live dashboard and closed dashboard.
- The Product, Architecture, AI, Full-stack and QA perspectives below were applied by the orchestrator in sequence; no extra agents were spawned. An independent QA subagent will verify the implementation for regressions.

Guiding rule: **every visible element must earn its place.** The host's job is: upload the list → trust the automation → read the headcount.

---

## 1. Current application audit

### Routes
| Route | Purpose | Verdict |
|---|---|---|
| `/` | Landing + upload | REDESIGN: too much explanation competes with the upload |
| `/events/[id]` | Live dashboard, and the final report once closed | REDESIGN: strong core, but internal jargon leaks and test tooling is too prominent |
| `/simulate` | Instant scripted run (evaluator and demo) | SIMPLIFY: justified by the rubric, but secondary |
| `/docs` | Input/output format + API | KEEP: reference for graders, out of the host's way |
| `/api/*` | Evaluator contract | **Unchanged**: no contract changes in this redesign |

### Element inventory

**Global**
| Element | Purpose / requirement | Data | Verdict |
|---|---|---|---|
| Logo → `/` | Brand, home | static | KEEP |
| Nav "New event" | Duplicates the logo link | — | REMOVE |
| Nav "Simulate" | Reach the test runner | — | KEEP, renamed "Test run" |
| Nav "Format & API" | Grader reference | — | RELOCATE to the footer only |
| Footer "never the caterer" | States PDF rule R17 | static | KEEP |

**Landing (`/`)**
| Element | Purpose / requirement | Data | Verdict |
|---|---|---|---|
| Kicker "BASIL & BRASS EVENTS · PUNE" | Repeats the logo | static | REMOVE |
| Headline | Says what the tool does | static | KEEP |
| 3-line paragraph | Explanation | static | SIMPLIFY to one sentence |
| 5-step "Invite/Chase/Understand/Seat/Report" list | Teaches the rules | static | SIMPLIFY to one compact "What happens next" row of 3 steps under the button |
| "Start a live event" card | **Primary action** (R1) | — | KEEP, made the visual centre |
| "Real emails go to guests and the host…" | Warns that sending is real | static | KEEP, shorter |
| Template link | Input contract (R1–R3) | static file | KEEP |
| Drop zone | Upload | File | KEEP |
| "Use the 6-minute demo list" | Lets graders and the demo run without a file | `/samples/*.xlsx` | KEEP as "Use a sample guest list" |
| "Try a broken file" | Shows validation in the demo | `/samples/*.xlsx` | RELOCATE to the test-run page |
| Submit "Validate & start RSVP" | Primary CTA | POST `/api/events` | KEEP |
| Helper "The whole file is checked first…" | Builds trust (R23) | static | KEEP |
| "Try it instantly" simulator card | Competes with the primary CTA | — | SIMPLIFY to one text link: "No guest list yet? Do a test run" |

**Validation error state**
| Element | Verdict | Reason |
|---|---|---|
| Error headline + "No emails were sent to guests" | KEEP | Required by R23 |
| One bullet per problem | KEEP | Actionable |
| Internal code `(MISSING_GUEST_EMAIL)` | REMOVE from the UI | Jargon; the API keeps it for scripts |
| "Host notification: recorded … SKIPPED_RESERVED" | REDESIGN | Raw enum; say it in plain words |

**Live dashboard (`/events/[id]`)**
| Element | Purpose / requirement | Data | Verdict |
|---|---|---|---|
| Event ID, name, invited count, capacity, host | Context | `event`, `summary` | KEEP |
| Countdown | RSVP deadline | `closesAt` + `serverTime` | KEEP |
| Status banner (plain sentence) | What the system is doing now | `headcount`, `summary` | KEEP |
| Big number "Coming so far" | Projected seats if it closed now | `headcount.people` (from `allocate()`) | REDESIGN: risk of reading as confirmed. Label it **"Provisional seats"** with a "Provisional" tag; show **requested seats** beside it |
| Seats bar + "free" | Capacity (R12–R13) | `headcount` | KEEP |
| Overflow explanation | Why people would be waitlisted | `headcount.overflowPeople` | KEEP |
| Dietary chips | R20 | `headcount.dietary` | KEEP, labelled "so far" while open |
| Answers panel (Said yes / Waitlisted / Unsure / Not coming / No reply) | Response breakdown | `guests[].state` | REDESIGN: use the **same words as the final report** (Attending / Declined / Waitlisted / No reply, plus live-only Awaiting and Unsure) |
| Schedule timeline | Invite, reminders, close | `startedAt`, gap, `closesAt` | SIMPLIFY: thinner; hidden once closed |
| Guest list (plain words + quoted reply) | Who said what | `guests[]`, `lastReply` | KEEP, plus a status chip in report vocabulary and seats when final |
| "Try a reply" panel | Test without a real inbox | POST `/replies` | RELOCATE into a collapsed "Testing tools" disclosure, labelled test-only |
| Activity › Emails | Delivery transparency | `outbox[]` | KEEP, but **fix wording**: "Sent" and "(N delivered)" become "**Accepted by Gmail**" (provider acceptance ≠ inbox delivery) |
| Activity › Replies | How each reply was understood | `replies[]` | SIMPLIFY: "Understood as: attending, 2 people". Hide "AI/rules" engine internals |
| Activity › Full log | Raw audit trail | `audit[]` | REMOVE from the UI; the API keeps it |
| Inbox error banner | Real problem needing attention | `inbox.lastError` | KEEP, plain words |
| Warnings banner | File warnings | `warnings[]` | KEEP |

**Closed state (same URL)**
| Element | Verdict |
|---|---|
| Final banner with the honest delivery status | KEEP (already correct) |
| "Final headcount" big number | KEEP |
| Plain-text report + Copy + .txt | KEEP, moved **directly under** the headcount as the official output |
| Escalation note | KEEP |
| Schedule timeline, countdown, test tools | REMOVE when closed (no longer actionable) |

**Test run (`/simulate`)**
| Element | Verdict |
|---|---|
| Intro paragraph (4 lines) | SIMPLIFY to 1 line |
| Replies editor without column headers | REDESIGN: add header labels (Guest ID · Minute · Reply) |
| "Use the demo list" / "Try a broken file" | KEEP (moved here from the landing page) |
| Result: report + guest table + timeline | KEEP |

## 2. Unnecessary or misleading items found
1. "**(N delivered)**" and the "**Sent**" badge claim more than we know. Gmail *accepted* the email; inbox delivery isn't observable. → "Accepted by Gmail".
2. Internal codes and enums in human-facing error text (`MISSING_GUEST_EMAIL`, `SKIPPED_RESERVED`).
3. The live big number can be read as confirmed attendance.
4. "Read by rules / AI" exposes implementation detail the host can't act on.
5. The raw audit log is shown in the UI.
6. The landing page has 5 explanatory steps plus a second CTA competing with the upload.
7. Duplicate navigation ("New event" = logo).
8. The test reply tool sits beside the guest list as if it were part of the normal workflow.
9. The UI status words differ from the required report statuses.

## 3. Information architecture (after)
```
/                 Upload (the only primary action)
/events/:id       One page, two states: LIVE (monitor) → FINAL (report first)
/simulate         Test run (secondary; linked from landing + header)
/docs             File format & API (footer link)
```
No new screens. The "final report" is the same URL in its closed state, which avoids a second route and any stale link.

## 4. Screen inventory
3 user screens plus 1 reference page: Landing, Event (live/final), Test run, Docs.

## 5. Landing wireframe
```
┌──────────────────────────────────────────────────────────────┐
│ ● Basil & Brass                                   Test run   │
├──────────────────────────────────────────────────────────────┤
│   Get the headcount right,                                   │
│   without chasing a single guest.                            │
│   Upload your guest list. We email every guest, read their   │
│   replies and send you one final headcount.                  │
│                                                              │
│   ┌───────── Start an RSVP ─────────────── ⤓ Template ─────┐ │
│   │  [  Drop the .xlsx here or browse  ]                   │ │
│   │  Use a sample guest list                               │ │
│   │  (errors appear here, in plain words)                  │ │
│   │  [ Validate & start ]                                  │ │
│   │  Real emails go to your guests. Nothing is sent if     │ │
│   │  the file has a problem.                               │ │
│   └────────────────────────────────────────────────────────┘ │
│   Invite → Remind (max 2) → Final headcount by email         │
│   No guest list yet? Do a test run →                         │
├──────────────────────────────────────────────────────────────┤
│ Emails go to guests and the host only — never the caterer.   │
│ File format & API                                            │
└──────────────────────────────────────────────────────────────┘
```

## 6. Live dashboard wireframe
```
[EV-01] Annual Client Dinner                 ┌ RSVPs close in ┐
12 guests · venue holds 60 · host ho••@…     │     14:32      │
                                             └────────────────┘
┌ Collecting replies · 4 haven't answered · next reminder 10:17 ┐
│ PROVISIONAL SEATS            │ ANSWERS (12 invited)            │
│ 18  people                   │ ✓ Attending        7            │
│ 22 seats requested           │ ? Unsure           1            │
│ ███████░░░  18 / 60          │ ✕ Declined         2            │
│ ⧗ 4 people won't fit…        │ ○ Awaiting reply   2  (1 VIP)   │
│ Dietary so far: Veg×6 Jain×2 │                                 │
└───────────────────────────────────────────────────────────────┘
Invitations ──●── Reminder 1 ──○── Reminder 2 ──○── Close
Guests
 ✓ Neha Joshi  VIP   ATTENDING · party of 2  Veg×1 Jain×1
   “Yes, I'll bring my wife…”
 ○ Vikram Rao  VIP   AWAITING · 1 reminder sent
▸ Activity — 14 emails accepted by Gmail · 3 replies
▸ Testing tools — reply as a guest (test only)
```

## 7. Final report wireframe (same URL, closed)
```
[EV-01] Annual Client Dinner                       Final · 10:45 am
┌ Done. Final headcount sent to the host (accepted by Gmail 10:46) ┐
│ FINAL HEADCOUNT  20 people  ·  20 / 60 seats                     │
│ Attending 8 · Waitlisted 1 · Declined 2 · No reply 1 (VIP alert) │
│ Dietary: Vegetarian 7 · Jain 2                                    │
└──────────────────────────────────────────────────────────────────┘
┌ Official report (exact format)                    Copy   .txt    ┐
│ G001 | ATTENDING | 2 … Total headcount: 20 … Dietary …            │
└──────────────────────────────────────────────────────────────────┘
Guests (final seats)   ·   ▸ Activity
```

## 8. Component inventory (after)
`SiteHeader`, `SiteFooter`, `UploadCard` (FileDrop, SampleLink, ErrorList), `EventHeader` (Countdown), `StatusBanner`, `HeadcountPanel` (SeatsBar, AnswerList, DietaryChips), `ScheduleBar` (live only), `ReportBlock` (final only), `GuestList`, `ActivityDisclosure` (Emails, Replies), `TestingTools` (ReplyAsGuest, live only), `SimulatorForm`, `SimulatorResult`. All existing; mostly re-arranged and relabelled.

## 9. Frontend → backend data map
| UI element | Source (GET `/api/events/:id` unless noted) | Calculation | Refresh | Empty / error |
|---|---|---|---|---|
| Countdown | `closesAt`, `serverTime` | client clock corrected by the server offset | 1 s | "closing…" after the deadline |
| Status banner | `status`, `summary.awaiting`, `headcount.nextReminderAt`, `headcount.reportStatus`, `reportSentAt` | none (server values) | 4 s poll | — |
| Provisional / final seats | `headcount.people` | server `allocate()`, the same function as the final report | 4 s | 0 |
| Requested seats | `headcount.requested` | server sum of ATTENDING party sizes | 4 s | 0 |
| Seats bar | `headcount.people`, `capacity` | ratio | 4 s | — |
| Answer counts | `guests[].state` / `finalStatus` | count | 4 s | — |
| Dietary | `headcount.dietary` | server totals for seated parties | 4 s | "None mentioned yet" |
| Guest rows | `guests[]` | none | 4 s | — |
| Activity › Emails | `outbox[].status` | label map: SENT → "Accepted by Gmail", RECORDED / SKIPPED_* → "Not sent (test address)", FAILED → "Failed" | 4 s | "No emails yet" |
| Report block | GET `/api/events/:id/report` text, or `report` | none (exact server text) | once closed | hidden while open |
| Upload errors | POST `/api/events` 422 `error.details[].message`, `hostNotification.status` | label map | on submit | — |
Note: while RSVPs are open, the page's "Attending" row counts only parties that would be seated (projection); the API's `summary.attending` counts every guest who said yes. Both are correct for their purpose; the page also shows "Waitlisted" so the rows add up to the guest count.

Polling stops once the event is closed and no email is queued. Loading: spinner then skeleton. Fetch error: "Connection problem, retrying" (already implemented).

## 10. Visual system
Keep the existing tokens; they already match the requested direction:
- forest green `basil-600/900` for primary;
- warm off-white `cream`;
- neutral `ink` and `muted`;
- brass used **only** for VIP and warnings.

Type: Inter for UI; Playfair only for the page title and the headcount number. Status = icon + word + colour; colour is never used alone. Contrast ≥ 4.5:1 (checked in Phase 1). No new libraries.

## 11. Loading, error and empty states
- Upload busy: the button spinner reads "Checking your file…".
- Invalid file: a red panel with a plain title, bullet list and host-notification sentence. No codes.
- Event loading: centred spinner. Unknown event: "This event link isn't valid" with a link home.
- No replies yet: "No replies yet. Guests have until 10:45 am."
- Inbox error: an amber banner, "Couldn't check the inbox; retrying automatically."

## 12. Responsive behaviour
- One column under 768 px.
- The headcount number stays first on screen; the answer list sits under it.
- Guest dietary text moves under the name.
- No horizontal scroll at 375 px (already verified; re-check after the change).

## 13. Implementation plan
1. Landing: remove the kicker, the long steps and the simulator card; add the one-line steps and the test-run link; move "broken file" to the test-run page.
2. Error panel: hide codes; map the host-notification status to plain words.
3. Dashboard: rename the live number to "Provisional seats" and show requested seats; unify status words; move test tools into a collapsed disclosure; activity labels say "Accepted by Gmail"; remove the Full log tab; hide the schedule and test tools when closed; put the report block right under the headcount when closed.
4. Header: remove "New event"; rename "Simulate" to "Test run"; move "Format & API" to the footer.
5. Test run: add column headers; shorten the intro.
6. Verify:
   - tests before and after (163 today);
   - browser at desktop and 375 px: upload, invalid file, live event, closed event;
   - API contract unchanged (`curl` checks);
   - independent QA subagent review.

## 14. Risks to existing functionality
| Risk | Mitigation |
|---|---|
| Evaluator relies on the API, not the UI | No API changes; UI-only edits |
| Form controls renamed and a script drives the UI | Keep the `file` input, button roles and accessible names stable ("Validate & start"); the API remains the documented path |
| Report text altered by styling | Rendered verbatim from the server string in a `<pre>`; golden tests unchanged |
| Hiding test tools hurts the demo | Collapsed, not removed; one click away |

## 15. Product-owner decisions (2026-12-01)
| # | Question | Decision |
|---|---|---|
| U1 | "Reply as a guest" on the event page | **Collapse** it into "Testing tools (test only)"; hidden once closed |
| U2 | Live big number | **Provisional seats**, with a "Provisional" tag and requested seats shown beside it |
| U3 | Landing extras | **Upload only**: headline, one sentence, upload and template. Samples and "broken file" live on the Test run page (header link) |
| U4 | Full log tab | **Removed** from the UI; the API keeps the audit trail |
