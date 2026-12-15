// End-of-match card with rematch and leave.
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
};

export interface ResultInfo {
  won: boolean;
  forfeit: boolean;
  wins: [number, number];
  names: [string, string];
  waiting: boolean;
  opponentWants: boolean;
  canRematch: boolean;
}

export class Results {
  readonly root = el('div', 'overlay results');
  private card = el('div', 'card');
  constructor(private rematchLabel: string, private leaveLabel: string, private onRematch: () => void, private onLeave: () => void) {
    this.root.append(this.card);
    this.root.hidden = true;
  }

  show(info: ResultInfo) {
    this.card.replaceChildren();
    this.card.append(el('h2', info.won ? 'win' : 'lose', info.won ? 'YOU SURVIVED' : 'YOU LOST'));
    const score = el('p', 'score');
    score.append(el('span', '', info.names[0]), el('b', '', ` ${info.wins[0]} – ${info.wins[1]} `), el('span', '', info.names[1]));
    this.card.append(score);
    if (info.forfeit) this.card.append(el('p', 'fine', info.won ? 'Your opponent left the match.' : 'You forfeited the match.'));
    const buttons = el('div', 'title-buttons');
    if (info.canRematch) {
      const again = el('button', 'act primary', info.waiting ? 'Waiting for opponent…' : this.rematchLabel);
      again.disabled = info.waiting;
      again.onclick = () => { again.disabled = true; this.onRematch(); };
      buttons.append(again);
      if (info.opponentWants && !info.waiting) this.card.append(el('p', 'fine', 'Your opponent wants a rematch.'));
    }
    const leave = el('button', 'act ghost', this.leaveLabel);
    leave.onclick = () => this.onLeave();
    buttons.append(leave);
    this.card.append(buttons);
    this.root.hidden = false;
  }

  hide() { this.root.hidden = true; }
}
