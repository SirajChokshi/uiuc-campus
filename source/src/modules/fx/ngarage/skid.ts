
import { DSTRIDE, type Decals, type Track } from '../decals.ts';
import type { Car, Run } from '../driving/drive.ts';
import { clamp01, ramp } from '../driving/model.ts';

export const SMEAR = 0.4;

interface Mark { x: number; z: number; t: number; run: number; heat: number; wide: number; dark: number; slot: number; born: number; smear: number }
const marks = new WeakMap<Track, Mark>();

export function sweep(w: number, cross: number) {
  const c = clamp01(cross), along = Math.sqrt(1 - c * c);
  return w * (along + 2.2 * c);
}

export const loadOn = (side: number, lat: number) => 1 - side * 0.45 * Math.max(-1, Math.min(1, lat / 12));

export function skid(d: Decals, track: Track, c: Car, r: Run, i: number, x: number, y: number, z: number, w: number, alpha: number, now: number) {
  let M = marks.get(track);
  if (!M) marks.set(track, (M = { x, z, t: -9, run: 0, heat: 0, wide: w, dark: 0, slot: -1, born: 0, smear: 0 }));
  const two = c.wheels.length === 2, rear = i < (two ? 1 : 2), side = Math.sign(c.wheels[i][0]);
  const gap = now - M.t, fresh = gap > 0.25;
  M.t = now;
  const h = r.dynamic ? c.v.handling : undefined;
  const cross = r.speed > 1 ? Math.abs(c.vx * -r.fz + c.vz * r.fx) / r.speed : 0;
  const slide = rear ? cross : cross * 0.6, smear = ramp(0.08, 0.6, slide);
  const load = loadOn(side, -(h?.lateral ?? 0));
  const spin = h?.wheelspin ?? 0;

  if (fresh) { M.run = 0; M.heat = Math.max(0, M.heat - gap * 0.5); M.slot = -1; }
  else { M.run += Math.hypot(x - M.x, z - M.z); M.heat = Math.min(1, M.heat + gap * 1.2); }
  M.x = x; M.z = z;

  const ph = i * 2.3 + (c.v.id ?? 0);
  const grain = 0.94 + 0.1 * Math.sin(M.run * 0.9 + ph) * Math.sin(M.run * 0.37 + ph * 1.3) + 0.05 * Math.sin(M.run * 3.1 + ph);
  const warm = 0.92 + 0.12 * Math.max(M.heat, spin);
  const dark = Math.min(1.3, alpha * load * warm * grain * (rear ? 1 : 1 - 0.3 * smear) * 1.12);
  const wide = sweep(w, slide) * (0.8 + 0.2 * load);

  const k = fresh ? 1 : 1 - Math.exp(-r.dt * 10);
  M.wide += (wide - M.wide) * k; M.dark += (dark - M.dark) * k;

  track.add(d, 'skid', x, y, z, M.wide, M.dark / 1.3, now);
  const slot = track.latest;
  if (slot >= 0 && (slot !== M.slot || M.born !== d.data[slot * 4 * DSTRIDE + 9])) {
    const s0 = M.slot >= 0 ? M.smear : smear, o = slot * 4 * DSTRIDE;
    for (let v = 0; v < 4; v++) { d.data[o + v * DSTRIDE + 11] = (v < 2 ? s0 : smear) * SMEAR; d.data[o + v * DSTRIDE + 8] *= 1.3; }
    M.slot = slot; M.born = d.data[o + 9]; M.smear = smear;
  }
}
