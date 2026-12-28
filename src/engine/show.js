// Las bailarinas, el mensaje de flores y los carteles del sendero.
import * as THREE from 'three';
import { COMMON } from './glsl.js';
import { CLIPS, DANCERS, GROUPS, STAGES, TILE, heightAt, pathZ } from './field.js';
import { mulberry } from './noise.js';
import HOJAS from '../baile/hojas.json';
import { MENSAJE, CARTELES, PULSO } from '../config.js';

const SHEETS = import.meta.glob('../baile/**/*.webp', { eager: true, query: '?url', import: 'default' });

const max0 = (v) => Math.max(0, v | 0);
const near = (v, c) => v + TILE * Math.round((c - v) / TILE);
const canvasTex = (c) => {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
};

const V_PLAIN = /* glsl */ `${COMMON}
varying vec3 vW,vN; varying vec2 vUv;
void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal); vUv=uv; gl_Position=projectionMatrix*viewMatrix*w; }`;

// todas las bailarinas en una sola llamada de dibujo: un plano por cada una, siempre de frente
const V_DANCE = /* glsl */ `${COMMON}
attribute vec4 iA, iB; // iA: pies y lado del cuadro · iB: cuadro, clip, espejo, aparición
uniform float uBeat, uGrid[${CLIPS.length}]; varying vec3 vW; varying vec2 vUv; varying float vY, vA; flat varying int vC;
void main(){
  vC=int(iB.y+.5); float n=uGrid[vC], i=floor(iB.x+.5);
  vUv=(vec2(position.x*iB.z+.5,position.y)+vec2(mod(i,n),n-1.-floor(i/n)))/n;
  vec2 to=normalize(uCam.xz-iA.xz+1e-4); vY=position.y*iA.w; vA=iB.w;
  vec2 q=position.xy*iA.w*vec2(1.-.02*uBeat,1.+.035*uBeat);
  vec3 p=iA.xyz+vec3(to.y*q.x,q.y,-to.x*q.x);
  vW=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`;
const PICK = /* glsl */ `uniform sampler2D uT[${CLIPS.length}];
vec4 sprite(vec2 uv, int c, float k){ vec2 dx=dFdx(uv)*k, dy=dFdy(uv)*k;
${CLIPS.map((_, i) => `  if(c==${i}) return textureGrad(uT[${i}],uv,dx,dy);`).join('\n')}
  return vec4(0.); }`;
const F_DANCE = /* glsl */ `${COMMON}
${PICK}
uniform float uCodeGain; varying vec3 vW; varying vec2 vUv; varying float vY, vA; flat varying int vC;
void main(){
  vec4 t=sprite(vUv,vC,.7); float a=t.a*vA; if(a<.04) discard;
  vec3 alb=pow(t.rgb/t.a,vec3(2.2)); // dibujo plano, pero bañado por la luz del momento
  vec3 L=uAmbSky*.75+uAmbSun*.4+uSunCol*.20*cloudShade(vW.xz)*treeShade(vW)+vec3(.42*uCodeGain);
  vec3 c=alb*L*mix(.55,1.,smoothstep(0.,.4,vY));
  gl_FragColor=vec4(mix(c,applyFog(c,vW),.8),a);
}`;
const F_DANCE_SH = /* glsl */ `precision highp float; ${PICK} varying vec2 vUv; flat varying int vC; void main(){ if(sprite(vUv,vC,1.).a<.5) discard; gl_FragColor=vec4(1.); }`;

const V_LETTER = /* glsl */ `${COMMON}
attribute vec4 iP, iR; uniform float uBeat, uBloom;
varying vec2 vQ; varying vec3 vW,vN; varying vec2 vR;
void main(){
  float t=uTime; vec3 o=vec3(iP.xy, iP.z);
  float wave=sin(o.x*.28-t*1.1); o.y+=wave*.30; o.z+=cos(o.x*.21-t*.8)*.35;
  float gr=smoothstep(iR.y*.6,iR.y*.6+.4,uBloom);
  float a=iR.x*6.28+sin(t*(.6+iR.y)+iR.x*30.)*.35, c=cos(a), s=sin(a);
  vec2 q=mat2(c,s,-s,c)*position.xy*iP.w*gr*(1.+.10*uBeat);
  vec3 n=normalize(vec3((iR.yz-.5)*.9,1.)); vec3 p=o+vec3(q, -dot(q,n.xy)/n.z+dot(position.xy,position.xy)*iP.w*.22);
  vec4 w=modelMatrix*vec4(p,1.); vW=w.xyz; vN=normalize(mat3(modelMatrix)*n); vQ=position.xy; vR=iR.zw;
  gl_Position=projectionMatrix*viewMatrix*w;
}`;
const F_LETTER = /* glsl */ `${COMMON}
uniform float uCodeGain; varying vec2 vQ; varying vec3 vW,vN; varying vec2 vR;
void main(){
  float r=length(vQ), a=atan(vQ.y,vQ.x), p=abs(cos(a*2.5)); float e=.52+.46*pow(p,.55)-.06*smoothstep(.93,1.,p);
  if(r>e) discard;
  vec3 tint=vR.x<.62?S(1.,.95,.88):(vR.x<.85?S(1.,.80,.84):S(1.,.86,.52));
  vec3 alb=mix(tint*mix(vec3(.96,.62,.62),vec3(1.),smoothstep(.1,.5,r)),tint,smoothstep(.3,.8,r))*(.82+.18*p);
  alb=mix(S(.98,.70,.16),alb,smoothstep(.15,.22,r));
  float lum=.80+.35*vR.y;
  vec3 c=alb*lum*(uAmbSky*.55+uAmbSun*.4+uSunCol*.16)+alb*lum*uCodeGain*.72; // brilla apenas por dentro: se lee a toda hora
  gl_FragColor=vec4(mix(c,applyFog(c,vW),.3),1.);
}`;
const F_BACK = /* glsl */ `${COMMON}
uniform sampler2D uT; uniform float uCodeGain, uBloom; varying vec3 vW,vN; varying vec2 vUv;
void main(){ vec2 t=texture(uT,vUv).rg; float a=t.r*smoothstep(.45,1.,uBloom); if(a<.02) discard;
  vec3 L=uAmbSky*.5+uSunCol*.08; vec3 c=mix(S(.40,.05,.15)*L, S(.99,.80,.78)*(L*.7+vec3(uCodeGain*.42)), t.g); gl_FragColor=vec4(mix(c,applyFog(c,vW),.5),a); }`;
const V_BACK = V_PLAIN.replace('vec4 w=modelMatrix*vec4(position,1.);', 'vec3 q=position; q.y+=sin(q.x*.28-uTime*1.1)*.30; q.z+=cos(q.x*.21-uTime*.8)*.35-.35; vec4 w=modelMatrix*vec4(q,1.);');

const F_WOOD = /* glsl */ `${COMMON}
uniform sampler2D uT; uniform float uText, uCodeGain; varying vec3 vW,vN; varying vec2 vUv;
void main(){
  vec3 N=normalize(vN),V=normalize(uCam-vW);
  vec2 g=uText>.5?vUv*vec2(1.6,.9):vec2(vW.y*.9,vUv.x*.5);
  float a=texture(uNoise,g*vec2(.10,1.1)).r, b=texture(uNoise,g*vec2(.05,2.6)).b;
  vec3 alb=mix(S(.40,.29,.20),S(.72,.57,.41),a*.7+b*.4); 
  float ink=0.; if(uText>.5){ ink=texture(uT,vUv).r*(.82+.18*b); alb=mix(alb,S(.99,.95,.86),ink); }
  float sh=cloudShade(vW.xz)*treeShade(vW)*mapShadow(vW,.002); float nl=max(dot(N,uSunDir),0.);
  vec3 c=alb*(uSunCol*sh*nl+ambient(N)*1.25)+S(1.,.95,.84)*ink*uCodeGain*.42; 
  gl_FragColor=vec4(applyFog(c,vW),1.);
}`;

export class Show {
  constructor(U, scene, shadowScene, { bailan, lite }) {
    this.shade = 28;
    this.far = bailan; // más lejos que esto no se dibujan
    this.small = lite;
    this.U = U;
    this.scene = scene;
    this.shadowScene = shadowScene;
    this.beat = 0;
    this.clock = 0;
    this.groups = GROUPS.map((g) => ({ ...g, d: 1e9, X: g.x, Z: g.z }));
    this.crowd();
    this.signs = [];
    this.bloom = 0;
    this.message = new THREE.Group();
    scene.add(this.message);
    // las letras necesitan la tipografía cargada
    const F = '800 200px "Baloo 2"';
    // (con mala conexión no se espera más de 4 s: salen con otra letra)
    this.ready = Promise.race([document.fonts.load(F, 'aprende ñó¿').catch(() => {}), new Promise((ok) => setTimeout(ok, 4000))]).then(() => {
      this.letters(F);
      // siempre del lado contrario al grupo, para no taparlo
      for (const s of STAGES) for (const m of CARTELES) this.sign(s, m, s.z > pathZ(s.x) ? -1 : 1);
    });
  }

  crowd() {
    const n = DANCERS.length;
    // cada animación: su hoja, su tabla tiempo -> cuadro (en pasos de 10 ms) y su velocidad,
    // ajustada apenas para que la vuelta entera calce con la canción
    this.clips = CLIPS.map(({ id }) => {
      const { grid, alto, fines } = HOJAS[id], end = fines.at(-1), beat = 60 / PULSO.bpm / 2;
      const lut = new Uint8Array(end / 10);
      for (let i = 0, f = 0; i < lut.length; i++) { while (fines[f] <= i * 10) f++; lut[i] = f; }
      return { grid, alto, lut, loop: Math.max(1, Math.round(end / 1000 / beat)) * beat };
    });
    this.crew = DANCERS.map((d) => {
      const c = this.clips[d.clip], y = heightAt(d.x, d.z);
      return { ...d, c, y: y - (CLIPS[d.clip].id === 'saludo' ? 0.06 : 0.035), size: d.h / c.alto, d: 0, X: 0, Z: 0 };
    });
    this.uD = { ...this.U, uT: { value: [] }, uBeat: { value: 0 }, uGrid: { value: this.clips.map((c) => c.grid) } };
    const make = (max) => {
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0], 3));
      g.setIndex([0, 1, 2, 1, 3, 2]);
      for (const k of ['iA', 'iB']) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage));
      g.instanceCount = 0;
      return g;
    };
    const mat = (fragmentShader, o) => new THREE.ShaderMaterial({ vertexShader: V_DANCE, fragmentShader, uniforms: this.uD, side: THREE.DoubleSide, ...o });
    const mesh = new THREE.Mesh(make(n), mat(F_DANCE, { transparent: true })), sm = new THREE.Mesh(make(n), mat(F_DANCE_SH));
    mesh.renderOrder = 10;
    for (const m of [mesh, sm]) { m.frustumCulled = false; m.visible = false; }
    this.crowdMeshes = [mesh, sm];
    this.scene.add(mesh);
    this.shadowScene.add(sm);
    this.dress(); // aparecen cuando terminan de bajar
  }

  /** Baja las hojas de cuadros: a media resolución ocupan la cuarta parte de la memoria. */
  dress() {
    const load = new THREE.TextureLoader(), small = this.small, old = this.uD.uT.value;
    return Promise.all(CLIPS.map(({ id }) => load.loadAsync(SHEETS[`../baile/${small ? 'chicas/' : ''}${id}.webp`]).then((t) => {
      t.premultiplyAlpha = true;
      t.anisotropy = 4;
      t.needsUpdate = true;
      return t;
    }))).then((tex) => {
      if (small !== this.small) return tex.forEach((t) => t.dispose()); // cambió de perfil mientras bajaban
      this.uD.uT.value = tex;
      old.forEach((t) => t.dispose());
      for (const m of this.crowdMeshes) m.visible = true;
    }).catch((e) => console.warn('No pude cargar las bailarinas', e));
  }

  setQuality({ bailan, lite, cobertura = 15 }) {
    this.far = bailan;
    this.shade = cobertura + 13;
    if (lite !== this.small) { this.small = lite; this.dress(); }
  }

  /** Llena los planos visibles, de lejos a cerca, con el cuadro que toca. */
  dance(p, look) {
    const list = [], near2 = [];
    for (const d of this.crew) {
      const X = near(d.x, p.x) - p.x, Z = near(d.z, p.z) - p.z, q = Math.hypot(X, Z);
      if (q > this.far) continue;
      d.X = X + p.x; d.Z = Z + p.z; d.d = q;
      if (q < this.shade) near2.push(d);
      if (q < 6 || X * look.x + Z * look.z > 0) list.push(d);
    }
    list.sort((a, b) => b.d - a.d);
    const put = (g, L) => {
      const A = g.attributes.iA, B = g.attributes.iB;
      L.forEach((d, i) => {
        const { lut, loop } = d.c, t = ((this.clock + d.t) / loop) % 1;
        A.array.set([d.X, d.y, d.Z, d.size], i * 4);
        B.array.set([lut[Math.floor(t * lut.length)], d.clip, d.flip, Math.min(1, (this.far - d.d) / (this.far * 0.15), Math.max(0, d.d - 0.35) * 2.5)], i * 4);
      });
      for (const k of [A, B]) { k.clearUpdateRanges(); k.addUpdateRange(0, L.length * 4); k.needsUpdate = true; }
      g.instanceCount = L.length;
    };
    put(this.crowdMeshes[0].geometry, list);
    put(this.crowdMeshes[1].geometry, near2);
  }

  letters(font) {
    const W = 2048, lh = 230, H = lh * MENSAJE.length + 90, width = 36, k = width / W;
    const cv = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
    const c = cv(), g = c.getContext('2d', { willReadFrequently: true });
    let size = 250;
    const set = (q, s) => { q.font = font.replace('200px', `${s}px`); q.textAlign = 'center'; q.textBaseline = 'middle'; q.lineJoin = 'round'; };
    set(g, size);
    size *= Math.min(1, (W - 130) / Math.max(...MENSAJE.map((l) => g.measureText(l).width)));
    set(g, size);
    g.fillStyle = '#fff';
    MENSAJE.forEach((l, i) => g.fillText(l, W / 2, 45 + lh * (i + 0.5)));
    const d = g.getImageData(0, 0, W, H).data, rng = mulberry(12), P = [], R = [];
    // muestreo de Poisson barato: una flor por celda de la letra
    const step = 7.2, on = (x, y) => d[(Math.min(H - 1, max0(y)) * W + Math.min(W - 1, max0(x))) * 4] > 128, e = 5;
    for (let y = 0; y < H; y += step)
      for (let x = 0; x < W; x += step) {
        const px = x + rng() * step, py = y + rng() * step;
        if (!on(px - e, py) || !on(px + e, py) || !on(px, py - e) || !on(px, py + e)) continue; // sin invadir los huecos
        P.push((px - W / 2) * k, (H / 2 - py) * k, rng() * 0.25, 0.1 + rng() * 0.052);
        R.push(rng(), rng(), rng(), rng());
      }
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3));
    geo.setIndex([0, 1, 2, 1, 3, 2]);
    geo.setAttribute('iP', new THREE.InstancedBufferAttribute(new Float32Array(P), 4));
    geo.setAttribute('iR', new THREE.InstancedBufferAttribute(new Float32Array(R), 4));
    geo.instanceCount = P.length / 4;
    this.uL = { ...this.U, uBeat: { value: 0 }, uBloom: { value: 0 } };
    const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: V_LETTER, fragmentShader: F_LETTER, uniforms: this.uL, side: THREE.DoubleSide }));
    // fondo oscuro que recorta las letras contra cualquier cielo
    const b = cv(), q = b.getContext('2d');
    q.fillStyle = '#000'; q.fillRect(0, 0, W, H);
    set(q, size); q.strokeStyle = '#f00'; q.fillStyle = '#ff0'; q.lineWidth = 24;
    MENSAJE.forEach((l, i) => { q.strokeText(l, W / 2, 45 + lh * (i + 0.5)); q.fillText(l, W / 2, 45 + lh * (i + 0.5)); });
    const back = new THREE.Mesh(new THREE.PlaneGeometry(width, H * k, 90, 1), new THREE.ShaderMaterial({ vertexShader: V_BACK, fragmentShader: F_BACK, uniforms: { ...this.U, uBloom: this.uL.uBloom, uT: { value: Object.assign(canvasTex(b), { colorSpace: THREE.NoColorSpace }) } }, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    back.renderOrder = 11;
    for (const o of [m, back]) { o.frustumCulled = false; this.message.add(o); }
  }

  /** Cartel a `m` metros reales del grupo, del lado por el que se llega. */
  sign(stage, m, lado) {
    let x = stage.x + m;
    for (let i = 0; i < 12; i++) x += (m - Math.hypot(x - stage.x, pathZ(x) + lado * 1.75 - stage.z)) * 0.8;
    const c = document.createElement('canvas'), W = (c.width = 512), H = (c.height = 232), g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '800 178px "Baloo 2", sans-serif';
    g.fillText(`${m}M`, W / 2 - 22, H / 2 + 14);
    const w = 1.12, h = (w * H) / W, tip = 0.19;
    const uni = { ...this.U, uT: { value: canvasTex(c) }, uText: { value: 1 } };
    const sh = new THREE.Shape([[-w / 2, -h / 2], [w / 2 - tip, -h / 2], [w / 2, 0], [w / 2 - tip, h / 2], [-w / 2, h / 2], [-w / 2 + 0.03, 0]].map((p) => new THREE.Vector2(...p)));
    const plank = new THREE.ExtrudeGeometry(sh, { depth: 0.035, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 1 });
    const p = plank.attributes.position, uv = plank.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5);
    const face = new THREE.ShaderMaterial({ vertexShader: V_PLAIN, fragmentShader: F_WOOD, uniforms: uni });
    const wood = new THREE.ShaderMaterial({ vertexShader: V_PLAIN, fragmentShader: F_WOOD, uniforms: { ...uni, uText: { value: 0 } } });
    const dark = new THREE.ShaderMaterial({ vertexShader: V_PLAIN, fragmentShader: 'void main(){ gl_FragColor=vec4(1.); }', uniforms: this.U });
    const post = new THREE.CylinderGeometry(0.042, 0.055, 1.95, 9).translate(0, 0.86, -0.055);
    const build = (a, b) => { const o = new THREE.Group(), f = new THREE.Mesh(plank, a); f.position.set(0, 1.48, 0); f.rotation.z = (lado * 0.035); o.add(f, new THREE.Mesh(post, b)); return o; };
    const o = build([face, wood], wood), sm = build(dark, dark);
    this.scene.add(o);
    this.shadowScene.add(sm);
    this.signs.push({ x, z: pathZ(x) + lado * 1.75, lado, o, sm });
  }

  update(cam, dt, audio) {
    const p = cam.position, e = cam.matrixWorld.elements, song = audio.time();
    this.clock += dt;
    if (song !== null) { // el baile sigue a la canción, sin saltos
      const off = song - this.clock;
      this.clock += Math.abs(off) > 0.5 ? off : off * Math.min(1, dt * 3);
    }
    let n = this.groups[0];
    for (const g of this.groups) { g.X = near(g.x, p.x); g.Z = near(g.z, p.z); g.d = Math.hypot(p.x - g.X, p.z - g.Z); if (g.d - g.r < n.d - n.r) n = g; }
    const b = ((this.clock - PULSO.fase) * PULSO.bpm) / 60;
    this.beat = Math.exp(-(b - Math.floor(b)) * 4.5);
    this.U.uStage.value.set(n.X, n.Z, n.d < 60 ? this.beat : 0, n.r + 4);
    this.uD.uBeat.value = this.beat;
    this.dance(p, { x: -e[8], z: -e[10] });
    // el mensaje florece recién cuando se corona la loma
    const f = this.groups[0], m = this.message, want = f.d < 44 ? 1 : f.d > 62 ? 0 : this.want ?? 0;
    this.want = want;
    this.bloom += (want - this.bloom) * (1 - Math.exp(-dt * 1.5));
    m.position.set(f.X - 3, heightAt(f.X, f.Z) + 11.6, f.Z - 1);
    m.rotation.y = Math.atan2(p.x - f.X, p.z - f.Z);
    m.visible = this.bloom > 0.01;
    if (this.uL) { this.uL.uBeat.value = this.beat; this.uL.uBloom.value = this.bloom; }
    for (const s of this.signs) {
      const x = near(s.x, p.x), z = near(s.z, p.z), v = Math.hypot(x - p.x, z - p.z) < 90;
      s.o.visible = s.sm.visible = v;
      for (const o of [s.o, s.sm]) { o.position.set(x, heightAt(x, z), z); o.rotation.y = Math.PI / 2 + s.lado * 0.22; }
    }
  }
}
