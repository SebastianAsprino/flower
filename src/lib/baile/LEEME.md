Lo que usa la página para el baile. Las hojas (.webp) y hojas.json se generan: no las edites a mano.

- Cambiar una animación: reemplazá el archivo en assets/bailes/ con el mismo nombre (.gif, .webp o
  .png animado, con fondo transparente) y corré `bun run bailes`.
- Agregar una: además, sumala a CLIPS en src/lib/engine/field.ts con su altura en metros.
- Cambiar la canción: reemplazá cancion.mp3 y ajustá PULSO en src/lib/config.ts.
- Repartir a las bailarinas de otra forma: cambiá SEMILLA en src/lib/config.ts.
