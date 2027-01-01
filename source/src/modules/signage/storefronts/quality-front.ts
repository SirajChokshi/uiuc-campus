
import { yawForward } from '../../../core/geo.ts';
import type { Fixture, Pin } from '../fixtures.ts';
import type { Frontage } from '../layout.ts';
import { Frame, SURF, type Builder, type Paint } from '../mesh.ts';

interface Host {
  b: Builder; f: Frontage; filled: Set<string>; bandFace?: number; crown?: { v: number; top: number; d: number };
  gy(u: number, d: number): number; own(slot: string): Pin[]; put(fx: Fixture, u: number, v: number, d: number): boolean;
  blade(u: number, v0: number, h: number, shape: 'round' | 'rect' | 'tall', wide?: number, foot?: number): void;
}

export const CAP: Paint = { c: '#2a2a2c', rough: 0.5, metal: 0.1, surf: SURF.plain };
export const CAP_H = 0.5;
const LIP = 0.06;
const RISE = 3.7, RISE_RECESSED = 4.3, ASIDE = -0.3;

const entranceOf = (f: Frontage) => f.building?.entrances?.find((q) => q.main) ?? f.building?.entrances?.[0];

export function overEntrance(f: Frontage): Frame | undefined {
  const b = f.building, e = entranceOf(f), ring = b?.polygon?.[0];
  if (!e || !ring) return;
  const [fx, fz] = yawForward(e.yaw);
  let best: Frame | undefined, least = 1.5;
  ring.forEach(([x0, z0], i) => {
    const [x1, z1] = ring[(i + 1) % ring.length], len = Math.hypot(x1 - x0, z1 - z0);
    if (len < 1) return;
    const s = (-(z1 - z0) * fx + (x1 - x0) * fz) / len > 0 ? 1 : -1, tx = (s * (x1 - x0)) / len, tz = (s * (z1 - z0)) / len;
    if (-tz * fx + tx * fz < 0.9) return;
    const u = s * Math.min(len, Math.max(0, s * ((e.at[0] - x0) * tx + (e.at[1] - z0) * tz))), x = x0 + tx * u, z = z0 + tz * u;
    const miss = Math.hypot(e.at[0] - x, e.at[1] - z);
    if (miss < least) { least = miss; best = new Frame().set(x, f.y, z, tx, tz, -tz, tx); }
  });
  return best;
}

export function dressQuality(s: Host, W: number, H: number) {
  const { f, b } = s;
  if ((f.detail as { dressing?: unknown }).dressing !== 'quality' || f.side) return;
  const face = Math.max(s.bandFace ?? 0.49, s.crown?.d ?? 0) + LIP, top = Math.max(H, s.crown?.top ?? H) + 0.02;
  b.box(CAP, -0.02, H - CAP_H, -(f.back ?? 0.1), W + 0.02, top, face);
  const at = overEntrance(f);
  if (!at) return;
  b.with(at, () => {
    const v = s.gy(ASIDE, 0.8) + (entranceOf(f)?.treatment === 'recessed' ? RISE_RECESSED : RISE), pins = s.own('blade_sign');
    for (const p of pins) s.put(p.fx, ASIDE, v, 0.02);
    if (!pins.length) s.blade(ASIDE, v, 0.6, 'rect', 1.3, 0);
  });
  s.filled.add('blade_sign');
  s.filled.add('fascia');
}
