import * as THREE from 'three';
import { SPECIES, buildField, buildNoiseTexture, heightAt, pathZ } from './field.js';
import { Sky } from './sky.js';
import { Flowers } from './flowers.js';
import { Grass } from './grass.js';
import { makeTerrain, terrainMesh } from './terrain.js';
import { makeCodeTexture } from './codetex.js';
import { Trees } from './trees.js';
import { makeParticles } from './particles.js';
import { Ambience } from './audio.js';
import { Show } from './show.js';
import { Post } from './post.js';
import { Controls } from './controls.js';
import { PERFILES, arrancando, recordar } from './quality.js';

const u = (value) => ({ value });
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

const respiro = () => new Promise((ok) => setTimeout(ok)); // deja pintar a la página entre pasos

export class World {
  /** Arma el mundo por partes para no congelar la página. `paso(texto, avance)` cuenta cómo va. */
  static async crear(canvas, { nivel, fijo, recomendado }, paso, alCaer) {
    const w = new World();
    arrancando(nivel);
    addEventListener('pagehide', () => arrancando(null)); // irse por las buenas no es una caída
    Object.assign(w, { nivel, fijo, recomendado, alCaer, desde: 0 });
    try {
      await w.build(canvas, paso);
    } catch (e) {
      w.dispose();
      throw e;
    }
    return w;
  }

  async build(canvas, paso) {
    const nivel = this.nivel, P = PERFILES[nivel];
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', depth: false, stencil: false }));
    r.autoClear = false;
    r.info.autoReset = false;
    r.toneMapping = THREE.NoToneMapping;
    r.outputColorSpace = THREE.LinearSRGBColorSpace; // el post hace su propio revelado

    // si la GPU se cae, se avisa en vez de quedar en blanco
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (!this.muerto) { cancelAnimationFrame(this.raf); this.muerto = true; this.alCaer(this.nivel, (this.time ?? 0) - this.desde < 90); } });
    paso('Levantando el terreno', 0.05);
    await respiro();
    const maps = buildField();
    paso('Mezclando el viento', 0.25);
    await respiro();

    const U = (this.U = {
      uTime: u(0), uWind: u(1), uFog: u(0.001), uMist: u(0), uCloudSh: u(0.7), uNight: u(0), uPix: u(0.001),
      uCam: u(V()), uPlayer: u(V(0, -99, 0)), uSunDir: u(V(0, 1, 0)), uSunCol: u(V(1, 1, 1)),
      uAmbSky: u(V()), uAmbSun: u(V()), uAmbGround: u(V()), uStage: u(new THREE.Vector4(0, 9999, 0, 0)), uCode: u(new THREE.Vector4(0, 0, 0, 0)), uCodeGain: u(1),
      uTrees: u([0, 1, 2, 3].map(() => new THREE.Vector4(0, -999, 0, 1))),
      uNoise: u(buildNoiseTexture()), uSky: u(null), uHeight: u(maps.height), uField: u(maps.field), uTint: u(maps.tint),
      uCodeTex: u(makeCodeTexture(P.lite ? 1024 : 2048)), uReach: u(new THREE.Vector4()), uShadow: u(null), uShadowMat: u(new THREE.Matrix4()),
    });

    this.scene = new THREE.Scene();
    this.shadowScene = new THREE.Scene();
    this.scene.matrixWorldAutoUpdate = this.shadowScene.matrixWorldAutoUpdate = true;
    this.camera = new THREE.PerspectiveCamera(58, 1, 0.04, 4000);
    this.shadowCam = new THREE.OrthographicCamera();

    paso('Haciendo crecer las flores', 0.35);
    await respiro();
    this.sky = new Sky(U, this.scene);
    this.grass = new Grass(U, this.scene);
    this.flowers = new Flowers(U, this.scene, this.shadowScene);
    await respiro();
    this.trees = new Trees(U, this.scene, this.shadowScene);
    this.terrain = makeTerrain(U, this.scene, P.malla);
    makeParticles(U, this.scene);
    this.show = new Show(U, this.scene, this.shadowScene, P);
    this.audio = new Ambience();
    this.post = new Post(U);
    this.controls = new Controls(this.camera, canvas);
    this.hour = this.hourTarget = 17.66;
    this.time = 0;
    this.auto = { ms: [], wait: 1, calm: 0 };
    this.code = { on: false, r: 0 };
    this.restore();
    await this.show.ready; // los carteles también reciben el perfil
    this.setQuality();
    this.onresize = () => this.resize();
    addEventListener('resize', this.onresize);
    await this.warm((k) => paso('Preparando la luz', 0.45 + 0.45 * k));
    paso('Midiendo tu equipo', 0.93);
    // cuadros de verdad, con el tiempo de la GPU incluido: si no alcanza, baja antes de abrir
    for (this.frame(0.016); !this.fijo; ) {
      await respiro();
      const ms = this.clock();
      if (ms < PERFILES[this.nivel].ms * 1.7) break;
      if (this.scale > PERFILES[this.nivel].escala[0] + 0.01) { this.scale = PERFILES[this.nivel].escala[0]; this.resize(); } else if (this.nivel) await this.setLevel(this.nivel - 1);
      else break;
    }
    if (this.nivel < nivel) { recordar(this.nivel); this.recomendado = this.nivel; }
  }

  /** Milisegundos reales por cuadro, esperando a la GPU. */
  clock() {
    const gl = this.renderer.getContext(), px = new Uint8Array(4), t = [];
    for (let i = 0; i < 4 && (i < 2 || t[i - 1] < 400); i++) {
      const a = performance.now();
      this.frame(0.016);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      t.push(performance.now() - a);
    }
    return Math.min(...t);
  }

  shadowMap(lado, m) {
    if (this.shadowRT?.width !== lado) {
      this.shadowRT?.depthTexture.dispose();
      this.shadowRT?.dispose();
      const t = new THREE.DepthTexture(lado, lado, THREE.UnsignedIntType);
      t.compareFunction = THREE.LessEqualCompare;
      t.magFilter = t.minFilter = THREE.LinearFilter;
      this.shadowRT = new THREE.WebGLRenderTarget(lado, lado, { depthTexture: t });
      this.U.uShadow.value = t;
    }
    Object.assign(this.shadowCam, { left: -m, right: m, top: m, bottom: -m, near: 1, far: 160 }).updateProjectionMatrix();
  }

  /** Aplica el perfil actual a todo el mundo. */
  setQuality() {
    const P = PERFILES[this.nivel];
    this.scale = P.escala[1];
    const lado = P.sombra ?? 1536, m = P.cobertura ?? 15;
    this.U.uReach.value.set(P.pasto, P.flores, P.briznas ** -0.55, m * 2 + 4);
    this.shadowMap(lado, m);
    this.grass.setQuality(P.pasto, P.briznas);
    this.flowers.setQuality(P);
    this.show.setQuality(P);
    this.trees.near = P.arbol;
    this.post.setQuality(P);
    if (this.malla !== P.malla) {
      if (this.malla) { this.terrain.geometry.dispose(); this.terrain.geometry = terrainMesh(P.malla); }
      this.malla = P.malla;
    }
    if (this.lite !== P.lite) {
      this.lite = P.lite;
      this.scene.traverse(({ material: m }) => {
        if (!m) return;
        for (const q of [m].flat()) { q.defines = { ...q.defines, LITE: 1 }; if (!P.lite) delete q.defines.LITE; q.needsUpdate = true; }
      });
    }
    this.resize();
  }

  /** Compila los shaders en paralelo, sin congelar la página. */
  async warm(avance) {
    const r = this.renderer, jobs = [], cam = this.camera;
    const add = (o, c, s, rt) => { r.setRenderTarget(rt); jobs.push(r.compileAsync(o, c, s)); };
    for (const m of [...this.scene.children]) if (!m.userData.off) add(m, cam, this.scene, this.post.main);
    if (!this.lite) for (const m of this.shadowScene.children) add(m, this.shadowCam, this.shadowScene, this.shadowRT);
    for (const [mat, rt] of this.post.used) { this.post.quad.material = mat; add(this.post.quad, this.post.cam, this.post.quad, rt); }
    let n = 0;
    await Promise.all(jobs.map((j) => j.then(() => avance?.(++n / jobs.length))));
  }

  async setLevel(n) {
    if (n === this.nivel || this.cambiando) return;
    this.cambiando = true; // la imagen queda quieta mientras se preparan los shaders nuevos
    const lite = this.lite;
    this.nivel = n;
    this.desde = this.time;
    this.setQuality();
    if (lite !== this.lite || !lite) await this.warm();
    this.auto = { ms: [], wait: 1, calm: 0 };
    this.cambiando = false;
    this.alCambiar?.(n);
  }

  /** Elección de la persona: un perfil fijo, o null para volver a automático. */
  pedir(n) {
    this.fijo = n !== null;
    recordar(n ?? PERFILES.length - 1, this.fijo);
    return this.setLevel(n ?? this.recomendado);
  }

  resize() {
    const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio, PERFILES[this.nivel].dpr);
    // en los perfiles livianos el lienzo es chico y lo agranda el navegador, que sale gratis
    this.renderer.setPixelRatio(this.lite ? dpr * this.scale : dpr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w < h ? 72 : 58;
    this.camera.updateProjectionMatrix();
    const W = Math.round(w * dpr * this.scale), H = Math.round(h * dpr * this.scale);
    this.post.resize(W, H);
    this.U.uPix.value = (2 * Math.tan((this.camera.fov * Math.PI) / 360)) / H;
  }

  shadows() {
    const k = this.shadowCam.right * 0.6;
    const c = this.camera.position, d = this.U.uSunDir.value, s = this.shadowCam, f = this.camera.getWorldDirection(V());
    const ctr = V(c.x + f.x * k, 0, c.z + f.z * k);
    ctr.y = heightAt(ctr.x, ctr.z);
    s.position.copy(ctr).addScaledVector(d, 80);
    s.lookAt(ctr);
    s.updateMatrixWorld();
    // anclar a la grilla de texeles para que las sombras no tiemblen al caminar
    const q = (2 * s.right) / this.shadowRT.width, inv = s.matrixWorldInverse, o = V().applyMatrix4(inv);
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
    if (!this.lite) this.shadows();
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

  /** Ajusta la resolución interna y, si no basta, el perfil, para sostener la fluidez. */
  adapt(dt) {
    const a = this.auto, P = PERFILES[this.nivel], [lo, , hi] = P.escala;
    if (document.hidden || this.oculta) { this.oculta = document.hidden; a.ms.length = 0; return; }
    a.ms.push(dt * 1000);
    a.sum = (a.sum ?? 0) + dt;
    // en una máquina muy lenta 40 cuadros son una eternidad: con 4 lentos ya se sabe
    if (a.ms.length < 40 && !(a.sum > 1.5 && a.ms.length >= 4)) return;
    const ms = a.ms.sort((x, y) => x - y)[a.ms.length >> 1]; // la mediana ignora tirones sueltos
    a.ms = []; a.sum = 0;
    if (!a.sano && this.time > 4) { a.sano = true; arrancando(null); }
    if (a.wait-- > 0) return;
    if (ms > P.ms) {
      a.calm = 0; a.hold = Math.min(60, (a.hold ?? 4) * 2);
      const puede = this.nivel && !this.fijo && ms > Math.max(36, P.ms); // perder detalle solo si baja de ~28 fps
      if (this.scale > lo + 0.01 && !(puede && ms > P.ms * 4)) { // lentísimo: directo al perfil de abajo
        this.scale = Math.max(lo, this.scale * (ms > P.ms * 2 ? 0.7 : ms > P.ms * 1.5 ? 0.82 : 0.92));
        this.resize();
      } else if (puede) { recordar(this.nivel - 1); this.setLevel((this.recomendado = this.nivel - 1)); }
      a.wait = 1;
    } else if (ms < P.ms * 0.77 && ++a.calm > (a.hold ?? 4)) {
      a.calm = 0; a.wait = 1;
      if (this.scale < hi) { this.scale = Math.min(hi, this.scale + 0.07); this.resize(); }
      else if (!this.fijo) recordar(Math.min(PERFILES.length - 1, this.nivel + 1)); // sobra: la próxima visita prueba uno más
    }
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
      const dt = (t - last) / 1000;
      last = t;
      if (this.cambiando) return;
      this.adapt(dt);
      this.frame(dt);
    };
    this.raf = requestAnimationFrame(loop);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.muerto = true;
    removeEventListener('resize', this.onresize);
    this.controls?.dispose();
    this.renderer?.dispose();
  }
}
