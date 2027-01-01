import type { KitWall, Rect, SiteKit, Surf } from '../realism/mf-site-kit.ts';
import { MAT, hash, paint, type Brush } from '../realism/mf-parts-core.ts';
import * as Signs from '../realism/mf-craft-signs.ts';
import { SURF, type P3 } from '../mesh.ts';
import { ground, pen, slab } from './_dunkin--planned-parenthood-champaign-hea-kit.ts';

export const concrete = paint(0xa8a59d, SURF.concrete), yellow = paint(0xd6a520), lineWhite = paint(0xd4d2ca);

export function fascia(w: KitWall, s0: number, s1: number, y: number, sec: [number, number][], surf: Surf, joints = 0) {
  if (s1 - s0 < 0.05) return;
  const d = Math.max(...sec.map((p) => p[0])), lo = Math.min(...sec.map((p) => p[1])) + y, hi = Math.max(...sec.map((p) => p[1])) + y;
  pen(w, (g) => {
    g.use(surf);
    if (g.lod > 0) { g.box(s0, s1, lo, hi, 0, d, 0); return; }
    g.cheek(sec.map(([o, u]): [number, number] => [o, y + u]), s0, s1);
    if (!joints || !g.close) return;
    g.use(surf, 0.62);
    const face = sec.filter((p) => p[0] > d - 0.005).map((p) => p[1] + y);
    const n = Math.max(1, Math.round((s1 - s0) / joints));
    for (let i = 1; i < n; i++) { const s = s0 + ((s1 - s0) * i) / n; g.front(s - 0.008, s + 0.008, Math.min(...face), Math.max(...face), d + 0.004); }
  });
}

export function curb(k: SiteKit, w: KitWall, pts: [number, number][], surf: Surf = concrete, h = 0.14, t = 0.18) {
  pen(w, (g) => {
    g.use(surf);
    for (let i = 0; i + 1 < pts.length; i++) {
      const [a, b] = pts[i], [c, d] = pts[i + 1], L = Math.hypot(c - a, d - b);
      if (L < 0.05) continue;
      const ns = (-(d - b) / L) * t / 2, no = ((c - a) / L) * t / 2, n = g.lod ? 1 : Math.ceil(L / 4);
      const P = (u: number, e: number, up: number): P3 => { const s = a + (c - a) * u, o = b + (d - b) * u; return [s + ns * e, ground(k, w, s, o) + up, o + no * e]; };
      for (let j = 0; j < n; j++) {
        const u = j / n, v = (j + 1) / n;
        g.q(P(u, -1, h), P(v, -1, h), P(v, 1, h), P(u, 1, h), [0, 1, 0]);
        g.q(P(u, 1, -0.2), P(v, 1, -0.2), P(v, 1, h), P(u, 1, h), [ns, 0, no], 0.8, 0.95);
        g.q(P(u, -1, -0.2), P(v, -1, -0.2), P(v, -1, h), P(u, -1, h), [-ns, 0, -no], 0.8, 0.95);
      }
      if (!g.lod) { g.q(P(0, -1, -0.2), P(0, 1, -0.2), P(0, 1, h), P(0, -1, h), [a - c, 0, b - d]); g.q(P(1, -1, -0.2), P(1, 1, -0.2), P(1, 1, h), P(1, -1, h), [c - a, 0, d - b]); }
    }
  });
}

export function arrow(k: SiteKit, w: KitWall, s: number, o: number, ds: number, dout: number, surf: Surf = lineWhite, len = 2.4) {
  pen(w, (g) => {
    const y = ground(k, w, s, o) + 0.05, h = len / 2;
    const P = (u: number, v: number): P3 => [s + ds * u - dout * v, y, o + dout * u + ds * v];
    g.use(surf);
    g.q(P(-h, -0.12), P(h - 0.8, -0.12), P(h - 0.8, 0.12), P(-h, 0.12), [0, 1, 0]);
    g.face([P(h - 0.8, -0.4), P(h, 0), P(h - 0.8, 0.4)], [0, 1, 0]);
  });
}

export function awning(w: KitWall, s0: number, s1: number, y: number, depth: number, drop: number, surf: Surf, valance = 0.25) {
  pen(w, (g) => {
    const lo = y - drop;
    g.use(surf); g.q([s0, y, 0], [s1, y, 0], [s1, lo, depth], [s0, lo, depth], [0, depth, drop]);
    g.front(s0, s1, lo - valance, lo, depth);
    for (const [s, d] of [[s0, -1], [s1, 1]]) g.face([[s, y, 0], [s, lo, depth], [s, lo - valance, depth], [s, lo - valance, 0]], [d, 0, 0], 0.85);
    g.use(surf, 0.6); g.q([s0, lo - valance + 0.02, 0], [s1, lo - valance + 0.02, 0], [s1, lo - valance + 0.02, depth], [s0, lo - valance + 0.02, depth], [0, -1, 0]);
    if (!g.close) return;
    g.use(surf, 0.8);
    const n = Math.max(2, Math.round((s1 - s0) / 1.5));
    for (let i = 1; i < n; i++) { const s = s0 + ((s1 - s0) * i) / n; g.q([s - 0.012, y + 0.006, 0], [s + 0.012, y + 0.006, 0], [s + 0.012, lo + 0.006, depth], [s - 0.012, lo + 0.006, depth], [0, depth, drop]); }
    g.use(MAT.iron); g.bar([s0, y, 0.03], [s1, y, 0.03], 0.05);
  });
}

export function shopFrame(w: KitWall, wins: (Rect & { o?: number; depth?: number })[], frame: Surf, transom = 0, sill: Surf = concrete) {
  if (w.kit.lod > 0 || w.kit.col || !wins.length) return;
  pen(w, (g) => {
    for (const r of wins) {
      const o = r.o ?? 0, f = o - (r.depth ?? 0.1) + 0.06;
      g.use(frame);
      g.box(r.s0, r.s1, r.y1 - 0.06, r.y1, f - 0.06, f, 0); g.box(r.s0, r.s1, r.y0, r.y0 + 0.08, f - 0.06, f, 0);
      g.box(r.s0, r.s0 + 0.06, r.y0, r.y1, f - 0.06, f, 0); g.box(r.s1 - 0.06, r.s1, r.y0, r.y1, f - 0.06, f, 0);
      if (transom && r.y1 - r.y0 > transom + 1) g.box(r.s0, r.s1, r.y1 - transom - 0.03, r.y1 - transom + 0.03, f - 0.06, f - 0.01, 0);
      g.use(sill); slab(g, r.s0 - 0.05, r.s1 + 0.05, r.y0 - 0.08, r.y0, o, o + 0.05);
    }
  });
}

export function lotLight(w: KitWall, s: number, o: number, y: number, h = 7, heads = 1) {
  pen(w, (g) => {
    g.use(concrete); g.cyl(s, o, y - 0.2, y + 0.7, 0.3, g.lod ? 6 : 10);
    g.use(paint(0x3a3632, SURF.metal)); g.cyl(s, o, y + 0.7, y + h, 0.1, g.lod ? 4 : 8, 0.06);
    for (let i = 0; i < heads; i++) {
      const d = i ? -1 : 1, a = o + d * 0.5, b = o + d * 1.2;
      g.use(paint(0x3a3632, SURF.metal)); g.bar([s, y + h - 0.1, o], [s, y + h - 0.1, a], 0.07);
      g.cube(s - 0.2, s + 0.2, y + h - 0.16, y + h - 0.02, Math.min(a, b), Math.max(a, b), 0);
      g.use(paint(0xfff2dc, SURF.lamp)); g.q([s - 0.16, y + h - 0.17, a], [s + 0.16, y + h - 0.17, a], [s + 0.16, y + h - 0.17, b], [s - 0.16, y + h - 0.17, b], [0, -1, 0]);
    }
  }, (g) => g.solid(s - 0.25, s + 0.25, y - 0.2, y + 2, o - 0.25, o + 0.25));
}

export function roofLadder(w: KitWall, s: number, y0: number, y1: number) {
  if (w.kit.lod > 0) return;
  pen(w, (g) => {
    g.use(MAT.steel);
    for (const x of [s - 0.23, s + 0.23]) { g.bar([x, y0, 0.18], [x, y1 + 0.9, 0.18], 0.05); for (let y = y0 + 0.3; y < y1; y += 2.2) g.bar([x, y, 0], [x, y, 0.18], 0.04); }
    for (let y = y0 + 0.2; y < y1 + 0.3; y += g.close ? 0.3 : 0.6) g.bar([s - 0.23, y, 0.18], [s + 0.23, y, 0.18], 0.025);
  });
}

export function camera(w: KitWall, s: number, y: number) {
  if (w.kit.lod > 0) return;
  pen(w, (g) => { g.use(MAT.white); g.box(s - 0.05, s + 0.05, y - 0.05, y + 0.08, 0, 0.2, 0); g.use(MAT.dark); g.ball(s, y - 0.06, 0.15, 0.08, 8, 0.9, 4); });
}

export function roofBox(g: Brush, s: number, o: number, y: number, W = 2.2, D = 1.4, H = 1.0) {
  const m = paint(0xa6a7a2, SURF.metal), k = 0.92 + 0.12 * hash(s, o);
  g.use(m, 0.7); g.cube(s - W / 2 + 0.05, s + W / 2 - 0.05, y, y + 0.25, o - D / 2 + 0.05, o + D / 2 - 0.05, 0);
  g.use(m, k); g.cube(s - W / 2, s + W / 2, y + 0.25, y + 0.25 + H, o - D / 2, o + D / 2, 0);
  if (g.lod > 0) return;
  g.use(paint(0x55585a, SURF.louver)); g.front(s - W / 2 + 0.1, s - 0.1, y + 0.4, y + H + 0.1, o + D / 2 + 0.01);
  g.use(MAT.dark); g.cyl(s - W / 4, o, y + 0.25 + H, y + 0.3 + H, Math.min(0.4, D / 3), 10);
}

export function neck(w: KitWall, s: number, y: number, reach = 0.6, surf: Surf = MAT.iron) {
  if (w.kit.lod > 0) return;
  pen(w, (g) => {
    g.use(surf);
    const p: P3[] = [[s, y, 0], [s, y + 0.18, reach * 0.25], [s, y + 0.24, reach * 0.6], [s, y + 0.12, reach]];
    if (g.close) { g.box(s - 0.05, s + 0.05, y - 0.07, y + 0.07, 0, 0.03, 0); g.tube(p, 0.018, 5, false); g.cyl(s, reach, y + 0.02, y + 0.14, 0.11, 8, 0.04); }
    else { g.bar(p[0], p[2], 0.035); g.bar(p[2], p[3], 0.035); g.cube(s - 0.08, s + 0.08, y + 0.03, y + 0.13, reach - 0.08, reach + 0.08, 0); }
    g.use(MAT.lamp); g.q([s - 0.07, y + 0.015, reach - 0.07], [s + 0.07, y + 0.015, reach - 0.07], [s + 0.07, y + 0.015, reach + 0.07], [s - 0.07, y + 0.015, reach + 0.07], [0, -1, 0]);
  });
}

export function cap(w: KitWall, surf: Surf, h = 0.14) {
  pen(w, (g) => { g.use(surf); g.box(-0.04, w.length + 0.04, w.crown - h, w.crown + 0.04, -0.3, 0.04, 0); });
}

export function pylon(k: SiteKit, w: KitWall, x: number, z: number, face: number, W: number, H: number, clear: number, body: Surf, content: Signs.Content) {
  const p = w.locate(x, z), y = k.groundAt(x, z);
  pen(w, (g) => {
    g.use(concrete); g.cyl(p.s, p.o, y - 0.3, y + 0.5, 0.45, g.lod ? 6 : 10);
    g.use(body); g.cyl(p.s, p.o, y + 0.5, y + clear + 0.2, 0.2, g.lod ? 6 : 10);
  }, (g) => g.solid(p.s - 0.4, p.s + 0.4, y - 0.3, y + 3, p.o - 0.4, p.o + 0.4));
  const a = Signs.stand(k, x, z, face, y), b = Signs.stand(k, x, z, (face + 180) % 360, y);
  Signs.board(a, content, 0, clear + H / 2, W, H, { o: 0, depth: 0.15, frame: body.c, solid: false });
  Signs.board(b, content, 0, clear + H / 2, W, H, { o: 0, depth: 0.15, frame: body.c, solid: false });
}
