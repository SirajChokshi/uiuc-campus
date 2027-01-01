import { MODE, type MeshBuf, type P3, type Surf } from './_api.ts';
import { Brush, L, MAT, R, T, hash, part, type P2, type Profile } from '../realism/mf-parts-core.ts';
import { steps as flight } from '../realism/mf-parts-entry.ts';
import { craftDoor, hideGeneratedDoor, type DoorKind, type DoorOpts } from '../realism/mf-craft-doors.ts';
import { handle } from '../realism/mf-craft-doors-leaf.ts';
import { frame as host, guard as rail, handrail, type Frame, type GuardOpts, type HandrailOpts } from '../realism/mf-craft-rails.ts';
import type { KitWall, Rect, SiteKit } from '../realism/mf-site-kit.ts';
import { archCurve, fitOf, paint, type Build, type Doorway, type Face, type Head } from './_irwin-academic-center-kit.ts';

export type { Brush, KitWall, P2, Profile };

export function kitWall(k: SiteKit, F: Face): KitWall {
  const own = k.walls.find((w) => w.raw.e === F.e);
  if (own) return own;
  const host = k.walls[0];
  return Object.assign(Object.create(host) as KitWall, { raw: { ...host.raw, e: F.e }, keep: [], doors: [], storefronts: [], length: F.e.len });
}

export function fit(B: Build, F: Face, f: (w: KitWall) => void) { B.kit((k) => { if (k.walls.length) f(kitWall(k, F)); }); }

export function rect(F: Face, c: number, w: number, h0: number, h1: number): Rect { const [s0, s1] = F.span(c - w / 2, c + w / 2); return { s0, s1, y0: h0, y1: h1 }; }

export function brush(B: Build, F: Face, draw: (g: Brush) => void, solid?: (g: Brush) => void) {
  fit(B, F, (w) => part(w, [0, 0, 0, 0, 0, 0], { over: true }, draw, solid));
}

export function yard(B: Build, i: number, f: (h: Frame) => void, solid = false, F?: Face, max = 1) {
  B.add(i, (p) => f(host(p.k, F, { base: B.base })), max);
  if (solid) B.block(i, (b) => f(host({ m: b, lod: 0 }, F, { base: B.base, solid: true })));
}

export function guard(B: Build, pts: P3[], o: GuardOpts, i = 0) { yard(B, i, (h) => rail(h, pts, o)); }

export function stair(B: Build, i: number, F: Face, c: number, w: number, top: number, g: number, landing: number, surf: Surf, o: HandrailOpts) {
  const [s0, s1] = F.span(c - w / 2, c + w / 2), t = 0.32;
  fit(B, F, (W) => flight(W, s0, s1, top, g, { landing, tread: t, rails: 'none', surf }));
  const n = Math.ceil((top - g) / 0.17 - 1e-6);
  if (n < 2) return;
  const end = landing + (n - 0.5) * t, low = g + (top - g) / n;
  yard(B, i, (h) => { for (const u of [c - w / 2 + 0.08, c + w / 2 - 0.08]) handrail(h, [[u, top, Math.min(0.3, landing / 2)], [u, top, landing], [u, low, end]], o); }, false, F);
}

export function glass(B: Build, i: number, w: number, h: number, frame: number, cols = 1, rows = 1, lit = 0.9) {
  const like = B.m.detail![i].style.win;
  const G = B.glazed(like, paint(frame), w, h, { mode: MODE.punched, recess: 0.04, cols, rows, frame, frameW: 0.03, trim: frame, glass: 0x34404a, lit, lift: h < 1.6 ? 0.9 : 0.25 }, 0, 0);
  return (g: Brush, s0: number, s1: number, y0: number, y1: number, o: number) => {
    g.m.paint(paint(frame), G.id, s1 - s0).wall(g.e, s0, s1, y0 + g.base, y1 + g.base, 0, 0, o + g.off);
    g.m.style = 0; g.m.bay = 0;
  };
}
type Glass = ReturnType<typeof glass>;

function erase(m: MeshBuf, D: Doorway, base: number, steps: boolean) {
  const o = D.o, e = o.wall.e, a = o.s - o.w / 2, b = o.s + o.w / 2, y = base + D.floor, top = base + D.head;
  const inside = (i: number) => {
    const q = i * 10, dx = m.f[q] - e.a[0], dz = m.f[q + 2] - e.a[1], s = dx * e.tx + dz * e.tz, d = dx * e.nx + dz * e.nz, h = m.f[q + 1];
    if (s > a - 0.14 && s < b + 0.14 && h > y - 0.02 && h < top + 0.14 && d > -0.01 && d < 0.2) return true;
    return steps && s > a - 0.42 && s < b + 0.42 && h < y + 0.02 && d > -0.01 && d < 0.82;
  };
  for (let t = m.ni - 3, stop = Math.max(0, m.ni - 300000); t >= stop; t -= 3) {
    const v = m.idx[t];
    if (Math.abs(m.f[v * 10] - (e.a[0] + e.tx * o.s)) > 4 || Math.abs(m.f[v * 10 + 2] - (e.a[1] + e.tz * o.s)) > 4) continue;
    if (inside(v) && inside(m.idx[t + 1]) && inside(m.idx[t + 2])) m.idx[t + 1] = m.idx[t + 2] = v;
  }
}

export interface Entry {
  depth?: number;
  reveal: Surf;
  fill?: Surf;
  frame?: Surf;
  leaf?: Surf;
  kind: DoorKind | 'plank';
  leaves?: number;
  cols?: number; rows?: number;
  transom?: number;
  rise?: number; pointed?: Head;
  head?: 'glass' | 'leaf';
  metal?: Surf;
  steps?: boolean;
  sill?: Surf;
  more?: DoorOpts;
}

export function entry(B: Build, D: Doorway, E: Entry): Rect & { floor: number; spring: number } {
  const o = D.o, F = D.f, depth = E.depth ?? 0.3, s0 = o.s - o.w / 2, s1 = o.s + o.w / 2, y = D.floor;
  const rise = E.rise ?? 0, spring = E.head === 'leaf' ? D.head - rise : D.head, top = spring + rise;
  fitOf(o.wall).cuts.push({ s0, s1, y0: B.base + y - 0.02, y1: B.base + top });

  const kind = E.kind, leaf = E.leaf ?? paint(o.color), frame = E.frame ?? leaf, back = -depth;
  const n = E.leaves ?? (o.w < 1.45 ? 1 : 2), fw = 0.06, a = s0 + fw, b = s1 - fw;
  const over: Glass | undefined = rise && E.head !== 'leaf' ? glass(B, D.i, b - a, Math.max(0.3, rise), frame.c) : undefined;
  const spy: Glass | undefined = kind === 'plank' ? glass(B, D.i, 0.2, 0.22, 0x222222) : undefined;
  const door: DoorOpts | undefined = kind === 'plank' ? undefined : {
    kind, color: leaf, frame, leaves: n, inside: true, o: back, keep: true, solid: false, metal: E.metal, transom: E.transom,
    lights: E.cols || E.rows ? [E.cols ?? 1, E.rows ?? 1] : undefined, ...E.more,
  };

  B.add(D.i, (p) => {
    if (p.lod > 1) { p.b.paint(leaf).wall(o.wall.e, s0, s1, B.base + y, B.base + top, 0, 0, 0.03); return; }
    hideGeneratedDoor(p.k, o, 1.2);
    erase(p.b, D, B.base, !!E.steps);
    if (door) craftDoor(p.k, { e: o.wall.e, s0, s1, y0: y, y1: spring }, door);
  }, 2);

  brush(B, F, (g) => {
    const f = back + 0.05, seg = g.close ? 16 : g.hi ? 10 : 6;
    const H = archCurve(s0, s1, spring, rise || 0.01, E.pointed);
    const A: P2[] = rise ? Array.from({ length: seg + 1 }, (_, i): P2 => { const s = i === 0 ? s0 : i === seg ? s1 : s0 + (o.w * (1 - Math.cos((Math.PI * i) / seg))) / 2; return [s, H(s)]; }) : [];

    g.use(E.reveal);
    g.ring(s0, s1, y, spring, 0, 0, back, true, 0.95, 0.55, rise ? L | R : L | R | T, 0.7);
    if (rise) {
      for (let i = 0; i < seg; i++) {
        const [p, hp] = A[i], [q, hq] = A[i + 1];
        g.q([p, hp, 0], [q, hq, 0], [q, hq, back], [p, hp, back], [hq - hp, -(q - p), 0], 0.8, 0.5);
      }
      g.use(E.fill ?? o.wall.style.wall).sheet([...A.slice(0, seg), [s1, top + 0.01], [s0, top + 0.01]], 0.004);
    }
    g.use(E.sill ?? MAT.stone).box(s0, s1, y - 0.3, y + 0.012, back, 0.04, 0.01, T);
    g.use(MAT.dark).front(s0, s1, y, top, back - 0.03);
    if (over) {
      over(g, a, b, spring, top, back + 0.015);
      if (g.hi) {
        g.use(frame).frameOn(A, [[-0.06, back], [-0.06, back + 0.1], [0.01, back + 0.1], [0.01, back]], false, 0.9, true);
        const m = (s0 + s1) / 2, bars = 5;
        for (let j = 1; j < bars; j++) {
          const [s, h] = A[Math.round((seg * j) / bars)];
          g.bar([m + (s - m) * 0.25, spring + 0.04 + (h - spring) * 0.25, back + 0.04], [s, h, back + 0.04], 0.03);
        }
      }
    }
    if (!spy) return;
    if (!g.hi) { g.use(leaf).front(s0, s1, y, top, back); return; }
    g.use(frame).frame(s0, s1, y, spring, fw, f + 0.03, back, 0.9, L | R);
    g.frameOn(A, [[-fw, back], [-fw, f + 0.03], [0.01, f + 0.03], [0.01, back]], false, 0.9, true);
    const k = g.close ? 7 : 1, w = (b - a) / k;
    for (let c = 0; c < k; c++) {
      const u = a + c * w, v = u + w, gap = k > 1 ? 0.003 : 0;
      g.use(leaf, 0.97 + 0.05 * hash(c, s0)).slab([[u + gap, y + 0.02], [v - gap, y + 0.02], [v - gap, H(v)], [(u + v) / 2, H((u + v) / 2)], [u + gap, H(u)]], back, f);
    }
    const m = (a + b) / 2, iron = E.metal ?? MAT.iron;
    spy(g, m - 0.1, m + 0.1, y + 1.45, y + 1.67, f + 0.004);
    g.use(iron).frame(m - 0.125, m + 0.125, y + 1.425, y + 1.695, 0.025, f + 0.025, f);
    handle(g, 'grip', b - 0.1, y, f, -1, iron);
  });
  return { s0, s1, y0: y, y1: top, floor: y, spring };
}

export function archivolt(g: Brush, r: Rect, spring: number, rise: number, w: number, d: number, pointed: Head = false, jambs = true) {
  const H = archCurve(r.s0, r.s1, spring, rise, pointed), seg = g.close ? 18 : g.hi ? 12 : 6, W = r.s1 - r.s0;
  const A = Array.from({ length: seg + 1 }, (_, i): P2 => { const s = r.s0 + (W * (1 - Math.cos((Math.PI * i) / seg))) / 2; return [s, H(s)]; });
  const path: P2[] = jambs ? [[r.s0, r.y0], ...A, [r.s1, r.y0]] : A;
  g.frameOn(path, g.hi ? [[0, 0], [0, d * 0.4], [w * 0.3, d * 0.7], [w * 0.7, d * 0.7], [w * 0.8, d], [w, d], [w, 0]] : [[0, d], [w, d]], false, 1, true);
}

export function recessed(B: Build, i: number, F: Face, c: number, w: number, h0: number, h1: number, o: { depth: number; reveal: Surf; frame: Surf; bars?: number[]; tr?: number; lit?: number }) {
  const r = rect(F, c, w, h0, h1), back = -o.depth, pane = glass(B, i, w, h1 - h0, o.frame.c, 1, 1, o.lit ?? 0.5);
  B.add(i, (p) => { if (p.lod > 1) F.quad(p.b.paint(paint(0x3a4248)), c - w / 2, c + w / 2, h0, h1, 0.03); }, 2);
  brush(B, F, (g) => {
    pane(g, r.s0, r.s1, h0, h1, back);
    g.use(o.reveal).ring(r.s0, r.s1, h0, h1, 0, 0, back, true, 0.95, 0.6);
    if (!g.hi) return;
    g.use(o.frame).frame(r.s0, r.s1, h0, h1, 0.08, back + 0.06, back);
    for (const u of o.bars ?? []) g.post(F.s(c - w / 2 + u * w), 0.09, h0, h1, back + 0.08, back);
    if (o.tr) g.rail(h1 - o.tr, 0.08, r.s0, r.s1, back + 0.07, back);
  });
}
