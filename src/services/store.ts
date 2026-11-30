// Durable state. One row per event holds the full EventState as JSONB, guarded by an integer
// version (optimistic concurrency): concurrent webhooks / workflow ticks / page views can never
// lose an update or double-apply one — a stale writer simply retries on fresh state.
// Without DATABASE_URL an in-memory store is used (local development only; flagged in /api/health).
import { neon } from "@neondatabase/serverless";
import type { EventState } from "@/domain/types";

export interface Store {
  kind: "postgres" | "memory";
  create(state: EventState, ipHash: string | null): Promise<void>;
  get(id: string): Promise<{ state: EventState; version: number } | null>;
  update(id: string, version: number, state: EventState): Promise<boolean>;
  countRecentByIp(ipHash: string, sinceMinutes: number): Promise<number>;
  /** Reserve one real email against today's cap. false = cap reached. */
  reserveSend(cap: number): Promise<boolean>;
  ping(): Promise<boolean>;
}

const SCHEMA = [
  `create table if not exists bb_events (
     id uuid primary key,
     event_code text not null,
     status text not null,
     closes_at timestamptz not null,
     state jsonb not null,
     version integer not null default 1,
     ip_hash text,
     created_at timestamptz not null default now(),
     updated_at timestamptz not null default now()
   )`,
  `create index if not exists bb_events_status_idx on bb_events (status, closes_at)`,
  `create index if not exists bb_events_ip_idx on bb_events (ip_hash, created_at)`,
  `create table if not exists bb_send_log (day date primary key, count integer not null default 0)`,
];

export const MIGRATIONS = SCHEMA;

function postgresStore(url: string): Store {
  const sql = neon(url);
  let ready: Promise<void> | null = null;
  const ensure = () => (ready ??= (async () => {
    for (const stmt of SCHEMA) await sql.query(stmt);
  })().catch((e) => {
    ready = null;
    throw e;
  }));
  return {
    kind: "postgres",
    async create(state, ipHash) {
      await ensure();
      await sql.query(
        `insert into bb_events (id, event_code, status, closes_at, state, ip_hash) values ($1, $2, $3, $4, $5, $6)`,
        [state.id, state.event.eventId, state.status, state.closesAt, JSON.stringify(state), ipHash],
      );
    },
    async get(id) {
      await ensure();
      if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
      const rows = (await sql.query(`select state, version from bb_events where id = $1`, [id])) as { state: EventState; version: number }[];
      return rows[0] ?? null;
    },
    async update(id, version, state) {
      await ensure();
      const rows = (await sql.query(
        `update bb_events set state = $3, version = version + 1, status = $4, updated_at = now()
         where id = $1 and version = $2 returning id`,
        [id, version, JSON.stringify(state), state.status],
      )) as unknown[];
      return rows.length === 1;
    },
    async countRecentByIp(ipHash, sinceMinutes) {
      await ensure();
      const rows = (await sql.query(
        `select count(*)::int as n from bb_events where ip_hash = $1 and created_at > now() - make_interval(mins => $2)`,
        [ipHash, sinceMinutes],
      )) as { n: number }[];
      return rows[0]?.n ?? 0;
    },
    async reserveSend(cap) {
      await ensure();
      const rows = (await sql.query(
        `insert into bb_send_log (day, count) values ((now() at time zone 'utc')::date, 1)
         on conflict (day) do update set count = bb_send_log.count + 1 where bb_send_log.count < $1
         returning count`,
        [cap],
      )) as unknown[];
      return rows.length === 1;
    },
    async ping() {
      try {
        await ensure();
        await sql.query("select 1");
        return true;
      } catch {
        return false;
      }
    },
  };
}

function memoryStore(): Store {
  const g = globalThis as unknown as { __bbMem?: { rows: Map<string, { state: string; version: number; ip: string | null; at: number }>; sends: Map<string, number> } };
  const mem = (g.__bbMem ??= { rows: new Map(), sends: new Map() });
  return {
    kind: "memory",
    async create(state, ip) {
      mem.rows.set(state.id, { state: JSON.stringify(state), version: 1, ip, at: Date.now() });
    },
    async get(id) {
      const r = mem.rows.get(id);
      return r ? { state: JSON.parse(r.state), version: r.version } : null;
    },
    async update(id, version, state) {
      const r = mem.rows.get(id);
      if (!r || r.version !== version) return false;
      mem.rows.set(id, { ...r, state: JSON.stringify(state), version: version + 1 });
      return true;
    },
    async countRecentByIp(ip, mins) {
      return [...mem.rows.values()].filter((r) => r.ip === ip && r.at > Date.now() - mins * 60_000).length;
    },
    async reserveSend(cap) {
      const day = new Date().toISOString().slice(0, 10);
      const n = mem.sends.get(day) ?? 0;
      if (n >= cap) return false;
      mem.sends.set(day, n + 1);
      return true;
    },
    async ping() {
      return true;
    },
  };
}

let store: Store | null = null;
export function getStore(): Store {
  return (store ??= process.env.DATABASE_URL ? postgresStore(process.env.DATABASE_URL) : memoryStore());
}

/** Load → mutate a private copy → write back iff nobody else wrote meanwhile; retry on conflict. */
export async function mutate<R>(id: string, fn: (s: EventState) => R): Promise<{ state: EventState; result: R } | null> {
  const st = getStore();
  for (let attempt = 0; attempt < 8; attempt++) {
    const row = await st.get(id);
    if (!row) return null;
    const state = structuredClone(row.state);
    const result = fn(state);
    if (await st.update(id, row.version, state)) return { state, result };
    await new Promise((r) => setTimeout(r, 25 + Math.random() * 100 * (attempt + 1)));
  }
  throw new Error("Could not save event state (too many concurrent updates)");
}
