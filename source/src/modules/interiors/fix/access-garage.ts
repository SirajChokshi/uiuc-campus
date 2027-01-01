import type { XZ } from '../../../core/data.ts';
import { headFor } from '../gen/ease.ts';
import { isCirculation, type Kind } from '../kinds.ts';
import type { Cut, Door, PRoom, Plan, Wall } from '../plan.ts';

const YARD = new Set<Kind>(['garage', 'workshop']);
const DRIVE = /ramp|drive|loading|dock|sally|bay|tunnel|car ?wash/i;
const WIDEST = 2.6;

const at = (w: Wall, t: number, off = 0): XZ => [w.a[0] + w.dx * t - w.dz * off, w.a[1] + w.dz * t + w.dx * off];
const along = (w: Wall, [x, z]: XZ) => (x - w.a[0]) * w.dx + (z - w.a[1]) * w.dz;

export function wallsOff(A: PRoom, B: PRoom) {
  const [g, o] = A.kind === 'garage' ? [A, B] : [B, A];
  if (g.kind !== 'garage' || YARD.has(o.kind) || o.kind === 'reserved' || g.src.home || o.src.home) return false;
  return !DRIVE.test(`${o.src.kind} ${o.src.name ?? ''}`);
}

function depth(p: Plan, w: Wall, t: number) {
  let sum = 0;
  for (const [i, sg] of [[w.left, 1], [w.right, -1]]) {
    let d = 0;
    while (d < 2.5 && p.roomAt(...at(w, t, sg * (d + 0.4 + (w.gap ?? 0)))) === i) d += 0.25;
    sum += Math.min(d, 1.5) * 4 + d;
  }
  return sum;
}

export function closeGarages(p: Plan) {
  if (!p.rooms.some((r) => r.kind === 'garage')) return;
  for (const d of p.doors) {
    if (d.b < 0 || d.kind === 'exit' || d.kind === 'window' || (d.kind !== 'open' && d.w <= WIDEST)) continue;
    const A = p.rooms[d.a], B = p.rooms[d.b];
    if (!wallsOff(A, B)) continue;
    const w = d.wall, mid = along(w, d.at), c = w.cuts.find((q) => q.y0 < 0.1 && Math.abs((q.t0 + q.t1) / 2 - mid) < 0.02);
    if (!c) continue;
    const o = A.kind === 'garage' ? B : A, span = c.t1 - c.t0;
    const want = Math.min(span, isCirculation(o.kind) ? 1.8 : 1.6), half = want / 2;
    let t = mid, best = -Infinity;
    for (let s = c.t0 + half; s <= c.t1 - half + 1e-6; s += 0.5) for (const q of [mid, s]) {
      const v = depth(p, w, q) - Math.abs(q - mid) * 0.05;
      if (v > best) { best = v; t = q; }
    }
    const h = headFor('door', want, Math.min(A.h, B.h));
    if (d.gap) narrowTwins(p, d, c, t - half, t + half, h);
    Object.assign(c, { t0: t - half, t1: t + half, y1: h, kind: 'door' });
    Object.assign(d, { at: at(w, t), w: want, h, kind: 'door' });
  }
}

function narrowTwins(p: Plan, d: Door, c: Cut, t0: number, t1: number, h: number) {
  const w = d.wall;
  for (const o of p.walls) {
    if (o === w || !o.gap || !((o.left === d.a && o.right === d.b) || (o.left === d.b && o.right === d.a)) || Math.abs(o.dx * w.dx + o.dz * w.dz) < 0.95) continue;
    const m = at(o, o.len / 2);
    if (Math.abs(-(m[0] - w.a[0]) * w.dz + (m[1] - w.a[1]) * w.dx) > d.gap + 0.3) continue;
    const span = (a: number, b: number) => { const s = along(o, at(w, a)), e = along(o, at(w, b)); return [Math.min(s, e), Math.max(s, e)]; };
    const [lo, hi] = span(c.t0, c.t1), [a, b] = span(t0, t1);
    o.cuts = o.cuts.filter((q) => {
      if (q.y0 >= 0.1 || q.t1 <= lo + 0.05 || q.t0 >= hi - 0.05) return true;
      const s = Math.max(0, a), e = Math.min(o.len, b);
      if (e - s < 0.1) return false;
      Object.assign(q, { t0: s, t1: e, y1: h, kind: 'door' });
      return true;
    });
  }
}
