import { describe, expect, test } from 'vitest';
import { Engine, RuleError } from '../src/shared/engine';
import { MAX_ITEMS, type Item } from '../src/shared/view';
import { scenarios } from './scenarios';
import { checkExpect } from './check';

describe('local engine rule scenarios', () => {
  for (const scenario of scenarios) {
    test(scenario.name, () => {
      let clock = 1_000_000;
      const engine = new Engine({ arena: 'bunker', bestOf: scenario.bestOf ?? 3, names: ['One', 'Two'], now: () => clock });
      const s = engine.state;
      const { setup } = scenario;
      s.turnSeat = setup.turn;
      s.shells = setup.shells.slice();
      s.health = setup.health ? [...setup.health] : [4, 4];
      s.wins = setup.wins ? [...setup.wins] : [0, 0];
      s.round = setup.round ?? 1;
      s.overcharged = setup.overcharged ?? false;
      s.skipSeat = setup.skip ?? null;
      s.tripwireLocked = setup.locked ?? null;
      s.countsKnown = true;
      s.deadline = clock + 45_000;
      for (const seat of [1, 2] as const) {
        const list: (Item | null)[] = Array(MAX_ITEMS).fill(null);
        (setup.items?.[seat] ?? []).forEach((item, slot) => { list[slot] = item; });
        s.items[seat] = list;
      }
      const startLoad = s.loadNo;
      for (const step of scenario.steps) {
        if ('timeout' in step) {
          clock = s.deadline! + 1;
          expect(engine.tick()).toBe(true);
          continue;
        }
        const run = () => engine.act(step.seat, engine.state.matchId, engine.state.revision,
          'use' in step ? 'use_item' : 'shoot', 'use' in step ? step.use : null, 'shoot' in step ? step.shoot : null);
        if (step.error) {
          expect(run).toThrow(RuleError);
          expect(run).toThrow(new RegExp(step.error, 'i'));
        } else expect(run().stale).toBe(!!step.stale);
      }
      checkExpect(scenario.expect, engine.view(1).match!, engine.view(2).match!, startLoad);
    });
  }
});

describe('local engine randomness', () => {
  test('every load has 2-8 shells with at least one live and one blank', () => {
    const engine = new Engine({ arena: 'random', bestOf: 3, names: ['One', 'Two'] });
    for (let i = 0; i < 3000; i++) {
      engine.start();
      const shells = engine.state.shells;
      expect(shells.length).toBeGreaterThanOrEqual(2);
      expect(shells.length).toBeLessThanOrEqual(8);
      expect(shells.some(Boolean)).toBe(true);
      expect(shells.some(x => !x)).toBe(true);
    }
  });

  test('views never contain the shell order', () => {
    const engine = new Engine({ arena: 'random', bestOf: 3, names: ['One', 'Two'] });
    const view = JSON.stringify(engine.view(1));
    expect(view).not.toContain('shells"');
    expect(Object.keys(engine.view(1).match!)).not.toContain('shells');
  });

  test('stale revisions are not replayed', () => {
    const engine = new Engine({ arena: 'bunker', bestOf: 3, names: ['One', 'Two'] });
    const seat = engine.state.turnSeat;
    const { matchId, revision } = engine.state;
    expect(engine.act(seat, matchId, revision, 'shoot', null, 'opponent').stale).toBe(false);
    expect(engine.act(seat, matchId, revision, 'shoot', null, 'opponent').stale).toBe(true);
  });
});

describe('bot', () => {
  test('bot vs bot always finishes a match using only its own view', async () => {
    const { decide } = await import('../src/shared/bot');
    for (let game = 0; game < 300; game++) {
      const engine = new Engine({ arena: 'random', bestOf: [1, 3, 5][game % 3], names: ['A', 'B'] });
      let steps = 0;
      let refused = new Set<Item>();
      let at = -1;
      while (engine.state.status === 'playing') {
        if (++steps > 5000) throw new Error('match did not finish');
        const s = engine.state;
        if (at !== s.revision) { refused = new Set(); at = s.revision; }
        const view = engine.view(s.turnSeat).match!;
        expect(Object.keys(view)).not.toContain('shells');
        const choice = decide(view, refused);
        try {
          engine.act(s.turnSeat, s.matchId, s.revision, choice.action,
            choice.action === 'use_item' ? choice.item : null, choice.action === 'shoot' ? choice.target : null);
        } catch (error) {
          expect(error).toBeInstanceOf(RuleError);
          if (choice.action === 'use_item') refused.add(choice.item);
          else throw error;
        }
      }
      expect(engine.state.winner).not.toBeNull();
    }
  });
});
