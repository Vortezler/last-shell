import { beforeAll, describe, expect, test } from 'vitest';
import { Hub, startedLobby } from './harness';
import type { ShellView } from '../../src/shared/view';

let hub: Hub;
beforeAll(async () => { hub = await Hub.open(); }, 120_000);

const code = async (promise: Promise<unknown>) => {
  try { await promise; } catch (error) { return (error as { code?: string }).code; }
  return 'ok';
};

describe('secrecy and authorization', () => {
  test('the shell order never appears in any response', async () => {
    const { host, peer, lobby } = await startedLobby(hub);
    const [secret] = await hub.sql(`select shells from game_private.shell_secrets where lobby_id=$1`, [lobby]);
    const responses: unknown[] = [];
    for (const guest of [host, peer]) {
      responses.push(await hub.view(guest, lobby));
      responses.push(await hub.room(guest, 'snapshot', { p_lobby: lobby }));
      responses.push(await hub.room(guest, 'heartbeat', { p_lobby: lobby, p_connection: crypto.randomUUID() }));
    }
    const view = responses[0] as ShellView;
    const turnGuest = view.match!.turn_seat === 1 ? host : peer;
    responses.push(await hub.act(turnGuest, lobby, view.match!.match_id, view.match!.revision, 'shoot', null, 'self'));
    for (const response of responses) {
      const text = JSON.stringify(response);
      expect(text).not.toMatch(/"shells"/);
      expect(text).not.toContain(JSON.stringify(secret.shells));
      expect(text).not.toMatch(/xray_seat|xray_live|seat_users/);
    }
  });

  test('non-members, anonymous callers and out-of-turn players are refused', async () => {
    const { host, peer, lobby } = await startedLobby(hub);
    const outsider = await hub.guest('Outsider');
    expect(await code(hub.view(outsider, lobby))).toBe('42501');
    expect(await code(hub.act(outsider, lobby, null, 0, 'shoot', null, 'self'))).toBe('42501');
    const view = (await hub.view(host, lobby) as ShellView).match!;
    const waiting = view.turn_seat === 1 ? peer : host;
    expect(await code(hub.act(waiting, lobby, view.match_id, view.revision, 'shoot', null, 'opponent'))).toBe('55000');
    await hub.db.exec('set role anon');
    try {
      expect(await code(hub.db.query(`select public.shell_view($1)`, [lobby]))).toBe('42501');
    } finally { await hub.db.exec('reset role'); }
  });

  test('duplicate and stale actions are refused without replay', async () => {
    const { host, peer, lobby } = await startedLobby(hub);
    await hub.sql(`update game_private.shell_secrets set shells='{false,true,false}' where lobby_id=$1`, [lobby]);
    const view = (await hub.view(host, lobby) as ShellView).match!;
    const actor = view.turn_seat === 1 ? host : peer;
    const first = await hub.act(actor, lobby, view.match_id, view.revision, 'shoot', null, 'self') as ShellView;
    expect(first.stale).toBeUndefined();
    const again = await hub.act(actor, lobby, view.match_id, view.revision, 'shoot', null, 'self') as ShellView;
    expect(again.stale).toBe(true);
    expect(again.match!.shells_left).toBe(2);
    const wrongMatch = await hub.act(actor, lobby, crypto.randomUUID(), first.match!.revision, 'shoot', null, 'self') as ShellView;
    expect(wrongMatch.stale).toBe(true);
    expect(wrongMatch.match!.shells_left).toBe(2);
  });

  test('private tables and helpers have no browser grants', async () => {
    const tables = ['shell_settings', 'shell_matches', 'shell_secrets', 'shell_items', 'shell_events'];
    for (const table of tables) {
      for (const role of ['anon', 'authenticated']) {
        const [row] = await hub.sql(`select has_table_privilege($1,$2,'select') s, has_table_privilege($1,$2,'insert') i,
          has_table_privilege($1,$2,'update') u, has_table_privilege($1,$2,'delete') d`, [role, `game_private.${table}`]);
        expect(row).toEqual({ s: false, i: false, u: false, d: false });
      }
    }
    const exposed = await hub.sql(`select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='game_private' and (p.proname like 'shell\\_%' or p.proname='last_shell_room_adapter')
      and p.proname not in ('shell_view','shell_action')
      and (has_function_privilege('authenticated',p.oid,'execute') or has_function_privilege('anon',p.oid,'execute'))`);
    expect(exposed).toEqual([]);
    const guest = await hub.guest('Reader');
    expect(await code(hub.as(guest, `select count(*) as value from game_private.shell_secrets`))).toBe('42501');
  });
});

describe('randomness', () => {
  test('loads always have 2-8 shells with at least one live and one blank', async () => {
    const { lobby } = await startedLobby(hub);
    await hub.db.exec(`do $$
      declare v_shells boolean[]; v_sizes int[] := '{}';
      begin
        for i in 1..1500 loop
          perform game_private.shell_load('${lobby}');
          select shells into v_shells from game_private.shell_secrets where lobby_id='${lobby}';
          if cardinality(v_shells) not between 2 and 8 or not (true = any(v_shells)) or not (false = any(v_shells)) then
            raise exception 'bad load %', v_shells;
          end if;
          v_sizes := v_sizes || cardinality(v_shells);
        end loop;
        if (select count(distinct x) from unnest(v_sizes) x) <> 7 then raise exception 'not every size seen'; end if;
      end $$`);
    const [rand] = await hub.sql(`select min(game_private.shell_rand(7)) lo, max(game_private.shell_rand(7)) hi from generate_series(1,2000)`);
    expect(rand).toEqual({ lo: 0, hi: 6 });
  }, 60_000);
});

describe('lobby lifecycle', () => {
  test('host configures arena and length; guests and late changes are refused', async () => {
    const host = await hub.guest('Host');
    const peer = await hub.guest('Peer');
    const lobby = await hub.room(host, 'create', { p_connection: crypto.randomUUID(), p_capacity: 2, p_visibility: 'public' });
    await hub.room(peer, 'join', { p_lobby: lobby, p_connection: crypto.randomUUID() });
    expect(await code(hub.act(peer, lobby, null, null, 'configure', 'ship', '5'))).toBe('42501');
    expect(await code(hub.act(host, lobby, null, null, 'configure', 'moon', '5'))).toBe('22023');
    expect(await code(hub.act(host, lobby, null, null, 'configure', 'ship', '4'))).toBe('22023');
    const configured = await hub.act(host, lobby, null, null, 'configure', 'ship', '5') as ShellView;
    expect(configured.settings).toEqual({ arena: 'ship', best_of: 5 });
    const snapshot = await hub.room(peer, 'snapshot', { p_lobby: lobby });
    expect(snapshot.last_shell.arena).toBe('ship');
    await hub.room(host, 'start', { p_lobby: lobby });
    const view = await hub.view(peer, lobby) as ShellView;
    expect(view.match!.arena).toBe('ship');
    expect(view.match!.best_of).toBe(5);
    expect(view.match!.names).toEqual(['Host', 'Peer']);
    expect(await code(hub.act(host, lobby, null, null, 'configure', 'bunker', '1'))).toBe('55000');
  });

  test('random arena resolves to a real arena; start needs two players and the playable flag', async () => {
    const host = await hub.guest('Solo');
    const lobby = await hub.room(host, 'create', { p_connection: crypto.randomUUID(), p_capacity: 2, p_visibility: 'private' });
    await expect(hub.room(host, 'start', { p_lobby: lobby })).rejects.toThrow(/Two connected players/);
    const { peer, lobby: other } = await startedLobby(hub, { arena: 'random' });
    expect(['bunker', 'casino', 'ship', 'saloon']).toContain((await hub.view(peer, other) as ShellView).match!.arena);
    await hub.sql(`update public.game_catalog set playable=false where id='last-shell'`);
    try {
      const a = await hub.guest('A');
      const b = await hub.guest('B');
      const off = await hub.room(a, 'create', { p_connection: crypto.randomUUID(), p_capacity: 2, p_visibility: 'public' });
      await hub.room(b, 'join', { p_lobby: off, p_connection: crypto.randomUUID() });
      await expect(hub.room(a, 'start', { p_lobby: off })).rejects.toThrow(/not enabled/);
    } finally {
      await hub.sql(`update public.game_catalog set playable=true where id='last-shell'`);
    }
  });

  test('leaving a running match forfeits it', async () => {
    const { host, peer, lobby } = await startedLobby(hub);
    await hub.room(peer, 'leave', { p_lobby: lobby });
    const view = await hub.view(host, lobby) as ShellView;
    expect(view.lobby_status).toBe('finished');
    expect(view.match).toMatchObject({ status: 'finished', winner: 1, forfeit: true });
    expect(view.match!.events.at(-1)!.kind).toBe('match_end');
  });

  test('an expired 90-second lease forfeits; both expired closes the room', async () => {
    const { host, peer, lobby } = await startedLobby(hub);
    await hub.sql(`update game_private.connections set expires_at=now()-interval '1 second' where lobby_id=$1 and user_id=$2`, [lobby, host.id]);
    await hub.room(peer, 'heartbeat', { p_lobby: lobby, p_connection: crypto.randomUUID() });
    const view = await hub.view(peer, lobby) as ShellView;
    expect(view.match).toMatchObject({ status: 'finished', winner: 2, forfeit: true });

    const second = await startedLobby(hub);
    await hub.sql(`update game_private.connections set expires_at=now()-interval '1 second' where lobby_id=$1`, [second.lobby]);
    await hub.sql(`select game_private.prune_lobby($1)`, [second.lobby]);
    const [room] = await hub.sql(`select status from game_private.lobbies where id=$1`, [second.lobby]);
    expect(room.status).toBe('closed');
  });

  test('timeouts are enforced by the trusted cleanup sweep too', async () => {
    const { host, lobby } = await startedLobby(hub);
    await hub.sql(`update game_private.shell_secrets set shells='{true,false}' where lobby_id=$1`, [lobby]);
    await hub.sql(`update game_private.shell_matches set deadline=now()-interval '1 second', turn_seat=1 where lobby_id=$1`, [lobby]);
    await hub.sql(`select game_private.sweep_lobbies()`);
    const view = await hub.view(host, lobby) as ShellView;
    expect(view.match!.health).toEqual([4, 3]);
    expect(view.match!.events.at(-1)).toMatchObject({ kind: 'shot', data: { timeout: true, seat: 1 } });
  });

  test('both players must consent to a rematch, which starts a new match', async () => {
    const { host, peer, lobby } = await startedLobby(hub, { bestOf: '1' });
    await hub.sql(`update game_private.shell_secrets set shells='{true,false}' where lobby_id=$1`, [lobby]);
    await hub.sql(`update game_private.shell_matches set health='{4,1}', turn_seat=1 where lobby_id=$1`, [lobby]);
    const before = (await hub.view(host, lobby) as ShellView).match!;
    await hub.act(host, lobby, before.match_id, before.revision, 'shoot', null, 'opponent');
    const room = await hub.room(host, 'snapshot', { p_lobby: lobby });
    expect(room.status).toBe('finished');
    await hub.room(host, 'rematch', { p_lobby: lobby, p_round: room.round });
    await hub.room(host, 'rematch', { p_lobby: lobby, p_round: room.round });
    expect((await hub.view(host, lobby) as ShellView).match!.rematch).toEqual([1]);
    await hub.room(host, 'cancel_rematch', { p_lobby: lobby, p_round: room.round });
    await hub.room(host, 'rematch', { p_lobby: lobby, p_round: room.round });
    const restarted = await hub.room(peer, 'rematch', { p_lobby: lobby, p_round: room.round });
    expect(restarted.status).toBe('playing');
    expect(restarted.round).toBe(room.round + 1);
    const after = (await hub.view(peer, lobby) as ShellView).match!;
    expect(after.match_id).not.toBe(before.match_id);
    expect(after).toMatchObject({ status: 'playing', wins: [0, 0], health: [4, 4], round: 1 });
    // A late vote for the old round is a no-op.
    const late = await hub.room(host, 'rematch', { p_lobby: lobby, p_round: room.round });
    expect(late.status).toBe('playing');
  });

  test('event log is numbered and incremental', async () => {
    const { host, lobby } = await startedLobby(hub);
    const first = (await hub.view(host, lobby, 0) as ShellView).match!;
    expect(first.events.map(e => e.seq)).toEqual([1, 2, 3]);
    expect(first.events.map(e => e.kind)).toEqual(['match', 'round', 'load']);
    const none = (await hub.view(host, lobby, first.last_seq) as ShellView).match!;
    expect(none.events).toEqual([]);
  });
});
