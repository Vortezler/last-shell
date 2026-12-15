// The shotgun: the CC0 "Pump Action Shotgun" model by Polyy (see THIRD_PARTY.md),
// with a procedural low-poly fallback. Local +z is the muzzle direction.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { box, cylinder, flat } from './common';

const LENGTH = 0.86;

export class Shotgun {
  readonly group = new THREE.Group();
  readonly muzzle = new THREE.Object3D();
  private flashMesh: THREE.Mesh;
  private flashLight = new THREE.PointLight(0xffc070, 0, 6, 1.6);
  private glow: THREE.Mesh;
  private glowLight = new THREE.PointLight(0xff7a1a, 0, 1.6, 2);
  private flashTime = 0;
  private overcharged = false;
  private pulse = 0;
  reduced = false;

  constructor() {
    this.muzzle.position.set(0, 0.035, LENGTH / 2);
    this.group.add(this.muzzle);
    const cone = new THREE.ConeGeometry(0.09, 0.32, 6, 1, true);
    cone.rotateX(Math.PI / 2);
    cone.translate(0, 0, 0.16);
    this.flashMesh = new THREE.Mesh(cone, new THREE.MeshBasicMaterial({
      color: 0xffd27a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    }));
    this.muzzle.add(this.flashMesh, this.flashLight);
    this.glow = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.012, 5, 10), flat(0xff8a2a, { emissive: 0xff5a00, emissiveIntensity: 3 }));
    this.glow.position.set(0, 0.03, LENGTH * 0.32);
    this.glow.visible = false;
    this.group.add(this.glow, this.glowLight);
    this.glowLight.position.copy(this.glow.position);
    this.fallback();
  }

  private fallback() {
    const model = new THREE.Group();
    model.name = 'fallback';
    const steel = flat(0x2a2c30, { metalness: 0.7, roughness: 0.4 });
    const wood = flat(0x6a3d1e);
    const barrel = cylinder(0.018, 0.018, 0.55, steel, 7);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.04, 0.16);
    const tube = cylinder(0.016, 0.016, 0.42, steel, 7);
    tube.rotation.x = Math.PI / 2;
    tube.position.set(0, 0.005, 0.1);
    const pump = box(0.05, 0.045, 0.16, wood, 0, 0.005, 0.18);
    const receiver = box(0.05, 0.08, 0.2, steel, 0, 0.03, -0.15);
    const stock = box(0.045, 0.09, 0.26, wood, 0, -0.01, -0.36);
    stock.rotation.x = 0.12;
    model.add(barrel, tube, pump, receiver, stock);
    this.group.add(model);
  }

  async load(url: string) {
    try {
      const gltf = await new GLTFLoader().loadAsync(url);
      const model = gltf.scene;
      const bounds = new THREE.Box3().setFromObject(model);
      const size = bounds.getSize(new THREE.Vector3());
      const scale = LENGTH / size.x;
      const center = bounds.getCenter(new THREE.Vector3());
      model.position.copy(center).multiplyScalar(-scale);
      model.scale.setScalar(scale);
      const holder = new THREE.Group();
      holder.add(model);
      // The model's muzzle points along +x; turn it to +z.
      holder.rotation.y = -Math.PI / 2;
      holder.traverse(object => {
        const mesh = object as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const material = mesh.material as THREE.MeshStandardMaterial;
        if (material?.isMeshStandardMaterial) { material.flatShading = true; material.needsUpdate = true; }
      });
      this.group.getObjectByName('fallback')?.removeFromParent();
      this.group.add(holder);
    } catch {
      // Keep the procedural fallback.
    }
  }

  fire(live: boolean) {
    if (!live) return;
    this.flashTime = 0.09;
    this.flashMesh.rotation.z = Math.random() * Math.PI;
  }

  setOvercharged(on: boolean) {
    this.overcharged = on;
    this.glow.visible = on;
  }

  /** A short bright pulse for item effects (X-Ray, Polarity). */
  pulseColor(color: number) {
    this.pulse = 0.6;
    this.glowLight.color.setHex(color);
  }

  update(dt: number, time: number) {
    this.flashTime = Math.max(0, this.flashTime - dt);
    const on = this.flashTime > 0 ? 1 : 0;
    const material = this.flashMesh.material as THREE.MeshBasicMaterial;
    material.opacity = on * (this.reduced ? 0.35 : 1);
    this.flashMesh.scale.setScalar(0.8 + Math.random() * 0.5);
    this.flashLight.intensity = on * (this.reduced ? 6 : 40);
    this.pulse = Math.max(0, this.pulse - dt);
    if (this.overcharged) {
      this.glowLight.color.setHex(0xff7a1a);
      this.glowLight.intensity = 1.5 + Math.sin(time * 18) * 0.6 + Math.random() * 0.6;
      this.glow.rotation.z = time * 6;
    } else this.glowLight.intensity = this.pulse * 6;
  }
}
