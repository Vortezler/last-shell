import type { Item, ShellView, Target } from '../shared/view';

export interface Connection {
  readonly mode: 'hub' | 'bot';
  /** Views arrive in order. `initial` means jump to the state without animating. */
  onView(listener: (view: ShellView, initial: boolean) => void): void;
  onEnded(listener: (message: string) => void): void;
  act(action: 'use_item' | 'shoot', item?: Item | null, target?: Target | null): Promise<void>;
  rematch(): Promise<void>;
  /** The client finished animating everything it has received. */
  idle(): void;
  leave(): void;
}
