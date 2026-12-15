import './style.css';
import { Game } from './game';
import { LocalConnection } from './net/mock';
import { HubConnection, connectHub, readHubLaunch } from './net/hub';
import { HUB_URL, showSetup } from './ui/setup';
import { unlockAudio } from './audio';
import type { Arena } from './shared/view';

const root = document.querySelector<HTMLDivElement>('#app')!;

function message(text: string, link = true) {
  const overlay = document.createElement('div');
  overlay.className = 'overlay';
  const card = document.createElement('div');
  card.className = 'card';
  const p = document.createElement('p');
  p.textContent = text;
  card.append(p);
  if (link) {
    const a = document.createElement('a');
    a.className = 'act primary';
    a.href = HUB_URL;
    a.target = '_top';
    a.textContent = 'Open Game Hub';
    card.append(a);
  }
  overlay.append(card);
  root.append(overlay);
}

function startBot(arena: Arena | 'random', bestOf: number, name: string, onExit: () => void, exitPort?: MessagePort) {
  const connection = new LocalConnection(arena, bestOf, name);
  const leave = connection.leave.bind(connection);
  connection.leave = () => { leave(); exitPort?.postMessage({ type: 'exit' }); };
  if (import.meta.env.DEV) (window as unknown as { lastShell: unknown }).lastShell = connection;
  const game = new Game(root, connection, { hub: false, leaveLabel: exitPort ? 'Leave practice' : 'Main menu', rematchLabel: 'Play again', onExit });
  if (import.meta.env.DEV) (window as unknown as { lastGame: unknown }).lastGame = game;
}

const launch = readHubLaunch();
if (launch) {
  connectHub(launch).then(({ port, info }) => {
    addEventListener('pointerdown', () => unlockAudio(), { once: true });
    if (info.mode === 'bot') {
      const arena = (['bunker', 'casino', 'ship', 'saloon', 'random'].includes(info.arena) ? info.arena : 'random') as Arena | 'random';
      startBot(arena, info.best_of, info.name, () => message('Practice ended. Close this view from the lobby.', false), port);
    } else {
      new Game(root, new HubConnection(port), {
        hub: true, leaveLabel: 'Leave match', rematchLabel: 'Rematch',
        onExit: () => message('You left the match.', false),
      });
    }
  }).catch(error => message((error as Error).message));
} else {
  const params = new URLSearchParams(location.search);
  if (import.meta.env.DEV && params.has('mock')) {
    // Dev mock: straight into a bot match in the requested arena.
    startBot((params.get('mock') || 'bunker') as Arena, 3, 'Dev', () => location.reload());
  } else {
    showSetup(root, choice => startBot(choice.arena, choice.bestOf, choice.name, () => { location.href = location.pathname; }));
  }
}
