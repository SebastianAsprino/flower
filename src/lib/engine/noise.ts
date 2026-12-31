// Ruido determinista y periódico: todo el campo se repite cada TILE metros sin costuras.

export function mulberry(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash2(x: number, y: number, s = 0): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(s | 0, 2147483647 - 58);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

const mod = (a: number, n: number) => ((a % n) + n) % n;
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// gradientes ya calculados de cada rejilla (período, semilla): la mayor parte del tiempo de carga
const grids = new Map<number, Float64Array>();
let lastKey = -1, last: Float64Array = new Float64Array();
function gradients(per: number, seed: number): Float64Array {
  const key = seed * 4096 + per;
  if (key === lastKey) return last;
  let t = grids.get(key);
  if (!t) {
    t = new Float64Array(per * per * 2);
    for (let y = 0, k = 0; y < per; y++)
      for (let x = 0; x < per; x++) { const a = hash2(x, y, seed) * Math.PI * 2; t[k++] = Math.cos(a); t[k++] = Math.sin(a); }
    grids.set(key, t);
  }
  lastKey = key;
  return (last = t);
}

/** Perlin 2D con período entero `per`. Devuelve ~[-1, 1]. */
export function perlin(x: number, y: number, per: number, seed = 0): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const G = gradients(per, seed), x0 = mod(xi, per), y0 = mod(yi, per) * per, x1 = x0 + 1 === per ? 0 : x0 + 1, y1 = y0 + per === per * per ? 0 : y0 + per;
  const g = (k: number, dx: number, dy: number) => G[k * 2] * dx + G[k * 2 + 1] * dy;
  const u = fade(xf), v = fade(yf);
  return 1.5 * lerp(
    lerp(g(y0 + x0, xf, yf), g(y0 + x1, xf - 1, yf), u),
    lerp(g(y1 + x0, xf, yf - 1), g(y1 + x1, xf - 1, yf - 1), u),
    v,
  );
}

export function fbm(x: number, y: number, per: number, oct: number, seed = 0): number {
  let s = 0, a = 0.5;
  for (let i = 0; i < oct; i++) {
    s += a * perlin(x, y, per, seed + i * 17);
    x *= 2; y *= 2; per *= 2; a *= 0.5;
  }
  return s;
}
