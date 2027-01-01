import { type KitDoor, type KitWall, type Rect, type SiteKit, type Surf } from '../realism/mf-site-kit.ts';
import { hideDoorLamp, isClose, part, type Brush } from '../realism/mf-parts-core.ts';
import { sconce } from '../realism/mf-parts-fixture.ts';
import { craftDoor, type DoorOpts } from '../realism/mf-craft-doors.ts';
import * as craft from '../realism/mf-craft-rails.ts';
import * as sign from '../realism/mf-craft-signs.ts';
import { type P3 } from '../mesh.ts';
import { afterMass, type Face, type Layout } from './_310-east-clark-street-layout.ts';

export const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');

export const OVER = { over: true };

export function ground(k: SiteKit, w: KitWall, s: number, o = 0.5) {
  const p = w.at(s, 0, o);
  return k.groundAt(p[0], p[2]);
}

export function entry(w: KitWall, d: KitDoor, o: DoorOpts = {}) {
  afterMass(w.kit, w.mass, () => {
    hideDoorLamp(w, d.s0 - 0.8, d.s1 + 0.8, d.floor + 1.4, d.y1 + 0.8);
    craftDoor(w, d, { over: true, ...o });
  });
}

export function light(w: KitWall, r: Rect, frame: Surf, o = 0, t = 0.06, bars = 0) {
  w.pane(r.s0, r.s1, r.y0, r.y1, o + 0.03, { frame: hex(frame.c), over: true });
  const d = o + 0.1;
  w.box(frame, r.s0 - t, r.s1 + t, r.y1, r.y1 + t, o, d, OVER);
  w.box(frame, r.s0 - t, r.s1 + t, r.y0 - t, r.y0, o, d, OVER);
  w.box(frame, r.s0 - t, r.s0, r.y0, r.y1, o, d, OVER);
  w.box(frame, r.s1, r.s1 + t, r.y0, r.y1, o, d, OVER);
  for (let i = 1; i <= bars; i++) {
    const s = r.s0 + ((r.s1 - r.s0) * i) / (bars + 1);
    w.box(frame, s - 0.025, s + 0.025, r.y0, r.y1, o + 0.02, d - 0.01, OVER);
  }
}

export function open(w: KitWall, s0: number, s1: number, y0: number, y1: number) {
  return s0 >= 0 && s1 <= w.length && w.isClear(s0, s1, y0, y1) && !w.windows.some((q) => q.s0 < s1 && q.s1 > s0 && q.y0 < y1 && q.y1 > y0);
}

export function pen(w: KitWall, draw: (g: Brush) => void, solid?: (g: Brush) => void) {
  part(w, [0, 0, 0, 0, 0, 0], OVER, draw, solid);
}

export function slab(g: Brush, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) {
  if (g.lod > 0) { g.front(s0, s1, y0, y1, o1); return; }
  g.front(s0, s1, y0, y1, o1);
  g.q([s0, y1, o0], [s1, y1, o0], [s1, y1, o1], [s0, y1, o1], [0, 1, 0]);
  g.q([s0, y0, o0], [s1, y0, o0], [s1, y0, o1], [s0, y0, o1], [0, -1, 0], 0.7);
  g.q([s0, y0, o0], [s0, y0, o1], [s0, y1, o1], [s0, y1, o0], [-1, 0, 0], 0.85);
  g.q([s1, y0, o0], [s1, y0, o1], [s1, y1, o1], [s1, y1, o0], [1, 0, 0], 0.85);
}

export function board(w: KitWall, surf: Surf, s0: number, s1: number, y0: number, y1: number, d = 0.04, o = 0) {
  if (s1 < s0) [s0, s1] = [s1, s0];
  pen(w, (g) => { g.use(surf); slab(g, s0, s1, y0, y1, o, o + d); });
}

export function band(w: KitWall, surf: Surf, y0: number, y1: number, d = 0.04, gaps: [number, number][] = []) {
  for (const r of w.runs) {
    if (r.y0 > y0 + 0.05) continue;
    for (const [a, b] of w.clear(y0, y1, r.s0, r.s1, 0.13)) {
      let t = a;
      for (const [p, q] of [...gaps].sort((m, n) => m[0] - n[0])) {
        if (q <= t || p >= b) continue;
        if (p > t + 0.05) board(w, surf, t, p, y0, y1, d);
        t = Math.max(t, q);
      }
      if (b > t + 0.05) board(w, surf, t, b, y0, y1, d);
    }
  }
}

export function corners(w: KitWall, surf: Surf, y0?: number, y1 = w.top, c = 0.13) {
  if (w.kit.lod > 0) return;
  for (const r of w.runs) {
    const lo = Math.max(y0 ?? r.y0, r.y0);
    if (r.s0 < 0.05) board(w, surf, -0.03, c, lo, y1, 0.03);
    if (r.s1 > w.length - 0.05) board(w, surf, w.length - c, w.length + 0.03, lo, y1, 0.03);
  }
}

export function rail(w: KitWall, pts: P3[], surf: Surf, h = 1.05, solid = false, o: craft.GuardOpts = {}) {
  if (isClose(w) || w.kit.col || (o.kind && w.kit.lod === 0)) { craft.guard(w, pts, { surf, h, solid, over: true, ends: 'butt', ...o }); return; }
  const step = 0.14;
  part(w, [0, 0, 0, 0, 0, 0], OVER, (g) => {
    g.use(surf);
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1], L = Math.hypot(b[0] - a[0], b[2] - a[2]);
      if (L < 0.05) continue;
      const A = (t: number, u: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + u, a[2] + (b[2] - a[2]) * t];
      const ns = -(b[2] - a[2]) / L, no = (b[0] - a[0]) / L;
      const flat = (u0: number, u1: number) => { const p = [A(0, u0), A(1, u0), A(1, u1), A(0, u1)]; g.face(p, [ns, 0, no]); g.face(p, [-ns, 0, -no]); };
      if (g.lod > 0) flat(h - 0.1, h);
      else { g.bar(A(0, h), A(1, h), 0.06, 0.05, 1, true); g.bar(A(0, 0.1), A(1, 0.1), 0.04); }
      const posts = Math.max(1, Math.round(L / 1.8));
      if (g.lod > 0) flat(0.08, 0.14);
      for (let j = i ? 1 : 0; j <= posts; j++) {
        if (g.lod > 0) { const p = A(j / posts, 0); g.strip(p[0], p[1], p[1] + h, p[2], 0.06, ns, no); }
        else g.bar(A(j / posts, 0), A(j / posts, h), 0.055);
      }
      const n = Math.max(2, Math.round(L / (g.lod > 0 ? step * 6 : step * 1.5)));
      for (let j = 0; j < n; j++) {
        const t = (j + 0.5) / n;
        if (g.close) g.bar(A(t, 0.1), A(t, h), 0.022);
        else { const p = A(t, 0); g.strip(p[0], p[1] + 0.1, p[1] + h, p[2], g.lod > 0 ? 0.08 : 0.035, ns, no); }
      }
    }
  }, solid ? (g) => {
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1];
      g.solid(Math.min(a[0], b[0]) - 0.04, Math.max(a[0], b[0]) + 0.04, Math.min(a[1], b[1]), Math.max(a[1], b[1]) + h, Math.min(a[2], b[2]) - 0.04, Math.max(a[2], b[2]) + 0.04);
    }
  } : undefined);
}

export function item(w: KitWall, kind: craft.ExtraKind, s: number, y: number, o: number, surf?: Surf, face?: [number, number]) {
  if (w.kit.lod > 0 || w.kit.col) return;
  craft.extra(w, [s, y, o], kind, { over: true, surf, face });
}

export function gallery(w: KitWall, s0: number, s1: number, y: number, o0: number, o1: number, wood: Surf, bars: Surf) {
  const o = o1 - 0.2, top = y + 1.05, foot = y + 0.14;
  pen(w, (g) => {
    g.use(wood); g.box(s0, s1, y - 0.3, y, o0, o1 - 0.04, 0);
    g.use(wood, 1.08);
    g.box(s0, s1, top - 0.16, top, o - 0.04, o + 0.04, 0);
    g.box(s0, s1, foot - 0.1, foot, o - 0.03, o + 0.03, 0);
    g.use(bars);
    const n = Math.max(2, Math.round((s1 - s0) / (g.close ? 0.13 : g.lod > 0 ? 0.5 : 0.2)));
    for (let i = 0; i < n; i++) {
      const s = s0 + ((i + 0.5) * (s1 - s0)) / n;
      if (g.close) g.box(s - 0.02, s + 0.02, foot, top - 0.16, o - 0.02, o + 0.02, 0, 3);
      else g.front(s - (g.lod > 0 ? 0.1 : 0.035), s + (g.lod > 0 ? 0.1 : 0.035), foot, top - 0.16, o);
    }
  });
}

export function unitDoor(w: KitWall, s: number, y: number, leaf: Surf, frame: Surf, o = 0, opts: DoorOpts = {}) {
  const a = s - 0.46, b = s + 0.46, h = 2.05;
  if (w.kit.col) return;
  if (isClose(w)) { craftDoor(w, { s0: a, s1: b, y0: y, y1: y + h, o }, { kind: 'panel', color: leaf, frame, over: true, solid: false, ...opts }); return; }
  pen(w, (g) => {
    g.use(leaf); g.front(a, b, y, y + h, o + 0.02);
    if (g.lod > 0) return;
    g.use(frame); slab(g, a - 0.08, a, y, y + h, o, o + 0.08); slab(g, b, b + 0.08, y, y + h, o, o + 0.08); slab(g, a - 0.08, b + 0.08, y + h, y + h + 0.08, o, o + 0.08);
  });
}

export function post(w: KitWall, surf: Surf, s: number, o: number, y0: number, y1: number, r = 0.1, foot?: Surf) {
  w.box(surf, s - r, s + r, y0 - 0.3, y1, o - r, o + r, { solid: true, over: true, back: true });
  if (foot && w.kit.lod === 0) w.box(foot, s - r - 0.015, s + r + 0.015, y0 - 0.3, y0 + 0.9, o - r - 0.015, o + r + 0.015, { over: true, back: true });
  else if (isClose(w)) pen(w, (g) => { g.use(surf, 0.94); g.cube(s - r - 0.02, s + r + 0.02, y0 - 0.1, y0 + 0.22, o - r - 0.02, o + r + 0.02, 0); g.cube(s - r - 0.02, s + r + 0.02, y1 - 0.3, y1, o - r - 0.02, o + r + 0.02, 0); });
}

export function panelSign(w: KitWall, lines: string[], s: number, y: number, width: number, h: number, fg: number, bg: number, o = 0, more: sign.BoardOpts = {}) {
  sign.board(w, lines.map((text, i) => ({ text, face: i ? 'sans' as const : 'bold' as const, size: i ? 0.8 : 1 })), s, y, width, h, { fg, bg, o, depth: 0.04, frame: 0x3a3d40, pad: 0.08, style: 'flat', over: true, ...more });
}

export function doorLamp(w: KitWall, s: number, y: number, o = 0, kind: 'box' | 'globe' | 'cylinder' = 'box') {
  sconce(w, s, y, { kind, o, over: true, size: 0.9 });
}

export function flushTrim(w: KitWall, wins: (Rect & { o?: number })[], surf: Surf, c = 0.06) {
  if (w.kit.lod > 0 || !wins.length || w.kit.col) return;
  pen(w, (g) => {
    g.use(surf);
    for (const r of wins) {
      const o = (r.o ?? 0) + 0.015;
      g.front(r.s0 - c, r.s1 + c, r.y1, r.y1 + c, o); g.front(r.s0 - c, r.s1 + c, r.y0 - c, r.y0, o);
      g.front(r.s0 - c, r.s0, r.y0, r.y1, o); g.front(r.s1, r.s1 + c, r.y0, r.y1, o);
    }
  });
}

export function slopeX(L: Layout, part: number, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number) {
  L.slope(part, [[x0, y0, z0], [x1, y1, z0], [x1, y1, z1], [x0, y0, z1]]);
}

export function infill(f: Face, breaks: number[], top: (s: number) => number, surf = f.finish) {
  const b = [...breaks].sort((p, q) => p - q);
  for (let i = 0; i + 1 < b.length; i++) {
    const p = b[i], q = b[i + 1], u = Math.max(f.top, top(p)), v = Math.max(f.top, top(q));
    if (Math.max(u, v) - f.top < 0.01) continue;
    f.gable(([[p, f.top], [q, f.top], [q, v], [p, u]] as [number, number][]).filter((c, j) => j < 2 || c[1] > f.top + 1e-3), surf);
  }
}

export interface Gable {
  f: Face; part: number; depth: number; rise: number; eave: number;
    over: number; rake: number; t: number;
  trim: Surf;
    gaps?: [number, number][];
    notches?: [number, number, number][];
    open?: [boolean, boolean];
}
