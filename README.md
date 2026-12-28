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
| Q | menú con todas las acciones |
| M / H | sonido / ocultar la interfaz |

En el teléfono: mitad izquierda camina, mitad derecha mira, un toque siembra.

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
- `src/engine/world.js`: une todo y ajusta la resolución interna según los fps.
