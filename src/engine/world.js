import * as THREE from 'three';
import { SPECIES, buildField, buildNoiseTexture, heightAt, pathZ } from './field.js';
import { Sky } from './sky.js';
import { Flowers } from './flowers.js';
import { Grass } from './grass.js';
import { makeTerrain } from './terrain.js';
import { makeCodeTexture } from './codetex.js';
import { Trees } from './trees.js';
import { makeParticles } from './particles.js';
import { Ambience } from './audio.js';
import { Show } from './show.js';
import { Post } from './post.js';
import { Controls } from './controls.js';

const u = (value) => ({ value });
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export class World {
  constructor(canvas) {
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', depth: false, stencil: false }));
    r.autoClear = false;
    r.info.autoReset = false;
    r.toneMapping = THREE.NoToneMapping;
    r.outputColorSpace = THREE.LinearSRGBColorSpace; // el post hace su propio revelado

    const maps = buildField();
    const shadowTex = new THREE.DepthTexture(1536, 1536, THREE.UnsignedIntType);
    shadowTex.compareFunction = THREE.LessEqualCompare;
    shadowTex.magFilter = shadowTex.minFilter = THREE.LinearFilter;
    this.shadowRT = new THREE.WebGLRenderTarget(1536, 1536, { depthTexture: shadowTex });

    const U = (this.U = {
      uTime: u(0), uWind: u(1), uFog: u(0.001), uMist: u(0), uCloudSh: u(0.7), uNight: u(0), uPix: u(0.001),
      uCam: u(V()), uPlayer: u(V(0, -99, 0)), uSunDir: u(V(0, 1, 0)), uSunCol: u(V(1, 1, 1)),
      uAmbSky: u(V()), uAmbSun: u(V()), uAmbGround: u(V()), uStage: u(new THREE.Vector4(0, 9999, 0, 0)), uCode: u(new THREE.Vector4(0, 0, 0, 0)), uCodeGain: u(1),
      uTrees: u([0, 1, 2, 3].map(() => new THREE.Vector4(0, -999, 0, 1))),
      uNoise: u(buildNoiseTexture()), uSky: u(null), uHeight: u(maps.height), uField: u(maps.field), uTint: u(maps.tint),
      uCodeTex: u(makeCodeTexture()), uShadow: u(shadowTex), uShadowMat: u(new THREE.Matrix4()),
    });

    this.scene = new THREE.Scene();
    this.shadowScene = new THREE.Scene();
    this.scene.matrixWorldAutoUpdate = this.shadowScene.matrixWorldAutoUpdate = true;
    this.camera = new THREE.PerspectiveCamera(58, 1, 0.04, 4000);
    this.shadowCam = new THREE.OrthographicCamera(-15, 15, 15, -15, 1, 160);

    this.sky = new Sky(U, this.scene);
    this.grass = new Grass(U, this.scene);
    this.flowers = new Flowers(U, this.scene, this.shadowScene);
    this.trees = new Trees(U, this.scene, this.shadowScene);
    this.terrain = makeTerrain(U, this.scene);
    makeParticles(U, this.scene);
    this.show = new Show(U, this.scene, this.shadowScene);
    this.audio = new Ambience();
    this.post = new Post(U);
    this.controls = new Controls(this.camera, canvas);
    this.hour = this.hourTarget = 17.66;
    this.scale = 0.75;
    this.time = 0;
    this.auto = { t: 0, n: 0, wait: 3, calm: 0, tier: 0 };
    this.code = { on: false, r: 0 };
    this.restore();
    this.resize();
    this.onresize = () => this.resize();
    addEventListener('resize', this.onresize);
  }

  resize() {
    const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio, 1.5);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 72 : 58;
    this.camera.updateProjectionMatrix();
    const W = Math.round(w * dpr * this.scale), H = Math.round(h * dpr * this.scale);
    this.post.resize(W, H);
    this.U.uPix.value = (2 * Math.tan((this.camera.fov * Math.PI) / 360)) / H;
  }

  shadows() {
    const c = this.camera.position, d = this.U.uSunDir.value, s = this.shadowCam, f = this.camera.getWorldDirection(V());
    const ctr = V(c.x + f.x * 9, 0, c.z + f.z * 9);
    ctr.y = heightAt(ctr.x, ctr.z);
    s.position.copy(ctr).addScaledVector(d, 80);
    s.lookAt(ctr);
    s.updateMatrixWorld();
    // anclar a la grilla de texeles para que las sombras no tiemblen al caminar
    const q = 30 / 1536, inv = s.matrixWorldInverse, o = V().applyMatrix4(inv);
    const dx = o.x - Math.round(o.x / q) * q, dy = o.y - Math.round(o.y / q) * q;
    s.position.add(V(dx, dy, 0).applyQuaternion(s.quaternion));
    s.updateMatrixWorld();
    this.U.uShadowMat.value.makeTranslation(0.5, 0.5, 0.5).scale(V(0.5, 0.5, 0.5)).multiply(s.projectionMatrix).multiply(s.matrixWorldInverse);
    const r = this.renderer;
    r.setRenderTarget(this.shadowRT);
    r.clear();
    r.render(this.shadowScene, s);
  }

  frame(dt) {
    dt = Math.min(dt, 0.1);
    this.time += dt;
    const U = this.U, r = this.renderer, cam = this.camera;
    U.uTime.value = this.time;
    this.controls.update(dt, this.time);
    cam.updateMatrixWorld();
    this.hour += (this.hourTarget - this.hour) * (1 - Math.exp(-dt * 1.6));
    this.sky.set(this.hour, r);
    U.uCam.value.copy(cam.position);
    U.uPlayer.value.copy(cam.position);
    this.trees.update(cam.position);
    this.show.update(cam, dt, this.audio);
    this.flowers.update(cam);
    this.grass.update(cam);
    r.info.reset();
    this.shadows();
    r.setRenderTarget(this.post.main);
    r.clear();
    r.render(this.scene, cam);
    this.post.render(r, this);
    this.audio.update(this.time, U.uNight.value, this.controls.vel.length());
    this.audio.place(cam, this.show.groups);
    const c = this.code; // la onda que convierte el campo en texto nace a tus pies
    c.r = c.on ? Math.min(140, c.r + dt * (6 + c.r * 1.1)) : Math.max(0, c.r - dt * (6 + c.r * 1.4));
    U.uCode.value.z = c.r;
    U.uCode.value.w = c.r > 0 ? 1 : 0;
  }

  toggleCode() {
    const p = this.camera.position, c = this.code;
    c.on = !c.on;
    if (c.r === 0 || c.r === 140) this.U.uCode.value.set(p.x, p.z, c.r, 1);
    return c.on;
  }

  /** Ajusta la resolución interna para sostener la fluidez en cualquier GPU. */
  adapt(dt) {
    const a = this.auto;
    if (dt > 0.25 || document.hidden) return;
    a.t += dt; a.n++;
    if (a.n < 40) return;
    const ms = (a.t / a.n) * 1000;
    a.t = a.n = 0;
    if (a.wait-- > 0) return;
    if (ms > 23) {
      a.calm = 0; a.hold = Math.min(60, (a.hold ?? 4) * 2);
      if (this.scale > 0.56) this.scale = Math.max(0.55, this.scale * (ms > 34 ? 0.82 : 0.92));
      else if (a.tier < 2) {
        a.tier++;
        this.setTier();
      } else return;
      a.wait = 1;
      this.resize();
    } else if (ms < 17.6 && (this.scale < 1 || a.tier) && ++a.calm > (a.hold ?? 4)) {
      a.calm = 0; a.wait = 1;
      if (a.tier && this.scale >= 0.68) { a.tier--; this.setTier(); } else this.scale = Math.min(1, this.scale + 0.07);
      this.resize();
    }
  }

  setTier() {
    const t = this.auto.tier;
    this.flowers.density = t ? 0.75 : 1;
    this.grass.radius = t ? 62 : 82;
    this.post.dofOn = t < 2;
    this.flowers.dirty = true;
  }

  /** Siembra una mata donde estás mirando. */
  plant(species) {
    const o = this.camera.position, d = this.camera.getWorldDirection(V());
    const flat = Math.hypot(d.x, d.z) || 1;
    for (let t = 0.3; t <= 9; t += 0.08) {
      let x = o.x + d.x * t, z = o.z + d.z * t;
      if (o.y + d.y * t > heightAt(x, z) + 0.12) {
        if (t < 8.9) continue;
        x = o.x + (d.x / flat) * 2.2; z = o.z + (d.z / flat) * 2.2; // mirando al cielo: dos pasos adelante
      }
      const n = [3, 5, 6, 2, 6, 4][species];
      for (let i = 0; i < n; i++) {
        const a = i * 2.4, r = 0.13 * Math.sqrt(i);
        this.flowers.plant(species, x + Math.cos(a) * r, z + Math.sin(a) * r, this.time + i * 0.14);
      }
      this.save();
      return true;
    }
    return false;
  }

  save() {
    const P = this.flowers.planted, out = P.map((L) => { const cut = L.slice(-8 * 600); return cut.map((v, i) => (i % 8 === 7 ? -1 : +v.toFixed(3))); });
    try { localStorage.setItem('flower:siembra', JSON.stringify(out)); } catch { /* sin almacenamiento: la siembra dura esta visita */ }
  }

  restore() {
    try {
      const s = JSON.parse(localStorage.getItem('flower:siembra'));
      if (Array.isArray(s) && s.length === SPECIES.length && s.every((L) => Array.isArray(L) && L.length % 8 === 0 && L.every(Number.isFinite))) this.flowers.planted = s;
    } catch { /* guardado ilegible: se ignora */ }
  }

  get plantedCount() { return this.flowers.planted.reduce((a, L) => a + L.length / 8, 0); }
  clearPlanted() { this.flowers.planted = SPECIES.map(() => []); this.flowers.dirty = true; this.save(); }

  /** Solo para depurar: cámara fija frente a una flor plantada. */
  inspect(s, d = 0.3, pitch = -0.5) {
    const c = this.controls;
    this.flowers.planted[s] = [];
    const x = -14.2, z = pathZ(-14.2);
    this.flowers.plant(s, x, z, -20);
    this.flowers.planted[s][3] = 0; this.flowers.planted[s][4] = 1.15;
    const g = this.flowers.sp[s];
    c.freeze = [x + g.headX * 1.15 + d * Math.cos(pitch), heightAt(x, z) + g.headY * 1.15 - Math.sin(pitch) * d, z, Math.PI / 2, pitch];
  }

  start() {
    let last = performance.now();
    const loop = (t) => {
      this.raf = requestAnimationFrame(loop);
      this.adapt((t - last) / 1000);
      this.frame((t - last) / 1000);
      last = t;
    };
    this.raf = requestAnimationFrame(loop);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    removeEventListener('resize', this.onresize);
    this.controls.dispose();
    this.renderer.dispose();
  }
}
