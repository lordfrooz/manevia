// Storage: PostgreSQL when DATABASE_URL is set, otherwise an in-memory store for local runs.
import { CFG } from './config.js';

const SCHEMA = `
create sequence if not exists pass_seq start 1;
create table if not exists participants (
  id           serial primary key,
  handle       text not null,
  handle_lc    text not null unique,
  followers    integer not null default 0,
  token        text not null unique,
  tasks        jsonb not null default '{}'::jsonb,
  wallet       text unique,
  pass_no      integer unique,
  allocation   integer,
  ip           text,
  created_at   timestamptz not null default now(),
  completed_at timestamptz
);
create index if not exists participants_completed_idx on participants (completed_at);
`;

export class Conflict extends Error {}

export async function makeStore() {
  if (!CFG.databaseUrl) {
    console.warn('[db] DATABASE_URL not set: using in-memory store (data is lost on restart)');
    return memoryStore();
  }
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({
    connectionString: CFG.databaseUrl,
    ssl: CFG.pgSsl ? { rejectUnauthorized: false } : undefined,
    max: 10,
  });
  await pool.query(SCHEMA);
  console.log('[db] PostgreSQL ready');
  const one = async (q, v) => (await pool.query(q, v)).rows[0] || null;
  return {
    kind: 'postgres',
    pool,
    byToken: (t) => one('select * from participants where token=$1', [t]),
    byHandle: (lc) => one('select * from participants where handle_lc=$1', [lc]),
    byPass: (n) => one('select * from participants where pass_no=$1', [n]),
    async create(p) {
      const row = await one(
        `insert into participants (handle, handle_lc, followers, token, ip) values ($1,$2,$3,$4,$5)
         on conflict (handle_lc) do nothing returning *`,
        [p.handle, p.handle_lc, p.followers, p.token, p.ip]);
      return row || one('select * from participants where handle_lc=$1', [p.handle_lc]);
    },
    saveTasks: (id, tasks) => one('update participants set tasks=$2 where id=$1 returning *', [id, tasks]),
    async complete(id, wallet, alloc) {
      try {
        const row = await one(
          `update participants set wallet=$2, allocation=$3, pass_no=nextval('pass_seq'), completed_at=now()
           where id=$1 and pass_no is null returning *`, [id, wallet, alloc]);
        return row || one('select * from participants where id=$1', [id]);
      } catch (e) {
        if (e.code === '23505') throw new Conflict('wallet');
        throw e;
      }
    },
    count: async () => Number((await one('select count(*)::int as n from participants where pass_no is not null')).n),
    all: async () => (await pool.query('select * from participants order by coalesce(pass_no, 2147483647), id')).rows,
  };
}

function memoryStore() {
  const rows = []; let seq = 0; let ids = 0;
  const find = (f) => rows.find(f) || null;
  const copy = (r) => (r ? structuredClone(r) : null);
  return {
    kind: 'memory',
    byToken: async (t) => copy(find((r) => r.token === t)),
    byHandle: async (lc) => copy(find((r) => r.handle_lc === lc)),
    byPass: async (n) => copy(find((r) => r.pass_no === n)),
    async create(p) {
      const ex = find((r) => r.handle_lc === p.handle_lc);
      if (ex) return copy(ex);
      const r = { id: ++ids, tasks: {}, wallet: null, pass_no: null, allocation: null, created_at: new Date(), completed_at: null, ...p };
      rows.push(r); return copy(r);
    },
    async saveTasks(id, tasks) { const r = find((x) => x.id === id); r.tasks = structuredClone(tasks); return copy(r); },
    async complete(id, wallet, alloc) {
      const r = find((x) => x.id === id);
      if (r.pass_no) return copy(r);
      if (find((x) => x.wallet === wallet && x.id !== id)) throw new Conflict('wallet');
      Object.assign(r, { wallet, allocation: alloc, pass_no: ++seq, completed_at: new Date() });
      return copy(r);
    },
    count: async () => rows.filter((r) => r.pass_no).length,
    all: async () => rows.map(copy),
  };
}
