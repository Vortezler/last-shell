// Intensity comes from light and camera: bloom, grain, vignette, chromatic
// aberration, screen shake, flashes, blackout and stylized blocky blood.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { TABLE_Y } from './common';

const FilmShader = {
  uniforms: {
    tDiffuse: { value: null },
    time: { value: 0 },
    grain: { value: 0.09 },
    vignette: { value: 1.15 },
    aberration: { value: 0.0018 },
    red: { value: 0 },
  },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float time; uniform float grain; uniform float vignette; uniform float aberration; uniform float red;
    varying vec2 vUv;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 c = vUv - 0.5;
      float d = length(c);
      vec2 off = c * aberration * (1.0 + d * 3.0);
      vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      col += (hash(vUv * 900.0 + fract(time * 7.3)) - 0.5) * grain;
      col *= smoothstep(0.85, 0.2, d * vignette);
      col = mix(col, col * vec3(1.25, 0.35, 0.3), red * smoothstep(0.15, 0.75, d));
      gl_FragColor = vec4(col, 1.0);
    }`,
};

interface Burst { mesh: THREE.InstancedMesh; velocity: THREE.Vector3[]; position: THREE.Vector3[]; spin: THREE.Vector3[]; size: number[]; age: number }

export class Effects {
  readonly composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private film: ShaderPass;
  private shakeAmount = 0;
  private shakeTime = 0;
  private overlay: HTMLDivElement;
  private blackLayer: HTMLDivElement;
  private splat: HTMLDivElement;
  private bursts: Burst[] = [];
  private bloodMaterial = new THREE.MeshStandardMaterial({ color: 0x8a0a0a, flatShading: true, roughness: 0.4, metalness: 0.1 });
  private cube = new THREE.BoxGeometry(1, 1, 1);
  private redPulse = 0;
  reduced = localStorage.getItem('last-shell-reduced-flashing') === 'true';
  readonly offset = new THREE.Vector3();
  roll = 0;

  constructor(renderer: THREE.WebGLRenderer, private scene: THREE.Scene, camera: THREE.Camera, root: HTMLElement) {
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.45, 0.9);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.film = new ShaderPass(FilmShader);
    this.composer.addPass(this.film);
    this.overlay = Object.assign(document.createElement('div'), { className: 'fx-flash' });
    this.blackLayer = Object.assign(document.createElement('div'), { className: 'fx-black' });
    this.splat = Object.assign(document.createElement('div'), { className: 'fx-splat' });
    root.append(this.splat, this.overlay, this.blackLayer);
    this.applyReduced();
  }

  setReduced(value: boolean) {
    this.reduced = value;
    localStorage.setItem('last-shell-reduced-flashing', String(value));
    this.applyReduced();
  }

  private applyReduced() {
    this.bloom.strength = this.reduced ? 0.3 : 0.55;
    this.film.uniforms.aberration.value = this.reduced ? 0.0008 : 0.0018;
  }

  resize(width: number, height: number, pixelRatio: number) {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    this.bloom.resolution.set(width * pixelRatio / 4, height * pixelRatio / 4);
  }

  shake(amount: number, duration = 0.5) {
    const scale = this.reduced ? 0.15 : 1;
    this.shakeAmount = Math.max(this.shakeAmount, amount * scale);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  flash(color = '#fff6d0', strength = 0.85, duration = 160) {
    const s = this.reduced ? Math.min(strength, 0.18) : strength;
    this.overlay.style.transition = 'none';
    this.overlay.style.background = color;
    this.overlay.style.opacity = String(s);
    requestAnimationFrame(() => {
      this.overlay.style.transition = `opacity ${this.reduced ? duration * 2.5 : duration}ms ease-out`;
      this.overlay.style.opacity = '0';
    });
  }

  blackout(hold = 1200, fade = 900) {
    return new Promise<void>(resolve => {
      this.blackLayer.style.transition = `opacity ${this.reduced ? 350 : 60}ms ease-in`;
      this.blackLayer.style.opacity = '1';
      setTimeout(() => {
        this.blackLayer.style.transition = `opacity ${fade}ms ease-out`;
        this.blackLayer.style.opacity = '0';
        setTimeout(resolve, fade);
      }, hold);
    });
  }

  /** Blocky red splatter at the screen edges (shooting yourself). */
  splatter() {
    this.splat.replaceChildren();
    const count = this.reduced ? 18 : 42;
    for (let i = 0; i < count; i++) {
      const block = document.createElement('span');
      const edge = i % 4;
      const along = Math.random() * 100;
      const depth = Math.random() * Math.random() * 22;
      const size = 2 + Math.random() * 5;
      Object.assign(block.style, {
        width: `${size}vmin`, height: `${size}vmin`,
        left: edge === 0 ? `${depth}%` : edge === 1 ? `${100 - depth - size}%` : `${along}%`,
        top: edge === 2 ? `${depth}%` : edge === 3 ? `${100 - depth - size}%` : `${along}%`,
        opacity: String(0.6 + Math.random() * 0.4),
        transform: `rotate(${Math.random() * 40 - 20}deg)`,
      });
      this.splat.append(block);
    }
    this.splat.style.transition = 'none';
    this.splat.style.opacity = '1';
    requestAnimationFrame(() => {
      this.splat.style.transition = 'opacity 3.5s ease-in 1.2s';
      this.splat.style.opacity = '0';
    });
    this.redPulse = 1;
  }

  hurtPulse() { this.redPulse = Math.max(this.redPulse, 0.6); }

  /** Stylized blocky blood: flat-shaded cubes thrown from a point. */
  bloodBurst(origin: THREE.Vector3, direction: THREE.Vector3, count = 34) {
    const mesh = new THREE.InstancedMesh(this.cube, this.bloodMaterial, count);
    mesh.castShadow = true;
    mesh.frustumCulled = false;
    const burst: Burst = { mesh, velocity: [], position: [], spin: [], size: [], age: 0 };
    for (let i = 0; i < count; i++) {
      const v = direction.clone().normalize().multiplyScalar(1.2 + Math.random() * 2.2);
      v.x += (Math.random() - 0.5) * 2.2;
      v.y += Math.random() * 1.8;
      v.z += (Math.random() - 0.5) * 1.4;
      burst.velocity.push(v);
      burst.position.push(origin.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.1, (Math.random() - 0.5) * 0.1, 0)));
      burst.spin.push(new THREE.Vector3(Math.random() * 8, Math.random() * 8, Math.random() * 8));
      burst.size.push(0.018 + Math.random() * 0.035);
    }
    this.scene.add(mesh);
    this.bursts.push(burst);
  }

  update(dt: number, time: number) {
    this.film.uniforms.time.value = time;
    this.redPulse = Math.max(0, this.redPulse - dt * 0.5);
    this.film.uniforms.red.value = this.redPulse * (this.reduced ? 0.4 : 0.9);
    if (this.shakeTime > 0) {
      this.shakeTime -= dt;
      const a = this.shakeAmount * Math.max(0, Math.min(1, this.shakeTime * 2));
      this.offset.set((Math.random() - 0.5) * a, (Math.random() - 0.5) * a, (Math.random() - 0.5) * a * 0.5);
      this.roll = (Math.random() - 0.5) * a * 0.6;
      if (this.shakeTime <= 0) this.shakeAmount = 0;
    } else {
      this.offset.set(0, 0, 0);
      this.roll = 0;
    }
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const euler = new THREE.Euler();
    for (const burst of this.bursts) {
      burst.age += dt;
      for (let i = 0; i < burst.position.length; i++) {
        const p = burst.position[i];
        const v = burst.velocity[i];
        const floor = Math.abs(p.x) < 1.25 && Math.abs(p.z) < 0.75 ? TABLE_Y + 0.01 : 0.01;
        if (p.y > floor) {
          v.y -= 9.8 * dt;
          p.addScaledVector(v, dt);
          if (p.y <= floor) { p.y = floor; v.set(0, 0, 0); burst.spin[i].set(0, 0, 0); }
        }
        euler.set(burst.spin[i].x * burst.age, burst.spin[i].y * burst.age, burst.spin[i].z * burst.age);
        quaternion.setFromEuler(euler);
        const s = burst.size[i] * Math.max(0, 1 - Math.max(0, burst.age - 6) / 3);
        matrix.compose(p, quaternion, new THREE.Vector3(s, p.y <= floor + 0.001 ? s * 0.35 : s, s));
        burst.mesh.setMatrixAt(i, matrix);
      }
      burst.mesh.instanceMatrix.needsUpdate = true;
    }
    for (const burst of this.bursts.filter(b => b.age > 9)) {
      this.scene.remove(burst.mesh);
      burst.mesh.dispose();
    }
    this.bursts = this.bursts.filter(b => b.age <= 9);
  }

  clearBlood() {
    for (const burst of this.bursts) { this.scene.remove(burst.mesh); burst.mesh.dispose(); }
    this.bursts = [];
  }

  render() { this.composer.render(); }
}
