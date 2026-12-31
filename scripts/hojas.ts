// bun run bailes: convierte cada animación de assets/bailes/ en una hoja de cuadros en src/lib/baile/.
import { mkdir, readdir } from 'node:fs/promises';
import { parse } from 'node:path';
import sharp, { type Sharp } from 'sharp';

/** Lo que lee el motor de cada hoja: cuadros por lado, alto del personaje en su celda y fin de cada cuadro en ms. */
interface Hoja { grid: number; alto: number; fines: number[] }

const SRC = 'assets/bailes', OUT = 'src/lib/baile', MAX = 3072, CELL = 384;
const index: Record<string, Hoja> = {};
await mkdir(`${OUT}/chicas`, { recursive: true }); // a media resolución, para los perfiles bajos

for (const file of (await readdir(SRC)).sort()) {
  const { name, ext } = parse(file);
  if (!['.gif', '.webp', '.png'].includes(ext.toLowerCase())) continue;
  const img = sharp(`${SRC}/${file}`, { animated: true, limitInputPixels: false });
  const { width: w, pageHeight, height, pages = 1, delay = [100] } = await img.metadata();
  const h = pageHeight ?? height, size = w * h * 4;
  const raw = await img.ensureAlpha().raw().toBuffer();

  // caja que contiene al personaje en todos los cuadros
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let p = 0; p < pages; p++)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        if (raw[p * size + (y * w + x) * 4 + 3] > 40) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;

  const grid = Math.ceil(Math.sqrt(pages)), cell = Math.min(CELL, Math.floor(MAX / grid)), k = (cell - 8) / Math.max(bw, bh);
  const cw = Math.round(bw * k), ch = Math.round(bh * k), layers = [];
  for (let p = 0; p < pages; p++) {
    const input = await sharp(raw.subarray(p * size, (p + 1) * size), { raw: { width: w, height: h, channels: 4 } })
      .extract({ left: x0, top: y0, width: bw, height: bh }).resize(cw, ch).png().toBuffer();
    layers.push({ input, left: (p % grid) * cell + ((cell - cw) >> 1), top: (Math.floor(p / grid) + 1) * cell - 4 - ch });
  }
  const side = grid * cell;
  const sheet = await sharp({ create: { width: side, height: side, channels: 4, background: '#0000' } })
    .composite(layers).png({ compressionLevel: 1 }).toBuffer();
  const save = (s: Sharp, to: string) => s.webp({ quality: 86, alphaQuality: 90, effort: 5 }).toFile(to);
  const info = await save(sharp(sheet), `${OUT}/${name}.webp`);
  await save(sharp(sheet).resize(side >> 1), `${OUT}/chicas/${name}.webp`);
  let t = 0;
  index[name] = { grid, alto: +(ch / cell).toFixed(4), fines: Array.from({ length: pages }, (_, i) => (t += delay[i] || 100)) };
  console.log(`${name}: ${pages} cuadros, hoja de ${side} px, ${(info.size / 1024).toFixed(0)} KB, ${(t / 1000).toFixed(1)} s`);
}
await Bun.write(`${OUT}/hojas.json`, JSON.stringify(index) + '\n');
