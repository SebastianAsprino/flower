// El campo: relieve, sendero, árboles y dónde crece cada especie.
import * as THREE from 'three';
import { perlin, fbm, smooth, lerp, clamp, mulberry } from './noise.ts';
import { SEMILLA } from '../config.ts';
import { SPECIES } from './species.ts';

export const TILE = 512;
const HN = 512; // 1 m por texel
const FN = 1024; // 0.5 m por texel
const DN = 256; // 2 m por texel
const TAU = Math.PI * 2;

/** Un cerezo: dónde está, su escala y su semilla. */
export interface Tree { x: number; z: number; s: number; seed: number }
export interface Stage { x: number; z: number }
/** Grupo de bailarinas. `n`: cuántas son · `r`: radio en metros · `stage`: grupo grande junto al sendero. */
export interface Group { x: number; z: number; n: number; r: number; stage: boolean }
/** `clip`: índice en CLIPS · `g`: grupo al que pertenece · `h`: metros de alto · `flip`: espejo · `t`: desfase en segundos. */
export interface Dancer { x: number; z: number; clip: number; g: number; h: number; flip: number; t: number }

// color medio (lineal) de cada especie, para teñir la pradera a lo lejos
const MEAN = [
  [0.72, 0.2, 0.27], [0.72, 0.035, 0.012], [0.75, 0.73, 0.6],
  [0.24, 0.12, 0.52], [0.06, 0.12, 0.62], [0.72, 0.16, 0.42],
];

export const pathZ = (x: number) =>
  13 * Math.sin((TAU * x * 2) / TILE) + 5 * Math.sin((TAU * x * 5) / TILE + 1) + 1.2 * Math.sin((TAU * x * 23) / TILE);

const T = (x: number, off: number, s: number, seed: number): Tree => ({ x, z: pathZ(x) + off, s, seed });
export const TREES = [T(-40, -7.5, 1.12, 3), T(74, 27, 0.9, 7), T(150, -60, 1.0, 12), T(-140, 72, 1.05, 21), T(-215, -95, 0.95, 33)];

// grupos grandes junto al sendero: el primero pasando la loma del cerezo y otro cada 76 m
export const STAGES: Stage[] = [-76, -152, -228, 208, 132].map((x, i) => ({ x, z: pathZ(x) + (i % 2 ? -5.5 : 5) }));

const wrapD = (d: number) => d - TILE * Math.round(d / TILE);
const mod = (a: number, n: number) => ((a % n) + n) % n;

// Las bailarinas, regadas al azar por todo el mapa: muchas solas, otras en parejas o en grupos.
// h: metros de alto
export const CLIPS = [{ id: 'baile', h: 1.15 }, { id: 'giro', h: 0.8 }, { id: 'saludo', h: 0.8 }, { id: 'conejo', h: 0.72 }] as const;
export const { GROUPS, DANCERS } = (() => {
  const rng = mulberry(SEMILLA), GROUPS: Group[] = [], DANCERS: Dancer[] = [];
  const dist = (a: Stage, x: number, z: number) => Math.hypot(wrapD(a.x - x), wrapD(a.z - z));
  const pick = () => { const r = rng(); return r < 0.56 ? 0 : r < 0.76 ? 1 : r < 0.9 ? 2 : 3; };
  const add = (x: number, z: number, n: number, stage = false) => {
    const g = GROUPS.length, r = 0.4 + 0.72 * Math.sqrt(n), main = stage ? 0 : pick(), t = rng() * 60, mine: Dancer[] = [];
    for (let i = 0, k = 0; i < n && k < 400; k++) {
      const a = rng() * TAU, q = n > 1 ? r * Math.sqrt(rng()) : 0, px = x + Math.cos(a) * q, pz = z + Math.sin(a) * q;
      if (Math.abs(wrapD(pz - pathZ(px))) < 1.7 || mine.some((d) => dist(d, px, pz) < 0.95)) continue;
      const clip = rng() < 0.7 ? main : pick();
      // casi todo el grupo va al mismo paso; alguna se pierde
      const d: Dancer = { x: px, z: pz, clip, g, h: CLIPS[clip].h * (0.9 + 0.22 * rng()), flip: rng() < 0.5 ? -1 : 1, t: rng() < 0.75 ? t : rng() * 60 };
      mine.push(d); DANCERS.push(d); i++;
    }
    GROUPS.push({ x, z, n: mine.length, r, stage });
  };
  for (const s of STAGES) add(s.x, s.z, 7, true);
  for (let k = 0; k < 9000 && GROUPS.length < 620; k++) {
    const x = (rng() - 0.5) * TILE, u = rng();
    // la mitad cerca del sendero, por donde se camina; el resto, en cualquier parte
    const z = u < 0.45 ? wrapD(pathZ(x) + (rng() < 0.5 ? -1 : 1) * (3 + 27 * rng())) : (rng() - 0.5) * TILE;
    const w = rng(), n = w < 0.5 ? 1 : w < 0.74 ? 2 + Math.floor(rng() * 2) : w < 0.95 ? 4 + Math.floor(rng() * 4) : 8 + Math.floor(rng() * 5);
    const r = 0.4 + 0.72 * Math.sqrt(n);
    if (Math.hypot(x, z - pathZ(0)) < 24 || Math.abs(wrapD(z - pathZ(x))) < 1.4 + r * 0.8) continue;
    if (TREES.some((t) => dist(t, x, z) < 2 + r) || GROUPS.some((g) => dist(g, x, z) < 7 + g.r + r)) continue;
    add(x, z, n);
  }
  return { GROUPS, DANCERS };
})();

/** Recorre los texeles de una grilla n×n a menos de r metros de (x, z). */
function splat(n: number, x: number, z: number, r: number, fn: (texel: number, d: number) => void): void {
  const k = n / TILE, q = Math.ceil(r * k), ci = Math.round(x * k), cj = Math.round(z * k);
  for (let j = cj - q; j <= cj + q; j++)
    for (let i = ci - q; i <= ci + q; i++) {
      const d = Math.hypot(i / k - x, j / k - z);
      if (d < r) fn(mod(j, n) * n + mod(i, n), d);
    }
}

// alrededor de cada una (0..1): pasto pisado, y un poco más allá menos flores para que no la tapen
const trod = new Float32Array(FN * FN), bare = new Float32Array(FN * FN);
for (const d of DANCERS) {
  const peek = CLIPS[d.clip].id === 'saludo'; // esta se asoma entre el pasto
  splat(FN, d.x, d.z, 3.2, (k, q) => {
    if (!peek) trod[k] = Math.max(trod[k], smooth(1.5, 0.6, q));
    bare[k] = Math.max(bare[k], peek ? 0 : smooth(1.5, 0.9, q), 0.96 * smooth(3.2, 2.1, q));
  });
}

const LOMA = 4.6;
const heightData = new Float32Array(HN * HN);

function buildHeight() {
  for (let j = 0; j < HN; j++)
    for (let i = 0; i < HN; i++) {
      const x = i, z = j;
      const u = x / TILE, v = z / TILE;
      let h = 4.6 * perlin(u * 4, v * 4, 4, 11) + 1.9 * perlin(u * 10, v * 10, 10, 12) + 0.42 * perlin(u * 34, v * 34, 34, 13);
      for (const t of TREES) {
        const dx = wrapD(x - t.x), dz = wrapD(z - t.z);
        h += 3.4 * t.s * Math.exp(-(dx * dx + dz * dz) / (2 * 21 * 21));
      }
      const px = wrapD(x), pz = wrapD(z);
      // la loma que esconde el primer baile: hay que subirla para descubrirlo
      h += LOMA * Math.exp(-((px + 41) ** 2) / (2 * 12.5 ** 2)) * smooth(-75, -32, pz) * smooth(17, 6, pz);
      const d = Math.abs(wrapD(z - pathZ(px)));
      h -= 0.13 * Math.exp(-(d * d) / 2.2);
      heightData[j * HN + i] = h;
    }
  // cada grupo sobre una lomita, para que se vea de lejos
  for (const g of GROUPS) splat(HN, g.x, g.z, g.r + 6, (k, d) => { heightData[k] += (g.stage ? 1.5 : g.n > 3 ? 0.85 : 0.35) * smooth(g.r + 6, 0, d); });
}

export function heightAt(x: number, z: number): number {
  const u = mod(x, TILE), v = mod(z, TILE);
  const i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
  const i1 = (i + 1) % HN, j1 = (j + 1) % HN, i0 = i % HN, j0 = j % HN;
  return lerp(
    lerp(heightData[j0 * HN + i0], heightData[j0 * HN + i1], fu),
    lerp(heightData[j1 * HN + i0], heightData[j1 * HN + i1], fu), fv);
}

const dens = SPECIES.map(() => new Float32Array(DN * DN));

function buildDensity() {
  for (let j = 0; j < DN; j++)
    for (let i = 0; i < DN; i++) {
      const x = wrapD(i * 2), z = wrapD(j * 2), u = i / DN, v = j / DN, k = j * DN + i;
      const n = (f: number, s: number) => fbm(u * f, v * f, f, 3, s) * 1.35;
      let tree = 1e9;
      for (const t of TREES) tree = Math.min(tree, Math.hypot(wrapD(x - t.x), wrapD(z - t.z)));
      const spawnRose = Math.exp(-((x + 6.5) ** 2 + (z - pathZ(-6.5) - 4.6) ** 2) / 9);
      const lav = smooth(0.12, 0.3, n(9, 104));
      const cos = smooth(0.1, 0.34, n(11, 106)) * (1 - lav);
      const pop = smooth(-0.16, 0.3, n(8, 102)) * (1 - lav * 0.95) * (1 - cos * 0.6);
      const rose = Math.max(
        smooth(0.24, 0.36, n(15, 101)) * (1 - lav),
        smooth(13, 8, tree) * smooth(2.0, 3.6, tree) * 0.9,
        smooth(0.2, 0.6, spawnRose));
      const open = 1 - rose * 0.55;
      const start = Math.exp(-((x + 8) ** 2 + (z - pathZ(x)) ** 2) / 330); // bienvenida frondosa
      dens[0][k] = rose * 6;
      dens[1][k] = (0.25 + Math.max(pop, start) * 7) * open;
      dens[2][k] = (0.7 + 9 * Math.max(start * 0.8, smooth(-0.1, 0.34, n(13, 103)))) * (1 - lav * 0.8) * open;
      dens[3][k] = lav * 7 * open;
      dens[4][k] = (0.25 + 5 * Math.max(start * 0.6, smooth(0.0, 0.34, n(12, 105)))) * (1 - lav * 0.7) * open;
      dens[5][k] = cos * 7 * open;
    }
}

/** Flores por m² de la especie s en (x, z). */
export function densityAt(s: number, x: number, z: number): number {
  const u = mod(x / 2, DN), v = mod(z / 2, DN);
  const i = Math.floor(u) % DN, j = Math.floor(v) % DN, fu = u % 1, fv = v % 1, i1 = (i + 1) % DN, j1 = (j + 1) % DN;
  const d = dens[s];
  const g = lerp(lerp(d[j * DN + i], d[j * DN + i1], fu), lerp(d[j1 * DN + i], d[j1 * DN + i1], fu), fv);
  const p = Math.abs(wrapD(z - pathZ(wrapD(x))));
  return g * smooth(0.55, 1.5, p) * (1 - bare[mod(Math.round(z * 2), FN) * FN + mod(Math.round(x * 2), FN)]);
}

function tex(data: Uint8Array<ArrayBuffer> | Uint16Array<ArrayBuffer>, n: number, type: THREE.TextureDataType, mip = false): THREE.DataTexture {
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, type);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.generateMipmaps = mip;
  t.anisotropy = mip ? 4 : 1;
  t.needsUpdate = true;
  return t;
}

export function buildField() {
  buildHeight();
  buildDensity();

  const H = new Uint16Array(HN * HN * 4), hf = THREE.DataUtils.toHalfFloat;
  for (let j = 0; j < HN; j++)
    for (let i = 0; i < HN; i++) {
      const k = j * HN + i;
      const dx = (heightData[j * HN + ((i + 1) % HN)] - heightData[j * HN + ((i + HN - 1) % HN)]) / 2;
      const dz = (heightData[((j + 1) % HN) * HN + i] - heightData[((j + HN - 1) % HN) * HN + i]) / 2;
      const l = 1 / Math.hypot(dx, 1, dz);
      H.set([hf(heightData[k]), hf(-dx * l), hf(l), hf(-dz * l)], k * 4);
    }

  // R alto del pasto · G sequedad · B tierra pelada
  const F = new Uint8Array(FN * FN * 4);
  for (let j = 0; j < FN; j++)
    for (let i = 0; i < FN; i++) {
      const x = wrapD(i / 2), z = wrapD(j / 2), u = i / FN, v = j / FN, k = (j * FN + i) * 4;
      const wob = perlin(u * 170, v * 170, 170, 41) * 0.3;
      const p = Math.abs(wrapD(z - pathZ(x))) + wob;
      const n = perlin(u * 60, v * 60, 60, 42), m = perlin(u * 18, v * 18, 18, 43);
      const path = Math.max(smooth(1.35, 0.35, p), 0.62 * trod[j * FN + i] * (1 + wob));
      const di = (((j >> 2) % DN) * DN) + ((i >> 2) % DN);
      let cov = 0;
      for (let s = 0; s < 6; s++) cov += dens[s][di];
      F[k] = 255 * clamp((0.6 + 0.2 * n + 0.2 * m) * lerp(1, 0.13, path) * lerp(1, 0.66, smooth(2, 14, cov))); // las flores le ganan al pasto
      F[k + 1] = 255 * clamp(0.42 + 0.4 * m + 0.25 * perlin(u * 7, v * 7, 7, 44));
      F[k + 2] = 255 * path;
      F[k + 3] = 255;
    }

  // tinte lejano: color medio + cobertura
  const C = new Uint8Array(DN * DN * 4), area = [0.012, 0.0085, 0.0035, 0.012, 0.0035, 0.007];
  for (let k = 0; k < DN * DN; k++) {
    let r = 0, g = 0, b = 0, w = 0;
    for (let s = 0; s < 6; s++) {
      const a = dens[s][k] * area[s];
      r += MEAN[s][0] * a; g += MEAN[s][1] * a; b += MEAN[s][2] * a; w += a;
    }
    const c = (q: number) => 255 * Math.sqrt(clamp(w ? q / w : 0));
    C.set([c(r), c(g), c(b), 255 * clamp(w * 6.5)], k * 4);
  }

  return {
    height: tex(H, HN, THREE.HalfFloatType),
    field: tex(F, FN, THREE.UnsignedByteType, true),
    tint: tex(C, DN, THREE.UnsignedByteType, true),
  };
}

export function buildNoiseTexture(): THREE.DataTexture {
  const n = 512, d = new Uint8Array(n * n * 4);
  const f = [new Float32Array(n * n), new Float32Array(n * n), new Float32Array(n * n)];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const u = i / n, v = j / n, k = j * n + i;
      f[0][k] = fbm(u * 4, v * 4, 4, 6, 1);
      f[1][k] = fbm(u * 6, v * 6, 6, 5, 2);
      f[2][k] = fbm(u * 40, v * 40, 40, 2, 3);
    }
  f.forEach((a, c) => {
    let lo = 1e9, hi = -1e9;
    for (const x of a) { if (x < lo) lo = x; if (x > hi) hi = x; }
    for (let k = 0; k < a.length; k++) d[k * 4 + c] = (255 * (a[k] - lo)) / (hi - lo);
  });
  let s = 12345;
  for (let k = 0; k < n * n; k++) { s = (Math.imul(s, 1103515245) + 12345) >>> 0; d[k * 4 + 3] = (s >>> 16) & 255; }
  return tex(d, n, THREE.UnsignedByteType, true);
}
