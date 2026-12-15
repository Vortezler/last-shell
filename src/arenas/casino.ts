// Abandoned Casino: torn green felt, broken neon, drifting smoke.
import * as THREE from 'three';
import { box, cylinder, flat, seeded } from '../scene/common';
import { HangingLamp, Motes, room, type ArenaContext, type ArenaScene } from './shared';

function neonStrip(points: [number, number][], color: number) {
  const group = new THREE.Group();
  const material = new THREE.MeshBasicMaterial({ color });
  for (let i = 0; i < points.length - 1; i++) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[i + 1];
    const length = Math.hypot(x2 - x1, y2 - y1);
    const segment = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, length, 5), material.clone());
    segment.position.set((x1 + x2) / 2, (y1 + y2) / 2, 0);
    segment.rotation.z = Math.atan2(y2 - y1, x2 - x1) - Math.PI / 2;
    group.add(segment);
  }
  return group;
}

export function buildCasino(ctx: ArenaContext): ArenaScene {
  const group = new THREE.Group();
  group.add(room(9, 9, 3.4, flat(0x3a1820), flat(0x2a0d12), flat(0x1a1214)));
  const rand = seeded(23);
  const gold = flat(0x8c6a2a, { metalness: 0.6, roughness: 0.4 });
  // Wallpaper panels and pillars.
  for (let i = -4; i <= 4; i += 2) {
    group.add(box(0.3, 3.4, 0.3, flat(0x2a1418), i, 1.7, -4.3));
    group.add(box(0.34, 0.12, 0.34, gold, i, 3.3, -4.3));
  }
  // Dead slot machines along the back.
  for (let i = 0; i < 5; i++) {
    const machine = new THREE.Group();
    machine.add(box(0.7, 1.5, 0.6, flat(0x4a3a40, { metalness: 0.3 }), 0, 0.75, 0));
    const lit = rand() > 0.5;
    machine.add(box(0.5, 0.35, 0.02, lit ? flat(0x40ffd0, { emissive: 0x20a080, emissiveIntensity: 0.8 }) : flat(0x101010), 0, 1.1, 0.31));
    machine.add(box(0.6, 0.12, 0.3, gold, 0, 1.56, 0));
    const lever = cylinder(0.02, 0.02, 0.4, gold, 5);
    lever.position.set(0.4, 1.0, 0);
    machine.add(lever);
    machine.position.set(-3 + i * 1.5, 0, -3.7);
    machine.rotation.y = (rand() - 0.5) * 0.3;
    if (i === 3) { machine.rotation.z = 0.9; machine.position.y = 0.3; }
    group.add(machine);
  }
  // Toppled chairs and scattered chips.
  for (let i = 0; i < 30; i++) {
    const chip = cylinder(0.03, 0.03, 0.01, flat([0xb02020, 0x2040b0, 0xe0e0e0, 0x20a040][i % 4]), 8);
    chip.position.set((rand() - 0.5) * 6, 0.01, (rand() - 0.5) * 3 - 1.5);
    group.add(chip);
  }
  // Broken neon: an abstract crown and a diamond, one stroke dead.
  const crown = neonStrip([[-1.2, 0], [-0.8, 0.6], [-0.4, 0.15], [0, 0.75], [0.4, 0.15], [0.8, 0.6], [1.2, 0], [-1.2, 0]], 0xff3caa);
  crown.position.set(-0.4, 2.6, -4.18);
  const diamond = neonStrip([[0, -0.45], [0.35, 0], [0, 0.45], [-0.35, 0], [0, -0.45]], 0x3cf0ff);
  diamond.position.set(1.9, 2.5, -4.18);
  group.add(crown, diamond);
  const pink = new THREE.PointLight(0xff3caa, 5, 6, 1.6);
  pink.position.set(-0.4, 2.7, -3.6);
  const cyan = new THREE.PointLight(0x3cf0ff, 3, 5, 1.6);
  cyan.position.set(1.9, 2.5, -3.6);
  group.add(pink, cyan);
  const deadStroke = crown.children[2] as THREE.Mesh;
  (deadStroke.material as THREE.MeshBasicMaterial).color.setHex(0x301020);

  // Drifting smoke.
  const smoke = new Motes(40, new THREE.Box3(new THREE.Vector3(-4, 0.6, -4), new THREE.Vector3(4, 3.2, 1)), 0x8a7a80, 1.4, 0.09, new THREE.Vector3(0.05, 0.03, 0.02), 0.05);
  group.add(smoke.points);

  const lamp = new HangingLamp(0xfff0c8, 17, 0.05, flat(0x1f5a2e, { roughness: 0.4 }));
  group.add(lamp.group);

  return {
    group, lamp, coat: 0x4a1420, fog: 0x14080c, fogDensity: 0.14, ambient: 0x3a1a26, ambientIntensity: 0.5,
    table: { top: 0x1f6a3a, edge: 0x4a2a14, leg: 0x2a1a10, felt: true, torn: true },
    update(dt, time) {
      lamp.update(dt, time);
      smoke.update(dt);
      const reduced = ctx.reduced();
      const buzz = Math.sin(time * 23) > 0.85 && Math.sin(time * 1.7) > 0.2;
      const level = buzz ? (reduced ? 0.6 : 0.15) : 1;
      pink.intensity = 5 * level;
      crown.children.forEach((child, i) => {
        if (i === 2) return;
        ((child as THREE.Mesh).material as THREE.MeshBasicMaterial).color.setHex(0xff3caa).multiplyScalar(0.25 + 0.75 * level);
      });
      const blink = Math.sin(time * 0.8) > -0.6 ? 1 : 0.2;
      cyan.intensity = 3 * blink;
      diamond.children.forEach(child => ((child as THREE.Mesh).material as THREE.MeshBasicMaterial).color.setHex(0x3cf0ff).multiplyScalar(0.25 + 0.75 * blink));
    },
  };
}
