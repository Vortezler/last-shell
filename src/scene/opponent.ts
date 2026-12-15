// The opponent: an original masked low-poly figure, waist up, with code-driven
// animations: idle, lift gun, recoil, slump and use item.
import * as THREE from 'three';
import { OPPONENT_Z, TABLE_Y, box, cylinder, flat } from './common';

type Mode = 'idle' | 'hold' | 'reach' | 'slump';

export class Opponent {
  readonly group = new THREE.Group();
  private torso = new THREE.Group();
  private head = new THREE.Group();
  private arms: THREE.Group[] = [];
  private eyes: THREE.Mesh[] = [];
  private mode: Mode = 'idle';
  private hands: THREE.Vector3[] = [new THREE.Vector3(), new THREE.Vector3()];
  private handGoal: THREE.Vector3[] = [new THREE.Vector3(), new THREE.Vector3()];
  private recoil = 0;
  private slump = 0;
  private slumpGoal = 0;
  private lookYaw = 0;
  readonly headWorld = new THREE.Vector3();
  readonly chestWorld = new THREE.Vector3();

  constructor(coat = 0x1d1f24) {
    const coatMat = flat(coat);
    const shirt = flat(0x3b3430);
    const skin = flat(0x3a2b24);
    const mask = flat(0xd8d0bd, { roughness: 0.55 });
    const dark = flat(0x0a0a0a);
    const studs = flat(0x8d7a52, { metalness: 0.6, roughness: 0.4 });

    // Chair back behind the figure.
    const chair = box(0.62, 1.1, 0.07, flat(0x2a1d14), 0, 0.98, -0.3);
    this.group.add(chair);

    this.torso.position.y = 0.95;
    const body = cylinder(0.25, 0.2, 0.6, coatMat, 7);
    body.position.y = 0.3;
    body.scale.z = 0.72;
    const collar = cylinder(0.12, 0.26, 0.12, coatMat, 7);
    collar.position.y = 0.62;
    collar.scale.z = 0.75;
    const front = box(0.12, 0.45, 0.02, shirt, 0, 0.32, 0.15);
    this.torso.add(body, collar, front);

    // Head: hood, porcelain mask with a crack, nail studs and dim eyes.
    this.head.position.y = 0.83;
    const skull = new THREE.Mesh(new THREE.IcosahedronGeometry(0.14, 1), skin);
    skull.scale.set(0.95, 1.1, 1);
    const hood = new THREE.Mesh(new THREE.IcosahedronGeometry(0.17, 1), coatMat);
    hood.scale.set(1.05, 1.15, 1.05);
    hood.position.z = -0.03;
    const face = new THREE.Mesh(new THREE.IcosahedronGeometry(0.135, 1), mask);
    face.scale.set(0.9, 1.12, 0.55);
    face.position.z = 0.075;
    const crack = box(0.006, 0.12, 0.01, dark, 0.03, 0.02, 0.15);
    crack.rotation.z = 0.35;
    for (const x of [-0.05, 0.05]) {
      const slit = box(0.055, 0.016, 0.02, dark, x, 0.03, 0.143);
      slit.rotation.z = x > 0 ? -0.18 : 0.18;
      const eye = new THREE.Mesh(new THREE.OctahedronGeometry(0.008), new THREE.MeshBasicMaterial({ color: 0xff3a2a }));
      eye.position.set(x, 0.03, 0.15);
      this.eyes.push(eye);
      this.head.add(slit, eye);
    }
    for (const [x, y] of [[-0.07, -0.08], [0, -0.1], [0.07, -0.08]]) {
      const stud = new THREE.Mesh(new THREE.OctahedronGeometry(0.01), studs);
      stud.position.set(x, y, 0.135);
      this.head.add(stud);
    }
    this.head.add(skull, hood, face, crack);
    for (const object of [skull, hood, face]) object.castShadow = true;
    this.torso.add(this.head);

    for (const side of [-1, 1]) {
      const arm = new THREE.Group();
      arm.position.set(side * 0.27, 0.56, 0);
      const upper = box(0.1, 0.1, 0.32, coatMat, 0, 0, 0.16);
      const lower = box(0.085, 0.085, 0.3, coatMat, 0, 0, 0.46);
      const hand = box(0.08, 0.05, 0.1, skin, 0, 0, 0.64);
      arm.add(upper, lower, hand);
      this.arms.push(arm);
      this.torso.add(arm);
    }
    this.group.add(this.torso);
    this.group.position.z = OPPONENT_Z;
    this.group.traverse(o => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = true; });
    this.rest();
    this.hands.forEach((h, i) => h.copy(this.handGoal[i]));
  }

  private rest() {
    this.handGoal[0].set(-0.24, TABLE_Y + 0.04, OPPONENT_Z + 0.55);
    this.handGoal[1].set(0.24, TABLE_Y + 0.04, OPPONENT_Z + 0.55);
  }

  idle() { this.mode = 'idle'; this.rest(); }

  /** Both hands follow the gun's grip and pump. */
  hold(grip: THREE.Vector3, pump: THREE.Vector3) {
    this.mode = 'hold';
    this.handGoal[1].copy(grip);
    this.handGoal[0].copy(pump);
  }

  reach(target: THREE.Vector3) {
    this.mode = 'reach';
    this.rest();
    this.handGoal[1].copy(target);
  }

  hit(fatal: boolean) {
    this.recoil = 1;
    if (fatal) this.slumpGoal = 1;
  }

  revive() { this.slumpGoal = 0; }
  look(yaw: number) { this.lookYaw = yaw; }

  update(dt: number, time: number) {
    const k = 1 - Math.exp(-dt * (this.mode === 'hold' ? 14 : 6));
    this.hands.forEach((hand, i) => hand.lerp(this.handGoal[i], k));
    this.recoil = Math.max(0, this.recoil - dt * 2.2);
    this.slump += (this.slumpGoal - this.slump) * (1 - Math.exp(-dt * 3));
    const breathe = Math.sin(time * 1.6) * 0.012;
    this.torso.rotation.x = -this.recoil * 0.35 + this.slump * 0.95 + breathe;
    this.torso.position.y = 0.95 - this.slump * 0.08;
    this.torso.scale.y = 1 + breathe * 0.6;
    this.head.rotation.x = -this.recoil * 0.4 + this.slump * 0.5 + Math.sin(time * 0.7) * 0.03;
    this.head.rotation.y += ((this.lookYaw + Math.sin(time * 0.45) * 0.12) * (1 - this.slump) - this.head.rotation.y) * k;
    this.head.rotation.z = Math.sin(time * 0.33) * 0.05 + this.slump * 0.3;
    for (const eye of this.eyes) {
      (eye.material as THREE.MeshBasicMaterial).color.setScalar(0).setRGB((0.6 + Math.sin(time * 3) * 0.2) * (1 - this.slump), 0.12, 0.08);
    }
    this.group.updateMatrixWorld(true);
    this.arms.forEach((arm, i) => {
      const goal = this.slump > 0.5 ? new THREE.Vector3(i ? 0.3 : -0.3, TABLE_Y + 0.03, OPPONENT_Z + 0.75) : this.hands[i];
      const shoulder = arm.getWorldPosition(new THREE.Vector3());
      arm.lookAt(goal);
      arm.scale.z = THREE.MathUtils.clamp(shoulder.distanceTo(goal) / 0.66, 0.65, 1.05);
    });
    this.head.getWorldPosition(this.headWorld);
    this.torso.localToWorld(this.chestWorld.set(0, 0.35, 0.15));
  }
}
