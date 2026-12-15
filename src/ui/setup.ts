// Title screen for standalone play (Player vs Bot) and the how-to-play card.
import { ARENA_NAMES, ITEMS, ITEM_INFO, TURN_SECONDS, type Arena } from '../shared/view';
import { unlockAudio, sfx } from '../audio';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
};

export const HUB_URL = 'https://kumori1313.github.io/game-hub/?game=last-shell';

export function howToPlay(onClose: () => void): HTMLElement {
  const overlay = el('div', 'overlay howto');
  const card = el('div', 'card');
  card.append(el('h2', '', 'How to play'));
  const rules = el('ul', 'rules');
  for (const line of [
    'Two players, one shotgun. Each load holds 2–8 shells: at least one live and one blank, in a secret order. You see the counts, never the order.',
    'On your turn, use any number of items, then shoot yourself or your opponent.',
    'A live shell removes 1 health. A blank aimed at yourself keeps your turn; a blank aimed at your opponent passes it.',
    `Each round starts at 4 health. Reach 0 and you lose the round. You have ${TURN_SECONDS} seconds per turn; if time runs out, you shoot your opponent.`,
    'Each load deals 2 random items to each player (hold up to 6). Items reset between rounds.',
  ]) rules.append(el('li', '', line));
  card.append(rules, el('h3', '', 'Items'));
  const items = el('dl', 'items');
  for (const item of ITEMS) items.append(el('dt', '', ITEM_INFO[item].name), el('dd', '', ITEM_INFO[item].text));
  card.append(items);
  const close = el('button', 'act primary', 'Got it');
  close.onclick = () => { overlay.remove(); onClose(); };
  card.append(close);
  overlay.append(card);
  return overlay;
}

export interface SetupChoice { arena: Arena | 'random'; bestOf: number; name: string; reduced: boolean }

export function showSetup(root: HTMLElement, onBot: (choice: SetupChoice) => void, notice = '') {
  const screen = el('div', 'overlay title-screen');
  const card = el('div', 'card title-card');
  card.append(el('h1', 'logo', 'LAST SHELL'), el('p', 'tagline', 'One shotgun. Two players. Count every shell.'));
  if (notice) card.append(el('p', 'notice', notice));

  const form = el('div', 'setup-form');
  const name = el('input');
  name.maxLength = 24;
  name.value = localStorage.getItem('last-shell-name') ?? '';
  name.placeholder = 'Your name';
  const arena = el('select');
  for (const key of ['random', 'bunker', 'casino', 'ship', 'saloon'] as const) {
    const option = el('option', '', ARENA_NAMES[key]);
    option.value = key;
    arena.append(option);
  }
  arena.value = localStorage.getItem('last-shell-arena') ?? 'random';
  const length = el('select');
  for (const [value, label] of [['1', '1 round'], ['3', 'Best of 3'], ['5', 'Best of 5']]) {
    const option = el('option', '', label);
    option.value = value;
    length.append(option);
  }
  length.value = localStorage.getItem('last-shell-best-of') ?? '3';
  const reduced = el('input');
  reduced.type = 'checkbox';
  reduced.checked = localStorage.getItem('last-shell-reduced-flashing') === 'true';
  const row = (label: string, control: HTMLElement) => {
    const wrap = el('label', 'field');
    wrap.append(el('span', '', label), control);
    return wrap;
  };
  const check = el('label', 'field check');
  check.append(reduced, el('span', '', 'Reduced flashing (softer flashes and shake)'));
  form.append(row('Name', name), row('Arena', arena), row('Match length', length), check);

  const buttons = el('div', 'title-buttons');
  const bot = el('button', 'act primary big', 'Play vs Bot');
  bot.onclick = () => {
    unlockAudio();
    sfx.ui();
    localStorage.setItem('last-shell-name', name.value.trim());
    localStorage.setItem('last-shell-arena', arena.value);
    localStorage.setItem('last-shell-best-of', length.value);
    localStorage.setItem('last-shell-reduced-flashing', String(reduced.checked));
    screen.remove();
    onBot({ arena: arena.value as Arena | 'random', bestOf: Number(length.value), name: name.value.trim(), reduced: reduced.checked });
  };
  const online = el('a', 'act big', 'Play online in Game Hub');
  online.href = HUB_URL;
  online.target = '_top';
  online.rel = 'noopener';
  const help = el('button', 'act ghost', 'How to play');
  help.onclick = () => screen.append(howToPlay(() => {}));
  buttons.append(bot, online, help);
  card.append(form, buttons, el('p', 'fine', 'Online matches run in a Game Hub lobby: two players, rules enforced by the server.'));
  screen.append(card);
  root.append(screen);
}
