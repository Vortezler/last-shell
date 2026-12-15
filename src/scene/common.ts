import * as THREE from 'three';

export const TABLE_Y = 0.92;
export const CAMERA_HOME = new THREE.Vector3(0, 1.55, 1.42);
export const CAMERA_LOOK = new THREE.Vector3(0, 1.02, -0.55);
export const OPPONENT_Z = -1.3;

/** Item slot centres. Side 0 is the viewer, side 1 the opponent. */
export function slotPosition(side: 0 | 1, slot: number): THREE.Vector3 {
  const x = -0.78 + slot * 0.31;
  return side === 0 ? new THREE.Vector3(x, TABLE_Y, 0.45) : new THREE.Vector3(-x, TABLE_Y, -0.45);
}

const cache = new Map<string, THREE.MeshStandardMaterial>();
export function flat(color: THREE.ColorRepresentation, options: Partial<THREE.MeshStandardMaterialParameters> = {}) {
  const key = new THREE.Color(color).getHexString() + JSON.stringify(options);
  let material = cache.get(key);
  if (!material) {
    material = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85, metalness: 0.05, ...options });
    cache.set(key, material);
  }
  return material;
}

export function box(w: number, h: number, d: number, material: THREE.Material, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function cylinder(rTop: number, rBottom: number, h: number, material: THREE.Material, segments = 8) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, h, segments), material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Deterministic pseudo-random for scenery layout. */
export function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Soft round sprite texture drawn on a canvas (smoke, dust, glow). */
export function softTexture(size = 64) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  const gradient = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.4, 'rgba(255,255,255,0.45)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gradient;
  g.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export const ease = {
  inOut: (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  out: (t: number) => 1 - Math.pow(1 - t, 3),
  in: (t: number) => t * t * t,
};

export interface Updatable { update(dt: number, time: number): void }
