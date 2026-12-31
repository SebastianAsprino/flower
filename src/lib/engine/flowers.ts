// Siembra: decide qué flor crece dónde y dibuja miles por instanciado en cuatro niveles de detalle.
import * as THREE from 'three';
import { COMMON } from './glsl.ts';
import { densityAt, heightAt } from './field.ts';
import { grow, type Porte } from './botany.ts';
import { hash2, mulberry } from './noise.ts';
import { SPECIES } from './species.ts';
import type { Perfil } from './quality.ts';
import type { Uniforms } from './types.ts';

const CELL = 8;
const MAX = [220, 2200, 9000, 26000];
const SCALE = [1.3, 1.25, 1.45, 1.0, 1.45, 1.2];

const VERT = /* glsl */ `
${COMMON}
attribute vec4 aPart, iA, iB; // iA: xyz, giro · iB: escala, semilla, inclinación, nacimiento
uniform float uH, uHeadR; uniform vec2 uHead;
centroid varying vec3 vW, vN; centroid varying vec2 vUv; varying vec3 vP; varying vec2 vSeed; varying float vSh;
void main(){
  vec3 p = position, n = normal; float seed = iB.y;
  float headK = aPart.w;
  float born = iB.w < 0. ? 10. : max(uTime-iB.w, 0.);
  float gS = 1.-pow(1.-clamp(born/1.6,0.,1.),3.);
  float gB = smoothstep(1.0,3.2,born); gB = gB*(1.+.18*sin(gB*PI));
  // cada corola es distinta: apertura, asimetría y tamaño propios
  if(headK>.5 && uHeadR<.09){
    vec3 c = vec3(uHead.x,uHead.y,0.), q = p-c;
    float o = (h11(seed*91.7)-.5);
    vec3 k = vec3(4.,3.,5.)/uHeadR;
    q += uHeadR*.085*sin(q.zxy*k*.55 + seed*vec3(37.,61.,83.));
    q.xz *= 1.+o*.34; q.y *= 1.-o*.38;
    q *= mix(.82,1.12,h11(seed*17.3+.3))*max(gB,.03);
    p = c+q;
  }
  p.y *= mix(.8,1.18,h11(seed*7.1))*gS; p.xz *= mix(.3,1.,gS);
  p.y *= 1.+.13*uStage.z*smoothstep(uStage.w,uStage.w*.35,distance(iA.xz,uStage.xy))*(.4+h11(seed*5.3)); // cerca de un grupo, las flores también bailan
  float cr = cos(iA.w), sr = sin(iA.w);
  mat2 R = mat2(cr,sr,-sr,cr);
  p.xz = R*p.xz; n.xz = R*n.xz;
  p *= iB.x;
  float h = clamp(p.y/(uH*iB.x),0.,1.4);
  float la = seed*77.;
  vec2 bend = vec2(cos(la),sin(la))*iB.z + windAt(iA.xz,seed)*.17*(uH*iB.x/.55) + pushAt(iA.xz,iA.y);
  float h2 = h*h*(1.3-.3*h);
  p.xz += bend*h2; p.y -= dot(bend,bend)*h2*.55/(uH*iB.x);
  n = normalize(n + vec3(bend.x,0.,bend.y)*h*.5*n.y - vec3(0.,dot(bend,n.xz)*h*.8,0.));
  p *= smoothstep(uReach.y*1.04,uReach.y*.84,distance(iA.xz,uCam.xz));
  vec3 w = iA.xyz+p;
  vW = w; vN = n; vUv = uv; vP = aPart.xyz; vSeed = vec2(seed, h);
  vSh = cloudShade(iA.xz)*treeShade(w);
  gl_Position = projectionMatrix*viewMatrix*vec4(w,1.);
}`;

const FRAG = /* glsl */ `
${COMMON}
centroid varying vec3 vW, vN; centroid varying vec2 vUv; varying vec3 vP; varying vec2 vSeed; varying float vSh;
void main(){
  vec3 N = normalize(vN); if(!gl_FrontFacing) N = -N;
  vec3 V = uCam-vW; float dist = length(V); V /= dist;
  float seed = vSeed.x, u = vUv.x*2.-1., v = vUv.y, rnd = vP.z, ao = vP.y;
  float type = floor(vP.x+.5);
  vec3 alb, tr; float rough=.55, spec=.35, sheen=0., tk=0.;
  // venas: ruido muy estirado a lo largo del pétalo
  float fx = u*mix(.35,1.,v);
  float vein = texture(uNoise, vec2(fx*.42+rnd*3.7+seed*5., v*.05+rnd)).b;
  float fine = texture(uNoise, vec2(fx*1.7+rnd, v*.16+seed)).b;
  float mott = texture(uNoise, vec2(vUv*.21+rnd*2.+seed*3.)).r;
  float s1 = h11(seed*431.7), s2 = h11(seed*97.13+2.), s3 = h11(seed*13.7+7.);
  if(type<.5){
    #if SPECIES==0
      vec3 base, edge, deep;
      if(s1<.5){ base=S(.93,.50,.60); edge=S(.98,.74,.78); deep=S(.80,.16,.33); }
      else if(s1<.74){ base=S(.96,.92,.86); edge=S(.98,.96,.93); deep=S(.93,.79,.58); }
      else if(s1<.9){ base=S(.66,.035,.08); edge=S(.74,.07,.12); deep=S(.34,.0,.03); }
      else { base=S(.98,.71,.50); edge=S(.99,.80,.68); deep=S(.93,.42,.22); }
      alb = mix(deep, base, smoothstep(0.,.62,v)); alb = mix(alb, edge, smoothstep(.62,1.,v)*.75);
      alb *= .86+.28*vein; alb = mix(alb, alb*vec3(.93,.80,.72), smoothstep(.72,.95,mott)*.5);
      // interreflexión: entre pétalos la luz rebota y satura el color
      alb = mix(alb*alb*1.15+deep*.12, alb, smoothstep(.1,.75,ao));
      tr = mix(deep,base,.55)*1.0; sheen=.30; rough=.62; spec=.25; tk=.55;
    #elif SPECIES==1
      vec3 red = mix(S(.93,.10,.035), S(.96,.24,.05), s2*s2);
      alb = red*(.72+.42*vein)*(.86+.28*fine);
      float blot = smoothstep(.30,.17,v+(fine-.5)*.09+abs(u)*.10)*step(.35,s3);
      alb = mix(alb, S(.07,.02,.07), blot);
      tr = mix(red*vec3(1.25,.8,.6), vec3(.01), blot); rough=.42; spec=.45; tk=1.15;
    #elif SPECIES==2
      alb = mix(S(.80,.84,.72), S(.965,.96,.95), smoothstep(0.,.35,v))*(.88+.18*vein);
      alb *= .95+.07*cos(u*12.); tr = S(.93,.92,.80)*.8; rough=.6; tk=.7;
    #elif SPECIES==3
      vec3 a = mix(S(.42,.30,.72), S(.62,.46,.86), rnd); alb = mix(S(.34,.26,.50), a, smoothstep(.1,.6,v))*(.8+.35*s2);
      tr = S(.55,.36,.82)*.7; tk=.6; rough=.7;
    #elif SPECIES==4
      alb = mix(S(.30,.20,.72), mix(S(.16,.27,.86),S(.28,.40,.93),s2), smoothstep(.1,.7,v))*(.78+.4*vein);
      tr = S(.24,.32,.95)*.8; tk=.8;
    #else
      vec3 c = s1<.48?S(.92,.42,.68):(s1<.72?S(.80,.13,.42):S(.96,.90,.93));
      alb = mix(c*mix(vec3(1.),vec3(.72,.38,.55),step(s1,.72)), c, smoothstep(.02,.38,v))*(.80+.36*vein);
      alb *= .92+.1*cos(u*15.); tr = c*.95; tk=.95; rough=.5;
    #endif
  } else if(type<1.5){
    vec3 g1=S(.22,.36,.12), g2=S(.44,.55,.22);
    #if SPECIES==3
      g1=S(.36,.44,.30); g2=S(.55,.62,.45);
    #elif SPECIES==4
      g1=S(.32,.42,.30); g2=S(.50,.58,.42);
    #elif SPECIES==0
      g1=S(.13,.27,.10); g2=S(.30,.44,.16);
    #endif
    alb = mix(g1,g2,clamp(.25+.5*s2+.35*rnd-.1,0.,1.))*(.72+.45*mott);
    float mid = 1.-smoothstep(.0,.09,abs(u)); float side = abs(fract(v*7.-abs(u)*1.6)-.5);
    alb *= 1.+.25*mid + .16*smoothstep(.12,.0,side)*step(.02,1.-mid);
    alb = mix(alb, S(.55,.50,.25), smoothstep(.72,.98,mott+v*.15)*.35);
    tr = S(.50,.66,.12)*.55; rough=.42; spec=.6; tk=.7;
    #if SPECIES==4
      if(rnd>.85&&rnd<.95){ float sc = abs(fract(v*5.+floor(vUv.x*12.)*.5)-.5)*2.; alb *= mix(.45,1.1,sc); }
    #endif
  } else {
    tr=vec3(.0);
    #if SPECIES==0
      alb=S(.8,.6,.2);
    #elif SPECIES==1
      alb = rnd>.5 ? S(.10,.07,.12) : mix(S(.42,.50,.28),S(.16,.18,.12),step(.6,fract(vUv.x*9.))*.7);
    #elif SPECIES==4
      alb = mix(S(.38,.12,.55),S(.62,.34,.80),v)*(.7+.5*rnd); tr=S(.5,.2,.8)*.5; tk=.5;
    #else
      // disco: florecillas en espiral de Fermat
      vec2 q = vec2(vUv.x*34., v*9.); q.x += floor(q.y)*.5; vec2 f = fract(q)-.5;
      float b = smoothstep(.55,.12,length(f)); float far = smoothstep(1.2,4.,dist);
      b = mix(b,.7,far);
      alb = mix(S(.62,.34,.02), S(.98,.78,.10), b)*(.75+.3*v); alb = mix(alb, S(.72,.60,.10), smoothstep(.7,1.,v)*.5);
      N = normalize(N+ (1.-far)*.5*vec3(f.x,0.,f.y));
    #endif
  }
  #ifdef NEAR
    // relieve fino a partir de las venas
    float hgt = (vein*.7+fine*.45)*.0011;
    vec3 dx=dFdx(vW), dy=dFdy(vW); vec3 r1=cross(dy,N), r2=cross(N,dx); float det=dot(dx,r1);
    vec3 gr = sign(det)*(dFdx(hgt)*r1+dFdy(hgt)*r2);
    if(abs(det)>1e-18) N = normalize(N - gr/abs(det)*smoothstep(3.,.8,dist));
  #endif
  // estilo macro: el pasto alrededor también tapa el cielo
  float low = mix(.32,1.,smoothstep(0.,.75,vSeed.y));
  #if LOD>=2
    float sh = vSh;
  #elif LOD==1
    float sh = vSh*mapShadow1(vW, .0011);
  #else
    float sh = vSh*mapShadow(vW, .0009);
  #endif
  vec3 L = uSunCol*sh;
  float nl = dot(N,uSunDir), vl = max(dot(-V,uSunDir),0.);
  float wrap = max(0.,(nl+.22)/1.22); 
  float back = max(0.,(-nl+.30)/1.30);
  vec3 c = alb*(L*wrap*mix(.45,1.,ao) + ambient(N)*ao*low);
  c += tr*L*tk*back*(.42+.95*pow(vl,3.))*mix(.35,1.,ao);
  c += tr*tk*.22*ambient(-N)*ao*low;
  c += L*spec*ggx(N,V,uSunDir,rough)*mix(.3,1.,ao);
  c += alb*sheen*pow(1.-max(dot(N,V),0.),3.)*(ambient(N)+L*max(nl,0.))*ao;
  float ca = codeAmt(vW);
  if(ca>.001){
    vec2 q = type<.5 ? vec2(vUv.x*.10, v*.075) : vec2(v*.30, vUv.x*.024);
    #if SPECIES==3
      q = vec2(vUv.x*.03,v*.05);
    #endif
    float t = texture(uCodeTex, q+floor(vec2(seed*64.,rnd*64.+seed*640.))/64.).r;
    float far = smoothstep(2.,7.,dist);
    float g = mix(smoothstep(.25,.6,t), .75, far);
    if(g<.12 && ca>.5 && (type>.5 || fract(rnd*7.3)<.45)) discard; // unos pétalos son solo letras; otros, tinta oscura
    g = max(g, .035);
    vec3 key = type<.5 ? max(alb,tr*.6) : (type<1.5?S(.35,.85,.45)*.5:S(1.,.8,.3));
    key = key/max(max(key.r,key.g),max(key.b,.05));
    c = mix(c, key*g*mix(.35,1.,ao)*uCodeGain*1.7, ca);
  }
  c += vec3(.35,1.,.6)*codeEdge(vW)*uCodeGain*.6;
  gl_FragColor = vec4(applyFog(c,vW),1.);
}`;

/** Un nivel de detalle de una especie: su malla, su sombra y lo que cambia por flor (iA, iB en el shader). */
interface Lod {
  geo: THREE.InstancedBufferGeometry;
  n: number;
  mesh: THREE.Mesh;
  sm: THREE.Mesh | null;
  a: THREE.InstancedBufferAttribute;
  b: THREE.InstancedBufferAttribute;
}
type Planta = Porte & { lods: Lod[] };
/** Lista plana de flores, ocho números por cada una: x, y, z, giro, escala, semilla, inclinación, nacimiento. */
type Lista = ArrayLike<number>;

/** Reserva lugar para `max` flores en una malla. */
function atributos(geo: THREE.InstancedBufferGeometry, max: number): Pick<Lod, 'a' | 'b'> {
  const crear = () => new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage);
  const a = crear(), b = crear();
  geo.setAttribute('iA', a);
  geo.setAttribute('iB', b);
  return { a, b };
}

export class Flowers {
  /** Lo que sembró la persona, por especie. Mismo formato que `Lista`. */
  planted: number[][] = SPECIES.map(() => []);
  dirty = true;
  readonly sp: Planta[];

  private readonly cells = new Map<number, Float32Array[]>();
  private readonly last = new THREE.Vector4(1e9);
  private readonly frustum = new THREE.Frustum();
  private readonly m = new THREE.Matrix4();
  private dir?: THREE.Vector3;
  private tope: number[] = [];
  // alcances en metros; los pone setQuality
  private radius = 78;
  private density = 1;
  private near = 2.4;
  private mid = 7;
  private far = 19;

  constructor(U: Uniforms, scene: THREE.Scene, shadowScene: THREE.Scene) {
    this.sp = SPECIES.map((_, s) => {
      const g = grow(s);
      const lods = g.lods.map((geo, q): Lod => {
        geo.instanceCount = 0;
        const mat = new THREE.ShaderMaterial({
          vertexShader: VERT,
          fragmentShader: `uniform float uCodeGain;\n${FRAG}`,
          uniforms: { ...U, uH: { value: g.H }, uHeadR: { value: g.r }, uHead: { value: new THREE.Vector2(g.headX, g.headY) } },
          defines: { SPECIES: s, LOD: q, ...(q === 0 ? { NEAR: 1 } : {}) },
          side: THREE.DoubleSide,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.frustumCulled = false;
        scene.add(mesh);
        let sm: THREE.Mesh | null = null;
        if (q < 2) {
          const dm = new THREE.ShaderMaterial({
            vertexShader: VERT, fragmentShader: 'void main(){ gl_FragColor = vec4(1.); }',
            uniforms: mat.uniforms, defines: mat.defines, side: THREE.DoubleSide,
          });
          sm = new THREE.Mesh(geo, dm);
          sm.frustumCulled = false;
          shadowScene.add(sm);
        }
        return { geo, n: 0, mesh, sm, ...atributos(geo, 0) }; // setQuality les da su tamaño
      });
      return { ...g, lods };
    });
  }

  setQuality(p: Perfil): void {
    const tope = p.tope ?? MAX;
    if (tope !== this.tope) {
      this.tope = tope;
      for (const sp of this.sp) sp.lods.forEach((l, q) => {
        l.geo.dispose(); // suelta los buffers viejos de la GPU
        Object.assign(l, atributos(l.geo, tope[q]));
      });
    }
    this.radius = p.flores; this.density = p.densidad;
    this.near = p.cerca; this.mid = p.medio; this.far = p.lejos;
    this.dirty = true;
    // los niveles de detalle que este perfil nunca usa no se compilan
    for (const sp of this.sp) sp.lods.forEach((l, q) => { l.mesh.userData.off = (q === 0 && !p.cerca) || (q === 1 && !p.medio); });
  }

  /** Las flores silvestres de una celda, una lista por especie. */
  private cell(cx: number, cz: number): Float32Array[] {
    const key = cx * 100003 + cz;
    const ya = this.cells.get(key);
    if (ya) return ya;
    const rng = mulberry((hash2(cx, cz, 9) * 4294967296) >>> 0);
    const lists: Float32Array[] = [];
    for (let s = 0; s < 6; s++) {
      const out: number[] = [];
      const peak = 10;
      const tries = CELL * CELL * peak;
      for (let i = 0; i < tries; i++) {
        const x = (cx + rng()) * CELL, z = (cz + rng()) * CELL, r = rng() * peak;
        if (r > densityAt(s, x, z)) continue;
        out.push(x, heightAt(x, z) - 0.01, z, rng() * 6.2832, SCALE[s] * (0.78 + 0.45 * rng()), rng(), rng() * 0.12, -1);
      }
      lists.push(new Float32Array(out));
    }
    this.cells.set(key, lists);
    if (this.cells.size > 1600) this.cells.delete(this.cells.keys().next().value!);
    return lists;
  }

  plant(s: number, x: number, z: number, t: number): void {
    const r = Math.random;
    this.planted[s].push(x, heightAt(x, z) - 0.01, z, r() * 6.2832, SCALE[s] * (0.85 + 0.35 * r()), r(), r() * 0.1, t);
    this.dirty = true;
  }

  private push(sp: Planta, q: number, d: Lista, i: number): void {
    const l = sp.lods[q];
    if (l.n >= this.tope[q]) { if (q < 3) this.push(sp, q + 1, d, i); return; } // sin lugar: va con menos detalle
    const o = l.n++ * 4;
    const A = l.a.array, B = l.b.array;
    A[o] = d[i]; A[o + 1] = d[i + 1]; A[o + 2] = d[i + 2]; A[o + 3] = d[i + 3];
    B[o] = d[i + 4]; B[o + 1] = d[i + 5]; B[o + 2] = d[i + 6]; B[o + 3] = d[i + 7];
  }

  update(camera: THREE.Camera): void {
    const p = camera.position, dir = camera.getWorldDirection(new THREE.Vector3());
    const l = this.last;
    if (!this.dirty && Math.hypot(p.x - l.x, p.y - l.y, p.z - l.z) < 0.35 && this.dir && this.dir.dot(dir) > 0.9995) return;
    l.set(p.x, p.y, p.z, 0);
    this.dir = dir;
    this.dirty = false;
    this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.m);
    for (const sp of this.sp) for (const q of sp.lods) q.n = 0;

    const R = this.radius, cc: [d: number, cx: number, cz: number][] = [], c0x = Math.floor((p.x - R) / CELL), c1x = Math.floor((p.x + R) / CELL);
    const c0z = Math.floor((p.z - R) / CELL), c1z = Math.floor((p.z + R) / CELL);
    const sph = new THREE.Sphere();
    for (let cz = c0z; cz <= c1z; cz++)
      for (let cx = c0x; cx <= c1x; cx++) {
        const x = (cx + 0.5) * CELL, z = (cz + 0.5) * CELL, d = Math.hypot(x - p.x, z - p.z);
        if (d > R) continue;
        // margen generoso: lo que queda detrás aún proyecta sombra
        sph.center.set(x, heightAt(x, z) + 0.4, z);
        sph.radius = d < 20 ? 9.5 : 6.6;
        if (!this.frustum.intersectsSphere(sph)) continue;
        cc.push([d, cx, cz]);
      }
    cc.sort((a, b) => a[0] - b[0]);
    for (const [d, cx, cz] of cc) {
      const c = this.cell(cx, cz);
      const keep = Math.min(1, 1.15 - Math.max(0, d - R / 3) / (R * 0.96)) * this.density;
      for (let s = 0; s < 6; s++) {
        const L = c[s], sp = this.sp[s], n = Math.floor((L.length / 8) * keep) * 8;
        for (let i = 0; i < n; i += 8) {
          const e = Math.hypot(L[i] - p.x, L[i + 1] - p.y, L[i + 2] - p.z) * (0.85 + 0.3 * L[i + 5]);
          this.push(sp, e < this.near ? 0 : e < this.mid ? 1 : e < this.far ? 2 : 3, L, i);
        }
      }
    }
    this.planted.forEach((L, s) => {
      for (let i = 0; i < L.length; i += 8) {
        const e = Math.hypot(L[i] - p.x, L[i + 1] - p.y, L[i + 2] - p.z);
        if (e < R) this.push(this.sp[s], e < this.near ? 0 : e < this.mid ? 1 : e < this.far ? 2 : 3, L, i);
      }
    });
    for (const sp of this.sp)
      for (const q of sp.lods) {
        q.geo.instanceCount = q.n;
        q.mesh.visible = q.n > 0;
        if (q.sm) q.sm.visible = q.n > 0;
        for (const at of [q.a, q.b]) {
          at.clearUpdateRanges();
          at.addUpdateRange(0, q.n * 4);
          at.needsUpdate = true;
        }
      }
  }

  /** Flor más cercana al centro de la mirada. */
  lookAt(origin: THREE.Vector3, dir: THREE.Vector3, reach = 2.6): number | null {
    let best: number | null = null, score = 0.16;
    const test = (L: Lista, s: number) => {
      const sp = this.sp[s];
      for (let i = 0; i < L.length; i += 8) {
        const dx = L[i] - origin.x, dz = L[i + 2] - origin.z;
        if (dx * dx + dz * dz > reach * reach) continue;
        const dy = L[i + 1] + sp.headY * L[i + 4] - origin.y;
        const t = dx * dir.x + dy * dir.y + dz * dir.z;
        if (t < 0.15) continue;
        const off = Math.hypot(dx - dir.x * t, dy - dir.y * t, dz - dir.z * t) / Math.sqrt(t);
        if (off < score) { score = off; best = s; }
      }
    };
    const cx = Math.floor(origin.x / CELL), cz = Math.floor(origin.z / CELL);
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) this.cell(cx + i, cz + j).forEach(test);
    this.planted.forEach(test);
    return best;
  }
}
