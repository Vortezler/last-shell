// One table layout shared by every arena: only its materials change.
import * as THREE from 'three';
import { TABLE_Y, box, cylinder, flat, seeded, slotPosition } from './common';

export interface TableTheme { top: number; edge: number; leg: number; felt?: boolean; torn?: boolean; metal?: boolean }

export class Table {
  readonly group = new THREE.Group();
  private lamps: THREE.Mesh[][] = [[], []];
  private shellRow = new THREE.Group();
  private liveMaterial = flat(0xb3201b, { emissive: 0x400000, roughness: 0.5 });
  private blankMaterial = flat(0x2f6b8f, { emissive: 0x001020, roughness: 0.5 });
  private brass = flat(0xc79a3b, { metalness: 0.7, roughness: 0.35 });
  private onLamp = flat(0x8cff6a, { emissive: 0x3cff28, emissiveIntensity: 0.9 });
  private lowLamp = flat(0xff5a3a, { emissive: 0xff2a10, emissiveIntensity: 1.1 });
  private offLamp = flat(0x1a1a1a, { roughness: 0.6 });

  constructor(theme: TableTheme) {
    const top = flat(theme.top, theme.metal ? { metalness: 0.55, roughness: 0.45 } : {});
    const edge = flat(theme.edge, theme.metal ? { metalness: 0.6, roughness: 0.5 } : {});
    this.group.add(box(2.6, 0.06, 1.6, top, 0, TABLE_Y - 0.03, 0));
    this.group.add(box(2.72, 0.1, 0.08, edge, 0, TABLE_Y - 0.04, 0.82));
    this.group.add(box(2.72, 0.1, 0.08, edge, 0, TABLE_Y - 0.04, -0.82));
    this.group.add(box(0.08, 0.1, 1.72, edge, 1.34, TABLE_Y - 0.04, 0));
    this.group.add(box(0.08, 0.1, 1.72, edge, -1.34, TABLE_Y - 0.04, 0));
    const leg = flat(theme.leg);
    for (const [x, z] of [[-1.2, -0.68], [1.2, -0.68], [-1.2, 0.68], [1.2, 0.68]]) {
      const l = box(0.1, TABLE_Y - 0.08, 0.1, leg, x, (TABLE_Y - 0.08) / 2, z);
      this.group.add(l);
    }
    if (theme.torn) {
      // Torn felt: ragged darker patches and exposed board.
      const rand = seeded(7);
      const board = flat(0x5b4026);
      const scar = flat(0x0d2a19);
      for (let i = 0; i < 7; i++) {
        const shape = new THREE.Shape();
        const cx = (rand() - 0.5) * 2.2;
        const cz = (rand() - 0.5) * 1.2;
        const r = 0.06 + rand() * 0.12;
        for (let k = 0; k < 7; k++) {
          const a = (k / 7) * Math.PI * 2;
          const rr = r * (0.5 + rand() * 0.8);
          if (k === 0) shape.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
          else shape.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
        const patch = new THREE.Mesh(new THREE.ShapeGeometry(shape), i % 3 === 0 ? board : scar);
        patch.rotation.x = -Math.PI / 2;
        patch.position.set(cx, TABLE_Y + 0.001 + i * 0.0002, cz);
        patch.receiveShadow = true;
        this.group.add(patch);
      }
    }
    // Slot outlines.
    const ring = new THREE.RingGeometry(0.1, 0.112, 4, 1);
    const ringMaterial = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28 });
    for (const side of [0, 1] as const) {
      for (let slot = 0; slot < 6; slot++) {
        const r = new THREE.Mesh(ring, ringMaterial);
        r.rotation.set(-Math.PI / 2, 0, Math.PI / 4);
        r.position.copy(slotPosition(side, slot)).setY(TABLE_Y + 0.002);
        this.group.add(r);
      }
    }
    // Health meters: a brass box with four lamps per player.
    for (const side of [0, 1] as const) {
      const meter = new THREE.Group();
      meter.add(box(0.36, 0.07, 0.12, this.brass, 0, 0.035, 0));
      for (let i = 0; i < 4; i++) {
        const lamp = cylinder(0.026, 0.03, 0.03, this.onLamp, 6);
        lamp.position.set(-0.12 + i * 0.08, 0.08, 0);
        meter.add(lamp);
        this.lamps[side].push(lamp);
      }
      meter.position.set(side === 0 ? -1.08 : 1.08, TABLE_Y, side === 0 ? 0.62 : -0.62);
      meter.rotation.y = side === 0 ? 0.35 : Math.PI + 0.35;
      this.group.add(meter);
    }
    this.shellRow.position.set(0, TABLE_Y, 0.12);
    this.group.add(this.shellRow);
  }

  setHealth(side: 0 | 1, health: number) {
    this.lamps[side].forEach((lamp, i) => {
      lamp.material = i < health ? (health <= 1 ? this.lowLamp : this.onLamp) : this.offLamp;
    });
  }

  /** Lays the load out face up (grouped by type, never in firing order). */
  showShells(live: number, blank: number) {
    this.shellRow.clear();
    const total = live + blank;
    const geometry = new THREE.CylinderGeometry(0.028, 0.028, 0.13, 8);
    const cap = new THREE.CylinderGeometry(0.03, 0.03, 0.03, 8);
    for (let i = 0; i < total; i++) {
      const shell = new THREE.Group();
      const body = new THREE.Mesh(geometry, i < live ? this.liveMaterial : this.blankMaterial);
      const base = new THREE.Mesh(cap, this.brass);
      base.position.y = -0.065;
      shell.add(body, base);
      shell.rotation.z = Math.PI / 2;
      shell.position.set((i - (total - 1) / 2) * 0.09, 0.03, 0);
      shell.userData.drop = i;
      shell.traverse(o => { o.castShadow = true; });
      this.shellRow.add(shell);
    }
  }

  clearShells() { this.shellRow.clear(); }

  /** Animates shells dropping in (t: 0..1) and sliding into the gun (gather: 0..1). */
  animateShells(t: number, gather: number) {
    this.shellRow.children.forEach((shell, i) => {
      const local = Math.min(1, Math.max(0, t * 1.6 - i * 0.08));
      const baseX = (i - (this.shellRow.children.length - 1) / 2) * 0.09;
      shell.position.y = 0.03 + (1 - local) * 0.5;
      shell.position.x = baseX * (1 - gather);
      shell.position.z = -gather * 0.1;
      shell.visible = gather < 0.98;
    });
  }

  ejectedShell(live: boolean) {
    const shell = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.13, 8), live ? this.liveMaterial : this.blankMaterial);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 8), this.brass);
    base.position.y = -0.065;
    shell.add(body, base);
    shell.traverse(o => { o.castShadow = true; });
    return shell;
  }
}
