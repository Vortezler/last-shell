import * as THREE from 'three';
import { TABLE_Y, box, cylinder, flat, softTexture } from '../scene/common';
import type { TableTheme } from '../scene/table';

export interface ArenaContext { reduced: () => boolean; thunder: () => void }

export interface ArenaScene {
  group: THREE.Group;
  table: TableTheme;
  fog: number;
  fogDensity: number;
  ambient: number;
  ambientIntensity: number;
  coat: number;
  lamp: HangingLamp;
  /** Camera roll from a moving room (ship). */
  roll?: () => number;
  update(dt: number, time: number): void;
}

/** The hard swinging key light over the table. */
export class HangingLamp {
  readonly group = new THREE.Group();
  readonly light: THREE.SpotLight;
  private bulb: THREE.Mesh;
  private phase = Math.random() * 10;
  flicker = 0;
  private dim = 1;

  constructor(color: number, intensity: number, private swing: number, shade: THREE.Material, cordLength = 0.55) {
    this.group.position.set(0, TABLE_Y + 1.95, -0.1);
    const cord = cylinder(0.006, 0.006, cordLength, flat(0x111111), 4);
    cord.position.y = -cordLength / 2;
    const shadeMesh = cylinder(0.07, 0.24, 0.16, shade, 8);
    shadeMesh.position.y = -cordLength - 0.06;
    (shadeMesh.material as THREE.Material).side = THREE.DoubleSide;
    shadeMesh.castShadow = false;
    this.bulb = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), new THREE.MeshBasicMaterial({ color }));
    this.bulb.position.y = -cordLength - 0.12;
    this.light = new THREE.SpotLight(color, intensity, 8, 1.05, 0.55, 1.6);
    this.light.position.copy(this.bulb.position);
    this.light.castShadow = true;
    this.light.shadow.mapSize.set(1024, 1024);
    this.light.shadow.bias = -0.0008;
    this.light.shadow.camera.near = 0.2;
    this.light.shadow.camera.far = 6;
    const target = new THREE.Object3D();
    target.position.set(0, -4, 0);
    this.group.add(cord, shadeMesh, this.bulb, this.light, target);
    this.light.target = target;
    this.base = intensity;
  }
  private base: number;

  /** Brief dimming/brightening for drama (0..1.5). */
  setDim(value: number) { this.dim = value; }

  update(dt: number, time: number) {
    const angle = Math.sin(time * 0.9 + this.phase) * this.swing + Math.sin(time * 0.37) * this.swing * 0.3;
    this.group.rotation.z = angle;
    this.group.rotation.x = Math.cos(time * 0.7 + this.phase) * this.swing * 0.5;
    let f = 1;
    if (this.flicker > 0 && Math.random() < this.flicker * dt * 20) f = 0.25 + Math.random() * 0.5;
    this.light.intensity = this.base * f * this.dim;
    (this.bulb.material as THREE.MeshBasicMaterial).color.setScalar(Math.min(1, f * this.dim));
  }
}

export function room(width: number, depth: number, height: number, walls: THREE.Material, floor: THREE.Material, ceiling: THREE.Material) {
  const group = new THREE.Group();
  group.add(box(width, 0.1, depth, floor, 0, -0.05, 0));
  group.add(box(width, 0.1, depth, ceiling, 0, height + 0.05, 0));
  group.add(box(width, height, 0.1, walls, 0, height / 2, -depth / 2));
  group.add(box(width, height, 0.1, walls, 0, height / 2, depth / 2));
  group.add(box(0.1, height, depth, walls, -width / 2, height / 2, 0));
  group.add(box(0.1, height, depth, walls, width / 2, height / 2, 0));
  return group;
}

/** Floating particles (dust motes, smoke). */
export class Motes {
  readonly points: THREE.Points;
  private velocity: Float32Array;
  constructor(count: number, private bounds: THREE.Box3, color: number, size: number, opacity: number, private drift: THREE.Vector3, private jitter = 0.02) {
    const positions = new Float32Array(count * 3);
    this.velocity = new Float32Array(count * 3);
    const span = bounds.getSize(new THREE.Vector3());
    for (let i = 0; i < count; i++) {
      positions[i * 3] = bounds.min.x + Math.random() * span.x;
      positions[i * 3 + 1] = bounds.min.y + Math.random() * span.y;
      positions[i * 3 + 2] = bounds.min.z + Math.random() * span.z;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.points = new THREE.Points(geometry, new THREE.PointsMaterial({
      color, size, map: softTexture(), transparent: true, opacity, depthWrite: false, sizeAttenuation: true,
    }));
  }

  update(dt: number) {
    const attribute = this.points.geometry.getAttribute('position') as THREE.BufferAttribute;
    const p = attribute.array as Float32Array;
    const { min, max } = this.bounds;
    for (let i = 0; i < p.length; i += 3) {
      this.velocity[i] += (Math.random() - 0.5) * this.jitter * dt;
      this.velocity[i + 1] += (Math.random() - 0.5) * this.jitter * dt;
      this.velocity[i + 2] += (Math.random() - 0.5) * this.jitter * dt;
      p[i] += (this.drift.x + this.velocity[i]) * dt;
      p[i + 1] += (this.drift.y + this.velocity[i + 1]) * dt;
      p[i + 2] += (this.drift.z + this.velocity[i + 2]) * dt;
      if (p[i] < min.x) p[i] = max.x; else if (p[i] > max.x) p[i] = min.x;
      if (p[i + 1] < min.y) p[i + 1] = max.y; else if (p[i + 1] > max.y) p[i + 1] = min.y;
      if (p[i + 2] < min.z) p[i + 2] = max.z; else if (p[i + 2] > max.z) p[i + 2] = min.z;
    }
    attribute.needsUpdate = true;
  }
}
