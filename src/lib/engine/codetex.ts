// Una página con el código fuente real de las flores, lista para pegarse a los pétalos.
import * as THREE from 'three';
import source from './botany.ts?raw';

export function makeCodeTexture(N = 2048): THREE.CanvasTexture {
  const rows = 64, cols = 128, c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, N, N);
  g.scale(N / 2048, N / 2048);
  g.fillStyle = '#fff';
  g.font = '700 27px ui-monospace, "JetBrains Mono", "DejaVu Sans Mono", monospace';
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  const s = source.replace(/\/\/.*$/gm, '').replace(/\s+/g, ' ');
  let k = s.indexOf('function rosa');
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) g.fillText(s[k++ % s.length], i * 16 + 8, j * 32 + 17);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
