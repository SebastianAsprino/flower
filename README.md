# flower

Un campo de flores 3D infinito que se recorre a pie o volando. Svelte 5 + Three.js (WebGL 2).
No usa modelos ni fotos: pétalos, pasto, árboles, luna, nubes y ambiente sonoro salen de funciones.
Solo las bailarinas y la canción son archivos.

```sh
npm install
npm run dev      # http://localhost:5173
npm run build    # sitio estático en dist/
```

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

Los números están en `src/engine/quality.js`. Para probar uno: `?calidad=minima` en la dirección.
Requisito único: un navegador con WebGL 2.

## Los bailes

Unas 1.700 bailarinas regadas al azar por el mapa: solas, en parejas o en grupos de hasta 12. Cada
76 m de sendero hay un grupo grande, y a él apuntan los carteles. La canción suena más fuerte cuanto
más cerca y más grande es el grupo, y el baile va a su ritmo.

Las animaciones originales están en `assets/bailes/`; `npm run bailes` las convierte en las hojas de
cuadros de `src/baile/`. Cómo cambiarlas: `src/baile/LEEME.md`. El video del que salió la canción
queda en `assets/original/`, fuera de git por su peso. Las animaciones y la canción son de sus autores.

## Dónde está cada cosa

- `src/config.js`: título, dedicatoria, mensaje flotante, distancias de los carteles, semilla del reparto y pulso de la canción.
- `src/engine/show.js`: las bailarinas, el mensaje de flores y los carteles.
- `src/engine/audio.js`: viento, pájaros, grillos y la canción por cercanía.
- `scripts/hojas.mjs`: convierte las animaciones en hojas de cuadros.
- `src/engine/botany.js`: las seis flores, pétalo por pétalo. Es también el texto del modo código.
- `src/engine/field.js`: relieve, sendero, árboles, reparto de las bailarinas y densidad de cada especie.
- `src/engine/flowers.js`, `grass.js`, `trees.js`, `terrain.js`, `particles.js`: dibujo por instancias y sus shaders.
- `src/engine/sky.js`: dispersión atmosférica, sol, luna, estrellas, nubes y exposición.
- `src/engine/post.js`: enfoque de lente, resplandor, rayos de sol y revelado.
- `src/engine/quality.js`: perfiles, medición de la GPU y memoria de caídas.
- `src/engine/world.js`: une todo y ajusta resolución y perfil según los fps.
