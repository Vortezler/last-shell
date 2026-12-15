// Frontier Saloon: candlelight, dust motes, creaking wood.
import * as THREE from 'three';
import { box, cylinder, flat, seeded } from '../scene/common';
import { HangingLamp, Motes, room, type ArenaContext, type ArenaScene } from './shared';

export function buildSaloon(_ctx: ArenaContext): ArenaScene {
  const group = new THREE.Group();
  const rand = seeded(31);
  const planks = [flat(0x5a3a20), flat(0x4e321c), flat(0x63412a)];
  group.add(room(9, 9, 3.3, planks[0], flat(0x3a2414), flat(0x2a1a10)));
  // Plank walls.
  for (let i = 0; i < 30; i++) {
    const plank = box(0.3, 3.3, 0.04, planks[i % 3], -4.35 + i * 0.3, 1.65, -4.42);
    plank.castShadow = false;
    group.add(plank);
  }
  // Bar counter and bottle shelf.
  group.add(box(4.2, 1.1, 0.6, flat(0x3e2514), 0.6, 0.55, -3.5));
  group.add(box(4.4, 0.08, 0.7, flat(0x6a4426), 0.6, 1.12, -3.5));
  group.add(box(4.2, 0.06, 0.3, planks[1], 0.6, 1.9, -4.25), box(4.2, 0.06, 0.3, planks[1], 0.6, 2.4, -4.25));
  const glass = [0x2a6a3a, 0x6a3a1a, 0x8a8a5a, 0x3a2a6a];
  for (let i = 0; i < 22; i++) {
    const bottle = cylinder(0.04, 0.05, 0.28, flat(glass[i % 4], { roughness: 0.2, metalness: 0.1, transparent: true, opacity: 0.85 }), 6);
    bottle.position.set(-1.3 + i * 0.18, (i % 2 ? 2.08 : 2.58), -4.25);
    group.add(bottle);
  }
  // Window with moonlight.
  group.add(box(1.2, 1.0, 0.05, new THREE.MeshBasicMaterial({ color: 0x1c2a48 }), -3.0, 2.1, -4.38));
  group.add(box(1.3, 0.06, 0.08, planks[2], -3.0, 2.1, -4.34), box(0.06, 1.1, 0.08, planks[2], -3.0, 2.1, -4.34));
  // Moonlight shaft: an additive cone instead of another light.
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.3, 3.2, 8, 1, true), new THREE.MeshBasicMaterial({
    color: 0x5a70b0, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  }));
  shaft.position.set(-2.4, 1.3, -3.1);
  shaft.rotation.set(-0.75, 0, -0.35);
  group.add(shaft);
  // Barrels and a wagon wheel.
  for (const [x, z] of [[3.4, -2.6], [3.0, -3.2]]) {
    const barrel = cylinder(0.32, 0.28, 0.9, flat(0x5a3818), 10);
    barrel.position.set(x, 0.45, z);
    group.add(barrel);
  }
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.05, 5, 14), planks[0]);
  wheel.position.set(3.6, 1.4, -4.3);
  group.add(wheel);
  for (let i = 0; i < 6; i++) {
    const spoke = box(0.04, 1.05, 0.04, planks[1], 3.6, 1.4, -4.3);
    spoke.rotation.z = (i / 6) * Math.PI;
    group.add(spoke);
  }

  // Candles: table corners and wall sconces.
  const candles: { light: THREE.PointLight | null; flame: THREE.Mesh; base: number; phase: number }[] = [];
  const wax = flat(0xe8dcc0);
  for (const [x, y, z] of [[-1.15, 0.92, -0.62], [1.15, 0.92, 0.62], [-2.2, 1.7, -4.25], [2.0, 1.7, -4.25]]) {
    const candle = cylinder(0.025, 0.028, 0.14, wax, 6);
    candle.position.set(x, y + 0.07, z);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.05, 5), new THREE.MeshBasicMaterial({ color: 0xffc060 }));
    flame.position.set(x, y + 0.17, z);
    group.add(candle, flame);
    // Table candles light the scene; wall candles share one light to keep the light count low.
    if (y < 1 || x < 0) {
      const light = new THREE.PointLight(0xff9a40, y < 1 ? 1.6 : 3.2, y < 1 ? 3.2 : 5, 1.8);
      light.position.set(y < 1 ? x : -0.1, y + 0.25, z);
      group.add(light);
      candles.push({ light, flame, base: light.intensity, phase: rand() * 10 });
    } else candles.push({ light: null, flame, base: 0, phase: rand() * 10 });
  }

  const dust = new Motes(140, new THREE.Box3(new THREE.Vector3(-2, 0.9, -2.5), new THREE.Vector3(2, 2.9, 1)), 0xffe0b0, 0.025, 0.55, new THREE.Vector3(0.01, -0.005, 0), 0.03);
  group.add(dust.points);

  const lamp = new HangingLamp(0xffc27a, 14, 0.07, flat(0x3a2a1a, { metalness: 0.4 }));
  group.add(lamp.group);

  return {
    group, lamp, coat: 0x4a3420, fog: 0x140c06, fogDensity: 0.13, ambient: 0x3a2618, ambientIntensity: 0.55,
    table: { top: 0x6a4628, edge: 0x3a2414, leg: 0x2a1a0e },
    update(dt, time) {
      lamp.update(dt, time);
      dust.update(dt);
      for (const c of candles) {
        const f = 0.8 + Math.sin(time * 9 + c.phase) * 0.08 + Math.sin(time * 23 + c.phase) * 0.06 + Math.random() * 0.06;
        if (c.light) c.light.intensity = c.base * f;
        c.flame.scale.set(1, f, 1);
      }
    },
  };
}
