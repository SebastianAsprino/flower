import type { World } from '#lib/engine/world.ts';

declare global {
  interface Window {
    /** El mundo, a mano desde la consola. Solo en desarrollo. */
    __w?: World;
  }
  interface Navigator {
    /** Gigas de memoria del equipo. Solo la informan los navegadores basados en Chromium. */
    readonly deviceMemory?: number;
  }
}

export {};
