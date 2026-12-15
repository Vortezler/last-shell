// The view shape shared by the server (SQL shell_view), the hub bridge and the
// local engine. A client only ever receives its own view: no shell order.

export type Item = 'xray' | 'pry' | 'stim' | 'tripwire' | 'overcharge' | 'polarity' | 'crank';
export type Seat = 1 | 2;
export type Arena = 'bunker' | 'casino' | 'ship' | 'saloon';
export type Target = 'self' | 'opponent';

export const ITEMS: Item[] = ['xray', 'pry', 'stim', 'tripwire', 'overcharge', 'polarity', 'crank'];
export const ARENAS: Arena[] = ['bunker', 'casino', 'ship', 'saloon'];
export const MAX_HEALTH = 4;
export const MAX_ITEMS = 6;
export const TURN_SECONDS = 45;

export const ITEM_INFO: Record<Item, { name: string; text: string }> = {
  xray: { name: 'X-Ray Slide', text: 'Privately shows whether the chambered shell is live.' },
  pry: { name: 'Pry Bar', text: 'Ejects the chambered shell and shows it to both players.' },
  stim: { name: 'Stim Patch', text: 'Restores 1 health, up to 4.' },
  tripwire: { name: 'Tripwire', text: 'Your opponent loses their next turn. Cannot be stacked or used twice in a row.' },
  overcharge: { name: 'Overcharge Coil', text: 'Your next shot does 2 damage if live. Spent either way.' },
  polarity: { name: 'Polarity Switch', text: 'Flips the chambered shell between live and blank. The result is not shown; shell counts become unknown.' },
  crank: { name: 'Hand Crank', text: 'Reshuffles the remaining shells.' },
};

export const ARENA_NAMES: Record<Arena | 'random', string> = {
  bunker: 'Flooded Bunker',
  casino: 'Abandoned Casino',
  ship: 'Storm Cargo Ship',
  saloon: 'Frontier Saloon',
  random: 'Random',
};

export type ShellEvent =
  | { seq: number; kind: 'match'; data: { arena: Arena; best_of: number } }
  | { seq: number; kind: 'round'; data: { round: number; starter: Seat } }
  | { seq: number; kind: 'load'; data: { load: number; live: number; blank: number; items: { '1': Item[]; '2': Item[] } } }
  | { seq: number; kind: 'item'; data: { seat: Seat; item: Item; live?: boolean; health?: number } }
  | { seq: number; kind: 'shot'; data: { seat: Seat; target: Target; target_seat: Seat; live: boolean; damage: number; health: [number, number]; timeout: boolean } }
  | { seq: number; kind: 'skip'; data: { seat: Seat } }
  | { seq: number; kind: 'round_end'; data: { round: number; winner: Seat; wins: [number, number] } }
  | { seq: number; kind: 'match_end'; data: { winner: Seat; forfeit: boolean; wins: [number, number] } };

export interface MatchView {
  match_id: string;
  revision: number;
  status: 'playing' | 'finished';
  arena: Arena;
  best_of: number;
  round: number;
  wins: [number, number];
  health: [number, number];
  turn_seat: Seat;
  you: Seat | null;
  deadline: number | null;
  names: [string, string];
  connected: [boolean, boolean];
  items: { '1': Item[]; '2': Item[] };
  shells_left: number;
  counts: { live: number; blank: number } | null;
  load: number;
  overcharged: boolean;
  skip_seat: Seat | null;
  tripwire_locked: Seat | null;
  winner: Seat | null;
  forfeit: boolean;
  rematch: Seat[];
  xray: boolean | null;
  last_seq: number;
  events: ShellEvent[];
}

export interface ShellView {
  lobby_id: string;
  lobby_status: 'waiting' | 'playing' | 'finished' | 'closed';
  host: boolean;
  settings: { arena: Arena | 'random'; best_of: number };
  server_time: number;
  match: MatchView | null;
  stale?: boolean;
}

export const other = (seat: Seat): Seat => (seat === 1 ? 2 : 1);
