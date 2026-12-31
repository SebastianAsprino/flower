import SONG from '../baile/cancion.mp3';
import type { Camera } from 'three';
import { heightAt } from './field.ts';
import type { LiveGroup } from './show.ts';

// Paisaje sonoro: viento, pájaros de día y grillos de noche sintetizados, y la canción del baile.
export class Ambience {
  on = false;
  // todo lo demás nace en start(): el navegador no deja abrir el audio sin un gesto de la persona
  private ctx?: AudioContext;
  private el?: HTMLAudioElement;
  private master!: GainNode;
  private wind!: GainNode;
  private rustle!: GainNode;
  private crickets!: GainNode;
  private gain!: GainNode;
  private cut!: BiquadFilterNode;
  private pan!: StereoPannerNode;
  private next = 2; // cuándo canta el próximo pájaro

  private start(): void {
    if (this.ctx) return;
    const c = (this.ctx = new AudioContext()), n = c.sampleRate * 6, b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      let y = 0;
      for (let i = 0; i < n; i++) { y = y * 0.985 + (Math.random() * 2 - 1) * 0.12; d[i] = y; }
      for (let i = 0; i < 4000; i++) d[i] = d[i] * (i / 4000) + d[n - 4000 + i] * (1 - i / 4000); // bucle sin clic
    }
    this.master = c.createGain();
    this.master.gain.value = 0;
    this.master.connect(c.destination);
    const loop = (rate: number) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; s.loopEnd = 6 - 4000 / c.sampleRate; s.playbackRate.value = rate; s.start(); return s; };
    const low = c.createBiquadFilter(); low.type = 'lowpass'; low.frequency.value = 420;
    const hi = c.createBiquadFilter(); hi.type = 'bandpass'; hi.frequency.value = 2600; hi.Q.value = 0.4;
    this.wind = c.createGain(); this.wind.gain.value = 0.25;
    this.rustle = c.createGain(); this.rustle.gain.value = 0.1;
    loop(0.8).connect(low).connect(this.wind).connect(this.master);
    loop(1.7).connect(hi).connect(this.rustle).connect(this.master);
    // grillos: tono agudo recortado en pulsos
    this.crickets = c.createGain(); this.crickets.gain.value = 0;
    [[4350, 19, 1.3, -0.5], [4720, 23, 0.9, 0.6]].forEach(([f, r, slow, pan]) => {
      const o = c.createOscillator(), am = c.createGain(), l = c.createOscillator(), g2 = c.createGain(), l2 = c.createOscillator(), p = c.createStereoPanner();
      const k = c.createGain(), k2 = c.createGain();
      o.frequency.value = f; am.gain.value = 0.5; l.frequency.value = r; k.gain.value = 0.5; l.connect(k).connect(am.gain);
      g2.gain.value = 0.5; l2.type = 'square'; l2.frequency.value = slow; k2.gain.value = 0.5; l2.connect(k2).connect(g2.gain);
      p.pan.value = pan;
      o.connect(am).connect(g2).connect(p).connect(this.crickets);
      o.start(); l.start(); l2.start();
    });
    this.crickets.connect(this.master);
    // la música nace en el grupo más cercano: distancia -> volumen y brillo, dirección -> estéreo
    this.el = Object.assign(new Audio(SONG), { loop: true, preload: 'auto' });
    this.gain = c.createGain(); this.gain.gain.value = 0;
    this.cut = c.createBiquadFilter(); this.cut.type = 'lowpass'; this.cut.frequency.value = 500;
    this.pan = c.createStereoPanner();
    c.createMediaElementSource(this.el).connect(this.cut).connect(this.gain).connect(this.pan).connect(this.master);
  }

  toggle(v = !this.on): void {
    this.on = v;
    if (v) { this.start(); this.ctx!.resume(); this.el!.play().catch((e) => console.warn('No pude tocar la canción', e)); }
    if (this.ctx) this.master.gain.setTargetAtTime(v ? 0.55 : 0, this.ctx.currentTime, 0.6);
  }

  /** Segundo de la canción que se está oyendo; null si no suena. */
  time(): number | null {
    if (!this.on || !this.ctx || !this.el || this.el.paused || this.el.readyState < 3) return null;
    return Math.max(0, this.el.currentTime - (this.ctx.outputLatency || this.ctx.baseLatency || 0));
  }

  place(cam: Camera, groups: LiveGroup[]): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, e = cam.matrixWorld.elements;
    let best = 0, z: LiveGroup | null = null;
    for (const g of groups) {
      // un grupo grande se oye fuerte y desde lejos; una sola, bajito y de cerca
      const size = g.stage ? 1 : Math.min(0.85, 0.42 + 0.07 * g.n), reach = g.stage ? 80 : 14 + 3.5 * g.n;
      const up = Math.max(0, cam.position.y - heightAt(g.x, g.z) - 6), k = size * Math.max(0, 1 - Math.max(0, Math.hypot(g.d, up) - g.r - 1) / reach);
      if (k > best) { best = k; z = g; }
    }
    this.gain.gain.setTargetAtTime(best ** 2.2 * 0.62, t, 0.2);
    this.cut.frequency.setTargetAtTime(420 * 45 ** best, t, 0.2);
    const x = z ? z.X - cam.position.x : 0, y = z ? z.Z - cam.position.z : 1, l = Math.hypot(x, y) || 1;
    this.pan.pan.setTargetAtTime(((e[0] * x + e[2] * y) / l) * 0.6 * Math.min(1, l / 6), t, 0.3);
  }

  private bird(c: AudioContext): void {
    const t0 = c.currentTime + 0.05, p = c.createStereoPanner(), g = c.createGain(), base = 2300 + Math.random() * 1900, n = 2 + Math.floor(Math.random() * 5);
    p.pan.value = Math.random() * 1.6 - 0.8;
    g.gain.value = 0.02 + Math.random() * 0.035;
    g.connect(p).connect(this.master);
    const kind = Math.random();
    for (let i = 0; i < n; i++) {
      const o = c.createOscillator(), e = c.createGain(), t = t0 + i * (0.13 + kind * 0.12), d = 0.06 + kind * 0.08, f = base * (1 + (Math.random() - 0.5) * 0.18);
      o.frequency.setValueAtTime(f * (kind > 0.5 ? 1.25 : 0.85), t);
      o.frequency.exponentialRampToValueAtTime(f, t + d);
      e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(1, t + 0.012); e.gain.exponentialRampToValueAtTime(0.001, t + d);
      o.connect(e).connect(g);
      o.start(t); o.stop(t + d + 0.02);
    }
  }

  update(time: number, night: number, speed: number): void {
    if (!this.on || !this.ctx) return;
    const t = this.ctx.currentTime, gust = 0.5 + 0.5 * Math.sin(time * 0.23) * Math.sin(time * 0.11 + 1);
    this.wind.gain.setTargetAtTime(0.16 + 0.26 * gust, t, 0.8);
    this.rustle.gain.setTargetAtTime(0.03 + 0.09 * gust + Math.min(speed, 5) * 0.035, t, 0.25);
    this.crickets.gain.setTargetAtTime(night * 0.022, t, 1.5);
    if (time > this.next) { this.next = time + 1.2 + Math.random() * 5; if (night < 0.4) this.bird(this.ctx); }
  }
}
