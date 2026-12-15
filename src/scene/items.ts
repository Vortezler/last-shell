// Original low-poly item models and the six table slots per player.
import * as THREE from 'three';
import { TABLE_Y, box, cylinder, ease, flat, slotPosition } from './common';
import type { Item } from '../shared/view';

export function itemModel(kind: Item): THREE.Group {
  const g = new THREE.Group();
  const steel = flat(0x55585e, { metalness: 0.6, roughness: 0.45 });
  const darkSteel = flat(0x24262a, { metalness: 0.6, roughness: 0.5 });
  switch (kind) {
    case 'xray': {
      g.add(box(0.16, 0.02, 0.11, darkSteel, 0, 0.01, 0));
      const screen = box(0.13, 0.006, 0.08, flat(0x48e6ff, { emissive: 0x18c8ff, emissiveIntensity: 0.55 }), 0, 0.022, 0);
      screen.castShadow = false;
      g.add(screen, box(0.02, 0.012, 0.02, flat(0xff4040, { emissive: 0xff1010 }), 0.06, 0.03, -0.045));
      break;
    }
    case 'pry': {
      const bar = box(0.2, 0.018, 0.022, flat(0x9a2a1d, { metalness: 0.5, roughness: 0.5 }), 0, 0.012, 0);
      const hook = box(0.05, 0.018, 0.022, flat(0x9a2a1d, { metalness: 0.5 }), -0.11, 0.025, 0);
      hook.rotation.z = 0.9;
      g.add(bar, hook);
      g.rotation.y = 0.6;
      break;
    }
    case 'stim': {
      g.add(box(0.12, 0.012, 0.12, flat(0xe9e4d6), 0, 0.006, 0));
      const cross = flat(0x2fff7a, { emissive: 0x10c040, emissiveIntensity: 0.5 });
      g.add(box(0.07, 0.006, 0.022, cross, 0, 0.015, 0), box(0.022, 0.006, 0.07, cross, 0, 0.015, 0));
      break;
    }
    case 'tripwire': {
      const spool = cylinder(0.045, 0.045, 0.05, flat(0x7a5a2a), 8);
      spool.position.y = 0.025;
      const wire = cylinder(0.038, 0.038, 0.035, flat(0xc8c8c8, { metalness: 0.8, roughness: 0.3 }), 8);
      wire.position.y = 0.025;
      const hook = box(0.08, 0.008, 0.008, steel, 0.06, 0.03, 0);
      g.add(spool, wire, hook);
      break;
    }
    case 'overcharge': {
      for (let i = 0; i < 4; i++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.008, 4, 8), flat(0xd17a20, { metalness: 0.7, roughness: 0.3, emissive: 0x2a0c00 }));
        ring.rotation.y = Math.PI / 2;
        ring.position.set(-0.045 + i * 0.03, 0.04, 0);
        ring.castShadow = true;
        g.add(ring);
      }
      g.add(box(0.14, 0.012, 0.03, darkSteel, 0, 0.006, 0));
      break;
    }
    case 'polarity': {
      g.add(box(0.06, 0.04, 0.09, flat(0xb02a2a), -0.03, 0.02, 0), box(0.06, 0.04, 0.09, flat(0x2a4ab0), 0.03, 0.02, 0));
      const lever = box(0.012, 0.06, 0.012, steel, 0, 0.06, 0);
      lever.rotation.z = 0.5;
      g.add(lever);
      break;
    }
    case 'crank': {
      const axle = cylinder(0.012, 0.012, 0.1, steel, 6);
      axle.rotation.z = Math.PI / 2;
      axle.position.y = 0.03;
      const arm = box(0.016, 0.016, 0.1, darkSteel, 0.05, 0.03, 0.04);
      const knob = cylinder(0.02, 0.02, 0.05, flat(0x6a3d1e), 6);
      knob.position.set(0.05, 0.055, 0.09);
      g.add(axle, arm, knob, box(0.03, 0.03, 0.03, darkSteel, -0.05, 0.03, 0));
      break;
    }
  }
  g.traverse(o => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true; });
  return g;
}

interface SlotItem { kind: Item; group: THREE.Group; appear: number }

export class ItemRack {
  readonly group = new THREE.Group();
  private slots: (SlotItem | null)[][] = [Array(6).fill(null), Array(6).fill(null)];
  private hovered: THREE.Group | null = null;

  /** Places items to match the view. New items drop in; missing ones vanish. */
  sync(side: 0 | 1, items: Item[], animate: boolean) {
    const need = new Map<Item, number>();
    for (const kind of items.slice(0, 6)) need.set(kind, (need.get(kind) ?? 0) + 1);
    // Keep existing items in place; drop ones the seat no longer holds.
    const next: (SlotItem | null)[] = Array(6).fill(null);
    this.slots[side].forEach((slot, i) => {
      if (!slot) return;
      const left = need.get(slot.kind) ?? 0;
      if (left > 0) { next[i] = slot; need.set(slot.kind, left - 1); }
      else this.group.remove(slot.group);
    });
    const remaining = [...need].flatMap(([kind, n]) => Array<Item>(n).fill(kind));
    for (const kind of remaining) {
      const slot = next.indexOf(null);
      if (slot < 0) break;
      const group = itemModel(kind);
      group.userData = { side, kind };
      group.position.copy(slotPosition(side as 0 | 1, slot));
      if (side === 1) group.rotation.y += Math.PI;
      this.group.add(group);
      next[slot] = { kind, group, appear: animate ? 0 : 1 };
    }
    this.slots[side] = next;
  }

  /** The table position of an item a seat holds (for use animations). */
  find(side: 0 | 1, kind: Item): THREE.Group | null {
    return this.slots[side].find(s => s?.kind === kind)?.group ?? null;
  }

  take(side: 0 | 1, kind: Item): THREE.Group | null {
    const index = this.slots[side].findIndex(s => s?.kind === kind);
    if (index < 0) return null;
    const { group } = this.slots[side][index]!;
    this.slots[side][index] = null;
    return group;
  }

  pickables() { return this.slots[0].filter((s): s is SlotItem => !!s).map(s => s.group); }

  setHover(group: THREE.Group | null) { this.hovered = group; }

  update(dt: number, time: number) {
    for (const side of this.slots) {
      for (const slot of side) {
        if (!slot) continue;
        slot.appear = Math.min(1, slot.appear + dt * 1.8);
        const base = slot.group.userData.side === 0 ? 0.45 : -0.45;
        const lift = slot.group === this.hovered ? 0.035 + Math.sin(time * 6) * 0.006 : 0;
        slot.group.position.y = TABLE_Y + (1 - ease.out(slot.appear)) * 0.6 + lift;
        slot.group.position.z = base;
        slot.group.scale.setScalar(1.45 * (0.4 + 0.6 * ease.out(slot.appear)));
      }
    }
  }
}
