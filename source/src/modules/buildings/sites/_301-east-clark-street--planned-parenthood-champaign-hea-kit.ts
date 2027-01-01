import { type KitDoor, type KitWall, type Rect, type SiteKit, type Surf } from '../realism/mf-site-kit.ts';
import { MAT, hash, hideDoorLamp, isClose, paint, part, type Brush } from '../realism/mf-parts-core.ts';
import { sconce } from '../realism/mf-parts-fixture.ts';
import { acUnit } from '../realism/mf-parts-window.ts';
import { craftDoor, type DoorOpts } from '../realism/mf-craft-doors.ts';
import * as craft from '../realism/mf-craft-rails.ts';
import * as sign from '../realism/mf-craft-signs.ts';
import { SURF, type P3 } from '../mesh.ts';
import { afterMass, type Face } from './_301-east-clark-street--planned-parenthood-champaign-hea-layout.ts';

export const hex = (c: number) => '#' + c.toString(16).padStart(6, '0');
export const OVER = { over: true };
export const SPLIT = { split: true };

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

export function wallPack(w: KitWall, s: number, y: number, o = 0, body: Surf = MAT.iron) {
  pen(w, (g) => {
    g.use(body);
    if (g.lod > 0) { g.box(s - 0.18, s + 0.18, y - 0.06, y + 0.2, o, o + 0.22, 0); return; }
    g.cheek([[o, y - 0.06], [o + 0.24, y + 0.02], [o + 0.24, y + 0.1], [o, y + 0.24]], s - 0.18, s + 0.18);
    g.use(paint(0xfff0d8, MAT.lamp.s));
    g.cheek([[o + 0.03, y - 0.05], [o + 0.08, y - 0.12], [o + 0.2, y - 0.07], [o + 0.21, y + 0.01]], s - 0.14, s + 0.14);
  });
}

export function open(w: KitWall, s0: number, s1: number, y0: number, y1: number) {
  return s0 >= 0 && s1 <= w.length && w.isClear(s0, s1, y0, y1) && !w.windows.some((q) => q.s0 < s1 && q.s1 > s0 && q.y0 < y1 && q.y1 > y0);
}


export function letters(w: KitWall, lines: string[], s: number, y: number, width: number, h: number, o: number, fg: number, on: number, lit = false) {
  sign.lettering(w, lines, s, y, { w: width, box: h, o, color: fg, on, lit, face: 'bold', align: 'center', depth: 0.025, over: true });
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

export interface Trim { casing?: number; surf: Surf; sill?: Surf; head?: Surf; sillD?: number; ac?: number }

export function dress(w: KitWall, wins: (Rect & { o?: number; depth?: number })[], t: Trim) {
  if (w.kit.lod > 0 || !wins.length || w.kit.col) return;
  const c = t.casing ?? 0.09, sd = t.sillD ?? 0.07, seed = w.length + w.raw.e.a[0];
  pen(w, (g) => {
    for (const r of wins) {
      const o = r.o ?? 0;
      if (c > 0) {
        g.use(t.surf);
        if (g.close) { slab(g, r.s0 - c, r.s0, r.y0, r.y1, o, o + 0.03); slab(g, r.s1, r.s1 + c, r.y0, r.y1, o, o + 0.03); }
        else { g.front(r.s0 - c, r.s0, r.y0, r.y1, o + 0.03); g.front(r.s1, r.s1 + c, r.y0, r.y1, o + 0.03); }
        g.use(t.head ?? t.surf);
        slab(g, r.s0 - c, r.s1 + c, r.y1, r.y1 + c * 1.15, o, o + 0.04);
        if (g.close) g.cheek([[o, r.y1 + c * 1.15], [o + 0.065, r.y1 + c * 1.15], [o + 0.065, r.y1 + c * 1.15 + 0.015], [o, r.y1 + c * 1.15 + 0.04]], r.s0 - c - 0.015, r.s1 + c + 0.015);
      } else if (t.head) { g.use(t.head); slab(g, r.s0 - 0.08, r.s1 + 0.08, r.y1, r.y1 + 0.16, o, o + 0.03); }
      g.use(t.sill ?? t.surf);
      if (g.close) g.cheek([[o, r.y0 - 0.08], [o + sd, r.y0 - 0.08], [o + sd, r.y0 - 0.025], [o, r.y0]], r.s0 - c - 0.03, r.s1 + c + 0.03);
      else slab(g, r.s0 - c - 0.03, r.s1 + c + 0.03, r.y0 - 0.07, r.y0, o, o + sd);
    }
  });
  if (t.ac) for (const r of wins) {
    if (hash(r.s0 * 3.1 + seed, r.y0) >= t.ac) continue;
    const W = r.s1 - r.s0, a = W > 1.3 ? r.s0 + 0.08 : r.s0, b = W > 1.3 ? r.s0 + W / 2 - 0.02 : r.s1;
    acUnit(w, { s0: a, s1: b, y0: r.y0, y1: r.y1, o: r.o }, { width: 0.56, h: 0.36, d: 0.34, over: true });
    if (isClose(w)) pen(w, (g) => { g.use(paint(0xa9a79f)); g.front(a + 0.03, b - 0.03, r.y0 + 0.03, r.y0 + 0.4, (r.o ?? 0) - (r.depth ?? 0.1) + 0.02); });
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

export function furnish(w: KitWall, s0: number, s1: number, o0: number, o1: number, y: number, chance = 0.6) {
  if (!isClose(w) || w.kit.col) return;
  craft.furnish(w, s0 + 0.1, s1 - 0.1, o0 + 0.1, o1 - 0.15, y, { kind: 'balcony', chance, solid: false, over: true, seat: 'folding', seed: s0 * 3.7 + y * 5.1 + w.raw.e.a[0] * 0.37 + w.raw.e.a[1] * 0.11 });
}

export function item(w: KitWall, kind: craft.ExtraKind, s: number, y: number, o: number, surf?: Surf, face?: [number, number]) {
  if (w.kit.lod > 0 || w.kit.col) return;
  craft.extra(w, [s, y, o], kind, { over: true, surf, face });
}

export function deck(w: KitWall, s0: number, s1: number, y: number, o0: number, o1: number, floor: Surf, edge: Surf, bars: Surf, thick = 0.22, sides = true) {
  pen(w, (g) => {
    g.use(edge); g.box(s0, s1, y - thick, y - 0.02, o0, o1, 0);
    g.use(floor); g.q([s0, y, o0], [s1, y, o0], [s1, y, o1], [s0, y, o1], [0, 1, 0]);
    if (g.close && thick > 0.2) { g.use(edge, 0.92); slab(g, s0 - 0.015, s1 + 0.015, y - 0.1, y - 0.02, o0, o1 + 0.015); }
  });
  const e = 0.06;
  rail(w, sides ? [[s0 + e, y, o0], [s0 + e, y, o1 - e], [s1 - e, y, o1 - e], [s1 - e, y, o0]] : [[s0, y, o1 - e], [s1, y, o1 - e]], bars);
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

export function gableRoof(w: KitWall, s: number, y: number, width: number, rise: number, o0: number, o1: number, roof: Surf, face: Surf, trim: Surf, over = 0.2) {
  const a = s - width / 2, b = s + width / 2, k = rise / (width / 2), t = 0.14;
  pen(w, (g) => {
    const f = o1 + over, A = a - over, B = b + over, lo = y - over * k, top = y + rise;
    g.use(face);
    g.face([[a, lo - t, o1], [b, lo - t, o1], [b, y, o1], [s, top, o1], [a, y, o1]], [0, 0, 1]);
    g.use(trim, 0.8); g.face([[A, lo - t, o0], [B, lo - t, o0], [B, lo - t, f], [A, lo - t, f]], [0, -1, 0]);
    for (const [x, d] of [[A, -1], [B, 1]]) {
      g.use(roof); g.face([[x, lo, o0], [s, top, o0], [s, top, f], [x, lo, f]], [d * k, 1, 0]);
      g.use(trim); g.face([[x, lo - t, f], [s, top - t, f], [s, top, f], [x, lo, f]], [0, 0, 1]);
      g.face([[x, lo - t, o0], [x, lo - t, f], [x, lo, f], [x, lo, o0]], [d, 0, 0]);
    }
    if (g.lod > 0) return;
    g.use(trim);
    slab(g, a, b, lo - t - 0.1, lo + 0.02, o1 - 0.2, o1 + 0.03);
    if (g.close) for (const x of [A, B]) g.bar([x, lo - 0.02, f + 0.02], [s, top - 0.02, f + 0.02], 0.04, 0.06);
  });
}

export function shedRoof(w: KitWall, s0: number, s1: number, y: number, drop: number, o0: number, o1: number, roof: Surf, trim: Surf) {
  const t = 0.16, lo = y - drop;
  pen(w, (g) => {
    g.use(roof); g.face([[s0, y, o0], [s1, y, o0], [s1, lo, o1], [s0, lo, o1]], [0, 1, 0.3]);
    g.use(trim); g.front(s0, s1, lo - t, lo, o1);
    g.face([[s0, y - t, o0], [s0, lo - t, o1], [s0, lo, o1], [s0, y, o0]], [-1, 0, 0]);
    g.face([[s1, y - t, o0], [s1, lo - t, o1], [s1, lo, o1], [s1, y, o0]], [1, 0, 0]);
    g.use(trim, 0.75); g.face([[s0, y - t, o0], [s1, y - t, o0], [s1, lo - t, o1], [s0, lo - t, o1]], [0, -1, 0]);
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

export function enclosure(w: KitWall, s0: number, s1: number, o0: number, o1: number, g0: number, h = 1.7, surf: Surf = paint(0x9a8468)) {
  part(w, [s0, s1, g0, g0 + h, o0, o1], OVER, (g) => {
    g.use(surf, g.close ? 0.7 : 1);
    g.cube(s0, s0 + 0.06, g0 - 0.2, g0 + h, o0, o1, 0); g.cube(s1 - 0.06, s1, g0 - 0.2, g0 + h, o0, o1, 0); g.cube(s0, s1, g0 - 0.2, g0 + h, o1 - 0.06, o1, 0);
    if (g.lod > 0) return;
    g.use(surf, 0.85);
    g.cube(s0 - 0.02, s1 + 0.02, g0 + h, g0 + h + 0.05, o1 - 0.09, o1 + 0.03, 0);
    for (const s of [s0, (s0 + s1) / 2, s1]) g.cube(s - 0.05, s + 0.05, g0 - 0.2, g0 + h + 0.08, o1 - 0.08, o1 + 0.04, 0);
    if (!g.close) return;
    for (let s = s0 + 0.05; s < s1 - 0.15; s += 0.15) { g.use(surf, 0.88 + 0.2 * hash(s, o1)); g.front(s, s + 0.135, g0, g0 + h, o1 + 0.008); }
  }, (g) => { g.solid(s0, s1, g0 - 0.2, g0 + h, o0, o1); });
}

export function eaveReturn(w: KitWall, s0: number, s1: number, y: number, out: number, trim: Surf, roof: Surf) {
  pen(w, (g) => {
    g.use(trim); g.box(s0, s1, y - 0.3, y, -0.05, out, 0);
    g.use(roof); g.cheek([[-0.05, y], [out, y], [-0.05, y + out * 0.6]], s0, s1);
  });
}

export function wallDormer(w: KitWall, s0: number, s1: number, h: number, back: number, skin: Surf, roof: Surf, trim: Surf) {
  const y = w.top, up = back * 0.18;
  pen(w, (g) => {
    g.use(skin);
    for (const [s, d] of [[s0, -1], [s1, 1]]) g.face([[s, y - 0.3, 0], [s, y + h + up, -back], [s, y + h, 0]], [d, 0, 0]);
    const a = s0 - 0.25, b = s1 + 0.25, f = 0.4, lo = y + h + 0.1, hi = lo + up;
    g.use(roof); g.face([[a, hi, -back], [b, hi, -back], [b, lo, f], [a, lo, f]], [0, 1, 0.2]);
    g.use(trim); g.front(a, b, lo - 0.2, lo, f);
    g.face([[a, hi - 0.2, -back], [a, lo - 0.2, f], [a, lo, f], [a, hi, -back]], [-1, 0, 0]);
    g.face([[b, hi - 0.2, -back], [b, lo - 0.2, f], [b, lo, f], [b, hi, -back]], [1, 0, 0]);
    g.use(trim, 0.75); g.face([[a, hi - 0.2, -back], [b, hi - 0.2, -back], [b, lo - 0.2, f], [a, lo - 0.2, f]], [0, -1, 0]);
  });
}

export function bikeRack(w: KitWall, s0: number, n: number, o: number, y: number, surf: Surf) {
  if (w.kit.lod > 0) return;
  pen(w, (g) => {
    g.use(surf);
    for (let i = 0; i < n; i++) {
      const s = s0 + i * 0.9;
      if (g.close) g.tube([[s, y - 0.1, o], [s, y + 0.7, o], [s, y + 0.82, o + 0.06], [s, y + 0.86, o + 0.16], [s, y + 0.86, o + 0.44], [s, y + 0.82, o + 0.54], [s, y + 0.7, o + 0.6], [s, y - 0.1, o + 0.6]], 0.024, 6, false);
      else { g.bar([s, y - 0.1, o], [s, y + 0.85, o], 0.045); g.bar([s, y - 0.1, o + 0.6], [s, y + 0.85, o + 0.6], 0.045); g.bar([s, y + 0.85, o - 0.02], [s, y + 0.85, o + 0.62], 0.045); }
    }
  });
}

export function balconyStack(w: KitWall, s: number, width: number, depth: number, floors: number[], top: number, skin: Surf, trim: Surf, bars: Surf, roof?: Surf, rise = 0.9) {
  const a = s - width / 2, b = s + width / 2, c = 0.14;
  w.box(skin, a, a + c, floors[0] - 0.25, top, 0, depth, OVER);
  w.box(skin, b - c, b, floors[0] - 0.25, top, 0, depth, OVER);
  for (const y of floors) {
    w.box(trim, a + c, b - c, y - 0.25, y, 0, depth, OVER);
    rail(w, [[a + c, y, depth - 0.08], [b - c, y, depth - 0.08]], bars);
    furnish(w, a + c, b - c, 0, depth, y, 0.5);
  }
  if (w.kit.lod === 0) { board(w, trim, a, a + c, floors[0] - 0.25, top, 0.02, depth); board(w, trim, b - c, b, floors[0] - 0.25, top, 0.02, depth); }
  if (roof) gableRoof(w, s, top + 0.2, width, rise, -1.5, depth, roof, skin, trim, 0.15);
  else w.box(trim, a, b, top, top + 0.25, 0, depth, OVER);
}

export function slatRail(w: KitWall, pts: P3[], surf: Surf, h = 1.05) {
  pen(w, (g) => {
    g.use(surf);
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1], L = Math.hypot(b[0] - a[0], b[2] - a[2]);
      if (L < 0.05) continue;
      const ns = -(b[2] - a[2]) / L, no = (b[0] - a[0]) / L;
      const A = (t: number, u: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + u, a[2] + (b[2] - a[2]) * t];
      const n = g.lod > 0 ? 3 : 6;
      for (let j = 0; j < n; j++) {
        const u = 0.15 + ((h - 0.15) * j) / (n - 1);
        if (g.lod > 0) { const p = [A(0, u - 0.06), A(1, u - 0.06), A(1, u + 0.06), A(0, u + 0.06)]; g.face(p, [ns, 0, no]); g.face(p, [-ns, 0, -no]); }
        else { g.use(surf, 0.9 + 0.18 * hash(j + i * 7, a[0] + a[1])); if (j === n - 1) g.bar(A(0, u + 0.04), A(1, u + 0.04), 0.12, 0.04); else g.bar(A(0, u), A(1, u), 0.035, 0.07); }
      }
      g.use(surf, 0.9);
      const posts = Math.max(1, Math.round(L / 2.4));
      for (let j = i ? 1 : 0; j <= posts; j++) g.bar(A(j / posts, 0), A(j / posts, h), 0.07);
    }
  });
}

export function lantern(w: KitWall, s: number, y: number, o = 0) {
  pen(w, (g) => {
    if (g.lod > 0) { g.use(MAT.lamp); g.front(s - 0.06, s + 0.06, y - 0.1, y + 0.1, o + 0.1); return; }
    g.use(MAT.iron); g.front(s - 0.06, s + 0.06, y - 0.14, y + 0.14, o + 0.015);
    g.box(s - 0.075, s + 0.075, y + 0.1, y + 0.14, o, o + 0.17, 0);
    g.box(s - 0.06, s + 0.06, y - 0.13, y - 0.1, o, o + 0.15, 0);
    g.use(MAT.lamp); g.box(s - 0.055, s + 0.055, y - 0.1, y + 0.1, o + 0.03, o + 0.14, 0);
  });
}

export function paintLine(k: SiteKit, w: KitWall, lines: [number, number, number, number][], surf: Surf = paint(0xcfcdc4), t = 0.09, lift = 0.05) {
  if (w.kit.col) return;
  pen(w, (g) => {
    g.use(surf);
    for (const [s0, o0, s1, o1] of lines) {
      const L = Math.hypot(s1 - s0, o1 - o0), ns = (-(o1 - o0) / L) * t / 2, no = ((s1 - s0) / L) * t / 2, n = g.lod ? 1 : Math.ceil(L / 3);
      const P = (u: number, d: number): P3 => { const s = s0 + (s1 - s0) * u + ns * d, o = o0 + (o1 - o0) * u + no * d; return [s, ground(k, w, s, o) + lift, o]; };
      for (let i = 0; i < n; i++) g.q(P(i / n, -1), P((i + 1) / n, -1), P((i + 1) / n, 1), P(i / n, 1), [0, 1, 0]);
    }
  });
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

export function pickets(w: KitWall, pts: P3[], surf: Surf, h = 1.0, gap = 0.11, t = 0.03) {
  if (w.kit.col) return;
  pen(w, (g) => {
    g.use(surf);
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1], L = Math.hypot(b[0] - a[0], b[2] - a[2]);
      if (L < 0.05) continue;
      const A = (u: number, v: number): P3 => [a[0] + (b[0] - a[0]) * u, a[1] + v, a[2] + (b[2] - a[2]) * u];
      const ns = -(b[2] - a[2]) / L, no = (b[0] - a[0]) / L;
      for (const v of [h, 0.08]) {
        if (g.lod > 0) { const p = [A(0, v - 0.06), A(1, v - 0.06), A(1, v), A(0, v)]; g.face(p, [ns, 0, no]); g.face(p, [-ns, 0, -no]); }
        else g.bar(A(0, v - 0.02), A(1, v - 0.02), 0.06, 0.045, 1, true);
      }
      const n = Math.max(2, Math.round(L / (g.lod > 0 ? gap * 3 : gap)));
      for (let j = 0; j <= n; j++) {
        const end = j === 0 || j === n, u = j / n, wd = end ? 0.06 : g.lod > 0 ? t * 2.6 : t;
        if (g.close) g.bar(A(u, end ? 0 : 0.06), A(u, h - 0.02), wd);
        else { const p = A(u, 0); g.strip(p[0], p[1] + 0.06, p[1] + h, p[2], wd, ns, no); }
      }
    }
  });
}

export function codePlaque(w: KitWall, s: number, y: number, size = 0.4, o = 0) {
  if (w.kit.lod > 0 || w.kit.col) return;
  pen(w, (g) => {
    const a = s - size / 2, b = y - size / 2, N = 21, m = (size * 0.84) / N, x0 = a + size * 0.08, y0 = b + size * 0.08, d = o + 0.02;
    g.use(paint(0xf2f2ee)); slab(g, a, a + size, b, b + size, o, d);
    g.use(paint(0x1c1d1f));
    const cell = (i: number, j: number, n = 1, k = 1, lift = 0.006) => g.front(x0 + i * m, x0 + (i + n) * m, y0 + j * m, y0 + (j + k) * m, d + lift);
    const eyes = [[0, 0], [14, 0], [0, 14]];
    for (const [i, j] of eyes) cell(i, j, 7, 7);
    if (g.close) for (let j = 0; j < N; j++) {
      let run = -1;
      for (let i = 0; i <= N; i++) {
        const on = i < N && !eyes.some(([p, q]) => i >= p - 1 && i <= p + 7 && j >= q - 1 && j <= q + 7) && hash(i * 1.7 + s, j * 2.3) > 0.5;
        if (on && run < 0) run = i;
        if (!on && run >= 0) { cell(run, j, i - run); run = -1; }
      }
    } else for (let i = 8; i < 20; i += 4) for (let j = 1; j < 20; j += 4) if (!(i > 12 && j < 8)) cell(i, j, 2, 2);
    g.use(paint(0xf2f2ee)); for (const [i, j] of eyes) cell(i + 1, j + 1, 5, 5, 0.01);
    g.use(paint(0x1c1d1f)); for (const [i, j] of eyes) cell(i + 2, j + 2, 3, 3, 0.014);
  });
}

export function infill(f: Face, breaks: number[], top: (s: number) => number, surf = f.finish) {
  const b = [...breaks].sort((p, q) => p - q);
  for (let i = 0; i + 1 < b.length; i++) {
    const p = b[i], q = b[i + 1], u = Math.max(f.top, top(p)), v = Math.max(f.top, top(q));
    if (Math.max(u, v) - f.top < 0.01) continue;
    f.gable(([[p, f.top], [q, f.top], [q, v], [p, u]] as [number, number][]).filter((c, j) => j < 2 || c[1] > f.top + 1e-3), surf);
  }
}
