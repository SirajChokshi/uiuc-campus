import type { Flank } from './api.ts';
import { clamp, type Body } from './core.ts';
import { axles, fit, massOf, ramp } from './pit-body.ts';

export interface Setup {
  side: number;
  flank: Flank;
  over: number;
  lane: number;
  angle: number;
  inward: number;
  drift: number;
  gain: number;
  x: number; z: number;
}

export function setupOf(t: Body, a: Body, out = {} as Setup): Setup {
  const rx = -t.fz, rz = t.fx, dx = a.x - t.x, dz = a.z - t.z;
  const lat = dx * rx + dz * rz, side = lat < 0 ? -1 : 1;
  const cx = dx + a.fx * a.hl + a.fz * a.hw * side * 0.9, cz = dz + a.fz * a.hl - a.fx * a.hw * side * 0.9;
  const along = cx * t.fx + cz * t.fz, across = (cx * rx + cz * rz) * side;
  const vx = a.vx - t.vx, vz = a.vz - t.vz;
  out.side = side; out.flank = side < 0 ? 'left' : 'right';
  out.over = along + t.hl;
  out.lane = Math.abs(lat) - t.hw - a.hw;
  out.angle = side * Math.atan2(t.fz * a.fx - t.fx * a.fz, a.fx * t.fx + a.fz * t.fz);
  out.inward = -side * (vx * rx + vz * rz);
  out.drift = Math.max(0, side * (t.vx * rx + t.vz * rz));
  out.gain = vx * t.fx + vz * t.fz;
  const pa = clamp(along, -t.hl, t.hl), pc = side * clamp(across, 0, t.hw);
  out.x = t.x + t.fx * pa + rx * pc; out.z = t.z + t.fz * pa + rz * pc;
  return out;
}

export function purchase(t: Body, a: Body) {
  if (!fit(t.v) || !fit(a.v)) return 0;
  const r = massOf(a.v) / massOf(t.v);
  if (r < 0.22) return 0;
  return r >= 1 ? clamp(1 + (r - 1) * 0.15, 1, 1.15) : 0.35 + 0.65 * ramp(r, 0.22, 1);
}

export const least = (ease: number, grip: number) => (7.5 / clamp(ease, 0.6, 1.5)) * (1 + Math.max(0, 0.8 - grip) * 0.8);

export function zone(t: Body, ease: number, wide: boolean) {
  const len = t.hl * 2, rear = t.hl - axles(t.v).rear, k = clamp(ease, 0.5, 1.5);
  const reach = Math.min(len, 7);
  return {
    from: wide ? -0.5 - 0.2 * k : -0.7,
    to: Math.min(reach * (wide ? 0.62 + 0.06 * k : 0.55 + 0.1 * k), rear + (wide ? 2.6 : 2.2)),
    best: clamp(rear + 0.5, 1, 2.2),
    deep: -(wide ? 0.75 + 0.2 * k : 0.6) * clamp(t.hw / 0.95, 0.8, 1.3),
  };
}

const moving = (t: Body, a: Body, ease: number, grip: number) =>
  t.vx * t.fx + t.vz * t.fz >= least(ease, grip) && a.vx * a.fx + a.vz * a.fz > 4;

export function pitQuality(t: Body, a: Body, ease = 1, s = setupOf(t, a), more = 0) {
  const grip = purchase(t, a);
  if (!grip || ease <= 0 || !moving(t, a, ease, grip)) return 0;
  const wide = a.v.driver === 'player' && t.v.driver !== 'player', Z = zone(t, ease, wide);
  if (s.angle < -0.12 || s.angle > (wide ? 0.95 : 0.8)) return 0;
  if (s.over < Z.from || s.over > Z.to + more) return 0;
  if (s.lane < Z.deep - Math.max(0, s.angle) * 0.5 || s.lane > 1.2 + Math.max(0, s.angle) * a.hl) return 0;
  if (s.over < 0.25 && s.lane < -0.25 && s.gain > 3 && s.inward < s.gain * 0.35) return 0;
  const off = Math.abs(s.over - Z.best) / (s.over < Z.best ? Z.best - Z.from : Z.to - Z.best);
  const rush = ramp(s.gain, 6, 14) * 0.25 + ramp(s.angle, 0.5, 0.95) * 0.2;
  return clamp(1.05 - 0.6 * off * off - rush, 0.3, 1);
}

export function pitOpen(t: Body, a: Body, ease: number, s: Setup, held: boolean) {
  const grip = purchase(t, a);
  if (!grip || ease <= 0) return false;
  const m = held ? 0.35 : 0;
  if (t.vx * t.fx + t.vz * t.fz < least(ease, grip) - m * 3 || a.speed < 4) return false;
  const wide = a.v.driver === 'player' && t.v.driver !== 'player', Z = zone(t, ease, wide);
  if (s.angle < -0.3 - m || s.angle > 0.8 || s.lane < Z.deep - m || s.lane > (wide ? 1.8 : 2.4) + m) return false;
  const cross = clamp(Math.max(0, s.lane) / 3 + 0.1, 0.1, 0.5), ahead = s.over + clamp(s.gain, -4, 8) * cross;
  const lead = wide ? 0 : 2.5;
  return ahead > Math.max(Z.from, -0.2) - lead - m && ahead < Z.to - 0.2 + m && s.over > Z.from - 2.5 - lead;
}
