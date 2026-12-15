// Local server for Player vs Bot (and the dev mock). Same view shape as the
// hub's shell_view; the human is seat 1, the bot seat 2.
import { Engine, RuleError } from '../shared/engine';
import { decide } from '../shared/bot';
import type { Arena, Item, ShellView, Target } from '../shared/view';
import type { Connection } from './types';

export class LocalConnection implements Connection {
  readonly mode = 'bot' as const;
  private engine: Engine;
  private listeners: ((view: ShellView, initial: boolean) => void)[] = [];
  private since = 0;
  private sentRevision = -1;
  private botTimer = 0;
  private clientIdle = true;
  private refused = new Set<Item>();
  private refusedAt = -1;
  private timer: number;

  constructor(arena: Arena | 'random', bestOf: number, playerName: string) {
    this.engine = new Engine({ arena, bestOf, names: [playerName || 'You', 'The Dealer'] });
    this.timer = window.setInterval(() => {
      if (this.engine.tick()) this.push();
      this.scheduleBot();
    }, 250);
    queueMicrotask(() => this.push(true));
  }

  onView(listener: (view: ShellView, initial: boolean) => void) { this.listeners.push(listener); }
  onEnded() {}

  private push(initial = false) {
    const view = this.engine.view(1, this.since);
    if (!initial && view.match!.revision === this.sentRevision && view.match!.events.length === 0) return;
    this.sentRevision = view.match!.revision;
    this.since = view.match!.last_seq;
    this.clientIdle = false;
    for (const listener of this.listeners) listener(view, initial);
  }

  async act(action: 'use_item' | 'shoot', item?: Item | null, target?: Target | null) {
    const s = this.engine.state;
    const result = this.engine.act(1, s.matchId, s.revision, action, item, target);
    if (result.stale) throw new Error('The table changed. Try again.');
    this.push();
  }

  async rematch() {
    this.engine.rematch();
    this.since = 0;
    this.push(true);
  }

  idle() {
    this.clientIdle = true;
    this.scheduleBot();
  }

  private scheduleBot() {
    const s = this.engine.state;
    if (this.botTimer || !this.clientIdle || s.status !== 'playing' || s.turnSeat !== 2) return;
    this.botTimer = window.setTimeout(() => {
      this.botTimer = 0;
      const state = this.engine.state;
      if (!this.clientIdle || state.status !== 'playing' || state.turnSeat !== 2) return;
      if (this.refusedAt !== state.revision) { this.refused.clear(); this.refusedAt = state.revision; }
      const choice = decide(this.engine.view(2).match!, this.refused);
      try {
        this.engine.act(2, state.matchId, state.revision, choice.action,
          choice.action === 'use_item' ? choice.item : null, choice.action === 'shoot' ? choice.target : null);
      } catch (error) {
        if (!(error instanceof RuleError) || choice.action !== 'use_item') throw error;
        this.refused.add(choice.item);
        this.scheduleBot();
        return;
      }
      this.push();
    }, 900 + Math.random() * 1300);
  }

  leave() {
    clearInterval(this.timer);
    clearTimeout(this.botTimer);
  }
}
