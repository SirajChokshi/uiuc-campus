import type { XZ } from '../../../core/data.ts';
import { windowBeside } from '../climb/beside-edge.ts';
import { shutView } from '../climb/beside-plan.ts';
import type { Cut, Door, Plan, PRoom, Wall } from '../plan.ts';

export const isOuter = (w: Wall) => (w.left < 0) !== (w.right < 0) && !w.gap;
export const roomOf = (w: Wall) => Math.max(w.left, w.right);
export const outward = (w: Wall): XZ => (w.left >= 0 ? [w.dz, -w.dx] : [-w.dz, w.dx]);
export const along = (w: Wall, p: XZ) => (p[0] - w.a[0]) * w.dx + (p[1] - w.a[1]) * w.dz;
export function pointAt(w: Wall, t: number, out = 0): XZ {
  const [ox, oz] = outward(w);
  return [w.a[0] + w.dx * t + ox * out, w.a[1] + w.dz * t + oz * out];
}
export const toWorldDir = (p: Plan, [x, z]: XZ): XZ => [x * p.frame.c + z * p.frame.s, -x * p.frame.s + z * p.frame.c];
export const toLocalDir = (p: Plan, [x, z]: XZ): XZ => [x * p.frame.c - z * p.frame.s, x * p.frame.s + z * p.frame.c];

export function airy(p: Plan, w: Wall, t: number) {
  const open = p['open'];
  for (const d of [1.5, 4]) {
    const [x, z] = pointAt(w, t, d);
    if (p.roomAt(x, z) >= 0 || !open(...p.frame.toWorld(x, z))) return false;
  }
  const [ox, oz] = outward(w);
  return !shutView(p, pointAt(w, t), [-ox, -oz], 2) && !windowBeside(p, pointAt(w, t), [-ox, -oz], 2);
}

export const cutOf = (d: Door): Cut | undefined => {
  const t = along(d.wall, d.at);
  return d.wall.cuts.find((c) => c.kind === 'window' && t >= c.t0 - 0.01 && t <= c.t1 + 0.01);
};

export function free(w: Wall, a: number, b: number, pad: number, but?: Cut): [number, number][] {
  let out: [number, number][] = b > a ? [[a, b]] : [];
  for (const c of w.cuts) {
    if (c === but) continue;
    const lo = c.t0 - pad, hi = c.t1 + pad;
    out = out.flatMap(([x, y]) => ([[x, Math.min(y, lo)], [Math.max(x, hi), y]] as [number, number][]).filter(([m, n]) => n > m + 1e-6));
  }
  return out;
}

export function cutWindow(p: Plan, w: Wall, t0: number, t1: number, y0: number, y1: number): Door {
  const a = roomOf(w), [ox, oz] = outward(w);
  w.cuts.push({ t0, t1, y0, y1, kind: 'window' });
  const d: Door = { at: pointAt(w, (t0 + t1) / 2), n: [-ox, -oz], w: t1 - t0, h: y1 - y0, kind: 'window', a, b: -1, wall: w, gap: 0 };
  p.windows.push(d); p.rooms[a].windows.push(d);
  return d;
}

export function moveWindow(d: Door, c: Cut, t0: number, t1: number, y0: number, y1: number) {
  c.t0 = t0; c.t1 = t1; c.y0 = y0; c.y1 = y1;
  d.at = pointAt(d.wall, (t0 + t1) / 2); d.w = t1 - t0; d.h = y1 - y0;
}

export function dropWindows(p: Plan, r: PRoom, gone: Door[]) {
  if (!gone.length) return;
  const set = new Set(gone);
  for (const d of gone) { const c = cutOf(d); if (c) d.wall.cuts.splice(d.wall.cuts.indexOf(c), 1); }
  r.windows = r.windows.filter((d) => !set.has(d));
  p.windows = p.windows.filter((d) => !set.has(d));
}

export const outside = (r: PRoom) => r.windows.filter((d) => d.b < 0);
