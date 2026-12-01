# Demo video script (about 4–5 minutes, recorded in the product owner's own voice)

**Before recording**
- Open https://basil-brass.vercel.app in a private/incognito window. This proves there is no login.
- Have these files ready:
  - `samples/valid-demo-6min.xlsx` — reminder gap 2 min, window 6 min.
  - `samples/invalid-guest-missing-email.xlsx`.
- If Gmail is configured, make a copy of the demo file that uses 2–3 of your own addresses (Gmail `+` aliases work, e.g. `you+neha@gmail.com`), so real emails arrive and you can reply to them.
- Accelerated time is **only** used on the Test run page. Say so when you show it.

| # | Show | Say (in your own words) |
|---|---|---|
| 1 | Home page | "Basil & Brass runs about 15 events a month. Headcounts are wrong for 1 in 3 events, which costs ₹40–60k each time. This system takes the guest list and does all the chasing itself." |
| 2 | **File format & API** page (footer link) | "One Excel file: Guests and Event sheets. At the end the host gets one *Final headcount* email in exactly this format." |
| 3 | Upload `invalid-guest-missing-email.xlsx` | "If the file is wrong, nothing goes out to guests, and the host is told exactly what to fix: here, guest G002 has no email." |
| 4 | Upload the valid demo file → dashboard | "The whole file is validated first. Invitations go out immediately. Every subject starts with the event ID." Open an invitation in the Emails list. |
| 5 | Reply from your real inbox (or open **Testing tools** at the bottom of the event page): G001 "Yes, I'll bring my wife. I'm vegetarian and she's Jain." | "Guests answer in their own words. The AI turns that into structure: attending, party of 2, vegetarian 1, Jain 1. Code makes the decisions, not the AI." |
| 6 | G002 "Maybe, let me check" | "Unclear replies get exactly one clarifying email." Show the CLARIFICATION email. |
| 7 | G003 "Please stop emailing me" | "Opt-outs and decliners are never emailed again." |
| 8 | Wait about 2 min: reminders appear | "Guests who haven't replied get a reminder after the gap, and never more than two. This runs on the server. I could close this tab." |
| 9 | After close: report card | "At close, seats are allocated in code. Capacity includes plus-ones. VIPs come first, then reply order. Whoever doesn't fit is waitlisted and told. A silent VIP isn't counted, and the host gets a separate ESCALATION email." Show the report, the WAITLIST email and the ESCALATION email. |
| 10 | **Test run** (`/simulate`) | "To test any scenario instantly, the test run uses the same engine on a simulated clock. This is accelerated demo time, and nothing is sent." Run the example. |
| 11 | GitHub repo + `/api/health` | "The code is public on GitHub, and Vercel deploys it automatically. The health check shows the exact commit running." |
| 12 | Close | "It never contacts the caterer: only the host and the guests. The host forwards the final number." |

**Contingency:** if real email is slow or unavailable, open **Testing tools** at the bottom of the event page and reply as a guest. It runs the same pipeline and is labelled as a test reply. Don't present it as a real email.
