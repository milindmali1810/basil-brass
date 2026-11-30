// Creates the tables (idempotent). The app also does this automatically on first use.
// Usage: DATABASE_URL=... node scripts/migrate.mjs
import { neon } from "@neondatabase/serverless";

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}
const sql = neon(process.env.DATABASE_URL);
const statements = [
  `create table if not exists bb_events (
     id uuid primary key, event_code text not null, status text not null, closes_at timestamptz not null,
     state jsonb not null, version integer not null default 1, ip_hash text,
     created_at timestamptz not null default now(), updated_at timestamptz not null default now())`,
  `create index if not exists bb_events_status_idx on bb_events (status, closes_at)`,
  `create index if not exists bb_events_ip_idx on bb_events (ip_hash, created_at)`,
  `create table if not exists bb_send_log (day date primary key, count integer not null default 0)`,
];
for (const s of statements) await sql.query(s);
console.log("migrations applied");
