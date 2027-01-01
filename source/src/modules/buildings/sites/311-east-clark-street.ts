
import * as P from '../realism/mf-parts.ts';
import { board as printed } from '../realism/mf-craft-signs.ts';
import { openBay, parking, type Bay } from '../realism/mf-craft-garage.ts';
import { craftDoor } from '../realism/mf-craft-doors.ts';
import type { WindowOpts } from '../realism/mf-craft-windows.ts';
import type { KitWall } from '../realism/mf-site-kit.ts';
import { SURF, type P3, type Surf } from '../mesh.ts';
import { laid, type Face, type Layout } from './_311-east-clark-street--planned-parenthood-champaign-hea-layout.ts';
import { bikeRack, board, codePlaque, doorLamp, entry, furnish, ground, item, pen, slab } from './_311-east-clark-street--planned-parenthood-champaign-hea-kit.ts';

const white = P.paint(0xeeeeea), bars = P.paint(0x8e959b), blue = P.paint(0x4f6a8c), grey = P.paint(0x9a9ea2, SURF.metal);
const F = 3.0, COLS = [1.5, 4.0, 8.3, 11.4], STRIP = 6.0, LOW = 4.0, HIGH = 7.7, FOOT = 3.3, EAVE = 9;
const clad = P.paint(0xd9dfe4), seam = P.paint(0xbcc3ca), dark = P.paint(0x3d4247);
const hung: WindowOpts = { kind: 'hung', depth: 0.07, frame: 0xeeeeea, frameW: 0.05, reveal: 0xeeeeea, trim: 0xeeeeea, casing: 0.05, sill: false, blinds: 0.75, blindKind: 'fine', blindSurf: 0xf0f0ec, lit: 0.5 };
const slider: WindowOpts = { ...hung, kind: 'slide', lights: 2, depth: 0.08, casing: 0, blinds: 0, plain: true };

function guard(w: KitWall, a: number, b: number, y: number, o: number) {
  pen(w, (g) => {
    const h = 1.0;
    if (g.lod > 0) {
      g.use(bars, 1.15); g.front(a, b, y + 0.1, y + h, o);
      g.use(white); g.front(a, b, y + h - 0.06, y + h + 0.02, o + 0.01);
      return;
    }
    g.use(white);
    g.bar([a, y + h, o], [b, y + h, o], 0.07, 0.05); g.bar([a, y + 0.1, o], [b, y + 0.1, o], 0.05, 0.04);
    g.use(bars);
    const n = Math.round((b - a) / (g.close ? 0.075 : 0.1));
    for (let i = 0; i < n; i++) {
      const x = a + ((i + 0.5) * (b - a)) / n;
      if (g.close) g.bar([x, y + 0.1, o], [x, y + h, o], 0.025); else g.strip(x, y + 0.1, y + h, o, 0.045, 0, 1);
    }
  });
}
const stair: WindowOpts = { kind: 'fixed', lights: 2, depth: 0.04, frame: 0x3d4247, frameW: 0.035, mullion: 0.05, reveal: 0x55595d, sill: false, lit: 0.6 };
const carports = new WeakMap<Layout, Bay[]>();
const STACKS = [4.4, 18.4], MID = [9.6, 13.4], EAST = [7.8, 11.4, 15.0], HW = 1.7, DEP = 1.3, CHEEK = 0.2;
const W = 13.2, LEN = 22.5, T = 0.2, O = 0.3, R = 0.15, K = 0.62, CLIP = 11.9;
const roofY = (d: number) => 9 + T + (W / 2 - Math.abs(W / 2 - d)) * K;

function roof(L: Layout, f: Face) {
  const S = L.shell, half = W / 2, c = (CLIP - 9 - T) / K, back = (half - c) * 1.1;
  const A = (s: number, d: number, y = roofY(d)): P3 => [s, y, -d];
  const slope = (p: P3[]) => L.slope(0, p.map((q) => S.at(f, ...q)));
  const gaps = STACKS.map((m) => [m - HW, m + HW]);
  for (const side of [0, 1]) {
    const d = (v: number) => (side ? W - v : v), out: [number, number] = [0, side ? -1 : 1];
    slope([A(-R, d(0)), A(LEN + R, d(0)), A(LEN + R, d(half)), A(back, d(half)), A(-R, d(c), CLIP)]);
    let u = -R;
    for (const [p, q] of [...gaps, [LEN + R, 0]]) {
      slope([A(u, d(-O)), A(p, d(-O)), A(p, d(0)), A(u, d(0))]);
      S.edgeOn(f, white, A(u, d(-O)), A(p, d(-O)), T, out, A(u, d(0)), A(p, d(0)));
      u = q;
    }
    S.edgeOn(f, white, A(-R, d(-O)), A(-R, d(c), CLIP), T, [-1, 0], A(0, d(-O)), A(0, d(c), CLIP));
    S.edgeOn(f, white, A(LEN + R, d(-O)), A(LEN + R, d(half)), T, [1, 0], A(LEN, d(-O)), A(LEN, d(half)));
  }
  slope([A(-R, c, CLIP), A(-R, W - c, CLIP), A(back, half)]);
  S.edgeOn(f, white, A(-R, c, CLIP), A(-R, W - c, CLIP), T, [-1, 0], A(0, c, CLIP), A(0, W - c, CLIP));
}

function stack(L: Layout, f: Face, s: number, skin: Surf) {
  const S = L.shell, a = s - HW, b = s + HW, c = CHEEK, top = 8.75, rise = 0.75, ov = 0.15, k = rise / HW;
  for (const x of [a, b - c]) { S.box(f, skin, x, x + c, F - 0.35, top, 0, DEP, 'ktf'); S.box(f, white, x, x + c, F - 0.35, top, 0, DEP, 'klrtb'); }
  for (const y of [F, 2 * F]) {
    S.box(f, white, a + c, b - c, y - 0.25, y, 0, DEP, 'klr');
    S.box(f, P.paint(0x6f767c), a + c, b - c, y - 0.38, y - 0.25, 0, DEP - 0.1, 'klrt');
  }
  S.box(f, white, a + c, b - c, top - 0.35, top, DEP - 0.2, DEP, 'lrt');
  S.box(f, white, a + c, b - c, top - 0.12, top, 0, DEP - 0.2, 'klrtf');
  S.on(f, skin, [[a, top, DEP], [b, top, DEP], [s, top + rise, DEP]], [0, 0, 1]);
  const e = top + 0.16, lo = e - ov * k, fr = DEP + ov, bk = -2.2;
  for (const [x, m] of [[a - ov, -1], [b + ov, 1]]) {
    const p: P3 = [x, lo, bk], q: P3 = [x, lo, fr], r: P3 = [s, e + rise, fr], u: P3 = [s, e + rise, bk];
    L.slope(0, [p, q, r, u].map((v) => S.at(f, ...v)));
    S.edgeOn(f, white, q, r, 0.18, [0, 1], [x, lo, DEP], [s, e + rise, DEP]);
    S.edgeOn(f, white, p, q, 0.18, [m, 0], [x - m * ov, e, bk], [x - m * ov, e, fr]);
  }
}

function meters(w: KitWall, s: number, g0: number, cols = 2, rows = 4) {
  pen(w, (g) => {
    const hw = cols * 0.15, y0 = g0 + 0.95, y1 = y0 + rows * 0.3;
    g.use(grey); slab(g, s - hw - 0.04, s + hw + 0.04, y0 - 0.26, y0 - 0.04, 0, 0.15);
    g.use(grey, 0.85); slab(g, s - hw, s + hw, y0, y1, 0, 0.1);
    if (g.lod > 0) return;
    g.use(grey, 0.95);
    g.tube([[s - hw * 0.5, g0 - 0.1, 0.08], [s - hw * 0.5, y0 - 0.25, 0.08]], 0.04, 6, false);
    g.tube([[s + hw * 0.4, g0 - 0.1, 0.06], [s + hw * 0.4, g0 + 0.35, 0.06], [s + hw * 0.2, g0 + 0.45, 0.06], [s + hw * 0.2, y0 - 0.25, 0.06]], 0.022, 5, false);
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const x = s - hw + 0.15 + i * 0.3, y = y0 + 0.15 + j * 0.3, v = P.hash(i + s, j);
      g.use(grey, 1.05); g.front(x - 0.14, x + 0.14, y - 0.14, y + 0.14, 0.108);
      if (g.close) { g.use(P.MAT.iron); g.disc(x, y, 0.108, 0.13, 0.1, 10); }
      g.use(P.paint(v > 0.6 ? 0x8f9a9e : 0xc4ccce, SURF.glass)); g.disc(x, y, 0.11, 0.2 + v * 0.02, 0.085, 8);
      if (g.close) { g.use(P.MAT.dark); g.front(x - 0.035, x + 0.035, y - 0.01, y + 0.025, 0.225); }
    }
  });
}

function carport(w: KitWall, b: Bay, floor: (s: number, o: number) => number) {
  if (w.kit.lod > 0 || w.kit.col) return;
  pen(w, (g) => {
    const o = -b.depth + 0.04, inner = b.left ? b.s1 - 0.04 : b.s0 + 0.04, d = b.left ? -1 : 1, at = (t: number) => inner + d * t, y = floor(at(1), o);
    const box = (t0: number, t1: number, y0: number, y1: number, dep: number) => slab(g, Math.min(at(t0), at(t1)), Math.max(at(t0), at(t1)), y0, y1, o, o + dep);
    g.use(grey, 0.8); box(2.3, 2.75, y + 1.1, y + 1.8, 0.1);
    box(2.5, 2.55, y + 1.8, b.top - 0.25, 0.05);
    box(2.5, 7.6, b.top - 0.3, b.top - 0.25, 0.056);
    box(7.55, 7.6, y + 1.3, b.top - 0.3, 0.05);
    box(7.48, 7.68, y + 1.05, y + 1.3, 0.08);
    const z0 = floor(at(0.5), -2.5);
    const end = (u0: number, u1: number, y0: number, y1: number, dep: number) => {
      const x = at(dep), n: P3 = [d, 0, 0];
      g.q([x, y0, u0], [x, y0, u1], [x, y1, u1], [x, y1, u0], n);
      if (dep < 0.05) return;
      g.q([inner, y0, u1], [x, y0, u1], [x, y1, u1], [inner, y1, u1], [0, 0, 1], 0.9);
      g.q([inner, y0, u0], [x, y0, u0], [x, y1, u0], [inner, y1, u0], [0, 0, -1], 0.9);
      g.q([inner, y1, u0], [x, y1, u0], [x, y1, u1], [inner, y1, u1], [0, 1, 0]);
    };
    g.use(white, 0.85); end(-3.6, -2.55, z0 - 0.2, z0 + 2.1, 0.02);
    g.use(blue, 0.85); end(-3.55, -2.6, z0 - 0.2, z0 + 2.05, 0.035);
    g.use(P.MAT.steel); end(-2.8, -2.68, z0 + 0.98, z0 + 1.02, 0.09);
    g.use(grey, 0.85); end(-2.1, -1.6, z0 + 1.15, z0 + 1.85, 0.12); end(-1.88, -1.83, z0 + 1.85, b.top - 0.02, 0.06); end(-1.88, -1.83, z0 - 0.2, z0 + 1.15, 0.06);
    g.use(P.paint(0xa3281f)); end(-1.2, -1.06, z0 + 1.0, z0 + 1.45, 0.14);
    g.use(P.MAT.dark); end(-1.16, -1.1, z0 + 1.45, z0 + 1.52, 0.1);
  });
}

export default laid({
  id: 'osm:way/513425584',
  lay(L) {
    L.reroof(0);
    L.lift(0, roofY(W / 2) - T + 0.02);
    const c = (CLIP - 9 - T) / K, bays: Bay[] = [];
    carports.set(L, bays);
    L.on('N')?.trimTo([0, c, W - c, W], (s) => Math.min(CLIP, roofY(s)) - T + 0.02);
    L.on('S')?.trimTo([0, W / 2, W], (s) => roofY(s) - T + 0.02);
    const stackOf = (f: Face, s: number, y: number, n: number, w: number, h: number, o = f.side === 'N' ? hung : { ...hung, plain: true }) => { for (let i = 0; i < n; i++) f.craft(s, y + i * F, w, h, o); };
    const n = L.named.get('N');
    if (n) {
      n.coat(STRIP - 0.7, STRIP + 0.7, FOOT, HIGH, clad);
      for (const s of COLS) stackOf(n, s, 1.0, 3, 0.95, 1.5);
      n.craft(STRIP, LOW, 1.3, 1.0, stair, 'stair');
    }
    for (const side of ['E', 'W']) {
      const w = L.on(side);
      if (!w) continue;
      w.trimTo([0, w.len], () => EAVE);
      const at = (d: number) => (side === 'W' ? d : w.len - d);
      if (side === 'W') roof(L, w);
      const bay = openBay(L.city, L.m, { wall: w.wall, s0: side === 'W' ? 12.2 : 0, s1: side === 'W' ? w.len : w.len - 12.2, depth: 5.2, h: 2.6 });
      if (bay) bays.push(bay);
      for (const d of STACKS) { for (const y of [F, 2 * F]) w.craft(at(d), y + 0.12, 1.6, 2.05, slider, 'door'); stack(L, w, at(d), w.finish); }
      w.craft(at(2.0), 1.0, 0.95, 1.5, { ...hung, plain: true });
      if (side === 'E') {
        stackOf(w, at(EAST[0]), F + 1.0, 2, 0.95, 1.5); stackOf(w, at(EAST[1]), F + 1.2, 2, 0.8, 1.3); stackOf(w, at(EAST[2]), F + 1.0, 2, 0.95, 1.5);
      } else { stackOf(w, at(MID[0]), F + 1.0, 2, 0.95, 1.5); stackOf(w, at(MID[1]), F + 1.2, 2, 0.8, 1.3); }
    }
    const s = L.named.get('S');
    if (s) for (const x of COLS) stackOf(s, x, F + 1.0, 2, 0.95, 1.5);
  },
  build(k, L) {
    for (const w of k.walls) {
      if (k.lod > 0) continue;
      for (const end of [0, 1]) {
        const south = w.side === 'S' || (w.side === 'W' && end === 1) || (w.side === 'E' && end === 0);
        const x = end ? w.length - 0.1 : -0.02;
        board(w, white, x, x + 0.12, south ? 2.8 : -0.1, EAVE, 0.02);
      }
    }
    const n = L.kit(k, 'N');
    if (n) {
      pen(n, (g) => {
        const a = STRIP - 0.7, b = STRIP + 0.7, spans = [[FOOT, LOW], [LOW + 1, HIGH]];
        const hd = 0.32;
        g.use(white); slab(g, a - 0.04, b + 0.04, HIGH, HIGH + 0.95, 0, hd);
        g.use(dark); g.front(a + 0.02, b - 0.02, HIGH + 0.05, HIGH + 0.9, hd + 0.005);
        if (g.lod > 0) return;
        g.use(P.paint(0x6c737a));
        for (let y = HIGH + 0.08; y < HIGH + 0.85; y += 0.1) g.q([a + 0.02, y, hd + 0.04], [b - 0.02, y, hd + 0.04], [b - 0.02, y + 0.06, hd + 0.01], [a + 0.02, y + 0.06, hd + 0.01], [0, 0.6, 0.8]);
        g.use(P.paint(0x9aa0a6)); slab(g, STRIP - 0.025, STRIP + 0.025, HIGH + 0.05, HIGH + 0.9, hd, hd + 0.05);
        g.use(seam);
        const step = 0.16, half = 0.68, o = 0.012;
        for (const [lo, hi] of spans) {
          for (const d of [1, -1]) for (let y = lo - half; y < hi; y += step) {
            const t0 = Math.max(0, (lo - y) / half), t1 = Math.min(1, (hi - 0.02 - y) / half);
            if (t1 - t0 < 0.04) continue;
            const Q = (t: number, u: number): P3 => [STRIP + d * half * (1 - t), y + half * t + u, o];
            g.face([Q(t0, 0), Q(t1, 0), Q(t1, 0.02), Q(t0, 0.02)], [0, 0, 1]);
          }
          g.front(STRIP - 0.008, STRIP + 0.008, lo, hi, o + 0.004);
        }
        g.use(white, 0.95); slab(g, a - 0.05, b + 0.05, FOOT - 0.08, FOOT, 0, 0.1);
        slab(g, a - 0.03, a + 0.01, FOOT, HIGH, 0, 0.03); slab(g, b - 0.01, b + 0.03, FOOT, HIGH, 0, 0.03);
        g.use(dark);
        g.front(a, b, LOW - 0.04, LOW, 0.02); g.front(a, b, LOW + 1, LOW + 1.04, 0.02);
        g.front(a, a + 0.05, LOW, LOW + 1, 0.02); g.front(b - 0.05, b, LOW, LOW + 1, 0.02);
        g.use(P.paint(0x9c2a22)); g.disc(9.7, 0.9, 0, 0.1, 0.05, 10); g.disc(9.7, 0.9, 0.1, 0.14, 0.07, 10);
        const x = n.length - 0.06, y = ground(k, n, x, 1.0) + 0.07;
        g.use(white); g.bar([x, y + 0.2, 0.08], [x, EAVE - 0.1, 0.08], 0.08, 0.08, 1, true);
        g.use(P.MAT.dark); g.tube([[x, y + 0.25, 0.08], [x, y + 0.05, 0.15], [x - 0.15, y, 0.4], [x - 1.6, y, 0.95]], 0.055, 6);
      });
      printed(n, [{ text: 'LEASING FOR AUGUST', face: 'bold' }], STRIP, 2.9, 1.05, 0.24, { fg: 0x1f3f8f, bg: 0xf4f6f8, depth: 0.02, over: true });
      printed(n, [{ text: '311 E. Clark', face: 'bold' }, { text: 'MHM Properties', face: 'bold', color: 0x2f6aa8, gap: 0.5 }, { text: '217-337-8852', face: 'bold', size: 1.3, gap: 0.4 }], STRIP, 2.05, 0.8, 1.25,
        { fg: 0x1c2230, bg: 0xf4f6f8, depth: 0.03, over: true, pad: 0.08, size: 0.1, head: { text: ['EAST CLARK', 'MANOR'], bg: 0x1f3f8f, fg: 0xffffff, h: 0.32, face: 'bold' } });
      codePlaque(n, STRIP - 0.95, 2.15, 0.36);
    }
    const door = { kind: 'steel' as const, color: blue, frame: blue, frameW: 0.045, depth: 0.07, layout: [{ h: 1, flush: true }], handle: 'lever' as const, kick: false, casing: 'none' as const };
    for (const side of ['E', 'W']) {
      const w = L.kit(k, side);
      if (!w) continue;
      const at = (d: number) => (side === 'W' ? d : w.length - d);
      const spans = [[-R, STACKS[0] - HW], [STACKS[0] + HW, STACKS[1] - HW], [STACKS[1] + HW, LEN + R]];
      for (const [p, q] of spans) P.gutter(w, { out: O, y: roofY(-O) - 0.02, surf: white, s0: Math.min(at(p), at(q)), s1: Math.max(at(p), at(q)) });
      P.downspout(w, at(STACKS[1] - HW - 0.2), { surf: white, kind: 'box', out: O + 0.08, y0: 2.8, y1: roofY(-O) - 0.1, over: true });
      if (side === 'E') P.downspout(w, at(0.2), { surf: white, kind: 'box', out: O + 0.08, y1: roofY(-O) - 0.1, over: true });
      for (const d of STACKS) for (const y of [F, 2 * F]) {
        const a = at(d) - HW + CHEEK, b = at(d) + HW - CHEEK;
        guard(w, a, b, y, DEP - 0.08);
        if (d < 10) furnish(w, a, b, 0, DEP, y, 0.5);
      }
      const g0 = ground(k, w, at(9.3)), g1 = ground(k, w, at(10.7));
      meters(w, at(9.3), g0);
      craftDoor(w, { s0: at(10.7) - 0.46, s1: at(10.7) + 0.46, y0: g1, y1: g1 + 2.05, o: 0 }, { ...door, over: true, solid: false });
      P.houseNumber(w, '311', at(7.9), g1 + 2.4, { h: 0.14, over: true });
      item(w, 'mat', at(7.9), g1 + 0.06, 0.4);
      const gap = side === 'E' ? 1.8 : 0;
      P.vent(w, at(11.5 + gap), 5.9, { kind: 'hood', width: 0.22, h: 0.22, surf: white, over: true });
      P.vent(w, at(11.2 + gap), 8.2, { kind: 'hood', width: 0.22, h: 0.22, surf: white, over: true });
      if (side === 'E') meters(w, at(11.75), g0, 1, 2);
      w.castLight(at(7.05), g1 + 2.3, 1.8, { intensity: 1.2, range: 8 });
      if (side === 'W') {
        const y = ground(k, w, 4.5, 0.7);
        bikeRack(w, 3.6, 3, 0.7, y, P.MAT.steel);
        item(w, 'bike', 3.85, y, 1.0, undefined, [1, 0]); item(w, 'bike', 4.75, y, 1.0, undefined, [1, 0]);
      }
    }
    for (const b of carports.get(L) ?? []) {
      parking(k, b, { spacing: 5.2, post: 0.3, column: P.paint(0xa8a8a4, SURF.concrete), wall: k.masses[0].finish, ceiling: P.paint(0xd8dadb), band: false, beams: false, lights: 'round', pipes: false, cast: false, line: P.paint(0xb8b6ae), lift: 0.09 });
      const w = k.walls.find((x) => x.raw === b.wall);
      if (w) carport(w, b, (s, o) => ground(k, w, s, o));
    }
    for (const { wall, door: d } of k.doors) { entry(wall, d, door); doorLamp(wall, wall.side === 'W' ? d.s0 - 0.35 : d.s1 + 0.35, d.floor + 1.95); }
  },
});
