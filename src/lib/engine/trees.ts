// Cerezos: ramas recursivas y racimos de flores dibujados en un canvas al arrancar.
import * as THREE from 'three';
import { COMMON } from './glsl.ts';
import { TREES, TILE, heightAt, type Tree } from './field.ts';
import { mulberry, lerp } from './noise.ts';
import type { Uniforms } from './types.ts';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

function blossomTexture(): THREE.DataTexture {
  const N = 512, c = document.createElement('canvas'), rng = mulberry(31);
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  g.translate(N / 2, N / 2);
  g.strokeStyle = '#3a2a24';
  g.lineCap = 'round';
  for (let i = 0; i < 9; i++) {
    const a = rng() * 6.28, r = 130 + rng() * 80;
    g.lineWidth = 3 + rng() * 4;
    g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(Math.cos(a + 0.5) * r * 0.5, Math.sin(a + 0.5) * r * 0.5, Math.cos(a) * r, Math.sin(a) * r); g.stroke();
  }
  const leaf = (x: number, y: number, a: number, s: number) => {
    g.save(); g.translate(x, y); g.rotate(a);
    g.fillStyle = rng() < 0.5 ? '#6f7a3a' : '#8a6a45';
    g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(s * 0.5, -s * 0.34, s, 0); g.quadraticCurveTo(s * 0.5, s * 0.34, 0, 0); g.fill();
    g.restore();
  };
  for (let i = 0; i < 16; i++) { const a = rng() * 6.28, r = rng() * 190; leaf(Math.cos(a) * r, Math.sin(a) * r, rng() * 6.28, 40 + rng() * 22); }
  const flowers = Array.from({ length: 50 }, () => [rng() * 6.28, 218 * Math.pow(rng(), 0.62), rng()]).sort((a, b) => b[1] * 0.4 + b[2] * 80 - a[1] * 0.4 - a[2] * 80);
  flowers.forEach(([a, r, k], n) => {
    const depth = n / flowers.length, s = 21 + k * 11, sh = lerp(0.62, 1, depth);
    g.save(); g.translate(Math.cos(a) * r, Math.sin(a) * r); g.rotate(rng() * 6.28); g.scale(1, 0.62 + 0.38 * rng());
    const col = (R: number, G: number, B: number) => `rgb(${(R * sh) | 0},${(G * sh) | 0},${(B * sh) | 0})`;
    for (let p = 0; p < 5; p++) {
      g.save(); g.rotate((p * Math.PI * 2) / 5 + rng() * 0.12);
      const gr = g.createLinearGradient(0, 0, s, 0);
      gr.addColorStop(0, col(226, 128, 160)); gr.addColorStop(0.35, col(250, 212, 224)); gr.addColorStop(1, col(255, 242, 245));
      g.fillStyle = gr;
      g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(s * 0.3, -s * 0.55, s * 0.95, -s * 0.5, s, -s * 0.09); g.lineTo(s * 0.9, 0); g.lineTo(s, s * 0.09); g.bezierCurveTo(s * 0.95, s * 0.5, s * 0.3, s * 0.55, 0, 0); g.fill();
      g.strokeStyle = `rgba(150,50,90,${0.1 + 0.12 * (1 - depth)})`; g.lineWidth = 1.2; g.stroke();
      g.restore();
    }
    g.fillStyle = col(190, 60, 100); g.beginPath(); g.arc(0, 0, s * 0.13, 0, 7); g.fill();
    g.fillStyle = col(255, 214, 120);
    for (let q = 0; q < 8; q++) { const b = (q / 8) * 6.28; g.beginPath(); g.arc(Math.cos(b) * s * 0.3, Math.sin(b) * s * 0.3, 1.7, 0, 7); g.fill(); }
    g.restore();
  });
  // el fondo transparente hereda el rosa para que los mipmaps no oscurezcan los bordes
  const im = g.getImageData(0, 0, N, N), d = im.data;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 128) { d[i] = 235; d[i + 1] = 185; d[i + 2] = 200; d[i + 3] = 0; } else d[i + 3] = 255;
  const t = new THREE.DataTexture(new Uint8Array(d.buffer.slice(0)), N, N);
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Un cerezo ya crecido: madera, hojas de cerca y de lejos, y el centro y radio de su copa. */
interface Grown { wood: THREE.BufferGeometry; near: THREE.BufferGeometry; far: THREE.BufferGeometry; c: THREE.Vector3; rad: number }
type Buffers = { p: number[]; n: number[]; uv: number[]; i: number[] };
type Tramo = [punto: THREE.Vector3, direccion: THREE.Vector3];

function growTree(seed: number): Grown {
  const rng = mulberry(seed), W: Buffers = { p: [], n: [], uv: [], i: [] };
  const tips: [punta: THREE.Vector3, racimo: THREE.Vector3][] = [];
  const end0 = (pts: Tramo[]) => pts[pts.length - 1][0];
  const branch = (p: THREE.Vector3, d: THREE.Vector3, r: number, len: number, depth: number, cluster = p) => {
    const segs = depth < 2 ? 6 : 3, sides = depth < 2 ? 11 : depth < 4 ? 6 : 4;
    const base = W.p.length / 3, pts: Tramo[] = [];
    const q = p.clone(), dir = d.clone();
    const r1 = r * (depth ? 0.62 : 0.66);
    for (let s = 0; s <= segs; s++) {
      const f = s / segs, side = V(1, 0, 0).cross(dir).normalize(), up = dir.clone().cross(side);
      let R = lerp(r, r1, f);
      if (!depth) R *= 1 + 0.85 * Math.exp(-f * 7); // raíces que abren la base
      for (let k = 0; k <= sides; k++) {
        const a = (k / sides) * Math.PI * 2, bump = depth ? 1 : 1 + 0.13 * Math.sin(a * 5 + seed) * Math.exp(-f * 2.5);
        const n = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a));
        W.p.push(q.x + n.x * R * bump, q.y + n.y * R * bump, q.z + n.z * R * bump);
        W.n.push(n.x, n.y, n.z);
        W.uv.push((k / sides) * Math.max(1, Math.round(R * 14)), q.y * 1.4 + f);
      }
      pts.push([q.clone(), dir.clone()]);
      dir.add(V(rng() - 0.5, (rng() - 0.35) * (depth < 3 ? 0.5 : 0.25), rng() - 0.5).multiplyScalar(depth ? 0.34 : 0.22)).normalize();
      q.addScaledVector(dir, len / segs);
    }
    for (let s = 0; s < segs; s++) for (let k = 0; k < sides; k++) {
      const a = base + s * (sides + 1) + k, b = a + 1, c = a + sides + 1;
      W.i.push(a, c, b, b, c, c + 1);
    }
    if (depth >= 4) { const cl = depth === 4 ? end0(pts) : cluster; for (const [pt] of pts.slice(1)) tips.push([pt, cl]); cluster = cl; }
    if (depth >= 6) return;
    const kids = depth === 0 ? 4 : depth < 3 ? 3 : 2, ph = rng() * 6.28, end = pts[segs];
    for (let k = 0; k < kids; k++) {
      const a = ph + (k / kids) * 6.28 + (rng() - 0.5) * 0.7, sp = depth === 0 ? 0.85 + rng() * 0.25 : 0.45 + rng() * 0.45;
      const side = V(1, 0, 0).cross(end[1]).normalize(), up = end[1].clone().cross(side);
      const nd = end[1].clone().multiplyScalar(Math.cos(sp)).addScaledVector(side, Math.sin(sp) * Math.cos(a)).addScaledVector(up, Math.sin(sp) * Math.sin(a));
      nd.y = lerp(nd.y, 0.25, depth > 1 ? 0.25 : 0.05);
      const from = k && depth && rng() < 0.4 ? pts[segs - 1][0] : end[0];
      branch(from, nd.normalize(), r1 * lerp(0.68, 0.92, rng()), len * lerp(0.68, 0.86, rng()), depth + 1, cluster);
    }
  };
  branch(V(0, -0.25, 0), V(0.1, 1, 0.05).normalize(), 0.3, 1.9, 0);
  const wood = new THREE.BufferGeometry();
  wood.setAttribute('position', new THREE.Float32BufferAttribute(W.p, 3));
  wood.setAttribute('normal', new THREE.Float32BufferAttribute(W.n, 3));
  wood.setAttribute('uv', new THREE.Float32BufferAttribute(W.uv, 2));
  wood.setIndex(W.i);

  const c = V();
  tips.forEach(([t]) => c.add(t));
  c.divideScalar(tips.length);
  let rad = 0;
  tips.forEach(([t]) => (rad = Math.max(rad, t.distanceTo(c))));
  const cards = (count: number, size: number) => {
    const L: Buffers & { a: number[] } = { p: [], n: [], uv: [], a: [], i: [] };
    for (let k = 0; k < count; k++) {
      const [t, cl] = tips[Math.floor(rng() * tips.length)], o = V(rng() - 0.5, rng() - 0.5, rng() - 0.5).multiplyScalar(0.55).add(t);
      const s = size * lerp(0.7, 1.25, rng());
      const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rng() * 6.28, rng() * 6.28, rng() * 6.28));
      const out = o.clone().sub(c), dep = Math.min(1, out.length() / rad), nn = out.clone().normalize();
      // cada racimo es su propia nube: luz arriba y afuera, sombra adentro
      const lump = o.clone().sub(cl), ll = Math.min(1, lump.length() / 0.95), under = Math.max(0, Math.min(1, 0.5 + lump.y / 1.3));
      const b = L.p.length / 3, rn = rng();
      for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const q = V(x * s * 0.5, y * s * 0.5, 0).applyMatrix4(m).add(o);
        const n = q.clone().sub(cl).normalize().multiplyScalar(0.75).add(V(0, 0, 0.3).applyMatrix4(m)).add(nn.clone().multiplyScalar(0.45)).normalize();
        L.p.push(q.x, q.y, q.z); L.n.push(n.x, n.y, n.z); L.uv.push(x * 0.5 + 0.5, y * 0.5 + 0.5);
        L.a.push(lerp(0.4, 1, dep * dep) * lerp(0.35, 1, under) * lerp(0.6, 1, ll), rn);
      }
      L.i.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(L.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(L.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(L.uv, 2));
    g.setAttribute('aA', new THREE.Float32BufferAttribute(L.a, 2));
    g.setIndex(L.i);
    return g;
  };
  return { wood, near: cards(4400, 0.52), far: cards(900, 0.95), c, rad };
}

const HEAD = /* glsl */ `
${COMMON}
varying vec3 vW, vN; varying vec2 vUv; varying vec2 vA; varying float vSh;`;
const VERT = (leaf: boolean) => /* glsl */ `${HEAD}
${leaf ? 'attribute vec2 aA;' : ''}
void main(){
  vec4 w = modelMatrix*vec4(position,1.); vec3 o = modelMatrix[3].xyz;
  float h = max(0.,position.y-1.5);
  vec2 wd = windAt(w.xz, ${leaf ? 'aA.y' : '.5'});
  w.xz += wd*h*h*.0035;
  ${leaf ? 'w.xyz += .05*vec3(sin(uTime*2.3+aA.y*60.),sin(uTime*3.1+aA.y*90.),cos(uTime*2.7+aA.y*30.))*(.3+length(wd)); vA = aA;' : 'vA = vec2(1.);'}
  vW=w.xyz; vN=normalize(mat3(modelMatrix)*normal); vUv=uv; vSh=cloudShade(w.xz);
  gl_Position=projectionMatrix*viewMatrix*w;
}`;
const LEAF = /* glsl */ `${HEAD}
uniform sampler2D uB; uniform float uCodeGain;
void main(){
  float dist = distance(vW,uCam); vec4 t = texture(uB,vUv);
  if(t.a < mix(.5,.28,smoothstep(12.,60.,dist))) discard;
  vec3 N=normalize(vN), V=normalize(uCam-vW); vec3 alb=t.rgb*mix(vec3(1.,.90,.93),vec3(1.05),vA.y);
  float ao=vA.x, nl=dot(N,uSunDir), vl=max(dot(-V,uSunDir),0.);
  vec3 L=uSunCol*vSh; float inner=smoothstep(.15,.9,ao);
  vec3 c=alb*(L*max(0.,(nl+.35)/1.35)*inner+ambient(N)*mix(.35,1.,ao)*1.05);
  c+=alb*vec3(1.1,.82,.84)*L*(.24+.95*pow(vl,3.))*mix(.25,1.,ao)*.75;
  float ca=codeAmt(vW);
  if(ca>.001){ float x=texture(uCodeTex,vUv*vec2(.14,.12)+vA.y*7.).r; float g=mix(smoothstep(.2,.6,x),.45,smoothstep(8.,30.,dist)); if(g<.1&&ca>.5) discard; c=mix(c,vec3(1.,.42,.62)*g*uCodeGain*ao,ca); }
  gl_FragColor=vec4(applyFog(c,vW),1.);
}`;
const WOOD = /* glsl */ `${HEAD}
uniform float uCodeGain;
void main(){
  vec3 N=normalize(vN),V=normalize(uCam-vW);
  float a=texture(uNoise,vec2(vUv.x*.16,vUv.y*.045)).r, b=texture(uNoise,vec2(vUv.x*.05,vUv.y*.35)).b, d=texture(uNoise,vUv*vec2(.5,.12)).b;
  float hgt=(a*.8+b*.5+d*.35)*.035; vec3 dx=dFdx(vW),dy=dFdy(vW),r1=cross(dy,N),r2=cross(N,dx); float det=dot(dx,r1);
  if(abs(det)>1e-18) N=normalize(N-(dFdx(hgt)*r1+dFdy(hgt)*r2)/det*.8);
  vec3 alb=mix(S(.20,.15,.13),S(.47,.38,.33),a*.7+b*.35); alb=mix(alb,S(.34,.38,.20),smoothstep(.55,.75,texture(uNoise,vUv*.13).g)*.5);
  float sh=vSh*mapShadow(vW,.004); float nl=max(dot(N,uSunDir),0.);
  vec3 c=alb*(uSunCol*sh*nl+ambient(N)*.62)+uSunCol*sh*ggx(N,V,uSunDir,.55)*.3;
  float ca=codeAmt(vW);
  if(ca>.001){ float x=texture(uCodeTex,vUv*vec2(.09,.10)).r; c=mix(c,vec3(.9,.65,.4)*x*uCodeGain*.7,ca); }
  gl_FragColor=vec4(applyFog(c,vW),1.);
}`;

/** Una de las cuatro copias periódicas de un cerezo, con sus mallas. */
interface Copy {
  t: Tree; g: Grown; s: number; ox: number; oz: number;
  wood: THREE.Mesh; near: THREE.Mesh; far: THREE.Mesh; sh: [leaf: THREE.Mesh, wood: THREE.Mesh];
}

export class Trees {
  /** Hasta cuántos metros un árbol lleva todas sus hojas. */
  near = 75;
  private readonly items: Copy[] = [];

  constructor(private readonly U: Uniforms, scene: THREE.Scene, shadowScene: THREE.Scene) {
    const uni = { ...U, uB: { value: blossomTexture() } };
    const leafM = new THREE.ShaderMaterial({ vertexShader: VERT(true), fragmentShader: LEAF, uniforms: uni, side: THREE.DoubleSide });
    const woodM = new THREE.ShaderMaterial({ vertexShader: VERT(false), fragmentShader: WOOD, uniforms: uni });
    const shLeaf = new THREE.ShaderMaterial({ vertexShader: VERT(true), fragmentShader: 'varying vec2 vUv; uniform sampler2D uB; void main(){ if(texture(uB,vUv).a<.5) discard; gl_FragColor=vec4(1.); }', uniforms: uni, side: THREE.DoubleSide });
    const shWood = new THREE.ShaderMaterial({ vertexShader: VERT(false), fragmentShader: 'void main(){ gl_FragColor=vec4(1.); }', uniforms: uni });
    for (const t of TREES) {
      const g = growTree(t.seed), s = t.s * 1.12;
      for (const [ox, oz] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const mk = (geo: THREE.BufferGeometry, mat: THREE.Material, sc: THREE.Scene) => { const m = new THREE.Mesh(geo, mat); m.scale.setScalar(s); sc.add(m); return m; };
        this.items.push({ t, g, s, ox, oz, wood: mk(g.wood, woodM, scene), near: mk(g.near, leafM, scene), far: mk(g.far, leafM, scene), sh: [mk(g.near, shLeaf, shadowScene), mk(g.wood, shWood, shadowScene)] });
      }
    }
  }

  update(p: THREE.Vector3): void {
    const near: [d: number, x: number, y: number, z: number, r: number][] = [];
    for (const i of this.items) {
      // las cuatro copias periódicas más cercanas
      const kx = Math.floor((p.x - i.t.x) / TILE) + i.ox, kz = Math.floor((p.z - i.t.z) / TILE) + i.oz;
      const x = i.t.x + kx * TILE, z = i.t.z + kz * TILE, y = heightAt(x, z), d = Math.hypot(x - p.x, z - p.z);
      for (const m of [i.wood, i.near, i.far, ...i.sh]) m.position.set(x, y, z);
      i.wood.visible = d < 230;
      i.near.visible = d < this.near;
      i.far.visible = d >= this.near && d < 480;
      i.sh[0].visible = i.sh[1].visible = d < 40;
      near.push([d, x + i.g.c.x * i.s, y + i.g.c.y * i.s, z + i.g.c.z * i.s, i.g.rad * i.s * 0.92]);
    }
    near.sort((a, b) => a[0] - b[0]);
    this.U.uTrees.value.forEach((v, k) => v.set(near[k][1], near[k][2], near[k][3], near[k][4]));
  }
}
