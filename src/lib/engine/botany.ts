// Botánica: cada flor es una función. Ningún modelo, ninguna foto.
// Un pétalo es una superficie P(u, v): v sube de la base a la punta, u va de borde a borde.
import * as THREE from 'three';
import { mulberry, lerp, clamp, smooth } from './noise.ts';

const { sin, cos, PI, abs, pow, sqrt, max, min, round } = Math;
const TAU = PI * 2;
const GOLDEN = PI * (3 - sqrt(5)); // el ángulo con el que crecen las flores de verdad

export const PETAL = 0, GREEN = 1, CORE = 2;

type Punto = [x: number, y: number, z: number];
type Superficie = (u: number, v: number) => Punto;
interface Acabado { rnd?: number; ao?: (u: number, v: number) => number; head?: number }
/** Medidas de una flor: alto del tallo, radio de la corola y dónde queda su centro. */
export interface Porte { H: number; r: number; headY: number; headX: number }

/** Acumula superficies paramétricas en una sola malla. */
class Mesh {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; part: number[] = []; idx: number[] = [];

  /** fn(u, v) -> [x, y, z]; ao(u, v) -> 0..1; head: pertenece a la corola */
  surface(fn: Superficie, nu: number, nv: number, type: number, { rnd = 0, ao = () => 1, head = 1 }: Acabado = {}): void {
    const base = this.pos.length / 3, e = 1e-3;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const u = (i / nu) * 2 - 1, v = j / nv;
        const p = fn(u, v);
        const a = fn(u - e, v), b = fn(u + e, v), c = fn(u, max(v - e, 0)), d = fn(u, v + e);
        const du = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], dv = [d[0] - c[0], d[1] - c[1], d[2] - c[2]];
        let n: Punto = [du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2], du[0] * dv[1] - du[1] * dv[0]];
        let l = Math.hypot(...n);
        if (l < 1e-14) { n = [0, 1, 0]; l = 1; } // punta degenerada
        this.pos.push(...p);
        this.nor.push(n[0] / l, n[1] / l, n[2] / l);
        this.uv.push(u * 0.5 + 0.5, v);
        this.part.push(type, clamp(ao(u, v)), rnd, head);
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = base + j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
        this.idx.push(a, b, c, b, d, c);
      }
  }

  /** Aplica una transformación a los vértices añadidos desde `from`. */
  place(from: number, m: THREE.Matrix4): void {
    const v = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m);
    for (let i = from; i < this.pos.length; i += 3) {
      v.fromArray(this.pos, i).applyMatrix4(m).toArray(this.pos, i);
      v.fromArray(this.nor, i).applyMatrix3(nm).normalize().toArray(this.nor, i);
    }
  }

  geometry(): THREE.InstancedBufferGeometry {
    const g = new THREE.InstancedBufferGeometry();
    const f = (a: number[], n: number) => new THREE.BufferAttribute(new Float32Array(a), n);
    g.setAttribute('position', f(this.pos, 3));
    g.setAttribute('normal', f(this.nor, 3));
    g.setAttribute('uv', f(this.uv, 2));
    g.setAttribute('aPart', f(this.part, 4));
    g.setIndex(this.idx);
    return g;
  }
}

/** Perfil de un pétalo: integra la inclinación phi(v) y devuelve radio y altura. */
function profile(len: number, r0: number, phi: (v: number) => number, n = 24): (v: number) => [r: number, y: number] {
  const R = [r0], Y = [0];
  for (let i = 1; i <= n; i++) {
    const a = phi((i - 0.5) / n);
    R.push(R[i - 1] + (cos(a) * len) / n);
    Y.push(Y[i - 1] + (sin(a) * len) / n);
  }
  return (v) => {
    const t = clamp(v, 0, 1.05) * n, i = min(n - 1, Math.floor(t)), f = t - i;
    return [lerp(R[i], R[i + 1], f), lerp(Y[i], Y[i + 1], f)];
  };
}

const deg = PI / 180;
const HEAD = new THREE.Matrix4();
const tilt = (y: number, a: number, dx = 0) =>
  HEAD.clone().makeTranslation(dx, y, 0).multiply(new THREE.Matrix4().makeRotationZ(-a));

function stem(m: Mesh, H: number, r0: number, r1: number, bow: number, q: number, x0 = 0, z0 = 0) {
  const at = (v: number): Punto => [x0 + bow * v * v, H * v, z0 + bow * 0.4 * sin(v * 3)];
  if (q === 2) {
    m.surface((u, v) => { const c = at(v); return [c[0] + u * r0 * 1.4, c[1], c[2] + u * r0]; }, 1, 1, GREEN, { head: 0, ao: (u, v) => 0.3 + 0.7 * v });
    return;
  }
  m.surface((u, v) => {
    const c = at(v), r = lerp(r0, r1, v), a = -u * PI;
    return [c[0] + cos(a) * r, c[1], c[2] + sin(a) * r];
  }, q ? 3 : 6, q ? 3 : 8, GREEN, { head: 0, ao: (u, v) => 0.25 + 0.75 * v });
}

/** Hoja: nace en (x, y, z), sale hacia el ángulo a, se arquea y cae. */
function leaf(m: Mesh, [x, y, z]: Punto, a: number, len: number, w: number, rise: number, droop: number, nu: number, nv: number, rnd = 0) {
  const c = cos(a), s = sin(a);
  m.surface((u, v) => {
    const W = w * pow(sin(PI * min(1, 0.04 + 0.96 * pow(v, 0.8))), 0.85);
    const d = len * v * cos(rise * (1 - v * 0.4)), h = len * (sin(rise) * v - droop * v * v) + abs(u) * W * 0.45;
    return [x + c * d + s * u * W, y + h, z + s * d - c * u * W];
  }, nu, nv, GREEN, { rnd, head: 0, ao: (u, v) => 0.4 + 0.6 * v });
}

/** Cúpula central (polen, estambres). */
function dome(m: Mesh, r: number, h: number, y: number, nu: number, nv: number, ao = 1) {
  m.surface((u, v) => {
    const a = -u * PI, t = v * PI * 0.5;
    return [cos(a) * r * cos(t), y + h * sin(t), sin(a) * r * cos(t)];
  }, nu, nv, CORE, { ao: (u, v) => ao * (0.45 + 0.55 * v) });
}

// ───────────────────────────── rosa ─────────────────────────────
function rosa(m: Mesh, q: number): Porte {
  const rng = mulberry(5), H = 0.62, N = [30, 13, 6][q], [nu, nv] = [[8, 8], [3, 3], [2, 2]][q];
  stem(m, H, 0.0032, 0.0026, 0.03, q);
  const from = m.pos.length;
  for (let i = 0; i < N; i++) {
    const k = i / (N - 1); // 0 = corazón cerrado, 1 = pétalo exterior abierto
    const th = i * GOLDEN + (rng() - 0.5) * 0.35, rnd = rng();
    const L = lerp(0.031, 0.049, pow(k, 0.6)) * lerp(0.94, 1.06, rng());
    const open = pow(k, 1.25), curl = pow(k, 1.5) * lerp(0.75, 1.15, rng());
    const pr = profile(L, 0.002 + 0.007 * k, (v) =>
      (lerp(lerp(78, 14, open), lerp(98, 74, open), smooth(0, 0.5, v)) - curl * 118 * smooth(0.52, 1.05, v)) * deg);
    const W = lerp(0.016, 0.033, pow(k, 0.7));
    m.surface((u, v0) => {
      const v = v0 * (1 - 0.2 * pow(abs(u), 2.6)) + 0.03 * k * v0 * pow(1 - abs(u), 3);
      const [r, y] = pr(v);
      const w = W * pow(sin(PI * (0.09 + 0.69 * v)), 0.75);
      const R = r + 0.0016 * u + 0.0045 * k * u * u * v + 0.0009 * k * sin(u * 8 + rnd * 9) * v * v;
      const a = th - (u * w) / max(R, 0.0085);
      return [cos(a) * R, y - 0.006 * k * pow(abs(u), 3) * v + 0.0012 * k * sin(u * 6 + rnd * 20) * v, sin(a) * R];
    }, nu, nv, PETAL, { rnd, ao: (u, v) => lerp(0.1, 1, pow(v, lerp(1.7, 1.0, k))) * lerp(0.72, 1, k) });
  }
  // sépalos
  for (let i = 0; i < (q === 2 ? 0 : 5); i++) {
    const a = (i / 5) * TAU, pr = profile(0.03, 0.002, (v) => (12 - 75 * v) * deg);
    m.surface((u, v) => {
      const [r, y] = pr(v), w = 0.0055 * (1 - v) * sqrt(v + 0.15), c = a - (u * w) / max(r, 0.004);
      return [cos(c) * r, y - 0.002, sin(c) * r];
    }, 2, 4, GREEN, { ao: () => 0.6 });
  }
  m.place(from, tilt(H, 0.36, 0.03));
  // hojas compuestas de cinco folíolos
  const nodes = [[0.2, 0.4], [0.33, 2.7], [0.45, 4.7]];
  for (const [y, a] of q === 2 ? nodes.slice(1) : nodes) {
    const L = 0.1, o = (d: number): Punto => [0.03 * pow(y / H, 2) + cos(a) * d, y + d * 0.45, sin(a) * d];
    const [lu, lv] = q === 0 ? [4, 6] : [2, 3];
    if (q === 2) { leaf(m, o(0.02), a, 0.1, 0.034, 0.4, 0.3, 2, 2); continue; }
    leaf(m, o(L * 0.8), a, 0.058, 0.02, 0.35, 0.35, lu, lv, 0.2);
    for (const s of [-1, 1]) {
      leaf(m, o(L * 0.7), a + s * 1.0, 0.046, 0.016, 0.3, 0.35, lu, lv, 0.5);
      leaf(m, o(L * 0.35), a + s * 1.15, 0.038, 0.013, 0.3, 0.35, lu, lv, 0.8);
    }
    m.surface((u, v) => { const p = o(L * 0.85 * v); return [p[0], p[1] + u * 0.0011, p[2]]; }, 1, 2, GREEN, { head: 0 });
  }
  return { H, r: 0.055, headY: H + 0.02, headX: 0.03 };
}

// ─────────────────────────── amapola ────────────────────────────
function amapola(m: Mesh, q: number): Porte {
  const rng = mulberry(8), H = 0.56, [nu, nv] = [[18, 10], [7, 4], [2, 2]][q];
  stem(m, H, 0.0019, 0.0014, 0.035, q);
  const from = m.pos.length;
  for (let i = 0; i < 4; i++) {
    const inner = i % 2, th = (i * PI) / 2 + rng() * 0.2, rnd = rng(), s1 = rng() * 9, s2 = rng() * 9;
    const pr = profile(inner ? 0.042 : 0.048, 0.002, (v) => lerp(inner ? 34 : 14, inner ? 62 : 44, smooth(0, 0.65, v)) * deg - 0.75 * smooth(0.75, 1.1, v));
    m.surface((u, v0) => {
      const v = v0 * (1 - 0.24 * pow(abs(u), 2.4));
      let [r, y] = pr(v);
      // papel de seda arrugado: pliegues radiales que crecen hacia el borde
      const f = v * v * (0.0022 * sin(u * 15 + s1) + 0.0013 * sin(u * 31 + s2) + 0.0026 * sin(u * 5 + s2));
      const a = th - u * 0.98 * pow(sin(PI * (0.14 + 0.5 * v)), 0.6);
      return [cos(a) * (r + f * 0.6), y + f + inner * 0.001, sin(a) * (r + f * 0.6)];
    }, nu, nv, PETAL, { rnd, ao: (u, v) => 0.3 + 0.7 * sqrt(v) });
  }
  if (q < 2) {
    dome(m, 0.0055, 0.004, 0.009, q ? 6 : 12, q ? 2 : 4);
    m.surface((u, v) => [cos(-u * PI) * lerp(0.003, 0.0055, v), v * 0.009, sin(-u * PI) * lerp(0.003, 0.0055, v)], q ? 6 : 12, 1, CORE, { ao: () => 0.5 });
    // corona de estambres negros
    for (let i = 0; i < (q ? 12 : 54); i++) {
      const a = i * GOLDEN, L = lerp(0.009, 0.014, rng()), o = lerp(0.35, 0.95, rng()), w = q ? 0.0014 : 0.0008;
      m.surface((u, v) => {
        const r = 0.005 + L * v * cos(o), ww = w * (v > 0.7 ? 1.7 : 0.45);
        return [cos(a) * r - sin(a) * u * ww, 0.003 + L * v * sin(o), sin(a) * r + cos(a) * u * ww];
      }, 1, 3, CORE, { rnd: 1 });
    }
  }
  m.place(from, tilt(H, 0.42, 0.035));
  const n = [7, 5, 2][q];
  for (let i = 0; i < n; i++) leaf(m, [0.002, 0.03 + i * 0.045, 0], i * GOLDEN, 0.13 - i * 0.008, 0.013, 0.9, 0.45, 2, q ? 2 : 5, rng());
  return { H, r: 0.05, headY: H + 0.02, headX: 0.035 };
}

// ─────────────── compuestas: margarita, cosmos, aciano ───────────
interface Corona {
  n: number; L: number; w: number; r0: number; rise: number; fall: number; rng: () => number; seg: number[];
  notch?: number; layers?: number; tip?: number; y0?: number;
}
function rays(m: Mesh, { n, L, w, rise, fall, notch = 0, layers = 1, rng, seg, tip = 2.5, y0 = 0, r0 }: Corona) {
  for (let l = 0; l < layers; l++)
    for (let i = 0; i < n; i++) {
      const th = ((i + l * 0.5) / n) * TAU + (rng() - 0.5) * 0.09, rnd = rng(), len = L * lerp(0.9, 1.06, rng());
      const up = rise + (rng() - 0.5) * 0.22 + l * 0.09;
      const pr = profile(len, r0, (v) => up - fall * v * v);
      const tw = (rng() - 0.5) * 0.5;
      m.surface((u, v0) => {
        const v = v0 * (1 - 0.16 * pow(abs(u), tip) - notch * pow(abs(sin(u * PI * 1.5)), 2) * v0);
        const [r, y] = pr(v);
        const W = w * pow(sin(PI * (0.1 + 0.62 * v)), 0.8), g = (u * u - 0.4) * W * 0.28;
        return [cos(th) * r + sin(th) * u * W, y0 + y + g + u * W * tw * v, sin(th) * r - cos(th) * u * W];
      }, seg[0], seg[1], PETAL, { rnd, ao: (u, v) => 0.45 + 0.55 * smooth(0, 0.5, v) });
    }
}

function margarita(m: Mesh, q: number): Porte {
  const rng = mulberry(4), H = 0.44;
  stem(m, H, 0.0016, 0.0012, 0.02, q);
  const from = m.pos.length;
  if (q === 2) rays(m, { n: 7, L: 0.021, w: 0.011, r0: 0.004, rise: 0.12, fall: 0.3, rng, seg: [1, 1] });
  else rays(m, { n: q ? 14 : 13, layers: q ? 1 : 2, L: 0.0215, w: q ? 0.0047 : 0.0032, r0: 0.0065, rise: 0.14, fall: 0.5, rng, seg: q ? [1, 2] : [4, 5] });
  dome(m, 0.0082, 0.0042, 0.0012, [16, 8, 5][q], [6, 2, 1][q]);
  m.place(from, tilt(H, 0.3, 0.02));
  for (let i = 0; i < [7, 4, 1][q]; i++) leaf(m, [0, 0.02 + i * 0.04, 0], i * GOLDEN, 0.075 - i * 0.005, 0.009, 0.9, 0.4, 2, q ? 2 : 4, rng());
  return { H, r: 0.028, headY: H, headX: 0.02 };
}

function cosmos(m: Mesh, q: number): Porte {
  const rng = mulberry(9), H = 0.7;
  stem(m, H, 0.0018, 0.0011, 0.05, q);
  const from = m.pos.length;
  rays(m, { n: 8, L: 0.036, w: 0.0165, r0: 0.004, rise: 0.3, fall: 0.42, notch: q ? 0.03 : 0.07, rng, seg: [[9, 7], [3, 3], [1, 2]][q], tip: 3 });
  dome(m, 0.0066, 0.005, 0.001, [14, 7, 5][q], [5, 2, 1][q]);
  m.place(from, tilt(H, 0.5, 0.05));
  // follaje plumoso
  for (let i = 0; i < [11, 6, 1][q]; i++) {
    const y = 0.1 + i * 0.045, a = i * GOLDEN;
    for (const s of q ? [0] : [-0.4, 0, 0.4]) leaf(m, [0.05 * pow(y / H, 2), y, 0], a + s, 0.1 - abs(s) * 0.05, 0.0026, 0.8, 0.35, 1, q ? 2 : 4, rng());
  }
  return { H, r: 0.04, headY: H, headX: 0.05 };
}

function aciano(m: Mesh, q: number): Porte {
  const rng = mulberry(6), H = 0.52;
  stem(m, H, 0.0015, 0.0013, 0.025, q);
  const from = m.pos.length;
  // involucro escamoso
  m.surface((u, v) => { const r = 0.0062 * sin(PI * (0.12 + 0.7 * v)); return [cos(-u * PI) * r, -0.004 + v * 0.015, sin(-u * PI) * r]; }, [10, 6, 3][q], [5, 2, 1][q], GREEN, { rnd: 0.9 });
  // flósculos exteriores: trompetas de borde dentado
  const n = [10, 9, 6][q], teeth = q === 0;
  for (let i = 0; i < n; i++) {
    const th = (i / n) * TAU + rng() * 0.25, rnd = rng(), pr = profile(lerp(0.022, 0.028, rng()), 0.002, (v) => lerp(1.05, 0.2, smooth(0, 0.8, v)));
    m.surface((u, v0) => {
      const v = v0 * (1 - (teeth ? 0.33 * abs(sin(u * PI * 1.25 + PI / 2)) * v0 * v0 : 0.1 * abs(u)));
      const [r, y] = pr(v), W = lerp(0.0011, q === 2 ? 0.012 : 0.0095, pow(v, 1.7));
      return [cos(th) * r + sin(th) * u * W, 0.01 + y + u * u * W * 0.55, sin(th) * r - cos(th) * u * W];
    }, [10, 4, 1][q], [6, 3, 1][q], PETAL, { rnd, ao: (u, v) => 0.3 + 0.7 * v });
  }
  // interior violeta
  for (let i = 0; i < [26, 8, 0][q]; i++) {
    const a = i * GOLDEN, o = 1.45 - 0.75 * sqrt(i / 26), L = lerp(0.011, 0.017, rng());
    m.surface((u, v) => {
      const r = 0.001 + L * v * cos(o), w = (q ? 0.0016 : 0.0009) * (1 - v * 0.5);
      return [cos(a) * r - sin(a) * u * w, 0.01 + L * v * sin(o), sin(a) * r + cos(a) * u * w];
    }, 1, 3, CORE, { rnd: rng(), ao: (u, v) => 0.3 + 0.7 * v });
  }
  m.place(from, tilt(H, 0.28, 0.025));
  for (let i = 0; i < [8, 5, 2][q]; i++) leaf(m, [0.005, 0.03 + i * 0.05, 0], i * GOLDEN, 0.12 - i * 0.008, 0.0045, 1.0, 0.3, 1, q ? 2 : 4, rng());
  return { H, r: 0.032, headY: H + 0.015, headX: 0.025 };
}

// ─────────────────────────── lavanda ────────────────────────────
function lavanda(m: Mesh, q: number): Porte {
  const rng = mulberry(3), H = 0.6, stems = [7, 5, 4][q];
  for (let s = 0; s < stems; s++) {
    const a = s * GOLDEN, d = 0.02 + 0.075 * sqrt(s / stems), h = lerp(0.42, 0.54, rng()), bow = d * 1.2;
    const from = m.pos.length;
    stem(m, h, 0.0012, 0.001, bow, q);
    const top = m.pos.length, L = lerp(0.075, 0.11, rng());
    if (q === 2) {
      for (const k of [0, 1]) m.surface((u, v) => {
        const w = 0.0085 * sin(PI * (0.15 + 0.8 * v));
        return [(k ? 0 : u) * w, v * L, (k ? u : 0) * w];
      }, 1, 2, PETAL, { rnd: rng(), ao: (u, v) => 0.6 + 0.4 * v });
    } else {
      const whorls = q ? 4 : 9;
      for (let j = 0; j < whorls; j++) {
        const y = L * pow(j / whorls, 0.9), n = q ? 3 : 6, sz = lerp(1, 0.55, j / whorls) * (q ? 1.9 : 1.1);
        for (let i = 0; i < n; i++) {
          const b = (i / n) * TAU + j * 0.7 + rng() * 0.4, rnd = rng(), o = 0.75 + rng() * 0.35;
          m.surface((u, v) => {
            const w = 0.0032 * sz * sin(PI * (0.12 + 0.76 * v)), r = 0.0012 + 0.0095 * sz * v * cos(o);
            const c = cos(b), t = sin(b);
            return [c * r - t * u * w, y + 0.0095 * sz * v * sin(o) - u * u * w * 0.7, t * r + c * u * w];
          }, q ? 1 : 2, q ? 1 : 2, PETAL, { rnd, ao: (u, v) => 0.35 + 0.65 * v });
        }
      }
    }
    m.place(top, tilt(h, 0.12, bow));
    m.place(from, new THREE.Matrix4().makeRotationY(-a).multiply(new THREE.Matrix4().makeTranslation(d * 0.25, 0, 0)));
  }
  for (let i = 0; i < [14, 7, 3][q]; i++) leaf(m, [0, 0.01, 0], i * GOLDEN, lerp(0.12, 0.22, rng()), 0.0035, 1.1, 0.25, 1, q ? 1 : 3, 0.95);
  return { H: 0.6, r: 0.1, headY: 0.52, headX: 0 };
}

// ─────────── a lo lejos: diez triángulos bastan ───────────
function silueta(m: Mesh, s: number, { H, r, headY, headX }: Porte) {
  stem(m, H, 0.0022, 0.0022, headX, 2);
  const from = m.pos.length;
  if (s === 3) {
    for (let i = 0; i < 4; i++) {
      const a = i * GOLDEN + 0.4, d = 0.02 + i * 0.02;
      m.surface((u, v) => [cos(a) * d * (1 + v * 0.3) - sin(a) * u * 0.0085, 0.4 + 0.13 * v + i * 0.02, sin(a) * d * (1 + v * 0.3) + cos(a) * u * 0.0085], 1, 1, PETAL, { rnd: i / 4, ao: () => 0.85 });
    }
    return;
  }
  const n = 5, cup = [0.75, 0.45, 0.12, 0, 0.7, 0.35][s], R = r * [0.92, 1, 0.95, 0, 0.85, 1][s];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    m.surface((u, v) => {
      const b = a - u * (PI / n) * 1.04, q = lerp(0.12, 1, v) * R;
      return [cos(b) * q, q * cup, sin(b) * q];
    }, 1, 1, PETAL, { rnd: i / n, ao: (u, v) => lerp(s ? 0.7 : 0.35, 1, v) });
  }
  if (s === 2 || s === 5) m.surface((u, v) => [u * r * 0.3, 0.006, (v - 0.5) * r * 0.6], 1, 1, CORE);
  m.place(from, tilt(headY, 0.32, headX));
}

const BUILD = [rosa, amapola, margarita, lavanda, aciano, cosmos];

/** Devuelve la geometría de una especie en cuatro niveles de detalle. */
export function grow(species: number): Porte & { lods: THREE.InstancedBufferGeometry[] } {
  let info!: Porte;
  const lods = [0, 1, 2].map((q) => {
    const m = new Mesh();
    info = BUILD[species](m, q);
    return m.geometry();
  });
  const lejos = new Mesh();
  silueta(lejos, species, info);
  lods.push(lejos.geometry());
  return { lods, ...info };
}
