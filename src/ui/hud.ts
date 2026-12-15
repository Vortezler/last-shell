// In-match heads-up display. All player-supplied text goes through textContent.
import { ITEM_INFO, MAX_HEALTH, type Item } from '../shared/view';
import { getVolume, setVolume, sfx } from '../audio';
import { howToPlay } from './setup';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
};

export interface HudCallbacks {
  onRaise(): void;
  onShoot(target: 'self' | 'opponent'): void;
  onLower(): void;
  onReduced(value: boolean): void;
  onLeave(): void;
}

class PlayerPanel {
  readonly root: HTMLDivElement;
  private name = el('span', 'p-name');
  private pips = el('div', 'p-pips');
  private wins = el('div', 'p-wins');
  private status = el('div', 'p-status');
  constructor(side: 'me' | 'foe') {
    this.root = el('div', `player ${side}`);
    for (let i = 0; i < MAX_HEALTH; i++) this.pips.append(el('i'));
    this.root.append(this.name, this.pips, this.wins, this.status);
  }
  set(name: string, health: number, wins: number, needed: number, status = '') {
    this.name.textContent = name;
    [...this.pips.children].forEach((pip, i) => pip.classList.toggle('on', i < health));
    this.pips.classList.toggle('low', health <= 1);
    this.wins.replaceChildren(...Array.from({ length: needed }, (_, i) => el('b', i < wins ? 'won' : '')));
    this.status.textContent = status;
  }
}

export class Hud {
  readonly root = el('div', 'hud');
  private me = new PlayerPanel('me');
  private foe = new PlayerPanel('foe');
  private round = el('div', 'round');
  private turn = el('div', 'turn');
  private clockBar = el('i');
  private clock = el('div', 'clock');
  private banner = el('div', 'banner');
  private sub = el('div', 'banner-sub');
  private shells = el('div', 'shells-chip');
  private chips = el('div', 'chips');
  private tooltip = el('div', 'tooltip');
  private actions = el('div', 'actions');
  private raise = el('button', 'act primary', 'Pick up the shotgun');
  private shootFoe = el('button', 'act danger', 'Shoot opponent');
  private shootSelf = el('button', 'act', 'Shoot yourself');
  private lower = el('button', 'act ghost', 'Put it down');
  private toast = el('div', 'toast');
  private menu = el('div', 'menu-panel');
  private bannerTimer = 0;
  private toastTimer = 0;

  constructor(private callbacks: HudCallbacks, reduced: boolean, leaveLabel: string) {
    this.clock.append(this.clockBar);
    const top = el('div', 'hud-top');
    const center = el('div', 'hud-center');
    center.append(this.round, this.turn, this.clock);
    top.append(this.me.root, center, this.foe.root);
    const bannerWrap = el('div', 'banner-wrap');
    bannerWrap.append(this.banner, this.sub);
    this.raise.onclick = () => { sfx.ui(); callbacks.onRaise(); };
    this.shootFoe.onclick = () => callbacks.onShoot('opponent');
    this.shootSelf.onclick = () => callbacks.onShoot('self');
    this.lower.onclick = () => { sfx.ui(); callbacks.onLower(); };
    this.actions.append(this.raise, this.shootFoe, this.shootSelf, this.lower);
    const menuButton = el('button', 'menu-button', '☰');
    menuButton.setAttribute('aria-label', 'Settings');
    menuButton.onclick = () => { this.menu.hidden = !this.menu.hidden; };
    this.buildMenu(reduced, leaveLabel);
    this.root.append(top, bannerWrap, this.shells, this.chips, this.tooltip, this.actions, this.toast, menuButton, this.menu);
    this.setActions('none');
    this.tooltip.hidden = true;
  }

  private buildMenu(reduced: boolean, leaveLabel: string) {
    this.menu.hidden = true;
    const flashing = el('label', 'row');
    const box = el('input');
    box.type = 'checkbox';
    box.checked = reduced;
    box.onchange = () => this.callbacks.onReduced(box.checked);
    flashing.append(box, el('span', '', 'Reduced flashing'));
    const volume = el('label', 'row');
    const slider = el('input');
    slider.type = 'range';
    slider.min = '0';
    slider.max = '1';
    slider.step = '0.05';
    slider.value = String(getVolume());
    slider.oninput = () => setVolume(Number(slider.value));
    volume.append(el('span', '', 'Volume'), slider);
    const help = el('button', 'act ghost', 'How to play');
    help.onclick = () => this.root.append(howToPlay(() => {}));
    const leave = el('button', 'act danger', leaveLabel);
    leave.onclick = () => this.callbacks.onLeave();
    const close = el('button', 'act ghost', 'Close');
    close.onclick = () => { this.menu.hidden = true; };
    this.menu.append(el('h3', '', 'Settings'), flashing, volume, help, leave, close);
  }

  players(me: [string, number, number, string], foe: [string, number, number, string], needed: number) {
    this.me.set(me[0], me[1], me[2], needed, me[3]);
    this.foe.set(foe[0], foe[1], foe[2], needed, foe[3]);
  }

  setRound(text: string) { this.round.textContent = text; }
  setTurn(text: string, mine: boolean) {
    this.turn.textContent = text;
    this.turn.classList.toggle('mine', mine);
  }

  setClock(fraction: number | null, seconds = 0) {
    this.clock.hidden = fraction === null;
    if (fraction === null) return;
    this.clockBar.style.width = `${Math.max(0, Math.min(1, fraction)) * 100}%`;
    this.clock.classList.toggle('urgent', seconds <= 10);
    this.clock.title = `${Math.ceil(seconds)} s`;
  }

  setShells(left: number, counts: { live: number; blank: number } | null) {
    this.shells.replaceChildren();
    if (left <= 0) { this.shells.hidden = true; return; }
    this.shells.hidden = false;
    this.shells.append(el('span', 'label', `${left} shell${left === 1 ? '' : 's'}`));
    if (counts) this.shells.append(el('span', 'live', `${counts.live} live`), el('span', 'blank', `${counts.blank} blank`));
    else this.shells.append(el('span', 'unknown', 'counts unknown'));
  }

  setChips(list: { text: string; tone: string }[]) {
    this.chips.replaceChildren(...list.map(chip => el('span', `chip ${chip.tone}`, chip.text)));
  }

  announce(text: string, sub = '', ms = 2200, tone = '') {
    clearTimeout(this.bannerTimer);
    this.banner.textContent = text;
    this.sub.textContent = sub;
    this.banner.className = `banner show ${tone}`;
    this.sub.className = 'banner-sub show';
    this.bannerTimer = window.setTimeout(() => {
      this.banner.className = 'banner';
      this.sub.className = 'banner-sub';
    }, ms);
  }

  error(message: string) {
    clearTimeout(this.toastTimer);
    this.toast.textContent = message;
    this.toast.classList.add('show');
    this.toastTimer = window.setTimeout(() => this.toast.classList.remove('show'), 3200);
  }

  showTooltip(item: Item | null, x = 0, y = 0, usable = false) {
    if (!item) { this.tooltip.hidden = true; return; }
    const info = ITEM_INFO[item];
    this.tooltip.replaceChildren(el('strong', '', info.name), el('p', '', info.text));
    if (usable) this.tooltip.append(el('em', '', 'Click to use'));
    this.tooltip.hidden = false;
    this.tooltip.style.left = `${x + 16}px`;
    this.tooltip.style.top = `${y + 16}px`;
  }

  /** none: hidden; raise: can pick up; aim: choosing a target; wait: busy. */
  setActions(mode: 'none' | 'raise' | 'aim') {
    this.raise.hidden = mode !== 'raise';
    this.shootFoe.hidden = this.shootSelf.hidden = this.lower.hidden = mode !== 'aim';
    this.actions.classList.toggle('show', mode !== 'none');
  }
}
