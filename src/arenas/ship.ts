// Storm Cargo Ship: swinging lamp, tilting room, rain on portholes, thunder.
import * as THREE from 'three';
import { box, flat, seeded } from '../scene/common';
import { sfx } from '../audio';
import { HangingLamp, room, type ArenaContext, type ArenaScene } from './shared';

function rainTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const drops = Array.from({ length: 40 }, () => ({ x: Math.random() * 128, y: Math.random() * 128, v: 40 + Math.random() * 80, l: 6 + Math.random() * 14 }));
  return {
    texture,
    draw(dt: number, lightning: number) {
      const g = canvas.getContext('2d')!;
      const sky = Math.min(255, 18 + lightning * 220);
      g.fillStyle = `rgb(${sky * 0.6},${sky * 0.7},${sky})`;
      g.fillRect(0, 0, 128, 128);
      g.strokeStyle = 'rgba(180,200,230,0.55)';
      g.lineWidth = 1.5;
      for (const d of drops) {
        d.y += d.v * dt;
        d.x -= d.v * dt * 0.2;
        if (d.y > 128) { d.y = -d.l; d.x = Math.random() * 140; }
        g.beginPath();
        g.moveTo(d.x, d.y);
        g.lineTo(d.x - d.l * 0.2, d.y + d.l);
        g.stroke();
      }
      texture.needsUpdate = true;
    },
  };
}

export function buildShip(ctx: ArenaContext): ArenaScene {
  const group = new THREE.Group();
  const hull = flat(0x3c4650, { metalness: 0.45, roughness: 0.6 });
  const paint = flat(0x6a2a1e, { roughness: 0.8 });
  const room3d = new THREE.Group();
  room3d.add(room(8, 8, 3.0, hull, flat(0x2c3236, { metalness: 0.4 }), flat(0x252b30)));
  // Ribs and rivets.
  for (let x = -3.5; x <= 3.5; x += 1.2) {
    room3d.add(box(0.12, 3, 0.18, hull, x, 1.5, -3.9));
    room3d.add(box(0.14, 0.14, 8, hull, x, 2.9, 0));
  }
  room3d.add(box(8, 0.5, 0.06, paint, 0, 0.25, -3.94));
  // Crates and chains.
  const rand = seeded(5);
  for (let i = 0; i < 6; i++) {
    const size = 0.5 + rand() * 0.4;
    const crate = box(size, size, size, flat([0x6a5a3a, 0x3a5a6a, 0x7a3a2a][i % 3]), -3 + rand() * 1.6 + (i > 2 ? 4.2 : 0), size / 2, -2.6 - rand() * 1);
    crate.rotation.y = rand();
    room3d.add(crate);
  }
  for (let i = 0; i < 10; i++) {
    const link = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.015, 4, 6), flat(0x5a5a5a, { metalness: 0.7 }));
    link.position.set(-3.6, 2.6 - i * 0.09, -1.2);
    link.rotation.y = i % 2 ? Math.PI / 2 : 0;
    room3d.add(link);
  }
  // Portholes with rain.
  const rain = rainTexture();
  const glass = new THREE.MeshBasicMaterial({ map: rain.texture });
  for (const x of [-2.2, 0.2, 2.6]) {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.06, 6, 12), flat(0x8a7a4a, { metalness: 0.7, roughness: 0.3 }));
    rim.position.set(x, 1.9, -3.88);
    const pane = new THREE.Mesh(new THREE.CircleGeometry(0.31, 12), glass);
    pane.position.set(x, 1.9, -3.9);
    room3d.add(rim, pane);
  }
  const storm = new THREE.DirectionalLight(0xb8c8ff, 0);
  storm.position.set(0, 3, -6);
  room3d.add(storm);
  group.add(room3d);

  const lamp = new HangingLamp(0xffd8a0, 16, 0.22, flat(0x2a3a2a, { metalness: 0.5 }));
  group.add(lamp.group);

  let lightning = 0;
  let nextThunder = 6 + Math.random() * 8;
  let rumble = -1;
  let tilt = 0;
  return {
    group, lamp, coat: 0x1d2a3a, fog: 0x0a1018, fogDensity: 0.14, ambient: 0x34425a, ambientIntensity: 0.8,
    table: { top: 0x5a4632, edge: 0x3a2c1e, leg: 0x2a2018 },
    roll: () => tilt * 0.6,
    update(dt, time) {
      lamp.update(dt, time);
      tilt = Math.sin(time * 0.45) * 0.035 + Math.sin(time * 0.21) * 0.015;
      room3d.rotation.z = tilt;
      room3d.rotation.x = Math.sin(time * 0.33) * 0.012;
      nextThunder -= dt;
      if (nextThunder <= 0) {
        nextThunder = 12 + Math.random() * 14;
        lightning = 1;
        rumble = 0.4 + Math.random() * 0.8;
        ctx.thunder();
      }
      if (rumble > 0) { rumble -= dt; if (rumble <= 0) sfx.thunder(); }
      lightning = Math.max(0, lightning - dt * 2.5);
      const strike = lightning > 0 && Math.random() > 0.3 ? lightning : 0;
      storm.intensity = strike * (ctx.reduced() ? 0.6 : 4);
      rain.draw(dt, ctx.reduced() ? strike * 0.3 : strike);
    },
  };
}
