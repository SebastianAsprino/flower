<script lang="ts">
  import { onMount } from 'svelte';
  import { browser, dev } from '$app/env';
  import { PERFILES, elegir, recordar } from './engine/quality.ts';
  import { SPECIES, LATIN, type Species } from './engine/species.ts';
  import type { World } from './engine/world.ts'; // solo el tipo: el motor se descarga aparte, en onMount
  import { TITULO, DEDICATORIA } from './config.ts';

  const HORAS = [
    { h: 6.55, n: 'amanecer' },
    { h: 11, n: 'mediodía' },
    { h: 17.66, n: 'atardecer' },
    { h: 21.4, n: 'noche' },
  ];

  type Reloj = ReturnType<typeof setTimeout>;
  type Dedo = { x: number; y: number; x0: number; y0: number; t: number; izq: boolean };
  type Accion = [tecla: string, texto: string, hacer?: () => void];

  let canvas: HTMLCanvasElement;
  let world: World; // existe desde que `listo` es verdadero; nada lo toca antes
  let cierre: Reloj | undefined, plazo: Reloj | undefined;
  let listo = $state(false), dentro = $state(false), fallo = $state('');
  let hora = $state(17.66), especie = $state(1), vista = $state<Species | null>(null), sembradas = $state(0);
  let codigo = $state(false), vuelo = $state(false), sonido = $state(true), capturado = $state(false), oculto = $state(false), ayuda = $state(true);
  let palanca = $state<{ x: number; y: number; dx: number; dy: number } | null>(null);
  let paso = $state('Descargando el campo'), avance = $state(0), nivel = $state(0), fijo = $state(false), sugerido = $state(0), caida = $state(false);
  let panel = $state(false), marca = $state(0), cambiando = $state(false);
  const tactil = browser && matchMedia('(pointer: coarse)').matches;
  const reloj = $derived(`${String(Math.floor(hora) % 24).padStart(2, '0')}:${String(Math.floor((hora % 1) * 60)).padStart(2, '0')}`);

  onMount(() => {
    let timer: ReturnType<typeof setInterval> | undefined, fuera = false;
    // un respiro para que la portada pinte antes de levantar el mundo
    const id = setTimeout(async () => {
      let motor: typeof import('./engine/world.ts'), w: World;
      try {
        motor = await import('./engine/world.ts');
      } catch (e) {
        console.error(e);
        fallo = 'No se pudo descargar el campo. Revisá tu conexión y recargá la página.';
        return;
      }
      if (fuera) return;
      try {
        const q = elegir();
        if (!q) throw new Error('sin WebGL 2');
        w = await motor.World.crear(canvas, q, (texto, k) => { paso = texto; avance = k; }, caer);
      } catch (e) {
        console.error(e);
        if (!caida) fallo = 'Tu navegador no pudo iniciar WebGL 2. Activá la aceleración por hardware y recargá la página.';
        return;
      }
      if (fuera) return w.dispose();
      world = w;
      ({ nivel, fijo, recomendado: sugerido } = w);
      w.alCambiar = (n) => { nivel = n; sugerido = w.recomendado; if (panel && !cambiando) marca = fijo ? n + 1 : 0; };
      if (dev) window.__w = world;
      sembradas = world.plantedCount;
      world.start();
      requestAnimationFrame(() => requestAnimationFrame(() => (listo = true)));
      timer = setInterval(() => {
        const c = world.camera;
        const s = dentro ? world.flowers.lookAt(c.position, c.getWorldDirection(c.position.clone())) : null;
        vista = s === null ? null : SPECIES[s];
      }, 160);
    }, 30);
    const lock = () => (capturado = document.pointerLockElement === canvas);
    document.addEventListener('pointerlockchange', lock);
    return () => { fuera = true; clearTimeout(id); clearTimeout(plazo); clearInterval(timer); document.removeEventListener('pointerlockchange', lock); world?.dispose(); };
  });

  function caer(n: number, pronto: boolean) {
    caida = true;
    panel = false;
    if (world?.audio.on) world.audio.toggle(false);
    if (pronto) recordar(Math.max(0, n - 1));
    document.exitPointerLock?.();
  }
  function capturar() {
    if (!tactil) canvas.requestPointerLock?.()?.catch?.(() => {});
  }
  function entrar() {
    dentro = true;
    world.controls.active = true;
    if (sonido) world.audio.toggle(true);
    capturar();
    cierre = setTimeout(() => (ayuda = false), 14000);
  }
  function sembrar() {
    if (world.plant(especie)) sembradas = world.plantedCount;
  }
  function clic() {
    if (!dentro) return;
    if (capturado) sembrar();
    else if (!tactil) capturar();
  }
  const ponerHora = (h: number) => { hora = h; world.hourTarget = h; };
  function siguienteHora() {
    const i = HORAS.findIndex((x) => x.h > hora + 0.2);
    ponerHora(HORAS[i < 0 ? 0 : i].h);
  }
  const verCodigo = () => (codigo = world.toggleCode());
  const volar = () => {
    vuelo = world.controls.fly = !vuelo;
    if (vuelo) world.controls.vel.y = 3;
  };
  const sonar = () => { sonido = !sonido; world.audio.toggle(sonido); };

  // panel de calidad (tecla K). Con el mouse capturado no hay clic: K avanza y se aplica al soltar
  const OPCIONES = ['automática', ...PERFILES.map((p) => p.id)];
  const cerrarEn = (ms: number) => { clearTimeout(plazo); plazo = setTimeout(() => (panel = false), ms); };
  function calidad() {
    if (cambiando) return;
    if (!panel) {
      panel = true;
      if (tactil) ayuda = false; // en pantallas chicas se taparían
      marca = fijo ? nivel + 1 : 0;
      cerrarEn(5000);
    } else elegirCalidad((marca + 1) % OPCIONES.length, 900);
  }
  function elegirCalidad(i: number, espera = 0) {
    if (cambiando) return;
    marca = i;
    clearTimeout(plazo);
    plazo = setTimeout(aplicarCalidad, espera);
  }
  async function aplicarCalidad(): Promise<void> {
    if (world.cambiando) return void (plazo = setTimeout(aplicarCalidad, 300)); // el ajuste automático está a medias
    const n = marca ? marca - 1 : null;
    if (n !== (fijo ? nivel : null)) {
      cambiando = true;
      await new Promise((ok) => setTimeout(ok, 40)); // que se pinte el aviso antes del trabajo pesado
      try { await world.pedir(n); } finally { cambiando = false; }
      fijo = n !== null;
      nivel = world.nivel;
    }
    cerrarEn(1800);
  }

  // menú de acciones (tecla Q): sirve de ayuda y también de botonera
  const ACCIONES = $derived<Accion[]>([
    ['W A S D', 'caminar'], ['Shift', 'correr'], ['Ctrl', vuelo ? 'bajar' : 'agacharse'],
    ['clic', `sembrar ${SPECIES[especie]}`, sembrar], ['1–6', 'elegir otra flor', () => (especie = (especie + 1) % 6)],
    ['T', 'cambiar la hora', siguienteHora], ['C', codigo ? 'salir del código' : 'ver el código', verCodigo],
    ['F', vuelo ? 'aterrizar' : 'volar (Espacio sube)', volar], ['M', sonido ? 'silenciar' : 'activar el sonido', sonar],
    ['K', `calidad: ${PERFILES[nivel].id}${fijo ? '' : ' (automática)'}`, calidad], ['H', 'ocultar la interfaz', () => (oculto = true)], ['Esc', 'soltar el mouse'],
  ]);

  function menu() {
    clearTimeout(cierre); // si lo abrís vos, se queda abierto
    ayuda = oculto || !ayuda;
    oculto = false;
  }

  function tecla(e: KeyboardEvent) {
    if (!dentro || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (panel && k === 'escape') panel = false;
    else if (panel && k >= '1' && k <= String(OPCIONES.length)) elegirCalidad(+k - 1);
    else if (k >= '1' && k <= '6') especie = +k - 1;
    else if (k === 't') siguienteHora();
    else if (k === 'c') verCodigo();
    else if (k === 'f') volar();
    else if (k === 'm') sonar();
    else if (k === 'k') calidad();
    else if (k === 'h') oculto = !oculto;
    else if (k === 'q' || k === '?') menu();
  }

  // táctil: mitad izquierda camina, mitad derecha mira, toque corto siembra
  const dedos = new Map<number, Dedo>();
  function baja(e: PointerEvent) {
    if (e.pointerType === 'mouse' || !dentro) return;
    canvas.setPointerCapture(e.pointerId);
    const izq = e.clientX < innerWidth / 2 && !palanca;
    dedos.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), izq });
    if (izq) palanca = { x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
  }
  function mueve(e: PointerEvent) {
    const d = dedos.get(e.pointerId);
    if (!d) return;
    if (d.izq) {
      let dx = (e.clientX - d.x0) / 52, dy = (e.clientY - d.y0) / 52;
      const l = Math.max(1, Math.hypot(dx, dy));
      dx /= l; dy /= l;
      world.controls.stick = { x: dx, y: dy };
      palanca = { x: d.x0, y: d.y0, dx, dy };
    } else world.controls.look(-(e.clientX - d.x), -(e.clientY - d.y), 0.0052);
    d.x = e.clientX; d.y = e.clientY;
  }
  function sube(e: PointerEvent) {
    const d = dedos.get(e.pointerId);
    if (!d) return;
    dedos.delete(e.pointerId);
    if (d.izq) { palanca = null; world.controls.stick = { x: 0, y: 0 }; }
    if (e.type === 'pointerup' && performance.now() - d.t < 260 && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 9) sembrar();
  }
</script>

<svelte:window onkeydown={tecla} />

<canvas bind:this={canvas} onclick={clic} onpointerdown={baja} onpointermove={mueve} onpointerup={sube} onpointercancel={sube} aria-label="Campo de flores en 3D"></canvas>

<div class={['velo', { abierto: listo && !fallo }]}></div>

{#if caida}
  <div class="fallo" role="alert">
    <p>La tarjeta gráfica se quedó sin aire y cerró el campo.</p>
    <button class="entrar" onclick={() => location.reload()}>Volver a abrirlo</button>
  </div>
{:else if fallo}
  <p class="fallo" role="alert">{fallo}</p>
{:else if !dentro}
  <main class="portada">
    <h1>{TITULO}</h1>
    {#if DEDICATORIA}<p class="dedicatoria">{DEDICATORIA}</p>{/if}
    <button class="entrar" onclick={entrar} disabled={!listo} style:--avance={listo ? 1 : avance} aria-live="polite">{listo ? 'Entrar al campo' : `${paso}…`}</button>
    <noscript><p>Esta página necesita JavaScript.</p></noscript>
  </main>
{:else}
  <div class={['hud', { oculto, libre: !capturado }]}>
    {#if capturado}<i class={['mira', { sobre: vista }]}></i>{/if}

    <div class={['ficha', { visible: vista }]}>
      {#if vista}<em>{LATIN[vista]}</em><span>{vista}</span>{/if}
    </div>

    <section class={['menu', { abierto: ayuda }]}>
      <button class="titulo" aria-expanded={ayuda} onclick={menu}>
        {#if !tactil}<kbd>Q</kbd>{/if}{ayuda ? 'cerrar menú' : 'acciones'}
      </button>
      {#if ayuda}
        {#if tactil}<p>Izquierda para caminar, derecha para mirar. Un toque siembra.</p>{/if}
        <ul>
          {#each ACCIONES as [k, v, fn]}
            {#if !tactil || fn}
              <li>{#if fn}<button onclick={fn}>{#if !tactil}<kbd>{k}</kbd>{/if}{v}</button>{:else}<span><kbd>{k}</kbd>{v}</span>{/if}</li>
            {/if}
          {/each}
        </ul>
      {/if}
    </section>

    <footer>
      <div class="semillas" role="radiogroup" aria-label="Flor para sembrar">
        {#each SPECIES as s, i}
          <button role="radio" aria-checked={especie === i} class={{ activa: especie === i }} onclick={() => (especie = i)}>{s}</button>
        {/each}
        {#if sembradas}
          <button class="borrar" onclick={() => { world.clearPlanted(); sembradas = 0; }}>quitar mis {sembradas}</button>
        {/if}
      </div>

      <div class="dia">
        <span class="reloj">{reloj}</span>
        <input type="range" min="4.5" max="24" step="0.01" value={hora} oninput={(e) => ponerHora(+e.currentTarget.value)} aria-label="Hora del día" aria-valuetext={reloj} />
        <div class="horas">
          {#each HORAS as { h, n }}<button class={{ activa: Math.abs(h - hora) < 0.3 }} onclick={() => ponerHora(h)}>{n}</button>{/each}
        </div>
      </div>

      <div class="modos">
        <button aria-pressed={codigo} class={{ activa: codigo }} onclick={verCodigo}>código</button>
        <button aria-pressed={vuelo} class={{ activa: vuelo }} onclick={volar}>volar</button>
        <button aria-pressed={sonido} class={{ activa: sonido }} onclick={sonar}>sonido</button>
      </div>
    </footer>
  </div>
  {#if panel}
    <section class="calidades" aria-label="Calidad de imagen" aria-busy={cambiando}>
      <div class="opciones" role="radiogroup" aria-label="Calidad">
        {#each OPCIONES as o, i}
          <button role="radio" aria-checked={marca === i} class={{ activa: marca === i }} disabled={cambiando} onclick={() => elegirCalidad(i)}>
            {#if !tactil}<kbd>{i + 1}</kbd>{/if}
            <strong>{o}</strong>
            <small>{i ? PERFILES[i - 1].para : fijo ? `sería ${PERFILES[sugerido].id}` : `ahora ${PERFILES[nivel].id}`}</small>
          </button>
        {/each}
      </div>
      <p role="status">
        {#if cambiando}Cambiando a {OPCIONES[marca]}…
        {:else if marca - 1 > sugerido}Más de lo recomendado para este equipo: puede ir lenta.
        {:else if tactil}Tocá una para cambiarla.
        {:else}<kbd>K</kbd> pasa a la siguiente, o elegí con <kbd>1–{OPCIONES.length}</kbd>{/if}
      </p>
    </section>
  {/if}
  {#if palanca}
    <div class="palanca" style:left="{palanca.x}px" style:top="{palanca.y}px"><i style:transform="translate({palanca.dx * 34}px, {palanca.dy * 34}px)"></i></div>
  {/if}
{/if}

<style>
  .portada::before { content: ''; position: fixed; inset: 0; z-index: -1; background: radial-gradient(ellipse 60rem 40rem at 0 100%, rgb(18 11 8 / 0.62), transparent 72%); }
  .velo { position: fixed; inset: 0; background: #14100d; pointer-events: none; transition: opacity 2.2s ease; }
  .velo.abierto { opacity: 0; }
  .fallo { position: fixed; inset: 0; margin: auto; width: min(30ch, 86vw); height: fit-content; text-align: center; font-size: 1.25rem; }

  .portada { position: fixed; left: clamp(22px, 6vw, 96px); bottom: clamp(30px, 9vh, 96px); width: min(25rem, calc(100vw - 44px)); text-shadow: var(--sombra); }
  h1 { margin: 0 0 0.36em 0.06em; font-weight: 400; font-style: italic; font-size: clamp(5rem, 15vw, 10.5rem); line-height: 0.78; letter-spacing: -0.035em; }
  .dedicatoria { margin: 1.1rem 0 1.5rem; font: italic 1.3rem/1.32 'EB Garamond', Georgia, serif; text-wrap: balance; }
  .entrar { font-size: 1.3rem; padding: 0.42em 1.15em 0.5em; border-radius: 2em; background: var(--papel); color: #2a1a14; text-shadow: none; transition: background 0.2s, transform 0.2s; }
  .entrar:disabled { cursor: progress; color: var(--papel); background: linear-gradient(90deg, rgb(247 239 226 / 0.3) calc(var(--avance) * 100%), rgb(247 239 226 / 0.12) 0); }
  .entrar:not(:disabled):hover { background: #fff; }
  .entrar:active { transform: scale(0.97); }

  .hud { position: fixed; inset: 0; pointer-events: none; text-shadow: var(--sombra); transition: opacity 0.5s; }
  .hud.oculto { opacity: 0; visibility: hidden; }
  .mira { position: absolute; left: 50%; top: 50%; width: 5px; height: 5px; margin: -2.5px; border-radius: 50%; background: var(--papel); opacity: 0.5; transition: transform 0.25s, opacity 0.25s; }
  .mira.sobre { transform: scale(1.7); opacity: 0.95; }
  .ficha { position: absolute; left: 50%; top: calc(50% + 26px); transform: translateX(-50%); text-align: center; white-space: nowrap; opacity: 0; transition: opacity 0.3s; }
  .ficha.visible { opacity: 1; }
  .ficha em { display: block; font-size: 1.4rem; }
  .ficha span { color: var(--papel-2); }

  .menu { position: absolute; left: clamp(14px, 2vw, 30px); top: clamp(14px, 2.6vh, 30px); padding: 7px 18px 8px 14px; border-radius: 14px; background: rgb(24 15 12 / 0.5); text-shadow: none; transition: background 0.3s; animation: llega 1.2s 0.6s both; }
  .menu.abierto { background: rgb(24 15 12 / 0.8); padding-bottom: 14px; }
  .menu p { max-width: 25ch; margin: 6px 0; color: var(--papel-2); }
  .menu ul { list-style: none; margin: 7px 0 0; padding: 0; }
  .menu li > *, .titulo { display: flex; align-items: baseline; gap: 12px; padding: 2.5px 0; text-align: left; }
  .menu li button:hover, .titulo:hover { color: #fff; text-decoration: underline; text-underline-offset: 4px; text-decoration-thickness: 1px; }
  .menu li kbd { width: 4.4em; }
  kbd { font: italic 1em/1.3 'EB Garamond', Georgia, serif; color: #ffd9a0; }
  .libre .menu button { pointer-events: auto; }
  @keyframes llega { from { opacity: 0; } }

  .calidades { position: fixed; left: 50%; top: 50%; translate: -50% -50%; width: min(54rem, calc(100vw - 28px)); padding: 14px 14px 12px; border-radius: 16px; background: rgb(24 15 12 / 0.86); text-align: center; animation: llega 0.18s both; }
  .opciones { display: grid; grid-template-columns: repeat(6, 1fr); gap: 6px; }
  .opciones button { position: relative; display: grid; gap: 1px; justify-items: center; align-content: center; min-height: 84px; padding: 10px 6px; border-radius: 10px; transition: background 0.15s, color 0.15s; }
  .opciones button:hover:not(:disabled) { background: rgb(247 239 226 / 0.12); }
  .opciones button.activa { background: var(--papel); color: #2a1a14; }
  .opciones button:disabled { cursor: progress; }
  .opciones strong { font-weight: 400; font-size: 1.3rem; }
  .opciones small { font-size: 0.9rem; line-height: 1.15; color: var(--papel-2); }
  .opciones .activa :is(small, kbd) { color: #6b4a34; }
  .opciones kbd { font-size: 0.95rem; line-height: 1; }
  .calidades p { margin: 11px 0 0; color: var(--papel-2); }

  footer { position: absolute; inset: auto 0 0; padding: 70px clamp(18px, 3vw, 44px) max(20px, env(safe-area-inset-bottom)); display: grid; grid-template-columns: 1fr minmax(280px, 25rem) 1fr; align-items: end; gap: 28px; background: linear-gradient(transparent, rgb(18 11 8 / 0.72)); opacity: 0.9; transition: opacity 0.4s; }
  .libre footer { opacity: 1; }
  .libre footer :is(button, input) { pointer-events: auto; }
  .semillas, .modos, .horas { display: flex; flex-wrap: wrap; gap: 2px 15px; }
  .modos { justify-content: flex-end; }
  .horas { justify-content: space-between; }
  footer button { color: var(--papel-2); padding: 5px 0; border-bottom: 1px solid transparent; transition: color 0.2s; }
  footer button:hover { color: #fff; }
  footer button.activa { color: #fff; font-style: italic; border-color: currentColor; }
  .borrar { flex-basis: 100%; text-align: left; font-size: 0.9rem; }
  .dia { text-align: center; }
  .reloj { font-size: 1.5rem; font-variant-numeric: lining-nums tabular-nums; }
  input { -webkit-appearance: none; appearance: none; display: block; width: 100%; height: 26px; margin: 0; background: linear-gradient(var(--papel-3), var(--papel-3)) center / 100% 1px no-repeat; cursor: grab; }
  input::-webkit-slider-thumb { -webkit-appearance: none; width: 17px; height: 17px; border-radius: 50%; background: #ffe2ad; box-shadow: 0 0 18px 5px rgb(255 190 110 / 0.5); }
  input::-moz-range-thumb { border: 0; width: 17px; height: 17px; border-radius: 50%; background: #ffe2ad; box-shadow: 0 0 18px 5px rgb(255 190 110 / 0.5); }

  .palanca { position: fixed; width: 104px; height: 104px; margin: -52px; border: 1px solid var(--papel-3); border-radius: 50%; pointer-events: none; }
  .palanca i { position: absolute; inset: 32px; border-radius: 50%; background: var(--papel-2); }

  @media (max-width: 860px) {
    .opciones { grid-template-columns: repeat(3, 1fr); }
    footer { grid-template-columns: 1fr; gap: 8px; padding-top: 50px; }
    .dia { order: -1; }
    .semillas, .modos { justify-content: center; }
    .borrar { text-align: center; }
    footer button { padding: 9px 0; font-size: 1rem; }
    .semillas { gap: 2px 11px; }
  }
  @media (max-height: 460px) { .horas { display: none; } h1 { font-size: 5rem; } }
</style>
