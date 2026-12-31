// Perfiles de calidad: cuánto dibujar según lo que aguante cada máquina.
//
// 1. Al abrir se mide la GPU con una prueba de ~0,1 s y se elige un perfil.
// 2. Con el campo ya armado se cronometran cuadros de verdad; si no alcanza, baja antes de mostrar.
// 3. Mientras se juega, world.adapt() ajusta la resolución y, si no basta, baja de perfil.
// Si la visita anterior murió arrancando, esta empieza un perfil más abajo.

export interface Perfil {
  id: string;
  /** Para qué equipos es, tal como se lee en el panel. */
  para: string;
  /** Milisegundos por cuadro que se aceptan antes de bajar. */
  ms: number;
  /** Máximo de píxeles reales por píxel de la página. */
  dpr: number;
  /** Resolución interna: mínima, inicial y máxima. */
  escala: [min: number, inicial: number, max: number];
  /** Metros de alcance del pasto. */
  pasto: number;
  /** Fracción del pasto que se dibuja. */
  briznas: number;
  /** Metros de alcance de las flores. */
  flores: number;
  densidad: number;
  /** Hasta dónde llega cada nivel de detalle de flor. */
  cerca: number;
  medio: number;
  lejos: number;
  /** A cuántos metros se ven las bailarinas. */
  bailan: number;
  /** Hasta dónde lleva todas sus hojas un árbol. */
  arbol: number;
  /** Divisiones de la malla del terreno. */
  malla: number;
  /** Shaders cortos, sin sombras. */
  lite: boolean;
  /** Muestras de suavizado de bordes. */
  msaa: number;
  /** Escalones del resplandor. */
  brillo: number;
  /** Muestras del desenfoque de lente; sin esto no hay. */
  foco?: number;
  /** Píxeles del mapa de sombras y metros que cubre a cada lado. */
  sombra?: number;
  cobertura?: number;
  /** Máximo de flores por especie en cada nivel de detalle. */
  tope?: number[];
}

/** Lo que mide y decide `elegir()` al abrir. */
export interface Eleccion {
  gpu: string;
  potencia: number;
  nivel: number;
  recomendado: number;
  /** El perfil lo eligió la persona. */
  fijo: boolean;
}

export const PERFILES: Perfil[] = [
  { id: 'mínima', para: 'sin gráfica', ms: 40, dpr: 1, escala: [0.28, 0.5, 0.75], pasto: 18, briznas: 0.17, flores: 32, densidad: 0.36, cerca: 0, medio: 0, lejos: 5, bailan: 60, arbol: 20, malla: 72, lite: true, msaa: 0, brillo: 4 },
  { id: 'baja', para: 'equipos modestos', ms: 34, dpr: 1, escala: [0.45, 0.65, 0.9], pasto: 38, briznas: 0.4, flores: 52, densidad: 0.7, cerca: 0, medio: 3, lejos: 10, bailan: 100, arbol: 40, malla: 130, lite: true, msaa: 0, brillo: 5 },
  { id: 'media', para: 'celulares buenos', ms: 25, dpr: 1.25, escala: [0.55, 0.7, 1], pasto: 62, briznas: 0.7, flores: 78, densidad: 0.8, cerca: 1.6, medio: 5, lejos: 14, bailan: 140, arbol: 75, malla: 180, lite: false, msaa: 2, brillo: 6 },
  { id: 'alta', para: 'integradas nuevas', ms: 23, dpr: 1.5, escala: [0.55, 0.75, 1], pasto: 82, briznas: 1, flores: 78, densidad: 1, cerca: 2.4, medio: 7, lejos: 19, bailan: 170, arbol: 75, malla: 220, lite: false, msaa: 2, brillo: 6, foco: 18 },
  // para tarjetas dedicadas: se dibuja más grande que la pantalla y se reduce, con más campo, pasto y sombras
  { id: 'ultra', para: 'gráfica dedicada', ms: 23, dpr: 2, escala: [0.6, 1, 1.4], pasto: 115, briznas: 1.6, flores: 116, densidad: 1, cerca: 4.5, medio: 13, lejos: 34, bailan: 260, arbol: 170, malla: 320, lite: false, msaa: 4, brillo: 6, foco: 44, sombra: 4096, cobertura: 27, tope: [900, 7000, 22000, 42000] },
];
export const TOPE = PERFILES.length - 1;

const VS = '#version 300 es\nvoid main(){ gl_Position=vec4(vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.,0.,1.); }';
const FS = `#version 300 es
precision highp float; out vec4 o; uniform float k;
void main(){ vec3 p=gl_FragCoord.xyx*.01+k; for(int i=0;i<64;i++){ p=fract(p.yzx*1.31+sin(p*2.7)*.4); p+=p*p*.2; } o=vec4(p,1.); }`;

/** Potencia de la GPU en millones de vueltas del shader por milisegundo, y su nombre. */
export function medir(): Pick<Eleccion, 'gpu' | 'potencia'> | null {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const gl = c.getContext('webgl2', { antialias: false, depth: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  const prog = gl.createProgram();
  for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) {
    const sh = gl.createShader(t)!;
    gl.shaderSource(sh, s); gl.compileShader(sh); gl.attachShader(prog, sh);
  }
  gl.linkProgram(prog);
  gl.useProgram(prog);
  const k = gl.getUniformLocation(prog, 'k'), px = new Uint8Array(4);
  const run = (n: number) => {
    const t = performance.now();
    for (let i = 0; i < n; i++) { gl.uniform1f(k, i * 0.1); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); // espera a que la GPU termine
    return performance.now() - t;
  };
  run(1); // la primera compila
  let n = 1, ms = run(n);
  while (ms < 14 && n < 4096) { n *= ms < 2 ? 4 : 2; ms = run(n); }
  for (let i = 0; i < 3 && ms < 60; i++) ms = Math.min(ms, run(n)); // la GPU tarda en salir del ahorro de energía
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return { gpu, potencia: (n * 65536 * 64) / 1e6 / Math.max(ms, 0.1) };
}

const leer = (k: string): unknown => { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } };
const guardar = (k: string, v: unknown) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin almacenamiento */ } };
const nivelDe = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= TOPE ? v : null);

/** Decide con qué perfil arrancar. `fijo` si lo eligió la persona. */
export function elegir(): Eleccion | null {
  const m = medir();
  if (!m) return null;
  const sinTildes = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const url = sinTildes(new URLSearchParams(location.search).get('calidad') ?? '');
  const pedido = PERFILES.findIndex((p) => sinTildes(p.id) === url);
  const s = (leer('flower:calidad') ?? {}) as { fijo?: unknown; auto?: unknown };
  const fijo = pedido >= 0 ? pedido : nivelDe(s.fijo);
  const soft = /swiftshader|llvmpipe|softpipe|basic render|software/i.test(m.gpu);
  // referencia medida: una integrada Intel de 13.ª generación da ~18 y mueve "alta"; sin GPU da 0,3
  let nivel = soft ? 0 : m.potencia > 130 ? 4 : m.potencia > 8 ? 3 : m.potencia > 4 ? 2 : m.potencia > 2 ? 1 : 0;
  // poca memoria o pocos núcleos: el cuello de botella no es solo la GPU
  if ((navigator.deviceMemory ?? 8) <= 2 || (navigator.hardwareConcurrency ?? 8) <= 2) nivel = Math.min(nivel, 1);
  if (matchMedia('(pointer: coarse)').matches) nivel = Math.min(nivel, 2);
  nivel = Math.min(nivel, nivelDe(s.auto) ?? TOPE);
  const recomendado = nivel;
  if (fijo !== null) nivel = fijo;
  const murio = nivelDe(leer('flower:arranque'));
  if (murio !== null) { nivel = Math.min(nivel, Math.max(0, murio - 1)); guardar('flower:calidad', { auto: nivel }); }
  return { ...m, nivel, recomendado: Math.min(recomendado, murio === null ? TOPE : nivel), fijo: fijo !== null && murio === null };
}

export const recordar = (nivel: number, fijo = false) => guardar('flower:calidad', fijo ? { fijo: nivel } : { auto: nivel });
/** Marca puesta mientras se arranca: si la pestaña muere, la próxima visita lo sabe. */
export const arrancando = (nivel: number | null) => guardar('flower:arranque', nivel);
