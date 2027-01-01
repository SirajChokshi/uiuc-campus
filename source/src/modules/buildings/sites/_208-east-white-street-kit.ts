import type { KitDoor, KitWall, KitWindow, SiteKit } from '../realism/mf-site-kit.ts';
import { ALL, B, L, R, T, hash, hideDoorLamp, isCol, paint, part, stamped, type Brush, type PartOpts } from '../realism/mf-parts-core.ts';
import { SURF, type City, type Model, type P3, type Surf, type Win } from './_api.ts';

export type B6 = [number, number, number, number, number, number];
export const OVER: PartOpts = { over: true };
export const CONCRETE = paint(0xa8a398, SURF.concrete), STONE = paint(0xbdb5a4, SURF.dressed), IRON = paint(0x2b2d2f, SURF.metal);
export const STEEL = paint(0xa4a8aa, SURF.metal), GLOW = paint(0xffd6a0, SURF.lamp), SOIL = paint(0x4a3a2c, SURF.gravel);

export function ground(k: SiteKit, w: KitWall, s: number, o = 0.5) { const p = w.at(s, 0, o); return k.groundAt(p[0], p[2]); }

export const on = (w: KitWall, draw: (g: Brush) => void, solid?: (g: Brush) => void) => part(w, [0, w.length, w.bottom, w.top, 0, 1], OVER, draw, solid);

export function each(name: string, w: KitWall, v: KitWindow, draw: (g: Brush, W: number, H: number) => void, off = 0) {
  const W = Math.round((v.s1 - v.s0) * 50) / 50, H = Math.round((v.y1 - v.y0) * 50) / 50;
  stamped(w, `tn${name}${W}x${H}`, v.s0, v.y0, [v.s0, v.s1, v.y0, v.y1, 0, 0.1], { over: true, o: v.o + off }, (g) => { if (g.lod < 2) draw(g, W, H); });
}

export function winOf(w: KitWall, v: KitWindow): Win {
  const y = v.y0 + w.kit.model.base + 0.1, ps = w.raw.fit?.panels ?? [];
  for (let i = ps.length - 1; i >= 0; i--) { const p = ps[i]; if (p.win && v.s > p.s0 && v.s < p.s1 && y > p.y0 && y < p.y1) return p.win; }
  const st = w.raw.style;
  return st.ground && v.floor < w.storeys[0] + st.ground.h - 0.1 ? st.ground.win : st.win;
}

export function seat(w: KitWall, v: KitWindow) { const f = w.kit.m.facade; return f ? f.seat(winOf(w, v)) : 0; }

export function relight(city: City, model: Model, lit = 0.5, edit?: (w: Win) => Partial<Win>) {
  for (const d of model.detail ?? []) for (const w of d.walls) for (const p of w.fit?.panels ?? []) {
    if (!p.win || !p.win.mode) continue;
    p.win = { ...p.win, lit: Math.max(p.win.lit, lit), ...edit?.(p.win) };
    p.id = city.addStyle(p.win);
  }
}

export function ledge(g: Brush, a: number, b: number, y0: number, y1: number, d: number, fall = 0.03) {
  if (!g.hi) { g.block(a, b, y0, y1, 0, d, 0, 1, B | T); return; }
  g.q([a, y0, 0], [b, y0, 0], [b, y0, d], [a, y0, d], [0, -1, 0], 0.6, 0.85);
  g.front(a, b, y0, y1 - fall, d);
  g.q([a, y1 - fall, d], [b, y1 - fall, d], [b, y1, 0], [a, y1, 0], [0, 1, 0.4]);
  for (const [x, sg] of [[a, -1], [b, 1]]) g.q([x, y0, 0], [x, y0, d], [x, y1 - fall, d], [x, y1, 0], [sg, 0, 0], 0.85);
}

export function masonryTrim(name: string, w: KitWall, v: KitWindow, sill: Surf, head: Surf, headH = 0.2) {
  each(name, w, v, (g, W, H) => {
    g.use(sill);
    if (!g.hi) { g.front(-0.08, W + 0.08, -0.12, 0, 0.04); g.use(head).front(-0.1, W + 0.1, H, H + headH, 0.03); return; }
    ledge(g, -0.08, W + 0.08, -0.13, 0.02, 0.1);
    g.use(head).box(-0.1, W + 0.1, H - 0.01, H + headH, 0, 0.07, 0.008);
  });
}

export function cased(name: string, w: KitWall, v: KitWindow, sf: Surf, c = 0.1) {
  each(name, w, v, (g, W, H) => {
    g.use(sf);
    if (!g.hi) { g.front(-c, 0, 0, H, 0.03); g.front(W, W + c, 0, H, 0.03); g.front(-c, W + c, H, H + c, 0.03); g.front(-c, W + c, -c, 0, 0.03); return; }
    g.box(-c, 0.01, 0, H, 0, 0.04, 0, L | R); g.box(W - 0.01, W + c, 0, H, 0, 0.04, 0, L | R);
    g.box(-c, W + c, H - 0.01, H + c + 0.02, 0, 0.045, 0);
    if (g.close) g.box(-c - 0.015, W + c + 0.015, H + c + 0.02, H + c + 0.04, 0, 0.06, 0, L | R | T | B);
    ledge(g, -c - 0.02, W + c + 0.02, -0.07, 0.015, 0.07, 0.02);
  });
}

export function plinth(k: SiteKit, w: KitWall, h = 0.35, sf = CONCRETE, d = 0.05) {
  if (isCol(w)) return;
  for (const r of w.runs) {
    if (r.y0 > w.bottom + 0.5) continue;
    for (const [a0, b0] of w.clear(-1, h, r.s0, r.s1)) {
      if (b0 - a0 < 0.2) continue;
      const a = a0 < 0.01 ? -d : a0, b = b0 > w.length - 0.01 ? w.length + d : b0;
      const lo = Math.min(ground(k, w, a0), ground(k, w, b0), w.bottom) - 0.5;
      on(w, (g) => {
        g.use(sf);
        if (!g.hi) { g.front(a, b, lo, h, d); return; }
        g.front(a, b, lo, h, d, 0.55, 1);
        g.q([a, h, d], [b, h, d], [b, h + 0.05, 0], [a, h + 0.05, 0], [0, 1, 1]);
        for (const [x, sg] of [[a, -1], [b, 1]]) g.q([x, lo, 0], [x, lo, d], [x, h, d], [x, h + 0.05, 0], [sg, 0, 0], 0.8);
      });
    }
  }
}

export function doorFrame(w: KitWall, d: KitDoor, sf: Surf, c = 0.12, depth = 0.14) {
  hideDoorLamp(w, d.s0 - 1, d.s1 + 1, d.floor + 1, d.y1 + 0.8);
  part(w, [d.s0, d.s1, d.floor, d.y1, 0, depth], { over: true, o: d.o }, (g) => {
    g.use(sf);
    const i = 0.03, e = depth + 0.04;
    g.box(d.s0 - c, d.s0 + i, d.floor - 0.3, d.y1, -0.15, e, 0.01, L | R);
    g.box(d.s1 - i, d.s1 + c, d.floor - 0.3, d.y1, -0.15, e, 0.01, L | R);
    g.box(d.s0 - c, d.s1 + c, d.y1 - i, d.y1 + c, -0.15, e, 0.01);
    if (g.hi) g.use(STEEL).box(d.s0, d.s1, d.floor - 0.02, d.floor + 0.025, -0.05, depth + 0.04, 0.005, T);
  });
}

export function rail(g: Brush, path: P3[], sf: Surf, h = 1.05, gap = 0.14) {
  if (g.lod > 1) return;
  g.use(sf);
  for (let i = 0; i + 1 < path.length; i++) {
    const A = path[i], Z = path[i + 1], ds = Z[0] - A[0], dz = Z[2] - A[2], len = Math.hypot(ds, dz);
    if (len < 0.05) continue;
    const at = (t: number, up: number): P3 => [A[0] + ds * t, A[1] + (Z[1] - A[1]) * t + up, A[2] + dz * t];
    if (!g.hi) {
      const p = at(0, 0), q = at(1, 0), band = (u: number, v: number) => {
        const f: P3[] = [[p[0], p[1] + u, p[2]], [q[0], q[1] + u, q[2]], [q[0], q[1] + v, q[2]], [p[0], p[1] + v, p[2]]];
        g.face(f, [-dz, 0, ds]); g.face(f, [dz, 0, -ds]);
      };
      band(h - 0.07, h); band(0.08, 0.14);
      const m = Math.max(1, Math.round(len / 0.9));
      for (let j = 0; j <= m; j++) { const c = at(j / m, 0); g.strip(c[0], c[1], c[1] + h, c[2], 0.07, -dz / len, ds / len); }
      continue;
    }
    g.bar(at(0, h), at(1, h), 0.06, 0.035, 1, g.close);
    g.bar(at(0, 0.1), at(1, 0.1), 0.035);
    if (g.close) g.bar(at(0, h - 0.1), at(1, h - 0.1), 0.025);
    const posts = Math.max(1, Math.round(len / 1.8));
    for (let p = i ? 1 : 0; p <= posts; p++) g.bar(at(p / posts, 0), at(p / posts, h), 0.05);
    const n = Math.round(len / (g.close ? gap : g.hi ? gap * 2.5 : gap * 5));
    for (let j = 1; j < n; j++) { const p = at(j / n, 0); g.strip(p[0], p[1] + 0.1, p[1] + h, p[2], g.close ? 0.022 : 0.04, -dz / len, ds / len); }
  }
}
export function railSolid(g: Brush, path: P3[], h = 1.05) {
  for (let i = 0; i + 1 < path.length; i++) {
    const A = path[i], Z = path[i + 1];
    g.face([A, Z, [Z[0], Z[1] + h, Z[2]], [A[0], A[1] + h, A[2]]], [-(Z[2] - A[2]), 0, Z[0] - A[0]]);
    g.face([A, Z, [Z[0], Z[1] + h, Z[2]], [A[0], A[1] + h, A[2]]], [Z[2] - A[2], 0, -(Z[0] - A[0])]);
  }
}

export function mass(g: Brush, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) {
  if (o0 > 0.01) g.cube(s0, s1, y0, y1, o0, o1, 0, L | R | T); else g.block(s0, s1, y0, y1, o0, o1, 0, 1, L | R | T);
}

export function slider(name: string, w: KitWall, v: KitWindow, sf: Surf) {
  if (w.kit.lod > 0) return;
  each(name, w, v, (g, W, H) => {
    g.use(sf);
    g.post(W / 2, 0.1, 0, H, 0.06, -0.02, 1, !g.close);
    if (!g.close) return;
    g.post(0.04, 0.08, 0, H, 0.05, -0.02); g.post(W - 0.04, 0.08, 0, H, 0.05, -0.02);
    g.rail(0.06, 0.12, 0.08, W - 0.08, 0.05, -0.02); g.rail(H - 0.04, 0.08, 0.08, W - 0.08, 0.05, -0.02);
    g.use(IRON).box(W / 2 + 0.08, W / 2 + 0.11, 0.9, 1.12, 0.03, 0.09, 0);
  }, seat(w, v));
}

export { ALL, B, L, R, T };
