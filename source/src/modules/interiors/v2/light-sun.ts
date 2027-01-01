import type { EnvService } from '../../render/api.ts';
import { clamp, type Frame2, type Grid } from '../geom.ts';
import type { Glazing } from '../lightmap.ts';

export interface Sun { x: number; y: number; z: number; k: number }

export function sunOver(env: EnvService | undefined, fr: Frame2): Sun | null {
  const d = env?.sunDirection;
  if (!env || !d || d.y < 0.04) return null;
  const through = env.weather === 'clear' ? 1 : env.weather === 'cloudy' ? 0.5 : 0, k = through * clamp((d.y - 0.04) / 0.1, 0, 1);
  return k > 0.01 ? { x: d.x * fr.c - d.z * fr.s, y: d.y, z: d.x * fr.s + d.z * fr.c, k } : null;
}

export function sunlight(G: Grid, room: Int32Array, tall: Float32Array, panes: { g: Glazing; sill: number; k: number }[], sun: Sun | null, out: Float32Array) {
  out.fill(0);
  if (!sun || sun.k <= 0.01) return;
  const ly = clamp(sun.y, 0.3, 0.6), hl = Math.hypot(sun.x, sun.z) || 1, sc = Math.sqrt(1 - ly * ly) / hl, lx = sun.x * sc, lz = sun.z * sc;
  const run = hl * sc, climb = (G.cell * ly) / run, ux = (lx / run) * G.cell, uz = (lz / run) * G.cell;
  for (const { g: wn, sill, k } of panes) {
    const facing = -(lx * wn.n[0] + lz * wn.n[1]);
    if (facing < 0.15) continue;
    const far = Math.min(14, (sill + wn.h) / ly), gain = sun.k * k * clamp((facing - 0.15) / 0.25, 0, 1), R = far / 2 + wn.w / 2 + 0.5;
    const cx = wn.at[0] - lx * far * 0.5, cz = wn.at[1] - lz * far * 0.5;
    G.forRect({ x0: cx - R, z0: cz - R, x1: cx + R, z1: cz + R }, (c) => {
      if (room[c] !== wn.a) return;
      const x = G.cx(c), z = G.cz(c), dx = x - wn.at[0], dz = z - wn.at[1], t = (dx * wn.n[0] + dz * wn.n[1]) / facing;
      if (t <= 0 || t > far + 0.3) return;
      const hit = t * ly, side = wn.w / 2 - Math.abs((dx + lx * t) * wn.n[1] - (dz + lz * t) * wn.n[0]);
      const v = clamp(0.5 + Math.min(side, ((hit - sill) / climb) * G.cell, ((sill + wn.h - hit) / climb) * G.cell) / G.cell, 0, 1) * gain;
      if (v <= out[c]) return;
      const steps = Math.floor((t * run) / G.cell);
      for (let q = 1; q < steps; q++) {
        const m = G.idx(x + ux * q, z + uz * q);
        if (m < 0 || room[m] !== wn.a) { if (q < steps - 2) return; break; }
        if (tall[m] > q * climb) return;
      }
      out[c] = v;
    });
  }
}
