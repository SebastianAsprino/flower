# flower

Un campo de flores 3D infinito que se recorre a pie o volando. SvelteKit (sitio estático) + TypeScript + Three.js (WebGL 2).
No usa modelos ni fotos: pétalos, pasto, árboles, luna, nubes y ambiente sonoro salen de funciones.
Solo las bailarinas y la canción son archivos.

```sh
bun install
bun run dev      # http://localhost:5173
bun run build    # sitio estático en build/
bun run preview  # sirve lo que quedó en build/
bun run check    # revisa los tipos
```

Hace falta [Bun](https://bun.sh) 1.5 o más nuevo; Node no. Ojo: es `bun run build`, porque `bun build` a secas es
otra cosa, el empaquetador de Bun. `build/` se puede subir a cualquier servidor de archivos, también dentro de
una subcarpeta: todas las rutas son relativas.

## Controles

| Tecla | Acción |
| --- | --- |
| W A S D, mouse | caminar y mirar |
| Shift / Ctrl | correr / agacharse |
| Clic, 1–6 | sembrar, elegir flor (la siembra queda guardada en el navegador) |
| T | siguiente hora: amanecer, mediodía, atardecer, noche |
| C | modo código: las flores se vuelven texto de su propio código fuente |
| F | volar (Espacio sube, Ctrl baja) |
| K | panel de calidad: automática, mínima, baja, media, alta o ultra (K avanza, 1–6 elige) |
| Q | menú con todas las acciones |
| M / H | sonido / ocultar la interfaz |

En el teléfono: mitad izquierda camina, mitad derecha mira, un toque siembra.

## Calidad según la máquina

Al abrir se mide la GPU (~0,1 s), se elige un perfil y se cronometran cuadros reales antes de mostrar
el campo. Mientras se juega, baja la resolución y luego el perfil si no alcanza. Si la pestaña o la
GPU se caen, la siguiente visita empieza un perfil más abajo.

| | mínima | baja | media | alta | ultra |
| --- | --- | --- | --- | --- | --- |
| Pensada para | Celeron, sin GPU, 2–4 GB | integradas viejas, celulares modestos | celulares buenos, integradas | integradas nuevas | gráficas dedicadas |
| Triángulos | ~150 mil | ~0,5 M | ~1,4 M | ~2,7 M | ~8 M |
| Memoria de texturas | ~60 MB | ~60 MB | ~195 MB | ~195 MB | ~250 MB |
| Sombras, rayos de sol | no | no | sí | sí, y enfoque de lente | mapa 4096 y casi el doble de alcance |

Los números están en `src/lib/engine/quality.ts`. Para probar uno: `?calidad=minima` en la dirección.
Requisito único: un navegador con WebGL 2.

## Los bailes

Unas 1.700 bailarinas regadas al azar por el mapa: solas, en parejas o en grupos de hasta 12. Cada
76 m de sendero hay un grupo grande, y a él apuntan los carteles. La canción suena más fuerte cuanto
más cerca y más grande es el grupo, y el baile va a su ritmo.

Las animaciones originales están en `assets/bailes/`; `bun run bailes` las convierte en las hojas de
cuadros de `src/lib/baile/`. Cómo cambiarlas: `src/lib/baile/LEEME.md`. El video del que salió la canción
queda en `assets/original/`, fuera de git por su peso. Las animaciones y la canción son de sus autores.

## Dónde está cada cosa

- `src/routes/`: la página, sus metadatos y los estilos globales. `+layout.ts` pide que todo se genere al compilar.
- `src/lib/Campo.svelte`: la portada, los controles y el panel de calidad. Descarga el motor aparte.
- `src/lib/config.ts`: título, dedicatoria, distancias de los carteles, semilla del reparto y pulso de la canción.
- `src/lib/engine/show.ts`: las bailarinas y los carteles.
- `src/lib/engine/audio.ts`: viento, pájaros, grillos y la canción por cercanía.
- `scripts/hojas.ts`: convierte las animaciones en hojas de cuadros.
- `src/lib/engine/species.ts`: nombres de las seis flores.
- `src/lib/engine/types.ts`: los uniformes que comparten los shaders.
- `src/lib/engine/botany.ts`: las seis flores, pétalo por pétalo. Es también el texto del modo código.
- `src/lib/engine/field.ts`: relieve, sendero, árboles, reparto de las bailarinas y densidad de cada especie.
- `src/lib/engine/flowers.ts`, `grass.ts`, `trees.ts`, `terrain.ts`, `particles.ts`: dibujo por instancias y sus shaders.
- `src/lib/engine/sky.ts`: dispersión atmosférica, sol, luna, estrellas, nubes y exposición.
- `src/lib/engine/post.ts`: enfoque de lente, resplandor, rayos de sol y revelado.
- `src/lib/engine/quality.ts`: perfiles, medición de la GPU y memoria de caídas.
- `src/lib/engine/world.ts`: une todo y ajusta resolución y perfil según los fps.
