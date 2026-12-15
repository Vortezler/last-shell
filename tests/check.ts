import { expect } from 'vitest';
import type { MatchView } from '../src/shared/view';
import type { Expect } from './scenarios';

/** Compares both seats' views with a scenario's expectations. */
export function checkExpect(want: Expect, one: MatchView, two: MatchView, startLoad: number) {
  for (const view of [one, two]) {
    if (want.health) expect(view.health).toEqual(want.health);
    if (want.turn) expect(view.turn_seat).toBe(want.turn);
    if (want.wins) expect(view.wins).toEqual(want.wins);
    if (want.status) expect(view.status).toBe(want.status);
    if (want.winner !== undefined) expect(view.winner).toBe(want.winner);
    if (want.shellsLeft !== undefined) expect(view.shells_left).toBe(want.shellsLeft);
    if (want.counts !== undefined) expect(view.counts).toEqual(want.counts);
    if (want.overcharged !== undefined) expect(view.overcharged).toBe(want.overcharged);
    if (want.skip !== undefined) expect(view.skip_seat).toBe(want.skip);
    if (want.locked !== undefined) expect(view.tripwire_locked).toBe(want.locked);
    if (want.round !== undefined) expect(view.round).toBe(want.round);
    if (want.loadDelta !== undefined) expect(view.load - startLoad).toBe(want.loadDelta);
    if (want.itemCount?.[1] !== undefined) expect(view.items['1'].length).toBe(want.itemCount[1]);
    if (want.itemCount?.[2] !== undefined) expect(view.items['2'].length).toBe(want.itemCount[2]);
    if (want.lastKinds) expect(view.events.slice(-want.lastKinds.length).map(e => e.kind)).toEqual(want.lastKinds);
  }
  if (want.xray?.[1] !== undefined) expect(one.xray).toBe(want.xray[1]);
  if (want.xray?.[2] !== undefined) expect(two.xray).toBe(want.xray[2]);
}
