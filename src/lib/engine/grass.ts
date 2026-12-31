// Pasto: un parche de briznas instanciado alrededor de la cámara. Al alejarse, las briznas
// se van retirando y las que quedan se ensanchan, así no hay saltos entre niveles.
import * as THREE from 'three';
import { COMMON } from './glsl.ts';
import { heightAt } from './field.ts';
import { mulberry, hash2 } from './noise.ts';
import type { Uniforms } from './types.ts';

const CELL = 4;
const KEEP = (d: number) => 1 / (1 + Math.pow(d / 7, 1.65));
const RINGS = [{ d: 0, seg: 4 }, { d: 5, seg: 3 }, { d: 12, seg: 2 }, { d: 26, seg: 1 }];

const VERT = /* glsl */ `
${COMMON}
attribute vec4 aB; attribute vec3 iC;
centroid varying vec3 vW, vN, vL, vA; centroid varying vec4 vK;
void main(){
  vec2 r = position.xz; float t = position.y;
  if(iC.z<.25) r = r.yx; else if(iC.z<.5) r.x = 4.-r.x; else if(iC.z<.75) r = 4.-r;
  vec2 w = iC.xy+r;
  vec4 g = ground(w);
  float dist = length(vec3(w.x,g.x,w.y)-uCam);
  float keep = 1./(1.+pow(dist/7.,1.65));
  float alive = smoothstep(0.,.10, keep*1.12-aB.y);
  alive *= smoothstep(uReach.x*1.04,uReach.x*.8,dist);
  if(alive<=0.){ gl_Position = vec4(2.,2.,2.,1.); return; }
  vec4 f = textureLod(uField, w/TILE, 0.);
  float s = fract(h21(w*13.7)+aB.z), s2 = aB.w;
  float spike = step(.982,s2)*step(.3,f.r); // gramíneas con espiga
  float H = (.15+.31*f.r)*(.62+.62*s)*mix(1.,1.75,spike)*alive*step(.04,f.r);
  H *= mix(.4,1.,step(f.b,.75));
  float a = s*39.; vec2 dir = vec2(cos(a),sin(a));
  float lean = (.18+.75*s2*s2)*H*mix(1.,.3,spike);
  vec2 wd = windAt(w,s)*mix(.22,.42,s2)*H/.45 + pushAt(w,g.x)*min(1.,H*2.4);
  vec2 off = dir*lean*t*t + wd*t*t;
  float y = H*t - dot(off,off)*.45/max(H,.05);
  vec3 p = vec3(w.x+off.x, g.x-.015+max(y,.002), w.y+off.y);
  vec3 V = normalize(uCam-p);
  vec2 side = normalize(mix(vec2(-dir.y,dir.x), vec2(-V.z,V.x)*sign(dot(vec2(-V.z,V.x),vec2(-dir.y,dir.x))+1e-4), .45));
  float wd0 = mix(.0062,.0105,aB.z)*uReach.z/pow(keep,.66);
  wd0 = max(wd0, dist*uPix*2.1);
  float prof = mix(pow(1.-t,.65)*(.75+.5*t), .32+1.5*smoothstep(.70,.82,t)*smoothstep(1.,.88,t), spike);
  p.xz += side*aB.x*wd0*prof*.5;
  vec3 bn = normalize(vec3(dir.x, .55, dir.y)); bn.xz += side*aB.x*.55;
  vN = normalize(mix(bn, g.yzw, mix(.35,.85,smoothstep(4.,40.,dist))));
  vW = p;
  float sh = cloudShade(w)*treeShade(p);
  if(dist<uReach.w*.77) sh *= mapShadow1(p+vec3(0.,.02,0.), .0016);
  vL = uSunCol*sh;
  vA = ambient(vN);
  float hue = textureLod(uNoise, w/37., 0.).g;
  vK = vec4(t, s, f.g*.65+hue*.45, spike*smoothstep(.62,.72,t));
  gl_Position = projectionMatrix*viewMatrix*vec4(p,1.);
}`;

export const GRASS_COLOR = /* glsl */ `
vec3 grassColor(float dry, float s){
  vec3 c = mix(S(.24,.38,.11), S(.46,.53,.19), clamp(dry*1.15-.1,0.,1.));
  c = mix(c, S(.17,.33,.13), smoothstep(.55,.0,s)*.5);
  return mix(c, S(.66,.58,.33), smoothstep(.86,.98,s)*.75);
}`;

const FRAG = /* glsl */ `
${COMMON}
${GRASS_COLOR}
uniform float uCodeGain;
centroid varying vec3 vW, vN, vL, vA; centroid varying vec4 vK;
void main(){
  float t = vK.x;
  vec3 N = normalize(vN), V = normalize(uCam-vW);
  vec3 alb = grassColor(vK.z, vK.y);
  alb = mix(alb*.8, alb*1.12+vec3(.012,.010,0.), t); alb = mix(alb, S(.72,.60,.38), vK.w*.8);
  float ao = mix(.24,1.,smoothstep(0.,.8,t));
  float nl = dot(N,uSunDir), vl = max(dot(-V,uSunDir),0.);
  vec3 c = alb*(vL*max(0.,(nl+.25)/1.25)*mix(.25,1.,t) + vA*ao);
  c += alb*vec3(1.35,1.25,.55)*vL*(.30+1.25*pow(vl,4.))*smoothstep(.05,.9,t)*.62;
  c += vL*ggx(N,V,uSunDir,.38)*.55*t;
  float ca = codeAmt(vW);
  if(ca>.001){
    float tx = texture(uCodeTex, vec2(t*.10+vK.y*7., floor(vK.y*640.)/64.+.004)).r;
    c = mix(c, S(.20,.75,.38)*(.03+.38*t*t)*mix(tx*1.6,.6,smoothstep(2.,8.,distance(vW,uCam)))*uCodeGain*.45, ca);
  }
  c += vec3(.35,1.,.6)*codeEdge(vW)*uCodeGain*.35*t;
  gl_FragColor = vec4(applyFog(c,vW),1.);
}`;

interface Ring {
  geo: THREE.InstancedBufferGeometry;
  ic: THREE.InstancedBufferAttribute;
  mesh: THREE.Mesh;
  blades: number;
  /** Índices que ocupa cada brizna. */
  per: number;
}

export class Grass {
  private readonly mat: THREE.ShaderMaterial;
  private readonly frustum = new THREE.Frustum();
  private readonly m = new THREE.Matrix4();
  private lods: Ring[] = [];
  private radius = 0;
  private perM2 = 0;

  constructor(U: Uniforms, private readonly scene: THREE.Scene) {
    this.mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: U, side: THREE.DoubleSide });
  }

  private build(perM2: number): void {
    const { scene, mat } = this;
    for (const l of this.lods) { scene.remove(l.mesh); l.geo.dispose(); }
    this.perM2 = perM2;
    const n = Math.round(perM2 * CELL * CELL);
    const rng = mulberry(77);
    const seeds = Array.from({ length: n }, () => [rng() * CELL, rng() * CELL, rng(), rng()]);
    this.lods = RINGS.map(({ d, seg }) => {
      const count = Math.min(n, Math.ceil(n * KEEP(d) * 1.14));
      const pos: number[] = [], b: number[] = [], idx: number[] = [];
      for (let i = 0; i < count; i++) {
        const [x, z, s, s2] = seeds[i], f = i / n, base = pos.length / 3;
        for (let j = 0; j < seg; j++) {
          const t = Math.pow(j / seg, 0.9);
          pos.push(x, t, z, x, t, z);
          b.push(-1, f, s, s2, 1, f, s, s2);
          const k = base + j * 2;
          if (j < seg - 1) idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
          else idx.push(k, k + 1, k + 2);
        }
        pos.push(x, 1, z);
        b.push(0, f, s, s2);
      }
      const geo = new THREE.InstancedBufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('aB', new THREE.Float32BufferAttribute(b, 4));
      geo.setIndex(idx);
      const ic = new THREE.InstancedBufferAttribute(new Float32Array(2800 * 3), 3).setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute('iC', ic);
      geo.instanceCount = 0;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      scene.add(mesh);
      return { geo, ic, mesh, blades: count, per: idx.length / count };
    });
  }

  /** Alcance en metros y briznas que se dibujan (1 = 200 por m²; más de 1 rehace las mallas). */
  setQuality(radius: number, frac: number): void {
    this.radius = radius;
    const perM2 = 200 * Math.max(1, frac);
    if (perM2 !== this.perM2) this.build(perM2);
    frac = Math.min(1, frac);
    for (const l of this.lods) l.geo.setDrawRange(0, Math.round(l.blades * frac) * l.per);
  }

  update(camera: THREE.Camera): void {
    const p = camera.position, R = this.radius;
    this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.m);
    const vis: [d: number, lod: number, cx: number, cz: number][] = [], sph = new THREE.Sphere(undefined, 3.3);
    const lift = Math.max(0, p.y - heightAt(p.x, p.z) - 2);
    for (let cz = Math.floor((p.z - R) / CELL); cz <= (p.z + R) / CELL; cz++)
      for (let cx = Math.floor((p.x - R) / CELL); cx <= (p.x + R) / CELL; cx++) {
        const x = (cx + 0.5) * CELL, z = (cz + 0.5) * CELL;
        const d = Math.hypot(x - p.x, z - p.z);
        if (d > R) continue;
        sph.center.set(x, heightAt(x, z) + 0.3, z);
        if (!this.frustum.intersectsSphere(sph)) continue;
        const e = Math.hypot(Math.max(0, d - 2.9), lift);
        const q = e < RINGS[1].d ? 0 : e < RINGS[2].d ? 1 : e < RINGS[3].d ? 2 : 3;
        vis.push([d, q, cx, cz]);
      }
    vis.sort((a, b) => a[0] - b[0]); // de cerca a lejos: la profundidad descarta lo tapado
    const n = [0, 0, 0, 0];
    for (const [, q, cx, cz] of vis) this.lods[q].ic.array.set([cx * CELL, cz * CELL, hash2(cx, cz, 5)], n[q]++ * 3);
    this.lods.forEach((l, q) => {
      l.geo.instanceCount = n[q];
      l.mesh.visible = n[q] > 0;
      l.ic.clearUpdateRanges();
      l.ic.addUpdateRange(0, n[q] * 3);
      l.ic.needsUpdate = true;
    });
  }
}
