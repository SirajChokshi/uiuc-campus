
import { Plan, doorway, faceOn, fitOf, groundAt, keepGround, paint, plainWall, roofSlab, type Dir, type Face, type Pane, type Side } from '../fixes/foellinger-kit.ts';
import { inMass } from '../model.ts';
import { edgesOf, normalize } from '../poly.ts';
import { SiteKit, type KitWall } from '../realism/mf-site-kit.ts';
import { condenser, conduit, doorSurround, downspout, hash, intercom, lintel, mailbox, meter, moulding, part, roofVent, sconce as wallLight, sill, vent, type Brush, type Profile } from '../realism/mf-parts.ts';
import { SURF as S, material, pt2, shade, type Edge, type MassSite, type MeshBuf, type Model, type P3, type Site, type Surf, type XZ } from './_api.ts';

const G = 3.1, FH = 3.2, TOP = G + 2 * FH, EAVE = 0.24, RECESS = 0.18;
const XW = -681.58, ZN = -113.9, ZS = -101.0, GW = -679.4, UW = -680.6, UE = -648.9, PZ = -107.7, PX = -677.9;
const CORE = 0, GROUND = 1, PIER = 2, BRICKPIER = 3, WESTBAY = 7, EASTBAY = 8;
const NORTHBAYS: [number, number, number][] = [[4, -677.4, -673.6], [5, -669.0, -662.6], [6, -657.6, -653.8]];

const BOARD = paint(0x3a3634), FASCIA = paint(0x2c2b2d), FRAME = paint(0x242325), LIP = paint(0x4a4644, S.metal);
const RAIL2 = paint(0x3a3634), SOFFIT_FAR = paint(0xb8a282);
const CONCRETE = paint(0x85817a, S.concrete), CONCRETE2 = paint(0x76726b, S.concrete), STUCCO = paint(0xa9a59c, S.stucco), PAVE = paint(0x8d897f, S.concrete), PLINTH = paint(0x6f6b66, S.concrete);
const PIPE = paint(0x9a9c9e, S.metal), LAMP = paint(0xffd9a0, S.lamp), BRONZE = paint(0x6d6a66, S.metal), CEIL = paint(0xb4b0a6, S.concrete), SHADE = paint(0x5e5b57, S.concrete);
const GLASS: Pane = { frame: 0x1e1d1f, trim: 0x34302f, glass: 0x4a5864, cols: 1, rows: 1, trimBits: 0, recess: RECESS, deep: true, frameW: 0.08 };
const SASH: Pane = { ...GLASS, rows: 2 };
const DOOR: Pane = { ...GLASS, cols: 2 };

const ROOF: XZ[] = [
  [-677.9, -116.3], [-673.0, -116.3], [-673.0, -114.4], [-669.6, -114.4], [-669.6, -116.3],
  [-662.0, -116.3], [-662.0, -114.4], [-658.2, -114.4], [-658.2, -116.3], [-653.2, -116.3], [-653.2, -114.4], [-651.6, -114.4],
  [-651.6, -108.6], [-648.9, -108.6], [-648.9, -108.3], [-646.75, -108.3], [-646.75, -99.4], [-657.0, -99.4], [-657.0, -100.55],
  [-675.6, -100.55], [-675.6, -99.8], [-683.05, -99.8], [-683.05, -107.25], [-680.6, -107.25], [-680.6, -107.7], [-677.9, -107.7],
];
const floors = [G, G + FH];
type Draw = (k: MassSite) => void;
type Fixture = (kit: SiteKit, on: (F: Side) => KitWall | undefined) => void;

class Drawing extends Plan {
  readonly list: Draw[] = [];
  readonly fixtures: Fixture[] = [];
  add(d: Draw) { this.list.push(d); }
  fix(F: Side, d: (W: KitWall) => void) { this.fixtures.push((_kit, at) => { const W = at(F); if (W) d(W); }); }
}

function slab(b: MeshBuf, base: number, x0: number, z0: number, x1: number, z1: number, top: number, t: number, lid: Surf, edge: Surf, under: Surf) {
  const y = base + top;
  roofSlab(b, [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], t, lid, edge, under);
}
function flat(b: MeshBuf, s: Surf, x0: number, z0: number, x1: number, z1: number, y: number, up: number) {
  b.paint(s).faceTo([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], 0, up, 0);
}
function boards(b: MeshBuf, s: Surf, q: XZ[], y: number, ux: number, uz: number) {
  b.paint(s);
  const i = q.map(([x, z]) => b.v(x, y, z, 0, -1, 0, (z * ux - x * uz) * 0.7, x * ux + z * uz));
  const [a, c, d] = q, turn = (c[0] - a[0]) * (d[1] - a[1]) - (c[1] - a[1]) * (d[0] - a[0]);
  if (turn > 0) b.q(i[0], i[1], i[2], i[3]); else b.q(i[3], i[2], i[1], i[0]);
}
const soffit = (b: MeshBuf, s: Surf, x0: number, z0: number, x1: number, z1: number, y: number, alongX: boolean) =>
  boards(b, s, [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], y, alongX ? 1 : 0, alongX ? 0 : 1);
function post(b: MeshBuf, s: Surf, x: number, z: number, w: number, d: number, y0: number, y1: number) {
  b.paint(s).box(x, y0, z, w, y1 - y0, d, 1, 0, 3);
}
function pier(b: MeshBuf, s: Surf, x: number, z: number, w: number, y0: number, y1: number) {
  const h = w / 2, c = h - 0.025;
  const r: XZ[] = [[-c, -h], [c, -h], [h, -c], [h, c], [c, h], [-c, h], [-h, c], [-h, -c]];
  b.paint(s).prism(r.reverse().map(([u, v]): XZ => [x + u, z + v]), y0, y1, false);
}
function downlight(b: MeshBuf, x: number, y: number, z: number) {
  const ring = (r: number, yy: number) => Array.from({ length: 10 }, (_, i): P3 => [x + Math.cos(i * 0.6283) * r, yy, z + Math.sin(i * 0.6283) * r]);
  b.paint(FRAME).faceTo(ring(0.13, y - 0.01), 0, -1, 0);
  b.paint(LAMP).faceTo(ring(0.1, y - 0.02), 0, -1, 0);
}
function sconce(b: MeshBuf, F: Face, t: number, h: number) {
  F.bar(b.paint(FRAME), t - 0.05, t + 0.05, h - 0.1, h + 0.1, 0.08);
  const [x, y, z] = F.p(t, h, 0.12);
  b.cyl(x, y - 0.14, z, 0.06, 0.06, 0.28, 8);
  b.paint(LAMP).cyl(x, y - 0.06, z, 0.065, 0.065, 0.12, 8, false);
}

function build(f: Drawing) {
  const base = f.m.base, Y = (h: number) => base + h;
  const on = (d: Dir, line: number, a: number, z: number) => faceOn(d, line, base, a, z);
  const wall = (part: number, d: Dir, t?: number) => f.wall(part, d, t)!;
  const idx = (part: number) => f.mass(part).i;
  const deck = f.mass(CORE).d.style.deck, dark = f.mass(WESTBAY).d.style.wall;
  const RAIL = material('siding_grooved', '#4a4542', paint(0x4a4542, S.wood));
  const SOFFIT = material('siding_grooved', '#d2bd98', paint(0xd2bd98, S.wood));
  const gnd = (x: number, z: number) => groundAt(f.m, x, z) - base;

  {
    const ring = normalize([ROOF])[0], y0 = Y(TOP), y1 = Y(TOP + EAVE), edges = edgesOf(ring);
    const upper = f.m.masses.filter((q) => q.y1 > y0 - 0.1), inside = (p: XZ) => upper.some((q) => inMass(q, p[0], p[1]));
    const against = edges.map((e) => inside(pt2(e, e.len / 2, 0.1)));
    const runs: { e: Edge; s0: number; s1: number; d: number }[] = [];
    edges.forEach((e, i) => {
      if (against[i]) return;
      const n = Math.max(1, Math.round(e.len / 0.5));
      for (let j = 0; j < n; j++) {
        const s0 = (e.len * j) / n, s1 = (e.len * (j + 1)) / n, u = (s0 + s1) / 2;
        let d = 0.1;
        while (d < 1.2 && !inside(pt2(e, u, -d))) d += 0.05;
        const last = runs[runs.length - 1];
        if (last && last.e === e && Math.abs(last.d - d) < 0.01) last.s1 = s1; else runs.push({ e, s0, s1, d });
      }
    });
    const gutter: [number, number][] = [[0, y0 + 0.05], [0.09, y0 + 0.05], [0.12, y0 + 0.1], [0.13, y1 - 0.05], [0.145, y1 - 0.05], [0.145, y1 - 0.02], [0, y1 - 0.02]];
    f.add((k) => {
      const b = k.m;
      b.paint(deck).cap([ring], y1);
      b.paint(k.lod > 1 ? FASCIA : SOFFIT_FAR).cap([ring], y0, true);
      b.paint(FASCIA);
      for (const e of edges) b.wall(e, 0, e.len, y0, y1, 0, 0);
      if (k.lod > 1) return;
      for (const { e, s0, s1, d } of runs) boards(b, SOFFIT, [pt2(e, s0, 0), pt2(e, s1, 0), pt2(e, s1, -d), pt2(e, s0, -d)], y0 - 0.012, e.nx, e.nz);
      if (k.lod) return;
      b.paint(FASCIA).sweep(ring, gutter, (i) => against[i]);
    });
  }

  const column = (F: Side, c: number, w: number, h: number, tall: number, rows: number, look: Pane, wall = F.w.style.wall) => {
    const fit = fitOf(F.w), mid = F.s(c), padX = Math.min(0.15, Math.max(0.02, Math.min(mid, F.e.len - mid) - w / 2));
    const below = Math.min(0.1, h - F.foot - 0.01), floorH = rows > 1 ? FH : tall + below + Math.min(0.1, F.top - h - tall - 0.01);
    const g = f.glazed(F.w.style.win, wall, w, tall, { base: F.q.grounded ? base : undefined, ...look }, padX, below);
    const win = { ...g.win, floorH }, id = f.city.addStyle(win), a = mid - g.bw / 2, y0 = Y(h) - below;
    const y1 = Math.min(F.q.y1, y0 + rows * floorH);
    fit.cuts.push({ s0: a, s1: a + g.bw, y0, y1 });
    fit.panels.push({ src: {}, index: f.next(), s0: a, s1: a + g.bw, y0, y1, wall, depth: 0, win, id, rows, n: 1, bw: g.bw, a, base: y0, pattern: 'punched', blank: false });
  };
  const rect = (F: Face, a: number, z: number, y0: number, y1: number) => { const [s0, s1] = F.span(a, z); return { s0, s1, y0, y1 }; };

  const sashes = (g: Brush, s0: number, s1: number, y0: number, y1: number, n: number, rail: boolean) => {
    const i0 = -RECESS - 0.01, i1 = -RECESS + 0.09, t = 0.065;
    g.use(FRAME);
    g.box(s0, s0 + t, y0, y1, i0, i1, 0); g.box(s1 - t, s1, y0, y1, i0, i1, 0);
    g.box(s0 + t, s1 - t, y1 - t, y1, i0, i1, 0); g.box(s0 + t, s1 - t, y0, y0 + t, i0, i1, 0);
    const w = (s1 - s0) / n;
    for (let i = 1; i < n; i++) g.use(FRAME).box(s0 + w * i - 0.045, s0 + w * i + 0.045, y0 + t, y1 - t, i0, i1 - 0.01, 0.008);
    if (!g.close) return;
    g.use(FRAME, 1.25);
    for (let i = 0; i < n; i++) {
      const a = s0 + w * i + 0.05, z = s0 + w * (i + 1) - 0.05, mid = (y0 + y1) / 2;
      if (rail) {
        g.box(a, z, mid - 0.035, mid + 0.035, i0, i1 - 0.03, 0.006);
        g.use(PIPE, 0.8).box((a + z) / 2 - 0.04, (a + z) / 2 + 0.04, mid + 0.035, mid + 0.05, i1 - 0.05, i1 - 0.025, 0);
        g.use(FRAME, 1.25);
      }
    }
  };

  const casing = (W: KitWall, r: { s0: number; s1: number; y0: number; y1: number }) => {
    const t = 0.1, d = 0.07;
    part(W, [r.s0 - t, r.s1 + t, r.y0, r.y1 + t, 0, d], undefined, (g) => {
      g.use(BOARD);
      g.box(r.s0 - t, r.s0, r.y0, r.y1, 0, d, 0); g.box(r.s1, r.s1 + t, r.y0, r.y1, 0, d, 0);
      g.box(r.s0 - t, r.s1 + t, r.y1, r.y1 + t, 0, d, 0);
    });
  };
  const SILL = { kind: 'metal' as const, surf: BOARD, h: 0.09, d: 0.13, ext: 0.13 };
  const STONE_SILL = { kind: 'stone' as const, surf: paint(0x9a948a, S.dressed), h: 0.1, d: 0.08, ext: 0.08 };
  const LINTEL = { kind: 'steel' as const, surf: LIP, h: 0.1, d: 0.03, ext: 0.12 };

  const lights = (F: Side, c: number, w: number, h0: number, tall: number, n: number, look: Pane = GLASS) => {
    const up = h0 > G, rows = up ? 2 : 1;
    const paired = n === 4;
    column(F, c, w, h0, tall, rows, { ...look, cols: n });
    const cells = Array.from({ length: rows }, (_, r) => rect(F, c - w / 2, c + w / 2, h0 + r * FH, h0 + r * FH + tall));
    if (paired) f.add((k) => {
      if (k.lod > 1) return;
      for (let r = 0; r < rows; r++) F.box(k.m.paint(FRAME), c - 0.11, c + 0.11, h0 + r * FH, h0 + r * FH + tall, -RECESS - 0.01, 0.02);
    });
    f.fix(F, (W) => {
      for (const r of cells) {
        if (up) { casing(W, r); sill(W, r, SILL); } else { sill(W, r, STONE_SILL); lintel(W, r, LINTEL); }
        part(W, [r.s0, r.s1, r.y0, r.y1, -RECESS, 0.08], undefined, (g) => {
          if (!g.hi) return;
          sashes(g, r.s0, r.s1, r.y0, r.y1, n, (look.rows ?? 1) > 1);
        });
      }
    });
  };

  const SKIRT: Profile = [[0, 0], [0.05, 0], [0.05, 0.46], [0, 0.5]];
  const skirts = new Map<number, Side[]>();
  const skirt = (F: Side, a = F.t0, z = F.t1) => {
    const l = skirts.get(F.i) ?? []; l.push(F); skirts.set(F.i, l);
    f.add((k) => {
      if (k.lod) return;
      const b = k.m.paint(BOARD);
      F.bar(b, a, a + 0.12, G + 0.44, TOP - 0.14, 0.03); F.bar(b, z - 0.12, z, G + 0.44, TOP - 0.14, 0.03);
    });
  };
  f.fixtures.push((_kit, at) => {
    for (const l of skirts.values()) {
      const run = l.map(at).filter((W): W is KitWall => !!W);
      moulding(run, G - 0.04, { kind: SKIRT, h: 0.5, d: 0.07, surf: BOARD });
      moulding(run, TOP - 0.14, { kind: 'fillet', h: 0.14, d: 0.035, surf: BOARD });
    }
  });

  const balcony = (F: Side, a: number, z: number, depth: number, ends: boolean) => {
    const c = (a + z) / 2, w = z - a, dc = c - w * 0.14;
    column(F, dc, 1.8, G + 0.1, 2.3, 2, DOOR);
    if (w > 4) lights(F, c + w * 0.27, 0.9, G + 0.9, 1.5, 1, SASH);
    f.fix(F, (W) => {
      for (const h of floors) {
        wallLight(W, F.s(dc - 1.2), h + 1.95, { kind: 'cylinder' });
        const r = rect(F, dc - 0.9, dc + 0.9, h + 0.1, h + 2.4);
        casing(W, r);
        part(W, [r.s0, r.s1, r.y0, r.y1, -RECESS, 0.05], undefined, (g) => {
          if (!g.hi) return;
          sashes(g, r.s0, r.s1, r.y0, r.y1, 2, false);
          g.use(PIPE, 0.7).box(r.s0, r.s1, h + 0.04, r.y0, -RECESS, 0.05, 0.005);
          if (g.close) g.use(PIPE).box(r.s0 + 0.98, r.s0 + 1.01, h + 0.95, h + 1.25, -RECESS + 0.08, -RECESS + 0.12, 0);
        });
      }
    });
    f.add((k) => {
      const b = k.m;
      for (const h of floors) {
        const lo = h === G ? h - 0.04 : h - 0.3;
        if (k.lod > 1) { F.quad(b.paint(RAIL), a, z, lo, h + 1.1, depth); continue; }
        roofSlab(b, [F.p(a, h + 0.04, 0), F.p(z, h + 0.04, 0), F.p(z, h + 0.04, depth), F.p(a, h + 0.04, depth)], h + 0.04 - lo, PAVE, BOARD, SOFFIT);
        F.box(b.paint(RAIL), a, z, h + 0.04, h + 0.98, depth - 0.1, depth, 1);
        if (ends) for (const t of [a, z - 0.1]) F.box(b, t, t + 0.1, h + 0.04, h + 0.98, 0, depth - 0.1, 1);
        F.box(b.paint(FRAME), a, z, h + 1.14, h + 1.2, depth - 0.09, depth - 0.01);
        if (ends) for (const t of [a + 0.05, z - 0.05]) F.box(b, t - 0.04, t + 0.04, h + 1.14, h + 1.2, 0, depth - 0.09);
        const n = Math.round(w / (k.lod ? 1.6 : 0.7));
        for (let i = 0; i <= n; i++) {
          const t = a + 0.05 + ((w - 0.1) * i) / n;
          F.box(b, t - 0.025, t + 0.025, h + 0.98, h + 1.14, depth - 0.075, depth - 0.025, 3);
        }
        if (k.lod) continue;
        b.paint(RAIL2);
        F.box(b, a, z, h + 0.5, h + 0.56, depth, depth + 0.025);
        F.box(b, a, z, h + 0.94, h + 1.0, depth - 0.12, depth + 0.025);
        for (const t of [a + 0.06, z - 0.06]) F.box(b, t - 0.06, t + 0.06, h + 0.04, h + 0.94, depth, depth + 0.03, 3);
        if (ends) for (const [t0, t1] of [[a - 0.025, a + 0.12], [z - 0.12, z + 0.025]]) F.box(b, t0, t1, h + 0.94, h + 1.005, 0, depth - 0.12);
        if (h > G) { const [x, y, zz] = F.p(c, lo, depth / 2); downlight(b, x, y, zz); }
        if (!k.close) continue;
        for (let t = a + 0.3; t < z - 0.2; t += 0.6) F.quad(b.paint(paint(shade(RAIL.c, 0.6))), t, t + 0.015, h + 0.04, h + 0.94, depth + 0.006);
        if (hash(c, h) > 0.4) {
          const [x, y, zz] = F.p(z - 0.45, h + 0.04, 0.4);
          b.paint(paint(0x8a5a44)).cyl(x, y, zz, 0.16, 0.22, 0.4, 10);
          b.paint(paint(0x4f6a34, S.foliage)).cyl(x, y + 0.4, zz, 0.24, 0.08, 0.45, 8);
        }
      }
    });
  };

  const downpipe = (F: Face, t: number, out: number) => {
    const [x, z] = F.xz(t, 0.1), g = gnd(x, z);
    const path: P3[] = [F.p(t, G + FH, out + 0.08), F.p(t, G + 0.15, out + 0.08), F.p(t, G - 0.12, out - 0.2), F.p(t, G - 0.12, 0.3), F.p(t, G - 0.35, 0.1), F.p(t, g + 0.25, 0.1), F.p(t, g + 0.08, 0.4)];
    f.add((k) => {
      if (k.lod > 1) return;
      const b = k.m.paint(PIPE);
      for (let i = 0; i + 1 < path.length; i++) b.beam(path[i], path[i + 1], 0.09);
      if (!k.close) return;
      F.box(b, t - 0.09, t + 0.09, G + FH - 0.05, G + FH + 0.15, out, out + 0.16);
      for (const h of [0.9, 2.0]) F.bar(b.paint(FRAME), t - 0.07, t + 0.07, h, h + 0.04, 0.16);
      for (const h of [G + 0.6, G + 2.2]) F.box(b, t - 0.06, t + 0.06, h, h + 0.04, out, out + 0.14);
    });
  };

  const N = wall(CORE, 'N', -665);
  for (const [part, a, z] of NORTHBAYS) {
    const F = wall(part, 'N'), w = z - a, c = (a + z) / 2, front = ZN - 1.5;
    skirt(F);
    lights(F, c, w - 1.0, G + 0.65, 2.2, w > 5 ? 4 : 2);
    for (const d of ['E', 'W'] as Dir[]) {
      const Sd = wall(part, d);
      skirt(Sd);
      lights(Sd, ZN - 0.75, 0.7, G + 0.8, 1.9, 1, SASH);
    }
    f.add((k) => {
      if (k.lod > 1) return;
      soffit(k.m, SOFFIT, a, front, z, ZN, Y(G) - 0.015, false);
      if (!k.lod) for (const x of w > 5 ? [c - 1.6, c + 1.6] : [c]) downlight(k.m, x, Y(G) - 0.015, ZN - 0.8);
    });
  }
  balcony(N, -673.6, -669.0, 1.35, false);
  balcony(N, -662.6, -657.6, 1.35, false);
  downpipe(on('N', ZN, -680, -650), -673.5, 1.35);
  downpipe(on('N', ZN, -680, -650), -657.7, 1.35);

  {
    const x0 = -682.1, z0 = -106.7, z1 = -100.4, F = wall(WESTBAY, 'W'), c = (z0 + z1) / 2;
    skirt(F);
    lights(F, c, 3.8, G + 0.6, 2.35, 4);
    const Sd = wall(WESTBAY, 'N');
    skirt(Sd, x0, UW);
    lights(Sd, -681.35, 0.7, G + 0.8, 1.9, 1, SASH);
    const So = wall(WESTBAY, 'S');
    skirt(So);
    lights(So, -678.8, 3.2, G + 0.7, 2.1, 2);
    const gap = wall(CORE, 'W', -107.2);
    gap.coat(PZ, z0, G, TOP, dark);
    f.fix(gap, (W) => { for (const t of [-107.38, -107.02]) vent(W, gap.s(t), G + FH - 0.45, { kind: 'hood', width: 0.16, surf: LIP }); });
    f.add((k) => {
      const b = k.m;
      soffit(b, SOFFIT, x0, z0, GW, z1, Y(G) - 0.015, true);
      soffit(b, SOFFIT, GW, ZS, -675.6, z1, Y(G) - 0.015, false);
      const p = (o: number, h: number, t: number) => gap.p(t, h, o);
      b.paint(FASCIA).faceTo([p(0, G + 0.75, PZ), p(0, G + 0.75, z0), p(0.75, G + 0.35, z0), p(0.75, G + 0.35, PZ)], -0.5, 1, 0);
      if (k.lod) return;
      gap.bar(b.paint(BOARD), PZ, z0, G + FH - 0.03, G + FH + 0.03, 0.02);
    });
  }

  {
    const D = doorway(f.m)!, F = wall(GROUND, 'W', -104), c = D.c, hw = D.o.w / 2, fl = D.floor, gi = idx(GROUND);
    const pierSide = wall(PIER, 'S');
    F.coat(PZ, ZS, 0, G, dark);

    const bx = -681.28, cz = -102.8, under = G - 0.5, w0 = cz - 0.2;
    const cols: [number, number, number][] = [[bx, cz, under], [-680.2, cz + 0.08, G]];
    const fill = (b: MeshBuf, s: Surf, e: number, top: number) => post(b, s, (bx + GW) / 2, cz, GW - bx, 0.4 + 2 * e, Y(-1), Y(top));
    for (const [x, z] of cols) f.solid(gi, (_k, col) => post(col, CONCRETE, x, z, 0.55, 0.55, Y(-1), Y(G)));
    f.solid(gi, (_k, col) => fill(col, dark, 0, G));
    f.fix(F, (W) => {
      const d = W.doors[0];
      if (d) doorSurround(W, d, { kind: 'moulded', head: 'none', width: 0.16, d: 0.2, surf: FRAME, keepLamp: true });
      intercom(W, F.s(c - hw - 0.45), fl + 1.35, { buttons: 10 });
    });
    f.fix(pierSide, (W) => mailbox(W, pierSide.s(-680.1), fl + 1.35, { cols: 2, rows: 5, surf: BRONZE }));
    f.add((k) => {
      const b = k.m;
      for (const [x, z, top] of cols) {
        if (k.close) {
          pier(b, CONCRETE, x, z, 0.55, Y(-1), Y(top));
          pier(b, CONCRETE2, x, z, 0.59, Y(-1), Y(fl + 0.2));
          for (const h of [0.9, 1.8]) post(b, CONCRETE2, x, z, 0.556, 0.556, Y(fl + h), Y(fl + h + 0.015));
        } else post(b, CONCRETE, x, z, 0.55, 0.55, Y(-1), Y(top));
      }
      fill(b, STUCCO, 0, G);
      const x0 = bx - 0.3, x1 = bx + 0.3, end = cz + 0.4;
      slab(b, base, x0, PZ, GW, -106.7, G + 0.35, 0.85, FASCIA, CONCRETE, SHADE);
      slab(b, base, x0, -106.7, x1, end, G - 0.01, 0.49, CONCRETE, CONCRETE, SHADE);
      flat(b, SHADE, x1, -106.7, GW, w0, Y(G) - 0.03, -1);
      if (k.lod > 1) return;
      on('N', w0, bx, GW).quad(b.paint(dark), bx, GW, fl - 0.5, G, 0.01);
      const sz = -106.2, sy = under - 0.22;
      b.paint(FRAME).box(bx, Y(sy - 0.16), sz, 0.05, 0.32, 1.2, 1, 0, 0);
      for (const o of [-1, 1]) k.signs.push({ text: '806', p: [bx + o * 0.035, Y(sy), sz], nx: o, nz: 0, w: 1.1, h: 0.28, fg: 0xe8e4da, bg: 0x242325, serif: false, lit: false });
      for (const z of [sz - 0.45, sz + 0.45]) post(b, FRAME, bx, z, 0.02, 0.02, Y(sy + 0.16), Y(under));
      for (const z of [-105.7, -104.0]) downlight(b, -680.2, Y(G) - 0.03, z);
      if (k.lod) return;
      b.paint(PLINTH);
      F.bar(b, PZ, c - hw - 0.18, fl - 0.4, fl + 0.25, 0.03); F.bar(b, c + hw + 0.18, ZS, fl - 0.4, fl + 0.25, 0.03);
      pierSide.bar(b, XW, GW, fl - 0.4, fl + 0.25, 0.03);
      fill(b, PLINTH, 0.03, fl + 0.25);
      if (!k.close) return;
      const beam = on('W', x0, PZ, end);
      b.paint(CONCRETE2);
      for (const t of [-106.4, -105.0, -103.7]) beam.quad(b, t, t + 0.015, under + 0.02, G - 0.03, 0.005);
    });
  }

  {
    const F = wall(CORE, 'S', -665);
    balcony(F, -674.6, -670.6, 1.0, true);
    balcony(F, -661.8, -657.8, 1.0, true);
    for (const x of [-668.4, -664.0]) lights(F, x, 2.4, G + 0.8, 2.0, 2);
    f.fix(F, (W) => {
      for (const x of [-670.1, -662.3]) for (const h of floors) vent(W, F.s(x), h + 2.5, { kind: 'hood', width: 0.22, surf: LIP });
      moulding(W, G - 0.02, { kind: 'fillet', h: 0.2, d: 0.04, surf: BOARD });
      moulding(W, TOP - 0.14, { kind: 'fillet', h: 0.14, d: 0.035, surf: BOARD });
    });
    f.fix(N, (W) => {
      moulding(W, TOP - 0.14, { kind: 'fillet', h: 0.14, d: 0.035, surf: BOARD });
      moulding(W, G - 0.02, { kind: 'fillet', h: 0.2, d: 0.04, surf: BOARD });
    });
  }

  {
    const F = wall(EASTBAY, 'E'), So = wall(EASTBAY, 'S');
    skirt(F); skirt(So); skirt(wall(EASTBAY, 'N'), UE, -647.6); skirt(wall(EASTBAY, 'W'), ZS, -100.0);
    lights(F, -104.0, 4.4, G + 0.62, 2.3, 4);
    lights(So, -654.6, 3.0, G + 0.7, 2.1, 2); lights(So, -650.2, 3.0, G + 0.7, 2.1, 2);
    f.add((k) => { soffit(k.m, SOFFIT, UE, -108, -647.6, -100, Y(G) - 0.015, true); soffit(k.m, SOFFIT, -657, ZS, UE, -100, Y(G) - 0.015, false); });
  }

  {
    const gi = idx(GROUND), N0 = wall(GROUND, 'N', -665), S0 = wall(GROUND, 'S', -665), E0 = wall(GROUND, 'E', -104);
    for (const x of [-676.9, -674.9]) lights(N0, x, 0.8, 0.8, 1.75, 1, SASH);
    for (const x of [-676.5, -671.3, -667.4, -664.2, -660.2, -655.0, -651.2]) lights(S0, x, 1.6, 0.95, 1.6, 2);
    for (const z of [-106.2, -103.0]) lights(E0, z, 1.6, 0.95, 1.6, 2);
    const gs = (F: Face, t: number) => gnd(...F.xz(t, 0.2));
    f.fix(S0, (W) => {
      meter(W, S0.s(-673.9), 1.3, { kind: 'electric', count: 5, ground: gs(S0, -673.9) });
      meter(W, S0.s(-669.3), 0.95, { kind: 'gas', ground: gs(S0, -669.3) });
      for (const x of [-662.2, -657.6]) vent(W, S0.s(x), 2.4, { kind: 'hood', width: 0.25 });
      wallLight(W, S0.s(-653.1), 2.5, { kind: 'box' });
      downspout(W, S0.s(-675.1), { kind: 'box', y0: gs(S0, -675.1), y1: TOP + 0.1, out: 0.5, surf: PIPE });
    });
    f.fix(E0, (W) => {
      vent(W, E0.s(-104.6), 2.3, { kind: 'louvre', width: 0.6, h: 0.45 });
      conduit(W, [[E0.s(-107.9), 0.3], [E0.s(-107.9), 2.7], [E0.s(-107.4), 2.7]], { count: 2 });
    });
    f.fix(N0, (W) => downspout(W, N0.s(-652.3), { kind: 'box', y0: gs(N0, -652.3), y1: TOP + 0.1, out: 0.55, surf: PIPE }));
    const H = f.mass(GROUND).d.hollows?.[0], portal = N0.w.fit?.portals[0];
    const posts = H ? [...H.posts] : [];
    if (H) H.posts = [];
    for (const [x, z] of posts) f.solid(gi, (_k, col) => post(col, N0.w.style.wall, x, z, 0.5, 0.5, Y(-1), Y(G)));
    const ta = portal ? N0.e.a[0] + N0.e.tx * portal.s0 : 0, tb = portal ? N0.e.a[0] + N0.e.tx * portal.s1 : 0;
    const a = Math.min(ta, tb), z = Math.max(ta, tb), top = H ? H.top - base : 0;
    const Q = (x: number, zz: number): P3 => [x, H!.ground(x, zz) + 0.08, zz];
    const stripes: P3[][] = [], stops: P3[] = [];
    if (H && portal) {
      for (let x = a + 2.7; x < z - 1; x += 2.7) for (let j = 0; j < 4; j++) {
        const z0 = ZN + 1 + j * 1.05, z1 = z0 + 1.05;
        stripes.push([Q(x, z0), Q(x + 0.1, z0), Q(x + 0.1, z1), Q(x, z1)]);
      }
      for (let x = a + 1.35; x < z - 1; x += 2.7) if (Math.abs(x - (a + 5)) > 1.2 && Math.abs(x - (z - 5)) > 1.2) stops.push([x, H.ground(x, ZN + 4.9), ZN + 4.9]);
    }
    const back = on('N', ZN + 5.6, a, z), doors = [a + 5, z - 5].map((x) => [x, gnd(x, ZN + 5.5)]);
    f.add((k) => {
      const b = k.m, block = N0.w.style.wall;
      for (const [x, z] of posts) {
        post(b, block, x, z, 0.5, 0.5, Y(-1), Y(G));
        if (!k.lod) { post(b, PLINTH, x, z, 0.56, 0.56, Y(-1), Y(0.55)); b.paint(CONCRETE2).box(x, Y(0.55), z, 0.58, 0.07, 0.58); }
      }
      if (k.lod > 1) return;
      const far = k.lod > 0;
      for (const F of [S0, E0]) { F.bar(b.paint(PLINTH), F.t0 - 0.03, F.t1 + 0.03, -0.6, 0.55, 0.03, far); if (!far) F.bar(b.paint(CONCRETE2), F.t0 - 0.05, F.t1 + 0.05, 0.55, 0.62, 0.05); }
      if (!H || !portal) return;
      b.paint(PLINTH);
      N0.bar(b, PX, a, -0.6, 0.55, 0.03, far); N0.bar(b, z, -651.6, -0.6, 0.55, 0.03, far);
      N0.box(b.paint(CONCRETE), a, z, top - 0.3, G - 0.02, -0.5, 0.06);
      flat(b, CEIL, a, ZN, z, ZN + 5.6, H.top - 0.04, -1);
      for (let x = a + 2.6; x < z - 1; x += 5.2) b.paint(LAMP).box(x, H.top - 0.1, ZN + 2.6, 1.2, 0.06, 0.18, 1, 0, 2);
      if (far) return;
      N0.bar(b.paint(CONCRETE2), PX, a, 0.55, 0.62, 0.05); N0.bar(b, z, -651.6, 0.55, 0.62, 0.05);
      b.paint(paint(0xc8c4b8));
      for (const q of stripes) b.faceTo(q, 0, 1, 0);
      for (const [x, g] of doors) {
        back.bar(b.paint(FRAME), x - 0.55, x + 0.55, g - 0.2, 2.25, 0.04);
        back.bar(b.paint(paint(0x5a5654, S.metal)), x - 0.47, x + 0.47, g - 0.2, 2.17, 0.06);
        sconce(b, back, x + 0.9, 1.9);
        if (k.close) { back.bar(b.paint(PIPE), x + 0.3, x + 0.42, g + 1.0, g + 1.05, 0.12); back.quad(b, x - 0.44, x + 0.44, g + 0.05, g + 0.3, 0.065); }
      }
      N0.bar(b.paint(paint(0xcfcfc8)), -676.12, -675.68, 1.3, 1.85, 0.03);
      N0.quad(b.paint(paint(0x2f7a48)), -676.1, -675.7, 1.7, 1.83, 0.04);
      if (!k.close) return;
      for (let i = 0; i < 4; i++) N0.quad(b.paint(FRAME), -676.05, -675.75 - (i % 2) * 0.08, 1.6 - i * 0.07, 1.62 - i * 0.07, 0.04);
      b.paint(CONCRETE2);
      for (const [x, g, zz] of stops) b.box(x, g, zz, 1.6, 0.2, 0.18);
    });
  }

  for (const [x0, x1, z1, top] of [[XW, PX, PZ, 10.45], [-651.6, -648.0, -108.6, 10.3]]) {
    f.add((k) => { if (k.lod < 2) slab(k.m, base, x0 - 0.04, ZN - 0.04, x1 + 0.04, z1 + 0.04, top + 0.08, 0.1, deck, FASCIA, FASCIA); });
  }
  {
    const E1 = wall(BRICKPIER, 'E'), N1 = wall(BRICKPIER, 'N'), g = gnd(-647.8, -113.4);
    f.fix(E1, (W) => { downspout(W, E1.s(-113.4), { kind: 'box', y0: g, y1: 10.2, hopper: true, surf: PIPE }); wallLight(W, E1.s(-110.5), 3.2, { kind: 'box', size: 1.3 }); });
    f.add((k) => {
      if (k.lod > 1) return;
      for (const F of [E1, N1]) F.bar(k.m.paint(PLINTH), F.t0 - 0.03, F.t1 + 0.03, -0.6, 0.4, 0.03, k.lod > 0);
    });
  }

  const R = TOP + EAVE;
  f.fixtures.push((kit) => {
    for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) condenser(kit, -665.8 + j * 1.8, -110.2 + i * 1.2, { y: R + 0.1 });
    for (const [x, z] of [[-674, -110], [-672, -104], [-660, -110.5], [-658, -104.5], [-654, -111]]) roofVent(kit, x, z, { y: R, kind: 'stack', h: 0.5 });
  });
  f.add((k) => {
    if (k.lod > 1) return;
    const b = k.m;
    b.paint(paint(0x8a5a40, S.metal)).box(-667.4, Y(R), -107.8, 0.8, 0.7, 0.8);
    for (const x of [-666.1, -665.5, -664.3, -663.7]) b.paint(FRAME).box(x, Y(R), -107.8, 0.12, 0.1, 6.0);
    if (k.lod) return;
    b.paint(PIPE).box(-664.9, Y(R) + 0.15, -107.8, 0.25, 0.15, 5.6);
    b.paint(BRONZE).box(-670.5, Y(R), -106.5, 1.0, 0.35, 1.0);
    for (let i = 0; i < 4; i++) flat(b, paint(0x5c5e60, S.concrete), -669.8 + i * 0.75, -106.8, -669.2 + i * 0.75, -106.2, Y(R) + 0.015, 1);
  });
}

const plans = new WeakMap<Model, Drawing>();

export default {
  id: 'osm:way/245375045',
  style(st) { plainWall(st); },
  arrange(city, m, reg) {
    if (m.b.parts?.length !== 9) return;
    keepGround(city, m);
    const f = new Drawing(city, m, reg);
    build(f);
    plans.set(m, f);
  },
  draw(k) {
    const f = plans.get(k.model);
    if (!f || k.index !== 0) return;
    if (k.lod < 2) {
      const kit = new SiteKit(k), walls = new Map(kit.walls.map((w) => [w.raw, w]));
      for (const d of f.fixtures) d(kit, (F) => walls.get(F.w));
    }
    for (const d of f.list) d(k);
  },
  collide(k) { for (const d of plans.get(k.model)?.solids.get(k.index) ?? []) d(k, k.m); },
} satisfies Site;
