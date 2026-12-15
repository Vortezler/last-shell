// A fair bot: it decides only from its own view (public counts, items, health
// and its own X-Ray result), never from the hidden shell order.
import { MAX_HEALTH, type Item, type MatchView, type Target, other } from './view';

export type Decision = { action: 'use_item'; item: Item } | { action: 'shoot'; target: Target };

export function decide(view: MatchView, refused: Set<Item>, random: () => number = Math.random): Decision {
  const me = view.you!;
  const foe = other(me);
  const mine = view.items[String(me) as '1' | '2'].filter(item => !refused.has(item));
  const has = (item: Item) => mine.includes(item);
  const myHealth = view.health[me - 1];
  const foeHealth = view.health[foe - 1];
  const known = view.xray;
  const total = view.shells_left;
  const pLive = known !== null ? (known ? 1 : 0)
    : view.counts ? view.counts.live / Math.max(1, view.counts.live + view.counts.blank) : 0.5;
  const use = (item: Item): Decision => ({ action: 'use_item', item });

  if (has('stim') && myHealth < MAX_HEALTH && (myHealth <= 2 || random() < 0.6)) return use('stim');
  if (known === null && has('xray') && pLive > 0 && pLive < 1) return use('xray');

  if (pLive === 1) {
    if (has('overcharge') && !view.overcharged && foeHealth >= 2) return use('overcharge');
    if (has('tripwire') && view.skip_seat === null && view.tripwire_locked !== me && total > 1 && random() < 0.8) return use('tripwire');
    return { action: 'shoot', target: 'opponent' };
  }
  if (pLive === 0) {
    if (has('polarity') && known === false && random() < 0.6) return use('polarity');
    return { action: 'shoot', target: 'self' };
  }
  // Unknown chamber.
  if (has('pry') && pLive >= 0.4 && pLive <= 0.7 && (myHealth <= 2 || random() < 0.5)) return use('pry');
  if (has('crank') && known === null && mine.length >= 5 && random() < 0.5) return use('crank');
  if (pLive >= 0.6) {
    if (has('overcharge') && !view.overcharged && foeHealth >= 2 && random() < 0.7) return use('overcharge');
    if (has('tripwire') && view.skip_seat === null && view.tripwire_locked !== me && total > 1 && random() < 0.5) return use('tripwire');
  }
  const aimAtFoe = pLive > 0.5 || (pLive === 0.5 && (myHealth === 1 || random() < 0.55));
  return { action: 'shoot', target: aimAtFoe ? 'opponent' : 'self' };
}
