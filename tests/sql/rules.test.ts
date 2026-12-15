import { beforeAll, describe, expect, test } from 'vitest';
import { Hub, startedLobby } from './harness';
import { scenarios } from '../scenarios';
import { checkExpect } from '../check';
import type { MatchView, ShellView } from '../../src/shared/view';

let hub: Hub;
beforeAll(async () => { hub = await Hub.open(); }, 120_000);

describe('SQL rule scenarios', () => {
  for (const scenario of scenarios) {
    test(scenario.name, async () => {
      const { host, peer, lobby } = await startedLobby(hub, { bestOf: String(scenario.bestOf ?? 3) });
      const { setup } = scenario;
      await hub.sql(`update game_private.shell_matches set turn_seat=$2, health=$3, wins=$4, round=$5, overcharged=$6,
        skip_seat=$7, tripwire_locked=$8, counts_known=true, deadline=now()+interval '45 seconds' where lobby_id=$1`,
      [lobby, setup.turn, setup.health ?? [4, 4], setup.wins ?? [0, 0], setup.round ?? 1, setup.overcharged ?? false, setup.skip ?? null, setup.locked ?? null]);
      await hub.sql(`update game_private.shell_secrets set shells=$2, xray_seat=null, xray_live=null where lobby_id=$1`, [lobby, setup.shells]);
      await hub.sql(`delete from game_private.shell_items where lobby_id=$1`, [lobby]);
      for (const seat of [1, 2] as const) {
        for (const [slot, item] of (setup.items?.[seat] ?? []).entries()) {
          await hub.sql(`insert into game_private.shell_items values($1,$2,$3,$4)`, [lobby, seat, slot, item]);
        }
      }
      const guest = { 1: host, 2: peer } as const;
      const startLoad = (await hub.view(host, lobby) as ShellView).match!.load;
      for (const step of scenario.steps) {
        if ('timeout' in step) {
          await hub.sql(`update game_private.shell_matches set deadline=now()-interval '1 second' where lobby_id=$1`, [lobby]);
          await hub.view(host, lobby);
          continue;
        }
        const current = (await hub.view(guest[step.seat], lobby) as ShellView).match!;
        const run = () => hub.act(guest[step.seat], lobby, current.match_id, current.revision,
          'use' in step ? 'use_item' : 'shoot', 'use' in step ? step.use : null, 'shoot' in step ? step.shoot : null);
        if (step.error) await expect(run()).rejects.toThrow(new RegExp(step.error, 'i'));
        else expect(!!(await run() as ShellView).stale).toBe(!!step.stale);
      }
      const one = (await hub.view(host, lobby) as ShellView).match as MatchView;
      const two = (await hub.view(peer, lobby) as ShellView).match as MatchView;
      checkExpect(scenario.expect, one, two, startLoad);
      if (scenario.expect.status === 'finished') {
        const [room] = await hub.sql(`select status from game_private.lobbies where id=$1`, [lobby]);
        expect(room.status).toBe('finished');
      }
    });
  }
});
