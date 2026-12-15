// Replays every Game Hub migration in an in-process Postgres (PGlite) with the
// same minimal Auth/Realtime/cron stubs the hub's own upgrade replay uses, so the
// Last Shell SQL rules can be tested without Docker. The hub's own supabase-js
// suite (scripts/test-last-shell.mjs) covers the real API against local Supabase.
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const hubDir = resolve(process.env.HUB_DIR ?? join(import.meta.dirname, '../../../../../Game-Hub-last-shell'));
const migrations = join(hubDir, 'supabase/migrations');

const bootstrap = `
create role anon; create role authenticated; create role service_role;
create schema auth; create schema realtime; create schema extensions; create schema cron;
create extension pgcrypto with schema extensions;
create table auth.users(id uuid primary key,raw_user_meta_data jsonb,deleted_at timestamptz,banned_until timestamptz);
create table auth.sessions(id uuid primary key,user_id uuid references auth.users(id),not_after timestamptz);
create function auth.jwt() returns jsonb language sql stable as $$select nullif(current_setting('request.jwt.claims',true),'')::jsonb$$;
create function auth.uid() returns uuid language sql stable as $$select (auth.jwt()->>'sub')::uuid$$;
create table realtime.messages(extension text, topic text);
create function realtime.topic() returns text language sql as $$select ''::text$$;
create function cron.schedule(text,text,text) returns bigint language sql as $$select 1::bigint$$;
create publication supabase_realtime;
grant usage on schema auth to anon, authenticated;
`;

export interface Guest { id: string; name: string }

export class Hub {
  readonly db: PGlite;
  private constructor(db: PGlite) { this.db = db; }

  static async open(): Promise<Hub> {
    if (!existsSync(migrations)) throw new Error(`Hub migrations not found at ${migrations}. Set HUB_DIR.`);
    const db = new PGlite({ extensions: { pgcrypto } });
    await db.exec(bootstrap);
    const files = readdirSync(migrations).filter(name => name.endsWith('.sql')).sort();
    for (const file of files) {
      const sql = readFileSync(join(migrations, file), 'utf8').split('\n')
        .filter(line => !line.startsWith('create extension if not exists pg_cron') && !line.startsWith('select cron.schedule('))
        .join('\n');
      try { await db.exec(sql); }
      catch (error) { throw new Error(`${file}: ${(error as Error).message}`); }
    }
    await db.exec(`update public.game_catalog set playable=true where id='last-shell'`);
    return new Hub(db);
  }

  async guest(name: string): Promise<Guest> {
    const id = crypto.randomUUID();
    await this.db.query(`insert into auth.users values($1,$2,null,null)`, [id, JSON.stringify({ display_name: name })]);
    await this.db.query(`insert into auth.sessions values($1,$1,null)`, [id]);
    return { id, name };
  }

  /** Runs one statement as an authenticated guest, like a PostgREST RPC. */
  async as<T = any>(guest: Guest, sql: string, params: unknown[] = []): Promise<T> {
    await this.db.query(`select set_config('request.jwt.claims',$1,false)`,
      [JSON.stringify({ sub: guest.id, session_id: guest.id, role: 'authenticated' })]);
    await this.db.exec('set role authenticated');
    try {
      const result = await this.db.query<{ value: T }>(sql, params);
      return result.rows[0]?.value as T;
    } finally {
      await this.db.exec('reset role');
      await this.db.query(`select set_config('request.jwt.claims','',false)`);
    }
  }

  room(guest: Guest, action: string, extra: Record<string, unknown> = {}) {
    const names = Object.keys(extra);
    const args = ['p_action=>$1', 'p_game=>$2', ...names.map((name, i) => `${name}=>$${i + 3}`)];
    return this.as(guest, `select public.room_action(${args.join(',')}) as value`, [action, 'last-shell', ...names.map(n => extra[n])]);
  }

  view(guest: Guest, lobby: string, since = 0) {
    return this.as(guest, `select public.shell_view($1,$2) as value`, [lobby, since]);
  }

  act(guest: Guest, lobby: string, match: string | null, revision: number | null, action: string, item: string | null = null, target: string | null = null) {
    return this.as(guest, `select public.shell_action($1,$2,$3,$4,$5,$6,0) as value`, [lobby, match, revision, action, item, target]);
  }

  /** Trusted test-only access, standing in for the database owner. */
  async sql<T = any>(sql: string, params: unknown[] = []): Promise<T[]> {
    return (await this.db.query<T>(sql, params)).rows;
  }
}

/** Two connected guests in a started Last Shell lobby. */
export async function startedLobby(hub: Hub, options: { arena?: string; bestOf?: string } = {}) {
  const host = await hub.guest('Host');
  const peer = await hub.guest('Peer');
  const lobby: string = await hub.room(host, 'create', { p_connection: crypto.randomUUID(), p_capacity: 2, p_visibility: 'public' });
  await hub.room(peer, 'join', { p_lobby: lobby, p_connection: crypto.randomUUID() });
  if (options.arena || options.bestOf) {
    await hub.act(host, lobby, null, null, 'configure', options.arena ?? 'random', options.bestOf ?? '3');
  }
  await hub.room(host, 'start', { p_lobby: lobby });
  return { host, peer, lobby };
}
