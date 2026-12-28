# flower

Un campo de flores 3D infinito que se recorre a pie o volando. Svelte 5 + Three.js (WebGL 2).
No usa modelos ni fotos: pétalos, pasto, árboles, luna, nubes y sonido salen de funciones.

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
| M / H / ? | sonido / ocultar la interfaz / ayuda |

En el teléfono: mitad izquierda camina, mitad derecha mira, un toque siembra.

## Dónde está cada cosa

- `src/config.js`: título y dedicatoria de la portada.
- `src/engine/botany.js`: las seis flores, pétalo por pétalo. Es también el texto del modo código.
- `src/engine/field.js`: relieve, sendero, árboles y densidad de cada especie.
- `src/engine/flowers.js`, `grass.js`, `trees.js`, `terrain.js`, `particles.js`: dibujo por instancias y sus shaders.
- `src/engine/sky.js`: dispersión atmosférica, sol, luna, estrellas, nubes y exposición.
- `src/engine/post.js`: enfoque de lente, resplandor, rayos de sol y revelado.
- `src/engine/world.js`: une todo y ajusta la resolución interna según los fps.
