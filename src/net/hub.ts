// Game Hub bridge. The hub page holds the session and calls the server; this
// frame only talks to it over a MessagePort bound to the exact hub origin and
// the launch id from the URL fragment. No tokens ever reach this frame.
import type { Item, ShellView, Target } from '../shared/view';
import type { Connection } from './types';

const publishedHub = 'https://kumori1313.github.io';
const localHubs = ['http://127.0.0.1:5173', 'http://127.0.0.1:4175'];

export interface HubLaunch { launch: string; origin: string }

export function readHubLaunch(): HubLaunch | null {
  const params = new URLSearchParams(location.hash.slice(1));
  const launch = params.get('game-hub');
  if (!launch) return null;
  return { launch, origin: params.get('parent') ?? '' };
}

export function allowedHub(origin: string): boolean {
  const local = ['127.0.0.1', 'localhost'].includes(location.hostname);
  return [publishedHub, ...(local ? localHubs : [])].includes(origin);
}

export class HubConnection implements Connection {
  readonly mode = 'hub' as const;
  private listeners: ((view: ShellView, initial: boolean) => void)[] = [];
  private endedListeners: ((message: string) => void)[] = [];
  private pending = new Map<string, { resolve: () => void; reject: (error: Error) => void }>();
  private latest: ShellView | null = null;
  private backlog: { view: ShellView; initial: boolean }[] = [];

  constructor(private port: MessagePort) {
    port.onmessage = ({ data }) => {
      if (data?.type === 'view' && data.view) {
        this.latest = data.view;
        if (this.listeners.length) for (const listener of this.listeners) listener(data.view, !!data.initial);
        else this.backlog.push({ view: data.view, initial: !!data.initial });
      } else if (data?.type === 'result' && typeof data.id === 'string') {
        const waiter = this.pending.get(data.id);
        this.pending.delete(data.id);
        if (data.error) waiter?.reject(new Error(String(data.error)));
        else waiter?.resolve();
      } else if (data?.type === 'ended') {
        for (const listener of this.endedListeners) listener(String(data.message ?? 'The match ended.'));
      }
    };
    port.start();
  }

  onView(listener: (view: ShellView, initial: boolean) => void) {
    this.listeners.push(listener);
    for (const item of this.backlog.splice(0)) listener(item.view, item.initial);
  }
  onEnded(listener: (message: string) => void) { this.endedListeners.push(listener); }

  private request(message: Record<string, unknown>): Promise<void> {
    const id = crypto.randomUUID();
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.port.postMessage({ ...message, id });
      setTimeout(() => {
        if (this.pending.delete(id)) reject(new Error('The lobby did not answer. Try again.'));
      }, 12000);
    });
  }

  act(action: 'use_item' | 'shoot', item?: Item | null, target?: Target | null) {
    const match = this.latest?.match;
    return this.request({ type: 'action', action, item: item ?? null, target: target ?? null,
      match: match?.match_id ?? null, revision: match?.revision ?? null });
  }
  rematch() { return this.request({ type: 'rematch' }); }
  idle() {}
  leave() { this.port.postMessage({ type: 'exit' }); }
}

export interface HubInfo { mode: 'match' | 'bot'; name: string; arena: string; best_of: number }

/** Performs the handshake with the hub page that opened this frame. */
export function connectHub(launch: HubLaunch): Promise<{ port: MessagePort; info: HubInfo }> {
  const parent = window.parent !== window ? window.parent : (window.opener as Window | null);
  if (!parent || !allowedHub(launch.origin)) return Promise.reject(new Error('Open the match from its Game Hub lobby.'));
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => {
      window.removeEventListener('message', accept);
      reject(new Error('The lobby did not respond. Reopen the match from Game Hub.'));
    }, 12000);
    function accept(event: MessageEvent) {
      if (event.origin !== launch.origin || event.source !== parent || event.data?.type !== 'last-shell-connect'
        || event.data.launch !== launch.launch || event.ports.length !== 1) return;
      clearTimeout(timer);
      window.removeEventListener('message', accept);
      const data = event.data;
      resolve({ port: event.ports[0], info: {
        mode: data.mode === 'bot' ? 'bot' : 'match',
        name: typeof data.name === 'string' ? data.name.slice(0, 24) : '',
        arena: typeof data.arena === 'string' ? data.arena : 'random',
        best_of: [1, 3, 5].includes(data.best_of) ? data.best_of : 3,
      } });
    }
    window.addEventListener('message', accept);
    parent.postMessage({ type: 'last-shell-ready', launch: launch.launch }, launch.origin);
  });
}
