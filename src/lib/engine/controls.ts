// Caminar, agacharse entre las flores o volar como una abeja.
import * as THREE from 'three';
import { heightAt, pathZ } from './field.ts';

export class Controls {
  readonly vel = new THREE.Vector3();
  /** Palanca táctil, de -1 a 1 en cada eje. */
  stick = { x: 0, y: 0 };
  fly = false;
  active = false;
  /** Solo para depurar: x, y, z, giro e inclinación fijos. */
  freeze?: [x: number, y: number, z: number, yaw: number, pitch: number];

  private readonly keys = new Set<string>();
  private readonly pos = new THREE.Vector3(0, 0, pathZ(0));
  private readonly ac = new AbortController();
  private yaw = Math.PI / 2 + 0.05;
  private pitch = -0.04;
  private tyaw?: number; // hacia dónde va la mirada
  private tpitch?: number;
  private drag = false;
  private eye = 1.3;
  private bob = 0;
  private alt = 0;

  constructor(private readonly cam: THREE.PerspectiveCamera, el: HTMLElement) {
    const o = { signal: this.ac.signal };
    addEventListener('keydown', (e) => { if (this.active && !e.ctrlKey && !e.metaKey) { this.keys.add(e.code); if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault(); } }, o);
    addEventListener('keyup', (e) => this.keys.delete(e.code), o);
    addEventListener('blur', () => this.keys.clear(), o);
    addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === el) this.look(e.movementX, e.movementY, 0.0019);
      else if (this.active && this.drag) this.look(-e.movementX, -e.movementY, 0.003);
    }, o);
    el.addEventListener('mousedown', () => (this.drag = true), o);
    addEventListener('mouseup', () => (this.drag = false), o);
  }

  look(dx: number, dy: number, k: number): void {
    this.tyaw = (this.tyaw ?? this.yaw) - dx * k;
    this.tpitch = Math.max(-1.45, Math.min(1.45, (this.tpitch ?? this.pitch) - dy * k));
  }

  update(dt: number, time: number): void {
    if (this.freeze) {
      const [x, y, z, a, b] = this.freeze;
      this.cam.position.set(x, y, z);
      this.cam.rotation.set(b, a, 0, 'YXZ');
      return;
    }
    const K = this.keys, on = (...c: string[]) => c.some((x) => K.has(x));
    let f = 0, s = 0, up = 0;
    if (!this.active) {
      // antes de entrar: la cámara pasea sola por el sendero
      const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, k = calm ? 0 : time;
      this.pos.x = -4 * (0.5 - 0.5 * Math.cos(k * 0.045));
      this.pos.z = pathZ(this.pos.x) + 0.35;
      this.tyaw = Math.PI / 2 + 0.02 + Math.sin(k * 0.06) * 0.05;
      this.tpitch = 0.035;
    }
    if (this.active) {
      f = (on('KeyW', 'ArrowUp') ? 1 : 0) - (on('KeyS', 'ArrowDown') ? 1 : 0) - this.stick.y;
      s = (on('KeyD', 'ArrowRight') ? 1 : 0) - (on('KeyA', 'ArrowLeft') ? 1 : 0) + this.stick.x;
    }
    const crouch = this.active && on('ControlLeft', 'KeyX'), run = on('ShiftLeft', 'ShiftRight');
    if (this.fly) up = (on('Space') ? 1 : 0) - (crouch ? 1 : 0);
    const kl = 1 - Math.exp(-dt * 22);
    this.yaw += ((this.tyaw ?? this.yaw) - this.yaw) * kl;
    this.pitch += ((this.tpitch ?? this.pitch) - this.pitch) * kl;

    const l = Math.max(1, Math.hypot(f, s)), sp = (this.fly ? 7 : crouch ? 0.8 : 2.3) * (run ? 2.6 : 1);
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), cp = this.fly ? Math.cos(this.pitch) : 1;
    const want = new THREE.Vector3((-sy * f * cp + cy * s) / l, up * 0.7 + (this.fly ? (Math.sin(this.pitch) * f) / l : 0), (-cy * f * cp - sy * s) / l).multiplyScalar(sp);
    this.vel.lerp(want, 1 - Math.exp(-dt * (this.fly ? 3 : 9)));
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;

    const g = heightAt(this.pos.x, this.pos.z), v = Math.hypot(this.vel.x, this.vel.z);
    this.eye += ((crouch ? 0.5 : 1.3) - this.eye) * (1 - Math.exp(-dt * 7));
    if (this.fly) this.alt = Math.min(60, Math.max(0.35, this.alt + this.vel.y * dt));
    else this.alt += (this.eye - this.alt) * (1 - Math.exp(-dt * 7));
    this.bob += v * dt * 3.1;
    const b = this.fly ? Math.sin(time * 1.3) * 0.02 : Math.min(1, v / 2) * 0.022;
    this.cam.position.set(this.pos.x, g + this.alt + (this.fly ? b : Math.sin(this.bob * 2) * b) + Math.sin(time * 0.9) * 0.003, this.pos.z);
    this.cam.rotation.set(this.pitch, this.yaw, this.fly ? 0 : Math.sin(this.bob) * b * 0.12, 'YXZ');
  }

  dispose(): void { this.ac.abort(); }
}
