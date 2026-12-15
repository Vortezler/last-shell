// Flooded Bunker: flickering tube lamp, drips, water reflections, rust.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { box, cylinder, flat, seeded } from '../scene/common';
import { sfx } from '../audio';
import { HangingLamp, room, type ArenaContext, type ArenaScene } from './shared';

export function buildBunker(ctx: ArenaContext): ArenaScene {
  const group = new THREE.Group();
  const concrete = flat(0x4a5048);
  const rust = flat(0x7a3b1c, { roughness: 0.95 });
  const steel = flat(0x3a3f44, { metalness: 0.5, roughness: 0.6 });
  const shell = room(8, 8, 3.2, concrete, flat(0x2a2e2a), flat(0x343833));
  group.add(shell);
  const rand = seeded(11);
  // Rust streaks and stains.
  for (let i = 0; i < 18; i++) {
    const stain = box(0.1 + rand() * 0.5, 0.3 + rand() * 1.4, 0.02, rust, (rand() - 0.5) * 7, 1.4 + rand() * 1.4, -3.94);
    stain.castShadow = false;
    group.add(stain);
  }
  // Pipes along the back and side walls.
  for (let i = 0; i < 3; i++) {
    const pipe = cylinder(0.06 + i * 0.02, 0.06 + i * 0.02, 8, i === 1 ? rust : steel, 8);
    pipe.rotation.z = Math.PI / 2;
    pipe.position.set(0, 2.5 + i * 0.22, -3.8);
    group.add(pipe);
    const side = cylinder(0.07, 0.07, 8, steel, 8);
    side.rotation.x = Math.PI / 2;
    side.position.set(-3.8, 2.3 + i * 0.3, 0);
    group.add(side);
  }
  // Rusty barrels and a blast door.
  for (const [x, z] of [[-2.4, -2.6], [-2.0, -3.1], [2.6, -2.8]]) {
    const barrel = cylinder(0.3, 0.3, 0.9, rand() > 0.5 ? rust : flat(0x3d4a2e), 10);
    barrel.position.set(x, 0.45, z);
    group.add(barrel);
  }
  group.add(box(1.4, 2.2, 0.12, steel, 2.3, 1.1, -3.9));
  for (let i = 0; i < 6; i++) group.add(box(0.05, 0.05, 0.14, rust, 1.7 + (i % 2) * 1.2, 0.4 + Math.floor(i / 2) * 0.7, -3.85));

  // Flooded floor: low-res reflection under murky water.
  const water = new Reflector(new THREE.PlaneGeometry(8, 8), {
    textureWidth: 512, textureHeight: 512, color: 0x3a4a48, clipBias: 0.003,
  });
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.12;
  group.add(water);
  const murk = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.MeshStandardMaterial({
    color: 0x0f1a18, transparent: true, opacity: 0.55, roughness: 0.15, metalness: 0.3,
  }));
  murk.rotation.x = -Math.PI / 2;
  murk.position.y = 0.125;
  group.add(murk);

  // Flickering tube lamp on the back wall.
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.3, 6), new THREE.MeshBasicMaterial({ color: 0xd8ffe8 }));
  tube.rotation.z = Math.PI / 2;
  tube.position.set(-0.6, 2.75, -3.75);
  const tubeLight = new THREE.PointLight(0xb8ffd8, 6, 7, 1.5);
  tubeLight.position.set(-0.6, 2.6, -3.4);
  group.add(tube, tubeLight, box(1.4, 0.08, 0.12, steel, -0.6, 2.82, -3.82));

  // Drips with ripples.
  const dripMaterial = new THREE.MeshBasicMaterial({ color: 0x9fc8c8, transparent: true, opacity: 0.7 });
  const rippleMaterial = new THREE.MeshBasicMaterial({ color: 0xb8e0e0, transparent: true, opacity: 0.5, side: THREE.DoubleSide });
  const drops: { mesh: THREE.Mesh; v: number }[] = [];
  const ripples: { mesh: THREE.Mesh; age: number }[] = [];
  let nextDrip = 0.5;

  const lamp = new HangingLamp(0xffe2b0, 16, 0.08, flat(0x2f3a2c, { metalness: 0.5 }));
  lamp.flicker = 0.2;
  group.add(lamp.group);

  return {
    group, lamp, coat: 0x2c3324, fog: 0x0c1412, fogDensity: 0.16, ambient: 0x2a3a34, ambientIntensity: 0.55,
    table: { top: 0x5d6258, edge: 0x3a3f44, leg: 0x2a2e30, metal: true },
    update(dt, time) {
      lamp.update(dt, time);
      const reduced = ctx.reduced();
      const flick = Math.sin(time * 37) > 0.93 || (Math.sin(time * 3.1) > 0.97 && Math.random() < 0.5);
      const level = flick ? (reduced ? 0.6 : 0.1) : 1;
      tubeLight.intensity = 6 * level;
      (tube.material as THREE.MeshBasicMaterial).color.setScalar(0.3 + 0.7 * level);
      nextDrip -= dt;
      if (nextDrip <= 0) {
        nextDrip = 0.4 + Math.random() * 1.4;
        const drop = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.05, 0.012), dripMaterial);
        drop.position.set((Math.random() - 0.5) * 6, 3.1, -1 - Math.random() * 2.8);
        group.add(drop);
        drops.push({ mesh: drop, v: 0 });
      }
      for (const drop of drops) {
        drop.v += 9.8 * dt;
        drop.mesh.position.y -= drop.v * dt;
        if (drop.mesh.position.y <= 0.13) {
          group.remove(drop.mesh);
          const ripple = new THREE.Mesh(new THREE.RingGeometry(0.02, 0.03, 12), rippleMaterial.clone());
          ripple.rotation.x = -Math.PI / 2;
          ripple.position.set(drop.mesh.position.x, 0.13, drop.mesh.position.z);
          group.add(ripple);
          ripples.push({ mesh: ripple, age: 0 });
          if (Math.random() < 0.3) sfx.drip();
        }
      }
      for (let i = drops.length - 1; i >= 0; i--) if (drops[i].mesh.position.y <= 0.13) drops.splice(i, 1);
      for (const ripple of ripples) {
        ripple.age += dt;
        ripple.mesh.scale.setScalar(1 + ripple.age * 12);
        (ripple.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 0.5 - ripple.age * 0.5);
      }
      for (let i = ripples.length - 1; i >= 0; i--) {
        if (ripples[i].age > 1) { group.remove(ripples[i].mesh); ripples[i].mesh.geometry.dispose(); ripples.splice(i, 1); }
      }
    },
  };
}
