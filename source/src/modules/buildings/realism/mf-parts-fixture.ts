import { SURF, type P3 } from '../mesh.ts';
import type { KitWall, SiteKit, Surf } from './mf-site-kit.ts';
import { B, L, MAT, R, T, isClose, levelOf, paint, part, worldPart, type Brush, type P2, type PartOpts } from './mf-parts-core.ts';
import { moulding, spaced, type Along, type RunOpts } from './mf-parts-mould.ts';

const glow = (c?: number) => (c === undefined ? MAT.lamp : paint(c, SURF.lamp));
type LampOpts = PartOpts & { glow?: number; size?: number };

export function sconce(w: KitWall, s: number, y: number, o: LampOpts & { kind?: 'cylinder' | 'globe' | 'box' } = {}) {
  if (levelOf(w) > 0) return false;
  const k = o.size ?? 1, kind = o.kind ?? 'cylinder', z = 0.17 * k;
  return part(w, [s - 0.1, s + 0.1, y - 0.15, y + 0.15, 0, z], o, (g) => {
    const m = o.surf ?? MAT.iron, L0 = glow(o.glow);
    if (!g.close) { g.use(L0).block(s - 0.07 * k, s + 0.07 * k, y - 0.13 * k, y + 0.13 * k, 0, 0.16 * k, 0); return; }
    g.use(m);
    if (kind === 'box') {
      const a = s - 0.08 * k, b = s + 0.08 * k, lo = y - 0.13 * k, hi = y + 0.13 * k, f = 0.16 * k;
      g.block(a - 0.02, b + 0.02, lo - 0.05 * k, hi + 0.05 * k, 0, 0.025, 0.006);
      g.use(L0).block(a, b, lo, hi, 0.025, f, 0, 1, L | R);
      g.use(m);
      for (const v of [lo - 0.035 * k, hi]) g.block(a - 0.012, b + 0.012, v, v + 0.035 * k, 0.025, f + 0.012, 0.005);
      for (const x of [a, b]) g.bar([x, lo, f], [x, hi, f], 0.016 * k);
      g.bar([a, y + 0.06 * k, f + 0.004], [b, y + 0.06 * k, f + 0.004], 0.012 * k);
      return;
    }
    g.disc(s, y, 0, 0.03, 0.08 * k);
    if (kind === 'globe') {
      g.tube([[s, y - 0.02 * k, 0.02], [s, y - 0.08 * k, z * 0.6], [s, y - 0.06 * k, z]], 0.016 * k, 6, false);
      g.lathe(s, z, [[0, y - 0.09 * k], [0.03 * k, y - 0.08 * k], [0.065 * k, y - 0.02 * k], [0, y - 0.02 * k]], 12);
      g.use(L0).ball(s, y + 0.07 * k, z, 0.12 * k, 14, 1, 8);
      return;
    }
    g.block(s - 0.025 * k, s + 0.025 * k, y - 0.06 * k, y + 0.06 * k, 0.02, z, 0);
    g.use(L0).cyl(s, z, y - 0.13 * k, y + 0.13 * k, 0.06 * k, 12, 0.06 * k, false);
    g.use(m);
    for (const v of [-0.2, 0.13]) g.cyl(s, z, y + v * k, y + (v + 0.07) * k, 0.07 * k, 12);
    for (const x of [-1, 1]) g.bar([s + x * 0.064 * k, y - 0.13 * k, z], [s + x * 0.064 * k, y + 0.13 * k, z], 0.012 * k);
  });
}

export function lantern(w: KitWall, s: number, y: number, o: LampOpts = {}) {
  if (levelOf(w) > 0) return false;
  const k = o.size ?? 1, z = 0.24 * k, r0 = 0.09 * k, r1 = 0.14 * k, lo = y - 0.18 * k, hi = y + 0.16 * k, q = Math.PI / 4;
  return part(w, [s - 0.12, s + 0.12, lo, hi, 0, z], o, (g) => {
    const m = o.surf ?? MAT.iron;
    if (!g.close) {
      g.use(glow(o.glow)).lathe(s, z, [[r0, lo], [r1, hi]], 4, 1, true, q);
      g.use(m).lathe(s, z, [[r1 + 0.04 * k, hi], [0, hi + 0.18 * k]], 4, 1, true, q);
      return;
    }
    g.use(m).block(s - 0.05 * k, s + 0.05 * k, y - 0.14 * k, y + 0.14 * k, 0, 0.03, 0.008);
    g.tube([[s, y - 0.08 * k, 0.02], [s, y - 0.16 * k, z * 0.6], [s, lo - 0.04 * k, z]], 0.014 * k, 5, false);
    g.lathe(s, z, [[0, lo - 0.12 * k], [0.03 * k, lo - 0.07 * k], [r0 + 0.015, lo], [0, lo]], 4, 1, true, q);
    g.lathe(s, z, [[0, hi], [r1 + 0.04 * k, hi], [r1 + 0.04 * k, hi + 0.02 * k], [0.05 * k, hi + 0.12 * k], [0.02 * k, hi + 0.14 * k], [0, hi + 0.22 * k]], 4, 1, true, q);
    for (let i = 0; i < 4; i++) { const a = q + (i * Math.PI) / 2, c = Math.cos(a), d = Math.sin(a); g.bar([s + c * r0, lo, z + d * r0], [s + c * r1, hi, z + d * r1], 0.018 * k); }
    g.use(glow(o.glow)).lathe(s, z, [[r0 * 0.95, lo], [r1 * 0.95, hi]], 4, 1, true, q);
  });
}

export function gooseneck(w: KitWall, s: number, y: number, o: LampOpts & { reach?: number } = {}) {
  if (levelOf(w) > 1) return false;
  const k = o.size ?? 1, D = o.reach ?? 0.7, r = 0.17 * k, top = y + 0.3 * k;
  return part(w, [s - r, s + r, y, top, 0, D], o, (g) => {
    g.use(o.surf ?? paint(0x26302b, SURF.metal));
    const path: P3[] = [];
    if (g.close) for (let i = 0; i <= 10; i++) { const t = i / 10, an = t * Math.PI; path.push([s, y + 0.16 * k * t + 0.22 * k * Math.sin(an), (D * (1 - Math.cos(an))) / 2]); }
    else path.push([s, y, 0], [s, top, D / 2], [s, top - 0.14 * k, D]);
    g.tube(path, 0.016 * k, 6, false);
    const v = top - 0.14 * k, lip = v - 0.16 * k;
    g.lathe(s, D, [[r, lip], [r * 0.8, lip + 0.05 * k], [r * 0.35, v - 0.04 * k], [r * 0.25, v + 0.02], [0, v + 0.02]], 12);
    if (g.hi) g.disc(s, y, 0, 0.03, 0.06 * k, 8);
    g.use(glow(o.glow)).lathe(s, D, [[0, lip + 0.01], [r * 0.95, lip + 0.01]], 10);
  });
}

export function gutter(a: Along, o: RunOpts & { y?: number; kind?: 'round' | 'box'; out?: number } = {}) {
  const first = 'walls' in a ? a.walls[0] : Array.isArray(a) ? a[0] : a;
  if (!first) return false;
  const y = (o.y ?? first.top) - 0.14, x = o.out ?? 0;
  const sec: P2[] = o.kind === 'box' ? [[x, 0], [x + 0.1, 0], [x + 0.14, 0.06], [x + 0.15, 0.13], [x + 0.13, 0.13], [x + 0.1, 0.04], [x + 0.02, 0.04], [x + 0.02, 0.13], [x, 0.13]]
    : [[x, 0.12], [x + 0.01, 0.06], [x + 0.05, 0.01], [x + 0.1, 0], [x + 0.15, 0.03], [x + 0.17, 0.12], [x + 0.155, 0.12], [x + 0.13, 0.05], [x + 0.08, 0.03], [x + 0.03, 0.07], [x + 0.015, 0.12]];
  return moulding(a, y, { ends: 'cap', surf: paint(0xd8d4ca, SURF.metal), ...o, kind: sec, h: 0.14, d: x + 0.17 });
}

export function downspout(w: KitWall, s: number, o: PartOpts & { y0?: number; y1?: number; kind?: 'round' | 'box'; out?: number; hopper?: boolean } = {}) {
  const y0 = o.y0 ?? w.bottom, y1 = o.y1 ?? w.top - 0.1, z = 0.09, r = 0.045, out = o.out ?? z;
  return part(w, [s - r, s + r, y0 + 0.2, y1, 0, z], o, (g) => {
    if (g.lod > 1) return;
    const m = o.surf ?? paint(0xd8d4ca, SURF.metal);
    g.use(m);
    if (!g.close) { g.post(s, r * 2, y0 + 0.2, y1, z + r, 0, 1, !g.hi); if (o.hopper && g.hi) g.block(s - 0.16, s + 0.16, y1 - 0.35, y1, 0, 0.24, 0); return; }
    const path: P3[] = [[s, y0 + 0.15, z + 0.25], [s, y0 + 0.22, z + 0.08], [s, y0 + 0.35, z], [s, y1 - (out > z + 0.02 ? 0.45 : 0), z]];
    if (out > z + 0.02) path.push([s, y1 - 0.2, out], [s, y1, out]);
    if (o.kind === 'box') for (let i = 0; i + 1 < path.length; i++) g.bar(path[i], path[i + 1], 0.08, 0.1, 1, true);
    else g.tube(path, r, 8);
    g.use(m, 0.8);
    for (let y = y0 + 1; y < y1 - 0.6; y += 2.2) g.block(s - 0.06, s + 0.06, y, y + 0.04, 0, z + r + 0.01, 0);
    if (o.hopper) { g.use(m).block(s - 0.16, s + 0.16, y1 - 0.35, y1, 0, 0.24, 0.01); g.block(s - 0.18, s + 0.18, y1 - 0.04, y1 + 0.02, 0, 0.26, 0.005); }
  });
}

export function meter(w: KitWall, s: number, y: number, o: PartOpts & { kind?: 'electric' | 'gas'; count?: number; ground?: number } = {}) {
  if (!isClose(w)) return false;
  const n = o.count ?? 1, W = n * 0.3, gr = o.ground ?? w.bottom;
  return part(w, [s - W / 2, s + W / 2, y - 0.3, y + 0.3, 0, 0.25], o, (g) => {
    const m = o.surf ?? paint(0x8e9294, SURF.metal);
    g.use(m);
    if (o.kind === 'gas') {
      const z = 0.2;
      g.tube([[s - 0.09, y + 0.1, z], [s - 0.09, y + 0.28, z], [s - 0.4, y + 0.28, z], [s - 0.4, gr - 0.1, z]], 0.02, 6, false);
      g.tube([[s + 0.09, y + 0.1, z], [s + 0.09, y + 0.28, z], [s + 0.4, y + 0.28, z], [s + 0.4, y + 0.28, 0]], 0.02, 6, false);
      g.cube(s - 0.15, s + 0.15, y - 0.2, y + 0.12, z - 0.1, z + 0.1, 0.03);
      g.use(m, 0.85).cube(s - 0.16, s + 0.16, y - 0.08, y - 0.05, z - 0.11, z + 0.11, 0);
      g.use(m).lathe(s - 0.4, z, [[0.02, y - 0.12], [0.1, y - 0.06], [0.1, y - 0.03], [0.03, y + 0.04]], 10);
      g.use(MAT.white).front(s - 0.08, s + 0.08, y, y + 0.07, z + 0.103);
      g.use(paint(0xb3261e)).block(s - 0.46, s - 0.34, y - 0.3, y - 0.28, z + 0.02, z + 0.04, 0);
      return;
    }
    g.block(s - W / 2, s + W / 2, y - 0.25, y + 0.25, 0, 0.12, 0.01);
    g.tube([[s, y + 0.25, 0.05], [s, y + 1.6, 0.05]], 0.025, 6);
    g.tube([[s, gr - 0.1, 0.05], [s, y - 0.25, 0.05]], 0.025, 6, false);
    for (let i = 0; i < n; i++) {
      const x = s - W / 2 + 0.15 + i * 0.3;
      g.use(m, 0.8).disc(x, y, 0.12, 0.15, 0.1);
      g.use(paint(0xb8c0c2, SURF.glass)).disc(x, y, 0.15, 0.24, 0.085);
      g.use(MAT.dark).front(x - 0.04, x + 0.04, y - 0.01, y + 0.03, 0.243);
    }
  });
}

export function vent(w: KitWall, s: number, y: number, o: PartOpts & { kind?: 'louvre' | 'round' | 'hood'; width?: number; h?: number } = {}) {
  if (levelOf(w) > 1) return false;
  const kind = o.kind ?? 'louvre', W = o.width ?? (kind === 'louvre' ? 0.8 : 0.3), H = o.h ?? (kind === 'louvre' ? 0.6 : W), a = s - W / 2, b = s + W / 2, lo = y - H / 2, hi = y + H / 2;
  return part(w, [a, b, lo, hi, 0, 0.1], o, (g) => {
    const m = o.surf ?? paint(0x6c7176, SURF.metal);
    if (kind === 'hood') { g.use(m).cheek(g.hi ? [[0, lo], [0.14, lo], [0.14, lo + H * 0.3], [0.03, hi], [0, hi]] : [[0, lo], [0.14, lo], [0, hi]], a, b); return; }
    if (kind === 'round') {
      g.use(m).disc(s, y, 0, 0.03, W / 2, 14);
      g.use(MAT.dark).disc(s, y, 0.03, 0.033, W / 2 - 0.03, 14);
      if (g.close) { g.use(m); for (let i = -2; i <= 2; i++) { const v = (i * W) / 7, hw = Math.sqrt((W / 2 - 0.03) ** 2 - v * v); g.rail(y + v, 0.02, s - hw, s + hw, 0.045, 0.033, 1, true); } }
      return;
    }
    if (!g.close) { g.use(paint(m.c, SURF.louver)).front(a, b, lo, hi, 0.02); return; }
    g.use(MAT.dark).front(a, b, lo, hi, 0.01);
    g.use(m);
    const f = 0.05;
    g.block(a, a + f, lo, hi, 0, 0.06, 0); g.block(b - f, b, lo, hi, 0, 0.06, 0); g.block(a + f, b - f, lo, lo + f, 0, 0.06, 0, 1, B | T); g.block(a + f, b - f, hi - f, hi, 0, 0.06, 0, 1, B | T);
    const n = Math.max(2, Math.round((H - 2 * f) / 0.07)), st = (H - 2 * f) / n;
    g.use(m, 0.8);
    for (let i = 0; i < n; i++) { const v = lo + f + i * st; g.quad([a + f, v, 0.055, b - f, v, 0.055, b - f, v + st * 0.8, 0.015, a + f, v + st * 0.8, 0.015], 0, 1, 1, 0.9, 0.5); }
  });
}

export function conduit(w: KitWall, pts: P2[], o: PartOpts & { r?: number; count?: number; box?: boolean } = {}) {
  if (!isClose(w) || pts.length < 2) return false;
  const r = o.r ?? 0.018, n = o.count ?? 1, xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return part(w, [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys), 0, 0.1], o, (g) => {
    const m = o.surf ?? MAT.steel;
    g.use(m);
    for (let c = 0; c < n; c++) { const d = c * r * 3; g.tube(pts.map(([x, y]): P3 => [x + d, y + d, r + 0.01]), r, 5, false); }
    g.use(m, 0.8);
    for (let i = 0; i + 1 < pts.length; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], len = Math.hypot(x1 - x0, y1 - y0), k = Math.max(1, Math.round(len / 1.5)), sp = (n - 1) * r * 3, vert = Math.abs(y1 - y0) > Math.abs(x1 - x0);
      for (let j = 0; j < k; j++) { const t = (j + 0.5) / k, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t; if (vert) g.block(x - r - 0.01, x + sp + r + 0.01, y - 0.015, y + 0.015, 0, 2 * r + 0.015, 0); else g.block(x - 0.015, x + 0.015, y - r - 0.01, y + sp + r + 0.01, 0, 2 * r + 0.015, 0); }
    }
    if (o.box ?? true) { const [x, y] = pts[pts.length - 1]; g.use(m).block(x - 0.1, x + 0.1, y - 0.1, y + 0.1, 0, 0.1, 0.01); }
  });
}


type RoofOpts = PartOpts & { along?: KitWall | number; y?: number; width?: number; depth?: number; h?: number };
const PLANT = paint(0xa9aaa6, SURF.metal);

function fan(g: Brush, x: number, y: number, z: number, r: number, m: Surf) {
  g.use(m, 0.85).lathe(x, z, [[r, y], [r, y + 0.12], [r - 0.04, y + 0.12]], 12);
  g.use(MAT.dark).lathe(x, z, [[r - 0.04, y + 0.1], [0, y + 0.1]], 12);
  if (!g.close) return;
  g.use(m, 0.7);
  for (let i = 0; i < 3; i++) { const a = (i * Math.PI) / 3, c = Math.cos(a) * r, d = Math.sin(a) * r; g.bar([x - c, y + 0.125, z - d], [x + c, y + 0.125, z + d], 0.02, 0.01); }
  g.cyl(x, z, y + 0.1, y + 0.14, r * 0.2, 6);
}
function grille(g: Brush, a: number, b: number, lo: number, hi: number, z: number, m: Surf) {
  if (!g.close) { g.use(paint(0x55585a, SURF.louver)).front(a, b, lo, hi, z + 0.004); return; }
  g.use(MAT.dark).front(a, b, lo, hi, z + 0.004);
  g.use(m, 0.85);
  const n = Math.max(3, Math.round((hi - lo) / 0.09));
  for (let i = 0; i < n; i++) g.rail(lo + ((i + 0.5) * (hi - lo)) / n, ((hi - lo) / n) * 0.6, a, b, z + 0.03, z, 1, true);
}

export function rooftopUnit(k: SiteKit, x: number, z: number, o: RoofOpts & { duct?: boolean } = {}) {
  const W = (o.width ?? 2.6) / 2, D = (o.depth ?? 1.5) / 2, y = o.y ?? k.roofAt(x, z), H = o.h ?? 1.2, lo = y + 0.3, hi = lo + H;
  if (!y && o.y === undefined) return false;
  return worldPart(k, x, z, o.along ?? 0, (g) => {
    const m = o.surf ?? PLANT;
    g.use(m, 0.7).cube(-W + 0.1, W - 0.1, y - 0.1, lo, -D + 0.1, D - 0.1, 0, L | R);
    g.use(m).cube(-W, W, lo, hi, -D, D, 0.02);
    if (g.lod > 1) return;
    const n = W > 1 ? 2 : 1, r = Math.min(D * 0.7, (W * 1.2) / n / 2);
    for (let i = 0; i < n; i++) fan(g, W - 0.15 - r - i * (2 * r + 0.12), hi, 0, r, m);
    if (!g.hi) return;
    grille(g, -W * 0.1, W - 0.15, lo + 0.15, hi - 0.15, D, m);
    g.use(m, 0.93);
    for (const [p, q] of [[-W + 0.12, -W * 0.55], [-W * 0.5, -W * 0.18]]) { g.block(p, q, lo + 0.12, hi - 0.12, D, D + 0.015, 0.005); g.use(MAT.dark).front(q - 0.08, q - 0.05, lo + H * 0.45, lo + H * 0.58, D + 0.018); g.use(m, 0.93); }
    if (o.duct ?? true) { g.use(MAT.steel).cube(-W - 0.7, -W, lo + 0.3, hi - 0.25, -0.35, 0.35, 0.01); g.cube(-W - 0.7, -W - 0.2, y - 0.1, lo + 0.3, -0.35, 0.35, 0, L | R); }
  }, (g) => g.solid(-W, W, y, hi, -D, D), o);
}

export function condenser(k: SiteKit, x: number, z: number, o: RoofOpts = {}) {
  const W = (o.width ?? 0.9) / 2, y = o.y ?? k.roofAt(x, z), H = o.h ?? 0.9;
  if (!y && o.y === undefined) return false;
  return worldPart(k, x, z, o.along ?? 0, (g) => {
    const m = o.surf ?? PLANT;
    if (g.lod > 1) return;
    g.use(paint(0x55585a, SURF.louver)).cube(-W, W, y + 0.1, y + H, -W, W, 0, L | R);
    g.use(m).cube(-W - 0.02, W + 0.02, y + H - 0.06, y + H, -W - 0.02, W + 0.02, 0.01);
    g.cube(-W, W, y - 0.05, y + 0.12, -W, W, 0, L | R);
    if (g.close) for (const i of [-1, 1]) for (const j of [-1, 1]) g.bar([i * W, y + 0.1, j * W], [i * W, y + H, j * W], 0.06);
    fan(g, 0, y + H - 0.08, 0, W * 0.8, m);
  }, undefined, o);
}

export function roofVent(k: SiteKit, x: number, z: number, o: RoofOpts & { kind?: 'mushroom' | 'stack' | 'gooseneck' } = {}) {
  const y = o.y ?? k.roofAt(x, z), kind = o.kind ?? 'mushroom', H = o.h ?? (kind === 'stack' ? 1.6 : 0.8);
  if (!y && o.y === undefined) return false;
  return worldPart(k, x, z, o.along ?? 0, (g) => {
    if (g.lod > 1) return;
    g.use(o.surf ?? MAT.steel);
    if (kind === 'stack') { g.lathe(0, 0, [[0.2, y - 0.1], [0.12, y + 0.2], [0.12, y + H], [0.3, y + H + 0.05], [0, y + H + 0.25]], 10); return; }
    if (kind === 'gooseneck') {
      const R0 = 0.3, t = 0.2, c = y + H - R0, n = g.close ? 6 : 3, outer: P2[] = [[-t, y - 0.1]], inner: P2[] = [[t, y - 0.1]];
      for (let i = 0; i <= n; i++) { const an = (i / n) * Math.PI, cs = Math.cos(an), sn = Math.sin(an); outer.push([R0 - cs * (R0 + t), c + sn * (R0 + t)]); inner.push([R0 - cs * (R0 - t), c + sn * (R0 - t)]); }
      outer.push([2 * R0 + t, c - 0.15]); inner.push([2 * R0 - t, c - 0.15]);
      g.cheek([...outer, ...inner.reverse()], -0.25, 0.25, 1, true);
      return;
    }
    g.cube(-0.35, 0.35, y - 0.1, y + H * 0.5, -0.35, 0.35, 0.01, L | R | T);
    g.lathe(0, 0, [[0.25, y + H * 0.5], [0.25, y + H * 0.65], [0.45, y + H * 0.7], [0.45, y + H * 0.85], [0.3, y + H], [0, y + H + 0.05]], 12);
  }, undefined, o);
}

export function roofScreen(k: SiteKit, x: number, z: number, o: RoofOpts = {}) {
  const W = (o.width ?? 6) / 2, D = (o.depth ?? 4) / 2, y = o.y ?? k.roofAt(x, z), H = o.h ?? 2;
  if (!y && o.y === undefined) return false;
  return worldPart(k, x, z, o.along ?? 0, (g) => {
    const m = o.surf ?? paint(0x6f7376, SURF.metal);
    const C: P2[] = [[-W, D], [W, D], [W, -D], [-W, -D]];
    for (let i = 0; i < 4; i++) {
      const a = C[i], b = C[(i + 1) % 4], P = (p: P2, v: number): P3 => [p[0], v, p[1]];
      if (!g.close) { g.use(paint(m.c, SURF.louver)).bar(P(a, y + H / 2), P(b, y + H / 2), 0.06, H); continue; }
      g.use(m);
      const n = Math.round(H / 0.15);
      for (let j = 0; j < n; j++) g.bar(P(a, y + 0.2 + (j * (H - 0.2)) / n), P(b, y + 0.2 + (j * (H - 0.2)) / n), 0.04, 0.1);
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      g.use(m, 0.8);
      for (const t of [0, ...spaced(0, len, 2)]) { const f = t / len, p: P2 = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; g.bar(P(p, y - 0.1), P(p, y + H), 0.1); }
    }
  }, (g) => g.solid(-W, W, y, y + H, -D, D), o);
}
