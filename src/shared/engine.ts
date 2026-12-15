// Local rules engine. It mirrors the SQL rules in the hub migration
// (game_private.shell_*) line for line and is used for Player vs Bot and the
// dev mock. In a hub match, SQL is the only authority.
import {
  ARENAS, ITEMS, MAX_HEALTH, MAX_ITEMS,
  type Arena, type Item, type MatchView, type Seat, type ShellEvent, type ShellView, type Target, other,
} from './view';

export class RuleError extends Error {}

export type Rng = (n: number) => number;

/** Uniform integer in [0, n) from the browser CSPRNG with rejection sampling. */
export const cryptoRng: Rng = n => {
  const limit = Math.floor(0x100000000 / n) * n;
  const buffer = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buffer);
    if (buffer[0] < limit) return buffer[0] % n;
  }
};

export function shuffle(shells: boolean[], rng: Rng): boolean[] {
  const result = shells.slice();
  for (let i = result.length; i >= 2; i--) {
    const j = rng(i) + 1;
    [result[i - 1], result[j - 1]] = [result[j - 1], result[i - 1]];
  }
  return result;
}

export interface EngineOptions {
  arena: Arena | 'random';
  bestOf: number;
  names: [string, string];
  rng?: Rng;
  now?: () => number;
}

export interface EngineState {
  matchId: string;
  revision: number;
  status: 'playing' | 'finished';
  arena: Arena;
  bestOf: number;
  round: number;
  wins: [number, number];
  health: [number, number];
  turnSeat: Seat;
  deadline: number | null;
  loadNo: number;
  countsKnown: boolean;
  overcharged: boolean;
  skipSeat: Seat | null;
  tripwireLocked: Seat | null;
  winner: Seat | null;
  forfeit: boolean;
  rematch: Seat[];
  eventSeq: number;
  names: [string, string];
  shells: boolean[];
  xraySeat: Seat | null;
  xrayLive: boolean | null;
  items: Record<Seat, (Item | null)[]>;
  events: ShellEvent[];
}

const SECOND = 1000;

export class Engine {
  state!: EngineState;
  readonly rng: Rng;
  readonly now: () => number;

  constructor(private options: EngineOptions) {
    this.rng = options.rng ?? cryptoRng;
    this.now = options.now ?? (() => Date.now());
    this.start();
  }

  // ---- lifecycle -------------------------------------------------------

  start() {
    const arena = this.options.arena === 'random' ? ARENAS[this.rng(4)] : this.options.arena;
    const starter = (this.rng(2) + 1) as Seat;
    this.state = {
      matchId: crypto.randomUUID(), revision: 0, status: 'playing', arena, bestOf: this.options.bestOf,
      round: 1, wins: [0, 0], health: [MAX_HEALTH, MAX_HEALTH], turnSeat: starter, deadline: null, loadNo: 0,
      countsKnown: true, overcharged: false, skipSeat: null, tripwireLocked: null, winner: null, forfeit: false,
      rematch: [], eventSeq: 0, names: this.options.names, shells: [], xraySeat: null, xrayLive: null,
      items: { 1: Array(MAX_ITEMS).fill(null), 2: Array(MAX_ITEMS).fill(null) }, events: [],
    };
    this.emit('match', { arena, best_of: this.state.bestOf });
    this.newRound(starter);
  }

  private emit(kind: ShellEvent['kind'], data: object) {
    const s = this.state;
    s.eventSeq += 1;
    s.events.push({ seq: s.eventSeq, kind, data } as ShellEvent);
    if (s.events.length > 200) s.events.splice(0, s.events.length - 200);
  }

  private deal(seat: Seat): Item[] {
    const dealt: Item[] = [];
    for (let i = 0; i < 2; i++) {
      const kind = ITEMS[this.rng(7)];
      const slot = this.state.items[seat].indexOf(null);
      if (slot < 0) break;
      this.state.items[seat][slot] = kind;
      dealt.push(kind);
    }
    return dealt;
  }

  private load() {
    const s = this.state;
    const total = 2 + this.rng(7);
    const live = Math.max(1, Math.min(total - 1, Math.round(total / 2) + this.rng(3) - 1));
    s.shells = shuffle([...Array(live).fill(true), ...Array(total - live).fill(false)], this.rng);
    s.xraySeat = null;
    s.xrayLive = null;
    s.loadNo += 1;
    s.countsKnown = true;
    s.deadline = this.now() + 52 * SECOND;
    const one = this.deal(1);
    const two = this.deal(2);
    this.emit('load', { load: s.loadNo, live, blank: total - live, items: { '1': one, '2': two } });
  }

  private newRound(starter: Seat) {
    const s = this.state;
    s.items = { 1: Array(MAX_ITEMS).fill(null), 2: Array(MAX_ITEMS).fill(null) };
    s.health = [MAX_HEALTH, MAX_HEALTH];
    s.turnSeat = starter;
    s.overcharged = false;
    s.skipSeat = null;
    s.tripwireLocked = null;
    this.emit('round', { round: s.round, starter });
    this.load();
    s.deadline = this.now() + 55 * SECOND;
  }

  private finish(winner: Seat, forfeit: boolean) {
    const s = this.state;
    s.status = 'finished';
    s.winner = winner;
    s.forfeit = forfeit;
    s.deadline = null;
    s.rematch = [];
    s.overcharged = false;
    s.skipSeat = null;
    s.tripwireLocked = null;
    s.shells = [];
    s.xraySeat = null;
    s.xrayLive = null;
    s.items = { 1: Array(MAX_ITEMS).fill(null), 2: Array(MAX_ITEMS).fill(null) };
    this.emit('match_end', { winner, forfeit, wins: [...s.wins] });
  }

  private pass(from: Seat) {
    const s = this.state;
    const next = other(from);
    s.overcharged = false;
    s.deadline = this.now() + 50 * SECOND;
    if (s.skipSeat === next) {
      s.skipSeat = null;
      s.turnSeat = from;
      s.tripwireLocked = from;
      this.emit('skip', { seat: next });
    } else {
      s.turnSeat = next;
      s.tripwireLocked = null;
    }
  }

  private fire(seat: Seat, target: Target, timeout: boolean) {
    const s = this.state;
    if (s.shells.length === 0) throw new RuleError('The shotgun is empty.');
    const live = s.shells.shift()!;
    s.xraySeat = null;
    s.xrayLive = null;
    const targetSeat = target === 'self' ? seat : other(seat);
    const damage = !live ? 0 : s.overcharged ? 2 : 1;
    s.health[targetSeat - 1] = Math.max(0, s.health[targetSeat - 1] - damage);
    s.overcharged = false;
    this.emit('shot', { seat, target, target_seat: targetSeat, live, damage, health: [...s.health], timeout });
    if (s.health[targetSeat - 1] === 0) {
      const winner = other(targetSeat);
      s.wins[winner - 1] += 1;
      this.emit('round_end', { round: s.round, winner, wins: [...s.wins] });
      if (s.wins[winner - 1] >= Math.floor(s.bestOf / 2) + 1) this.finish(winner, false);
      else {
        s.round += 1;
        this.newRound(targetSeat);
      }
      return;
    }
    if (live || target !== 'self') this.pass(seat);
    else s.deadline = this.now() + 50 * SECOND;
    if (s.shells.length === 0) this.load();
  }

  private use(seat: Seat, item: Item) {
    const s = this.state;
    const slot = s.items[seat].indexOf(item);
    if (slot < 0) throw new RuleError('You do not have that item.');
    if (s.shells.length === 0) throw new RuleError('The shotgun is empty.');
    const extra: Record<string, unknown> = {};
    switch (item) {
      case 'xray':
        s.xraySeat = seat;
        s.xrayLive = s.shells[0];
        break;
      case 'pry':
        extra.live = s.shells.shift();
        s.xraySeat = null;
        s.xrayLive = null;
        break;
      case 'stim':
        if (s.health[seat - 1] >= MAX_HEALTH) throw new RuleError('You are already at full health.');
        s.health[seat - 1] += 1;
        extra.health = s.health[seat - 1];
        break;
      case 'tripwire':
        if (s.skipSeat !== null) throw new RuleError('A Tripwire is already set.');
        if (s.tripwireLocked === seat) throw new RuleError('Tripwire cannot be used twice in a row.');
        s.skipSeat = other(seat);
        break;
      case 'overcharge':
        if (s.overcharged) throw new RuleError('The shotgun is already overcharged.');
        s.overcharged = true;
        break;
      case 'polarity':
        s.shells[0] = !s.shells[0];
        if (s.xraySeat !== null) s.xrayLive = !s.xrayLive;
        s.countsKnown = false;
        break;
      case 'crank':
        s.shells = shuffle(s.shells, this.rng);
        s.xraySeat = null;
        s.xrayLive = null;
        break;
    }
    s.items[seat][slot] = null;
    this.emit('item', { seat, item, ...extra });
    if (s.shells.length === 0) this.load();
  }

  // ---- public API (same checks as shell_action) ------------------------

  /** Enforces an expired turn clock: shoots the opponent. */
  tick(): boolean {
    const s = this.state;
    if (s.status !== 'playing' || s.deadline === null || s.deadline > this.now()) return false;
    this.fire(s.turnSeat, 'opponent', true);
    s.revision += 1;
    return true;
  }

  act(seat: Seat, matchId: string, revision: number, action: 'use_item' | 'shoot', item?: Item | null, target?: Target | null): { stale: boolean } {
    this.tick();
    const s = this.state;
    if (s.status !== 'playing' || matchId !== s.matchId || revision !== s.revision) return { stale: true };
    if (seat !== s.turnSeat) throw new RuleError('It is not your turn.');
    if (action === 'use_item') {
      if (!item || !ITEMS.includes(item)) throw new RuleError('Unknown item.');
      this.use(seat, item);
    } else if (action === 'shoot') {
      if (target !== 'self' && target !== 'opponent') throw new RuleError('Choose a target.');
      this.fire(seat, target, false);
    } else throw new RuleError('Unknown action.');
    s.revision += 1;
    return { stale: false };
  }

  forfeit(seat: Seat) {
    if (this.state.status !== 'playing') return;
    this.finish(other(seat), true);
    this.state.revision += 1;
  }

  rematch() {
    this.start();
  }

  view(seat: Seat, since = 0): ShellView {
    const s = this.state;
    const items = (k: Seat) => s.items[k].filter((x): x is Item => x !== null);
    const live = s.shells.filter(Boolean).length;
    const match: MatchView = {
      match_id: s.matchId, revision: s.revision, status: s.status, arena: s.arena, best_of: s.bestOf,
      round: s.round, wins: [...s.wins], health: [...s.health], turn_seat: s.turnSeat, you: seat,
      deadline: s.deadline, names: [...s.names], connected: [true, true],
      items: { '1': items(1), '2': items(2) }, shells_left: s.shells.length,
      counts: s.countsKnown ? { live, blank: s.shells.length - live } : null, load: s.loadNo,
      overcharged: s.overcharged, skip_seat: s.skipSeat, tripwire_locked: s.tripwireLocked,
      winner: s.winner, forfeit: s.forfeit, rematch: [...s.rematch],
      xray: s.xraySeat === seat ? s.xrayLive : null, last_seq: s.eventSeq,
      events: s.events.filter(e => e.seq > since).slice(0, 64).map(e => structuredClone(e)),
    };
    return {
      lobby_id: 'local', lobby_status: s.status === 'playing' ? 'playing' : 'finished', host: seat === 1,
      settings: { arena: this.options.arena, best_of: s.bestOf }, server_time: this.now(), match,
    };
  }
}
