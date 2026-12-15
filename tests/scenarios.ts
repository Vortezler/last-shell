// Rule scenarios run against both the SQL rules (tests/sql) and the local
// engine (tests/engine.test.ts), so the two cannot drift apart.
import type { Item, Seat, Target } from '../src/shared/view';

export interface Setup {
  turn: Seat;
  shells: boolean[];
  items?: { 1?: Item[]; 2?: Item[] };
  health?: [number, number];
  wins?: [number, number];
  round?: number;
  overcharged?: boolean;
  skip?: Seat | null;
  locked?: Seat | null;
}

export type Step =
  | { seat: Seat; use: Item; error?: string; stale?: true }
  | { seat: Seat; shoot: Target; error?: string; stale?: true }
  | { timeout: true };

export interface Expect {
  health?: [number, number];
  turn?: Seat;
  wins?: [number, number];
  status?: 'playing' | 'finished';
  winner?: Seat | null;
  shellsLeft?: number;
  counts?: { live: number; blank: number } | null;
  overcharged?: boolean;
  skip?: Seat | null;
  locked?: Seat | null;
  round?: number;
  xray?: { 1?: boolean | null; 2?: boolean | null };
  itemCount?: { 1?: number; 2?: number };
  loadDelta?: number;
  lastKinds?: string[];
}

export interface Scenario { name: string; bestOf?: 1 | 3 | 5; setup: Setup; steps: Step[]; expect: Expect }

const L = true;
const B = false;

export const scenarios: Scenario[] = [
  { name: 'live at opponent removes 1 health and passes the turn', setup: { turn: 1, shells: [L, B] },
    steps: [{ seat: 1, shoot: 'opponent' }], expect: { health: [4, 3], turn: 2, shellsLeft: 1, counts: { live: 0, blank: 1 } } },
  { name: 'blank at yourself keeps your turn', setup: { turn: 1, shells: [B, L] },
    steps: [{ seat: 1, shoot: 'self' }], expect: { health: [4, 4], turn: 1, shellsLeft: 1 } },
  { name: 'blank at opponent passes the turn', setup: { turn: 1, shells: [B, L] },
    steps: [{ seat: 1, shoot: 'opponent' }], expect: { health: [4, 4], turn: 2 } },
  { name: 'live at yourself hurts you and passes the turn', setup: { turn: 1, shells: [L, B] },
    steps: [{ seat: 1, shoot: 'self' }], expect: { health: [3, 4], turn: 2 } },
  { name: 'overcharge doubles a live shot', setup: { turn: 1, shells: [L, B], items: { 1: ['overcharge'] } },
    steps: [{ seat: 1, use: 'overcharge' }, { seat: 1, shoot: 'opponent' }],
    expect: { health: [4, 2], overcharged: false, turn: 2, itemCount: { 1: 0 } } },
  { name: 'overcharge is spent on a blank', setup: { turn: 1, shells: [B, L, B], items: { 1: ['overcharge'] } },
    steps: [{ seat: 1, use: 'overcharge' }, { seat: 1, shoot: 'self' }, { seat: 1, shoot: 'opponent' }],
    expect: { health: [4, 3], overcharged: false, turn: 2 } },
  { name: 'overcharge cannot stack', setup: { turn: 1, shells: [L, B], items: { 1: ['overcharge', 'overcharge'] } },
    steps: [{ seat: 1, use: 'overcharge' }, { seat: 1, use: 'overcharge', error: 'already overcharged' }],
    expect: { overcharged: true, itemCount: { 1: 1 } } },
  { name: 'stim restores 1 health and refuses at full', setup: { turn: 1, shells: [L, B], health: [2, 4], items: { 1: ['stim', 'stim', 'stim'] } },
    steps: [{ seat: 1, use: 'stim' }, { seat: 1, use: 'stim' }, { seat: 1, use: 'stim', error: 'full health' }],
    expect: { health: [4, 4], itemCount: { 1: 1 }, turn: 1 } },
  { name: 'x-ray result is private', setup: { turn: 1, shells: [L, B], items: { 1: ['xray'] } },
    steps: [{ seat: 1, use: 'xray' }], expect: { xray: { 1: true, 2: null }, turn: 1 } },
  { name: 'x-ray result clears after the shot', setup: { turn: 1, shells: [B, L, B], items: { 1: ['xray'] } },
    steps: [{ seat: 1, use: 'xray' }, { seat: 1, shoot: 'self' }], expect: { xray: { 1: null, 2: null }, turn: 1 } },
  { name: 'pry bar ejects and reveals the chambered shell', setup: { turn: 1, shells: [L, B, L], items: { 1: ['pry'] } },
    steps: [{ seat: 1, use: 'pry' }], expect: { shellsLeft: 2, counts: { live: 1, blank: 1 }, turn: 1, health: [4, 4], lastKinds: ['item'] } },
  { name: 'pry bar on the last shell reloads', setup: { turn: 1, shells: [L], items: { 1: ['pry'] } },
    steps: [{ seat: 1, use: 'pry' }], expect: { loadDelta: 1, turn: 1, lastKinds: ['item', 'load'] } },
  { name: 'polarity flips the chamber and hides the counts', setup: { turn: 1, shells: [L, B], items: { 1: ['polarity'] } },
    steps: [{ seat: 1, use: 'polarity' }, { seat: 1, shoot: 'opponent' }], expect: { counts: null, health: [4, 4], turn: 2 } },
  { name: 'polarity flips a known x-ray result', setup: { turn: 1, shells: [L, B], items: { 1: ['xray', 'polarity'] } },
    steps: [{ seat: 1, use: 'xray' }, { seat: 1, use: 'polarity' }], expect: { xray: { 1: false, 2: null }, counts: null } },
  { name: 'counts stay unknown for the rest of the load', setup: { turn: 1, shells: [B, L, B], items: { 1: ['polarity'] } },
    steps: [{ seat: 1, use: 'polarity' }, { seat: 1, shoot: 'self' }, { seat: 2, shoot: 'self' }],
    expect: { counts: null, shellsLeft: 1 } },
  { name: 'hand crank reshuffles and clears x-ray', setup: { turn: 1, shells: [L, L, B, B], items: { 1: ['xray', 'crank'] } },
    steps: [{ seat: 1, use: 'xray' }, { seat: 1, use: 'crank' }],
    expect: { shellsLeft: 4, counts: { live: 2, blank: 2 }, xray: { 1: null, 2: null } } },
  { name: 'tripwire skips the opponent once', setup: { turn: 1, shells: [L, B, L], items: { 1: ['tripwire'] } },
    steps: [{ seat: 1, use: 'tripwire' }, { seat: 1, shoot: 'opponent' }],
    expect: { health: [4, 3], turn: 1, skip: null, locked: 1, lastKinds: ['shot', 'skip'] } },
  { name: 'tripwire cannot be stacked', setup: { turn: 1, shells: [L, B], items: { 1: ['tripwire', 'tripwire'] } },
    steps: [{ seat: 1, use: 'tripwire' }, { seat: 1, use: 'tripwire', error: 'already set' }], expect: { skip: 2, itemCount: { 1: 1 } } },
  { name: 'tripwire cannot be used twice in a row', setup: { turn: 1, shells: [B, B, L], items: { 1: ['tripwire', 'tripwire'] } },
    steps: [{ seat: 1, use: 'tripwire' }, { seat: 1, shoot: 'opponent' }, { seat: 1, use: 'tripwire', error: 'twice in a row' }],
    expect: { turn: 1, locked: 1, skip: null } },
  { name: 'tripwire lock clears on a normal turn change', setup: { turn: 1, shells: [B, B, L, B], items: { 1: ['tripwire'] } },
    steps: [{ seat: 1, use: 'tripwire' }, { seat: 1, shoot: 'opponent' }, { seat: 1, shoot: 'opponent' }],
    expect: { turn: 2, locked: null } },
  { name: 'out-of-turn actions are refused', setup: { turn: 1, shells: [L, B], items: { 2: ['stim'] } },
    steps: [{ seat: 2, shoot: 'opponent', error: 'not your turn' }, { seat: 2, use: 'stim', error: 'not your turn' }],
    expect: { health: [4, 4], turn: 1, shellsLeft: 2 } },
  { name: 'items you do not hold are refused', setup: { turn: 1, shells: [L, B], items: { 2: ['xray'] } },
    steps: [{ seat: 1, use: 'xray', error: 'do not have' }], expect: { xray: { 1: null, 2: null } } },
  { name: 'timeout shoots the opponent', setup: { turn: 1, shells: [L, B] },
    steps: [{ timeout: true }], expect: { health: [4, 3], turn: 2, shellsLeft: 1 } },
  { name: 'timeout uses an active overcharge', setup: { turn: 2, shells: [L, B], overcharged: true },
    steps: [{ timeout: true }], expect: { health: [2, 4], turn: 1, overcharged: false } },
  { name: 'empty gun reloads and deals items', setup: { turn: 1, shells: [B] },
    steps: [{ seat: 1, shoot: 'opponent' }], expect: { loadDelta: 1, turn: 2, itemCount: { 1: 2, 2: 2 } } },
  { name: 'items carry over between loads up to 6', setup: { turn: 1, shells: [B], items: { 1: ['stim', 'stim', 'stim', 'stim', 'stim'] } },
    steps: [{ seat: 1, shoot: 'self' }], expect: { loadDelta: 1, turn: 1, itemCount: { 1: 6, 2: 2 } } },
  { name: 'round win: loser starts next round with fresh health and items', bestOf: 3,
    setup: { turn: 1, shells: [L, B], health: [4, 1], items: { 1: ['stim'], 2: ['xray'] } },
    steps: [{ seat: 1, shoot: 'opponent' }],
    expect: { wins: [1, 0], round: 2, turn: 2, health: [4, 4], status: 'playing', itemCount: { 1: 2, 2: 2 }, loadDelta: 1 } },
  { name: 'shooting yourself to 0 loses the round', bestOf: 3, setup: { turn: 1, shells: [L, B], health: [1, 4] },
    steps: [{ seat: 1, shoot: 'self' }], expect: { wins: [0, 1], round: 2, turn: 1, status: 'playing' } },
  { name: 'best of 1 ends after one round', bestOf: 1, setup: { turn: 1, shells: [L, B], health: [4, 1] },
    steps: [{ seat: 1, shoot: 'opponent' }], expect: { status: 'finished', winner: 1, wins: [1, 0] } },
  { name: 'best of 3 ends at 2 wins', bestOf: 3, setup: { turn: 2, shells: [L, B], health: [1, 4], wins: [0, 1], round: 2 },
    steps: [{ seat: 2, shoot: 'opponent' }], expect: { status: 'finished', winner: 2, wins: [0, 2] } },
  { name: 'best of 5 continues at 2 wins', bestOf: 5, setup: { turn: 1, shells: [L, B], health: [4, 1], wins: [1, 0], round: 2 },
    steps: [{ seat: 1, shoot: 'opponent' }], expect: { status: 'playing', wins: [2, 0], round: 3 } },
  { name: 'best of 5 ends at 3 wins', bestOf: 5, setup: { turn: 1, shells: [L, B], health: [4, 2], wins: [2, 1], round: 4, items: { 1: ['overcharge'] } },
    steps: [{ seat: 1, use: 'overcharge' }, { seat: 1, shoot: 'opponent' }], expect: { status: 'finished', winner: 1, wins: [3, 1] } },
  { name: 'actions after the match ends are stale', bestOf: 1, setup: { turn: 1, shells: [L, B], health: [4, 1] },
    steps: [{ seat: 1, shoot: 'opponent' }, { seat: 2, shoot: 'opponent', stale: true }], expect: { status: 'finished', winner: 1 } },
];
