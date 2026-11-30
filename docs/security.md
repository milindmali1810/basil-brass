# Security notes

| Gate | Control | Verified |
|---|---|---|
| Input | 2 MB limit; ≤ 500 guests; whole-file validation before any side effect; formulas never evaluated (cached values only); macros/links ignored; workbook text treated as data | Tests + prod 422s |
| Public endpoint abuse | No login (required by the rubric). Instead: per-network limit of 20 live events/hour (hashed IP); recipients **default-deny** (host + that event's guests only); reserved/test domains never contacted; optional `EMAIL_ALLOWLIST`; global `EMAIL_DAILY_CAP` (default 400) enforced atomically in Postgres | Code review, tests |
| Data isolation | Events addressed by random UUID (no listing endpoint). Public JSON masks email addresses and omits reply tokens | Code review |
| Credentials | Only in Vercel env (`DATABASE_URL` stored as Secret). `.env*` git-ignored. History scanned: no secrets committed | `git log -p` scan |
| Reply attribution | Unguessable per-guest Reply-To token (`+bb-<12 chars>`). Replies are matched by token, never by subject. Duplicate Message-IDs ignored | Tests |
| AI safety | Model has no tools. Output is schema-only and re-validated with Zod. The prompt treats the reply as untrusted data. Implausible party sizes are discarded. Any failure falls back to conservative rules (uncertain → clarification). The model never decides seats, recipients or limits | Code + rules tests; live eval blocked |
| Concurrency | Optimistic versioning on every state write. Emails are claimed (QUEUED→SENDING) in the same atomic write that created them, so concurrent ticks cannot double-send. Crashed sends become UNKNOWN and are never retried | Tests (dup message, idempotent close) |
| Caterer | No caterer field exists. The recipient gate rejects any address outside the host and guests | Test T23 |

**Dependency audit (`npm audit --omit=dev`):** 3 high, all transitive inside the Workflow SDK's CLI tooling (`@workflow/cli` → `@oclif/*`, `@vercel/cli-auth` → old `zod`). They are not on the request path. The app's direct `zod` is 4.6.7, which includes the fix. The automatic "fix" would downgrade `workflow` to 2.x, so it was not applied.
