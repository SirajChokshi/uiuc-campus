
import type { V3 } from '../../../core/physics.ts';
import { levelOf, roomIn, type HeroRoom, type HeroSpec } from '../../interiors/hero-spec.ts';
import { rd, rw } from '../../interiors/geom.ts';
import { chord, outline } from '../tightrooms/authored.ts';
import { strolls } from '../tightrooms/walk.ts';
import { clamp, type Cast, type Frame } from './walkin-cam-gate.ts';

const CLOSED = /rest|toilet|bath|wc|vestibul|closet|storage|locker|practice|study|office|mail|stair|stack|bed|dorm|lift|elevator|booth|pantry|kitchen/i;
const HALL = /hall|corridor|passage|gangway/i;

export interface Room {
  at: V3;
  width: number; run: number; height: number; kind: string;
  ceiling: number;
  slow: boolean; snug: boolean; home: boolean;
  open: number;
}

const o: V3 = { x: 0, y: 0, z: 0 }, d: V3 = { x: 0, y: 0, z: 0 };
const ray = (cast: Cast, x: number, y: number, z: number, dx: number, dy: number, dz: number, max: number) => {
  o.x = x; o.y = y; o.z = z; d.x = dx; d.y = dy; d.z = dz;
  return cast(o, d, max);
};

export function meet(f: Frame, cast: Cast, a0: number, a1: number, s: number, y: number) {
  const len = Math.abs(a1 - a0), sg = a1 > a0 ? 1 : -1;
  const r = ray(cast, f.x + f.wx(a0, s), y, f.z + f.wz(a0, s), f.nx * sg, 0, f.nz * sg, len);
  return r < len ? a0 + sg * r : NaN;
}

export function breadth(f: Frame, cast: Cast, a: number, y: number, max = 3) {
  const x = f.x + f.wx(a, 0), z = f.z + f.wz(a, 0), sx = f.wx(0, 1), sz = f.wz(0, 1);
  return Math.min(ray(cast, x, y, z, sx, 0, sz, max), ray(cast, x, y, z, -sx, 0, -sz, max));
}

export function innerFace(f: Frame, cast: Cast, from: number, y: number, half: number) {
  let lo = Infinity, hi = -Infinity;
  for (const h of [0.7, 1.2, 1.65]) for (const s of [0, -half * 0.5, half * 0.5]) {
    const a = meet(f, cast, -from, 1.5, s, y + h);
    if (Number.isNaN(a)) continue;
    lo = Math.min(lo, a);
    const b = meet(f, cast, 1.5, a - 0.05, s, y + h);
    hi = Math.max(hi, Number.isNaN(b) ? a : b);
  }
  return lo === Infinity ? null : { lo, hi };
}

export function outerFace(f: Frame, cast: Cast, from: number, y: number, half: number) {
  let hi = -Infinity;
  for (const h of [0.7, 1.2, 1.65]) for (const s of [0, -half * 0.5, half * 0.5]) {
    const a = meet(f, cast, from, -1.2, s, y + h);
    if (!Number.isNaN(a)) hi = Math.max(hi, a);
  }
  return hi === -Infinity ? null : hi;
}

export function readRoom(f: Frame, spec: HeroSpec, level: number, inside: V3, exitIn: readonly [number, number], cast: Cast): Room {
  const l = levelOf(spec, level) ?? spec.levels[0];
  const a0 = Math.min(-0.6, f.along(inside.x, inside.z)), s0 = f.aside(inside.x, inside.z);
  const ahead = Math.min(ray(cast, inside.x, inside.y + 1.2, inside.z, -f.nx, 0, -f.nz, 8), ray(cast, inside.x, inside.y + 0.6, inside.z, -f.nx, 0, -f.nz, 8));
  const deep = -a0 + ahead;
  const a = -Math.max(-a0, Math.min(2.4, deep - 0.8));
  const at = f.put({ x: 0, y: 0, z: 0 }, a, s0, inside.y);
  const r: HeroRoom | null = roomIn(l, at.x, at.z, at.y) ?? roomIn(l, inside.x, inside.z, inside.y) ?? roomIn(l, exitIn[0], exitIn[1], inside.y);
  const z = r ? outline(r.room.polygon, r.spot.at) : null, axis = z?.axis ?? 0, y = at.y + 1.6;
  const line = (x: number, zz: number, t: number, max: number) => ray(cast, x, y, zz, Math.cos(t), 0, Math.sin(t), max);
  const spans = [0, 1, 2, 3].map((i) => { const t = axis + (i * Math.PI) / 4; return line(at.x, at.z, t, 12) + line(at.x, at.z, t + Math.PI, 12); });
  let width = Math.min(...spans), run = Math.max(...spans);
  const kind = r?.room.kind ?? '';
  if (r && z && z.width > 0.6) {
    if (CLOSED.test(kind) && r.area < 40) { width = Math.min(width, z.width); run = Math.min(run, z.run); }
    else if (HALL.test(kind) && roomIn(l, at.x, at.z, at.y) === r) {
      const c = Math.cos(z.axis), s = Math.sin(z.axis), p = chord(r.room.polygon, at.x, at.z, c, s), q = chord(r.room.polygon, at.x, at.z, -s, c);
      if (p > 0.8 && q > 0.8) { width = Math.min(width, Math.max(1, Math.min(p, q))); run = Math.min(run, Math.max(p, q)); }
    }
  }
  const hit = ray(cast, at.x, y, at.z, 0, 1, 0, 5);
  let top = hit < 5 ? y + hit : Infinity;
  const lid = r && r.y + r.h - at.y >= 2 ? r.y + r.h : Infinity;
  if (lid < top && (hit >= 5 || lid > at.y + 2.2)) top = lid;
  const height = top === Infinity ? 6.6 : top - at.y;
  const open = r ? clamp((Math.min(rw(r.box), rd(r.box)) - 4) / 7, 0, 1) * clamp((r.h - 2.4) / 1.2, 0.5, 1) : 0.3;
  const tall = r && r.h > l.h + 0.5 ? Math.max(l.h, r.y + r.h - l.y) : l.h;
  return { at, width, run, height, kind, ceiling: y + hit, slow: strolls(width, run, height, false, kind), snug: open < 0.6, open, home: tall < 3 };
}
