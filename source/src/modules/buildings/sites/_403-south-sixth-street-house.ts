import { ALL, B, L, MAT, R, Section, T, hash, hideDoorLamp, isCol, paint, part, worldPart, type Brush, type P2 } from '../realism/mf-parts-core.ts';
import { houseNumber } from '../realism/mf-parts-entry.ts';
import { craftDoor, type DoorKind } from '../realism/mf-craft-doors.ts';
import * as CW from '../realism/mf-craft-windows.ts';
import { FINISH } from '../realism/fvl/porch-kit/finish.ts';
import { extra, seat, table, type SeatKind } from '../realism/mf-craft-rails.ts';
import { lantern } from '../realism/mf-parts-fixture.ts';
import { lintel } from '../realism/mf-parts-window.ts';
import { downlight, wash } from '../realism/mf-craft-lights2.ts';
import { site, type KitDoor, type KitWall, type P3, type SiteKit, type Surf } from '../realism/mf-site-kit.ts';
import { carve } from '../realism/mf-craft-windows-core.ts';
import { SURF, type City, type MassSite, type Model, type Wall } from './_api.ts';
import { DORMER, measuredRoof } from './_403-south-sixth-street-roof.ts';

export interface Porch {
  left: number;
  right: number;
  depth: number;
  ceiling: number;
  rise: number;
  roof: 'hip' | 'gable';
  post: 'tuscan' | 'square' | 'pier';
  stair?: number;
  chairs?: number;
  joinery?: { seat: SeatKind; color: number };
}

export interface GableLight { side: string; s: number; sill: number; w: number; h: number; pair?: boolean; round?: boolean }

export interface House {
  id: string;
  number: string;
  trim: number;
  porch: Porch;
  windows: { kind: 'stone' | 'soldier' | 'casing'; stone?: number; shutters?: number; shutterSides?: string[] };
  lamp?: 1 | -1;
  deck?: { left: number; right: number; depth: number };
  joinery?: { door: DoorKind; lights: GableLight[]; service?: [side: string, s: number]; spout?: [side: string, s: number]; stack?: [x: number, z: number] };
}

const OVER = { over: true };
const CONC = paint(0x8f8a80, SURF.concrete);
const STONE = paint(0xc4bba8, SURF.dressed);
const LATTICE = paint(0x3b3a37);
const TREAD = 0.3, WORN = paint(0xa89880, SURF.wood);

const ground = (k: SiteKit, w: KitWall, s: number, o: number) => { const p = w.at(s, 0, o); return k.groundAt(p[0], p[2]); };

const GRIP: P2[] = [[0, -0.07], [0.028, -0.07], [0.03, -0.035], [0.048, -0.02], [0.05, 0.005], [0.036, 0.03], [0, 0.04], [-0.036, 0.03], [-0.05, 0.005], [-0.048, -0.02], [-0.03, -0.035], [-0.028, -0.07], [0, -0.07]];
const SHOE: P2[] = [[0, -0.035], [0.03, -0.035], [0.035, 0.01], [0.022, 0.03], [-0.022, 0.03], [-0.035, 0.01], [-0.03, -0.035], [0, -0.035]];

function rail(b: Brush, A: P3, Z: P3, sf: Surf, H = 0.86) {
  const len = Math.hypot(Z[0] - A[0], Z[2] - A[2]);
  if (len < 0.3) return;
  const P = (t: number, h: number): P3 => [A[0] + (Z[0] - A[0]) * t, A[1] + (Z[1] - A[1]) * t + h, A[2] + (Z[2] - A[2]) * t];
  const ns = -(Z[2] - A[2]) / len, no = (Z[0] - A[0]) / len;
  b.use(sf);
  if (b.lod > 1) return;
  if (!b.hi) { b.bar(P(0, H), P(1, H), 0.09, 0.06); return; }
  if (b.close) {
    for (const [sec, h] of [[GRIP, H], [SHOE, 0.12]] as [P2[], number][]) {
      b.sweep(2, sec, (i, x, y) => { const q = P(i, h + y); return [q[0] + ns * x, q[1], q[2] + no * x]; }, () => [ns, 0, no], () => [0, 1, 0]);
    }
    for (const t of [0.015 / len, 1 - 0.015 / len]) {
      const e = 0.015 / len;
      b.bar(P(t - e, H - 0.015), P(t + e, H - 0.015), 0.12, 0.14, 0.95, true);
      b.bar(P(t - e, 0.12), P(t + e, 0.12), 0.1, 0.11, 0.95, true);
    }
  } else { b.bar(P(0, H - 0.01), P(1, H - 0.01), 0.09, 0.08); b.bar(P(0, 0.12), P(1, 0.12), 0.06, 0.06); }
  if (b.close) {
    for (let i = 0; i < Math.max(1, Math.round(len / 1.3)); i++) {
      const t = 0.12 + 0.65 * hash(A[0] + i, A[2]), u = Math.min(0.92, t + (0.08 + 0.12 * hash(i, A[0])) / len);
      b.use(WORN).bar(P(t, H + 0.04), P(u, H + 0.04), 0.03, 0.004);
    }
    b.use(sf);
  }
  const n = Math.max(1, Math.round(len / (b.close ? 0.15 : 0.2)));
  for (let i = 0; i < n; i++) {
    const p = P((i + 0.5) / n, 0), at = (h: number): P3 => [p[0], p[1] + h, p[2]];
    if (b.close) { b.bar(at(0.14), at(0.28), 0.042); b.bar(at(0.28), at(H - 0.06), 0.03); }
    else b.strip(p[0], p[1] + 0.14, p[1] + H, p[2], 0.05, ns, no);
  }
}

function newel(g: Brush, s: number, o: number, y0: number, y1: number, sf: Surf) {
  g.use(sf).cube(s - 0.06, s + 0.06, y0, y1, o - 0.06, o + 0.06, 0.008, L | R);
  g.cube(s - 0.08, s + 0.08, y1, y1 + 0.04, o - 0.08, o + 0.08, 0.01);
}

function flight(g: Brush, a: number, b: number, top: number, foot: number, o0: number, n: number, sf: Surf, cap: Surf) {
  const r = (top - foot) / n;
  if (!g.hi) { g.use(sf).cheek([[o0, foot - 0.4], [o0 + (n - 1) * TREAD, foot - 0.4], [o0 + (n - 1) * TREAD, foot + r * 0.6], [o0, top]], a, b, 1, true); return; }
  for (let i = 1; i < n; i++) {
    const y = top - i * r, p = o0 + (i - 1) * TREAD, q = p + TREAD;
    g.use(sf, 0.92).block(a, b, foot - 0.4, y - 0.05, p, q, 0, 0.95, L | R, 0.85);
    g.front(a, b, y - r, y - 0.05, q + 0.003, 0.5, 0.95);
    g.use(cap).run(a - 0.015, b + 0.015, [[p, y - 0.05], [q + 0.015, y - 0.05], [q + 0.03, y - 0.035], [q + 0.03, y - 0.015], [q + 0.015, y], [p, y]], true);
    if (g.close) { const c = (a + b) / 2, hw = (b - a) * (0.2 + 0.1 * hash(i, a)); g.use(cap, 1.1).front(c - hw, c + hw, y - 0.034, y - 0.016, q + 0.033, 0.95, 1); }
  }
}
const risers = (h: number) => Math.max(2, Math.ceil(h / 0.18 - 1e-6));
function flightSolid(g: Brush, a: number, b: number, top: number, foot: number, o0: number, n: number) {
  const end = o0 + n * TREAD;
  g.ramp(a, b, top, foot, o0, end);
  for (const [x, d] of [[a, -1], [b, 1]]) g.face([[x, foot - 0.4, o0], [x, foot - 0.4, end], [x, foot, end], [x, top, o0]], [d, 0, 0]);
}

function joinery(g: Brush, draw: () => void) {
  const m = g.m, v0 = m.nv;
  draw();
  const f = m.f;
  for (let i = v0 | 1; i < m.nv; i += 2) if (m.c[i * 4 + 3] === SURF.wood && f[i * 10 + 9] === 0) {
    const j = i * 10, x = f[j + 3], z = f[j + 5];
    f[j + 3] = x - z * 0.004 + (Math.abs(f[j + 4]) > 0.4 ? 0.003 : 0); f[j + 5] = z + x * 0.004;
  }
}

function shaft(g: Brush, s: number, o: number, y0: number, y1: number, a: number, b: number, ch = 0.018) {
  const ring = (h: number, y: number): P3[] => [[h, -h + ch], [h, h - ch], [h - ch, h], [-h + ch, h], [-h, h - ch], [-h, -h + ch], [-h + ch, -h], [h - ch, -h]].map(([x, z]): P3 => [s + x, y, o + z]);
  const A = ring(a, y0), Z = ring(b, y1);
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8;
    g.q(A[i], A[j], Z[j], Z[i], [(A[i][0] + A[j][0]) / 2 - s, ((a - b) / (y1 - y0)) * a, (A[i][2] + A[j][2]) / 2 - o], 0.95, 1);
  }
}

function post(g: Brush, s: number, o: number, y0: number, y1: number, sf: Surf, pier: Surf) {
  const y = y0 + 0.9;
  if (g.lod > 1) {
    g.use(pier).block(s - 0.2, s + 0.2, y0, y, o - 0.2, o + 0.2, 0, 1, L | R);
    g.use(sf).block(s - 0.11, s + 0.11, y, y1, o - 0.11, o + 0.11, 0, 1, L | R);
    return;
  }
  g.use(pier).cube(s - 0.2, s + 0.2, y0, y - 0.07, o - 0.2, o + 0.2, 0.012, L | R);
  g.use(STONE).cube(s - 0.23, s + 0.23, y - 0.07, y, o - 0.23, o + 0.23, 0.015);
  g.use(sf);
  if (g.close) {
    g.cube(s - 0.14, s + 0.14, y, y + 0.1, o - 0.14, o + 0.14, 0.015, L | R | T, 0.9);
    const prof: P2[] = [[0.122, y + 0.1], [0.09, y1 - 0.24], [0.104, y1 - 0.22], [0.104, y1 - 0.19], [0.09, y1 - 0.17], [0.09, y1 - 0.13], [0.118, y1 - 0.06], [0.118, y1]];
    for (let i = 0; i + 1 < prof.length; i++) shaft(g, s, o, prof[i][1], prof[i + 1][1], prof[i][0], prof[i + 1][0]);
  } else {
    g.lathe(s, o, [[0.19, y], [0.125, y1 - 0.07]], 4, 1, true, Math.PI / 4);
    g.cube(s - 0.115, s + 0.115, y1 - 0.07, y1, o - 0.115, o + 0.115, 0, L | R | B);
  }
}

const DECK = paint(0x7f8588), BOARDS = paint(0xc3d3d0), FLASH = paint(0x7a5a48, SURF.metal);

function postBox(g: Brush, s: number, y: number) {
  const a = s - 0.16, b = s + 0.16;
  g.use(paint(0x2c2e30, SURF.metal));
  g.block(a, b, y - 0.16, y + 0.1, 0, 0.1, 0.008);
  g.cheek([[0, y + 0.1], [0.13, y + 0.1], [0.12, y + 0.14], [0.07, y + 0.18], [0, y + 0.19]], a - 0.015, b + 0.015);
  g.use(paint(0x3a3d40, SURF.metal)).block(a + 0.03, b - 0.03, y - 0.13, y + 0.06, 0.1, 0.108, 0.004);
  g.use(MAT.brass).block(s - 0.08, s + 0.08, y + 0.01, y + 0.035, 0.108, 0.114, 0);
  g.block(s - 0.015, s + 0.015, y - 0.1, y - 0.07, 0.108, 0.125, 0);
}

function porch(k: SiteKit, w: KitWall, d: KitDoor, p: Porch, trim: Surf) {
  const J = p.joinery;
  const a = d.s - p.left, b = d.s + p.right, D = p.depth, y = d.floor + 0.02, c = p.ceiling, E = J ? 0.18 : 0.24, eave = c + E;
  const half = p.stair ?? 0.9, sa = d.s - half, sb = d.s + half;
  const r = 0.2, zo = D - r - 0.08, inset = r + 0.08;
  const lo = Math.min(ground(k, w, a, D), ground(k, w, b, D), ground(k, w, d.s, D)) - 0.5;
  const foot = ground(k, w, d.s, D + 0.8), n = risers(y - foot), end = D + (n - 1) * TREAD;
  const x0 = a + inset, x1 = b - inset;
  const xs = [x0];
  const run = (to: number) => { const from = xs[xs.length - 1], m = Math.ceil((to - from) / 3.4); for (let i = 1; i <= m; i++) xs.push(from + ((to - from) * i) / m); };
  if (sa - r - x0 > 0.7) run(sa - r - 0.02);
  if (x1 - (sb + r) > 0.7) run(sb + r + 0.02);
  run(x1);
  const rails: [P3, P3][] = [];
  for (let i = 0; i + 1 < xs.length; i++) if (!(xs[i] < d.s && xs[i + 1] > d.s)) rails.push([[xs[i] + 0.2, y, zo], [xs[i + 1] - 0.2, y, zo]]);
  rails.push([[x0, y, 0.02], [x0, y, zo - 0.2]]);
  rails.push([[x1, y, 0.02], [x1, y, zo - 0.2]]);
  const roofS = w.raw.style.roof;
  const gap = J ? 0.62 : 0.5, seats = p.chairs === undefined ? [] : [d.s + p.chairs - gap, d.s + p.chairs + gap];

  part(w, [a, b, foot, eave + p.rise, 0, end], OVER, (g) => joinery(g, () => {
    g.use(w.finish).block(a + 0.04, b - 0.04, lo, y - 0.18, 0, D - 0.04, 0, 0.95, L | R, 0.8);
    if (g.lod < 2) g.use(trim, 0.95).block(a, b, y - 0.2, y - 0.05, 0, D, J ? 0.01 : 0, 1, L | R | B);
    g.use(DECK).block(a - 0.03, b + 0.03, y - 0.05, y, 0, D + 0.03, 0.01, 1, ALL);
    if (J && g.close) {
      const v0 = g.m.nv, cols = [a, d.s - 1.1, d.s - 0.4, d.s + 0.4, d.s + 1.1, b], rows = [0, D * 0.6, D];
      const wear = (x: number, z: number) => 0.5 + 0.5 * Math.max(0, 1 - Math.max(0, Math.abs(x - d.s) - 0.4) / 0.7) * (0.6 + 0.4 * (z / D));
      g.use(paint(0x9c9f9f));
      for (let i = 0; i + 1 < cols.length; i++) for (let j = 0; j + 1 < rows.length; j++) {
        const q = g.m.nv;
        g.face([[cols[i], y + 0.003, rows[j]], [cols[i + 1], y + 0.003, rows[j]], [cols[i + 1], y + 0.003, rows[j + 1]], [cols[i], y + 0.003, rows[j + 1]]], [0, 1, 0]);
        const e = g.e, f = g.m.f;
        for (let v = q; v < q + 4; v++) {
          const o = v * 10, dx = f[o] - e.a[0], dz = f[o + 2] - e.a[1], x = dx * e.tx + dz * e.tz, z = dx * e.nx + dz * e.nz;
          f[o + 4] = 0.5 + 0.5 * wear(x, z); f[o + 6] = z; f[o + 7] = x;
        }
      }
      for (let i = v0; i < g.m.nv; i++) g.m.f[i * 10 + 9] = FINISH.floor;
    }
    flight(g, sa, sb, y, foot, D, n, CONC, STONE);
    if (g.lod < 2) for (const [u, v] of [[sa - 0.26, sa], [sb, sb + 0.26]]) {
      const hiC = y + 0.02, loC = foot + 0.3, far = end + 0.08;
      g.use(w.finish).cheek([[D - 0.05, lo], [far, lo], [far, loC], [D + 0.15, hiC], [D - 0.05, hiC]], u, v, 0.95);
      g.use(STONE).cheek([[D - 0.05, hiC], [D + 0.15, hiC], [far + 0.02, loC], [far + 0.02, loC + 0.06], [D + 0.17, hiC + 0.06], [D - 0.05, hiC + 0.06]], u - 0.02, v + 0.02);
    }

    for (const x of xs) post(g, x, zo, y, c, trim, w.finish);
    for (const [A, Z] of rails) rail(g, A, Z, trim);
    if (n >= 6 && g.lod < 2) for (const x of [sa + 0.1, sb - 0.1]) {
      const yb = foot + (y - foot) / n;
      newel(g, x, D - 0.08, y, y + 0.95, trim); newel(g, x, end - 0.15, yb, yb + 0.95, trim);
      rail(g, [x, y, D - 0.08], [x, yb, end - 0.15], trim);
    }

    const bw = 0.12, fa = a + inset - bw, fb = b - inset + bw, ff = zo + bw, cy = J ? c + 0.13 : c + 0.16;
    g.use(trim).cube(fa, fb, c, eave, zo - bw, ff, 0.015, L | R | B);
    if (g.lod < 2) { g.use(trim).block(fa, fa + 2 * bw, c, eave, 0, zo - bw, 0, 1, L | R | B); g.block(fb - 2 * bw, fb, c, eave, 0, zo - bw, 0, 1, L | R | B); }
    g.use(BOARDS).q([fa, cy, 0], [fb, cy, 0], [fb, cy, zo - bw], [fa, cy, zo - bw], [0, -1, 0], J ? 0.9 : 0.75);
    if (J) {
      if (g.close) {
        g.use(BOARDS, 0.88);
        for (let x = fa + 0.3; x < fb - 0.25; x += 0.2) g.q([x, cy - 0.003, 0], [x + 0.01, cy - 0.003, 0], [x + 0.01, cy - 0.003, zo - bw], [x, cy - 0.003, zo - bw], [0, -1, 0], 0.9);
        g.use(trim, 0.97).block(fa - 0.03, fb + 0.03, eave - 0.04, eave, 0, ff + 0.03, 0.01, 1, L | R | B);
      }
      if (g.hi) {
        g.use(MAT.brass).cyl(d.s, D * 0.5, cy - 0.03, cy, 0.16, 16);
        g.use(paint(0xf4f1e8)).lathe(d.s, D * 0.5, [[0, cy - 0.13], [0.08, cy - 0.115], [0.13, cy - 0.07], [0.14, cy - 0.03]], 16);
        g.use(MAT.lamp).lathe(d.s, D * 0.5, [[0, cy - 0.135], [0.08, cy - 0.12], [0.11, cy - 0.1]], 12);
      }
    }

    const ov = J ? 0.18 : 0.22, l = fa - ov, rr = fb + ov, f = ff + ov, t = J ? eave - 0.02 : eave + 0.04;
    g.use(trim, 0.95).q([l, eave, 0], [rr, eave, 0], [rr, eave, f], [l, eave, f], [0, -1, 0], 0.8);
    {
      g.use(trim).block(l, rr, eave, t + 0.1, 0, f, 0.012, 1, L | R);
      if (g.hi && J) {
        const gut = new Section(eave + 0.02).out(0.05).add('chamfer', 0.03, 0.025).up(0.045).close(0);
        g.use(trim, 0.97).wrap(l, rr, f, gut);
      }
      const e = t + (J ? 0.1 : 0.12), top = e + p.rise, hip = Math.min(f * (J ? 0.75 : 0.9), (rr - l) / 3);
      const il = l + hip, ir = rr - hip;
      g.use(roofS).q([l - 0.04, e, f + 0.04], [rr + 0.04, e, f + 0.04], [ir, top, 0], [il, top, 0], [0, 1, 0.4]);
      g.face([[l - 0.04, e, 0], [l - 0.04, e, f + 0.04], [il, top, 0]], [-0.4, 1, 0]);
      g.face([[rr + 0.04, e, 0], [rr + 0.04, e, f + 0.04], [ir, top, 0]], [0.4, 1, 0]);
      if (J && g.hi) {
        g.use(FLASH).run(il - 0.04, ir + 0.04, [[0.14, top - 0.07], [0.03, top + 0.005], [0.025, top + 0.09], [0, top + 0.1]], true);
      }
      if (J && g.hi) {
        const px = b + 0.1, gy = ground(k, w, px, 0.4);
        g.use(trim, 0.95).tube([[rr + 0.04, eave + 0.03, 0.4], [rr + 0.04, eave - 0.08, 0.4], [px, eave - 0.35, 0.11], [px, gy + 0.25, 0.11], [px, gy + 0.1, 0.4]], 0.04, g.close ? 8 : 5, true);
        if (g.close) for (const h of [gy + 1.0, gy + 2.1]) g.use(trim, 0.85).block(px - 0.05, px + 0.05, h, h + 0.035, 0, 0.16, 0);
      }
      if (g.hi) {
        g.use(paint(0x4c4f54));
        for (const [A, Z, sg] of [[[rr + 0.04, e, f + 0.04], [ir, top, 0], 1], [[l - 0.04, e, f + 0.04], [il, top, 0], -1]] as [P3, P3, number][]) {
          const H = (t: number, dx: number, dz: number, up: number): P3 => [A[0] + (Z[0] - A[0]) * t + dx, A[1] + (Z[1] - A[1]) * t + up, A[2] + (Z[2] - A[2]) * t + dz];
          for (const [dx, dz] of [[-0.16 * sg, 0], [0, -0.16]]) g.q(H(0.06, 0, 0, 0.07), H(0.06, dx, dz, 0.03), H(0.97, dx, dz, 0.03), H(0.97, 0, 0, 0.07), [dx, 1, dz], 0.9, 1);
        }
      }
    }
  }), (g) => {
    g.solid(a, b, lo, y, 0, D);
    flightSolid(g, sa, sb, y, foot, D, n);
    for (const x of [sa - 0.26, sb]) g.solid(x, x + 0.26, lo, y, D, end);
    for (const x of xs) g.solid(x - r, x + r, y, c, zo - r, zo + r);
    for (const [A, Z] of rails) g.solid(Math.min(A[0], Z[0]) - 0.04, Math.max(A[0], Z[0]) + 0.04, y, y + 0.95, Math.min(A[2], Z[2]) - 0.04, Math.max(A[2], Z[2]) + 0.04);
    if (!J) for (const x of seats) g.solid(x - 0.28, x + 0.28, y, y + 0.9, 0.3, 0.88);
    g.solid(a, b, c, eave, 0, D);
  });
  if (!J) return;
  if (p.chairs !== undefined && (k.lod === 0 || k.raw.col)) {
    seats.forEach((x, i) => seat(w, [x, y, 0.7], { kind: J.seat, surf: paint(J.color), face: [i ? -0.2 : 0.2, 1], over: true }));
    table(w, [d.s + p.chairs, y, 0.6], { kind: 'round', size: 0.2, surf: paint(J.color), over: true });
  }
  if (k.lod === 0 && !k.raw.col) {
    extra(w, [d.s, y, 0.5], 'mat', OVER);
    const side = p.left > p.right ? 1 : -1;
    extra(w, [d.s + side * 1.05, y, 0.4], 'pot', { over: true, seed: 3 });
  }
}

function deck(k: SiteKit, w: KitWall, d: KitDoor, q: NonNullable<House['deck']>, fine = false) {
  const a = d.s - q.left, b = d.s + q.right, D = q.depth, y = d.floor + 0.02, sa = d.s - 0.7, sb = d.s + 0.7;
  const foot = ground(k, w, d.s, D + 0.8), lo = Math.min(foot, ground(k, w, a, D), ground(k, w, b, D)) - 0.5, n = risers(y - foot);
  const wood = fine ? paint(0x8b6a50) : paint(0x7d5a44, SURF.wood);
  const rails: [P3, P3][] = [[[a + 0.08, y, 0.05], [a + 0.08, y, D - 0.08]], [[a + 0.08, y, D - 0.08], [sa - 0.06, y, D - 0.08]], [[sb + 0.06, y, D - 0.08], [b - 0.08, y, D - 0.08]], [[b - 0.08, y, D - 0.08], [b - 0.08, y, 0.05]]];
  part(w, [a, b, foot, y + 1, 0, D + n * TREAD], OVER, (g) => {
    if (g.lod > 1) return;
    g.use(LATTICE).block(a + 0.05, b - 0.05, lo, y - 0.2, 0, D - 0.05, 0, 0.8, L | R);
    g.use(wood, 0.9).block(a, b, y - 0.22, y, 0, D, 0.01, 1, L | R | T);
    if (fine && g.close) { g.use(wood, 0.65); for (let z = 0.14; z < D - 0.05; z += 0.15) g.q([a, y + 0.003, z], [b, y + 0.003, z], [b, y + 0.003, z + 0.012], [a, y + 0.003, z + 0.012], [0, 1, 0]); }
    flight(g, sa, sb, y, foot, D, n, wood, wood);
    for (const [A, Z] of rails) { rail(g, A, Z, wood, 0.95); if (g.hi && Math.hypot(Z[0] - A[0], Z[2] - A[2]) >= 0.3) { newel(g, A[0], A[2], y, y + 1, wood); newel(g, Z[0], Z[2], y, y + 1, wood); } }
  }, (g) => {
    g.solid(a, b, lo, y, 0, D);
    flightSolid(g, sa, sb, y, foot, D, n);
    for (const [A, Z] of rails) g.solid(Math.min(A[0], Z[0]) - 0.04, Math.max(A[0], Z[0]) + 0.04, y, y + 1, Math.min(A[2], Z[2]) - 0.04, Math.max(A[2], Z[2]) + 0.04);
  });
}


type Kind = 'twins' | 'one' | 'pair' | 'wide' | 'bath' | 'kit' | 'stair';
const KINDS: Record<Kind, [w: number, h: number, n: number]> = { twins: [0.8, 1.45, 1], one: [0.9, 1.55, 1], pair: [1.7, 1.55, 2], wide: [2.1, 1.55, 3], bath: [0.65, 1.0, 1], kit: [1.2, 1.1, 2], stair: [0.7, 1.5, 1] };
const HEADS = [2.65, 6.2];
const PLAN: Record<string, [number, Kind, number][]> = {
  E: [[1.9, 'one', 1], [4.85, 'one', 0], [4.85, 'one', 1], [7.7, 'wide', 0], [7.7, 'wide', 1]],
  N: [[2.6, 'pair', 0], [2.6, 'pair', 1], [5.6, 'one', 0], [5.6, 'one', 1], [8.6, 'pair', 0], [8.6, 'pair', 1]],
  W: [[1.9, 'one', 0], [1.9, 'one', 1], [7.8, 'one', 0], [7.8, 'one', 1], [4.9, 'one', 1]],
  S: [[1.9, 'pair', 0], [1.9, 'pair', 1], [5.45, 'bath', 1], [5.45, 'bath', 0], [9.0, 'pair', 0], [9.0, 'pair', 1]],
};
const FOOT = 0.72;
const VENTS: Record<string, number[]> = { S: [1.9, 9.0], N: [2.6, 8.6] };
const WAY = { half: 0.56, h: 2.2, d: 0.24 };

interface Hole { s0: number; s1: number; y0: number; y1: number; kind: Kind; look: CW.WindowOpts }
const holes = new WeakMap<Wall, Hole[]>();
const sideOf = (e: Wall['e']) => (Math.abs(e.nx) > Math.abs(e.nz) ? (e.nx > 0 ? 'E' : 'W') : e.nz > 0 ? 'S' : 'N');

function arrange(_: City, m: Model) {
  measuredRoof(m);
  for (const w of m.detail![0].walls) {
    const key = sideOf(w.e), list: Hole[] = [], front = key === 'E';
    for (const [c, kind, fl] of PLAN[key] ?? []) {
      const [wd, ht, n] = KINDS[kind], top = HEADS[fl] - (front && fl ? 0.1 : 0), r = CW.centred(c, top - (front && fl ? 1.4 : ht), wd, front && fl ? 1.4 : ht);
      const o: CW.WindowOpts = { kind: 'hung', lights: kind === 'wide' ? [1, 1.7, 1] : n, depth: 0.18, frame: 0xe2ddd2, frameW: 0.05, mullion: 0.08, sill: 'stone', trim: STONE, reveal: w.style.wall, blinds: kind === 'bath' ? 1 : 0.2 + 0.35 * hash(c, fl + key.charCodeAt(0)), seed: Math.round(c * 7 + fl), plain: key === 'W' };
      o.upper = front ? [3, 2] : [1, 1]; o.lower = [1, 1];
      if (kind === 'bath') o.blindSurf = 0xa9a79f;
      CW.place(m, w, r, o, 0);
      list.push({ ...r, kind, look: o });
    }
    holes.set(w, list);
  }
}

function carveWay(k: MassSite) {
  if (k.col || k.index) return;
  CW.drawPlaced(k);
  if (k.lod > 1) return;
  for (const d of k.model.doors ?? []) if (d.main) {
    const y = d.ground + d.rise;
    carve(k.m, d.wall.e, { s0: d.s - WAY.half, s1: d.s + WAY.half, y0: y, y1: y + WAY.h }, -0.7, 0.3);
  }
}

function openings(k: SiteKit) {
  for (const w of k.walls) for (const q of holes.get(w.raw) ?? []) {
    const a = q.s0 - 0.07, b = q.s1 + 0.07, y = q.y1;
    part(w, [a, b, y, y + 0.16, 0, 0.05], OVER, (g) => {
      g.use(STONE, 0.95 + 0.08 * hash(q.s0, y));
      if (!g.hi) g.front(a, b, y, y + 0.14, 0.03);
      else g.run(a, b, g.close ? [[0, y], [0.025, y], [0.033, y + 0.008], [0.033, y + 0.12], [0, y + 0.15]] : [[0, y], [0.033, y], [0.033, y + 0.12], [0, y + 0.15]], true);
    });
  }
}

function dormerEave(w: KitWall, c: number, trim: Surf) {
  const { half, over, wall, drop, side } = DORMER, a = c - half, b = c + half, y = w.top + wall - drop, lo = y - 0.16;
  part(w, [a - over, b + over, lo, y, -side, over], OVER, (g) => {
    if (g.lod > 1) return;
    g.use(trim, 0.95).block(a - over, b + over, lo, y, 0, over, 0, 0.95, L | R | B);
    for (const [p, q] of [[a - over, a], [b, b + over]]) g.block(p, q, lo, y, -side - over, 0, 0, 0.95, L | R | B);
  });
}

function gableLight(w: KitWall, q: GableLight) {
  const y0 = w.top + q.sill, y1 = y0 + q.h, a = q.s - q.w / 2, b = q.s + q.w / 2;
  w.pane(a, b, y0, y1, 0.02, { over: true, frame: '#e2ddd2' });
  part(w, [a - 0.1, b + 0.1, y0 - 0.1, y1 + 0.16, 0, 0.08], OVER, (g) => {
    if (g.lod > 1) return;
    g.use(STONE).block(a - 0.07, b + 0.07, y1, y1 + 0.14, 0, 0.033, 0, 1, L | R | B);
    g.block(a - 0.06, b + 0.06, y0 - 0.09, y0, 0, 0.07, 0, 1, L | R | B | T);
    if (g.hi) g.use(paint(0xe2ddd2)).block(a, b, (y0 + y1) / 2 - 0.025, (y0 + y1) / 2 + 0.025, 0.02, 0.045, 0, 1, B | T);
  });
}

function frieze(k: SiteKit, trim: Surf) {
  const eaves = k.raw.model.detail![0].roof.eaves;
  for (const w of k.walls) {
    const e = w.raw.e, L0 = w.length, z = 0.04;
    const v = eaves.find((q) => { const x = (q.q[0][0] + q.q[1][0]) / 2 - e.a[0], zz = (q.q[0][2] + q.q[1][2]) / 2 - e.a[1], t = x * e.tx + zz * e.tz; return Math.abs(x * e.nx + zz * e.nz) < 0.1 && t > 0 && t < L0; });
    if (!v) continue;
    const y = v.q[3][1] - 0.2 - k.raw.model.base;
    part(w, [0, L0, y - 0.2, y, 0, 0.05], OVER, (g) => joinery(g, () => {
      g.use(trim, 0.97).block(-z, L0 + z, y - 0.17, y, 0, z, 0, 0.95, B | L | R);
    }));
  }
}

function foundation(k: SiteKit) {
  for (const w of k.walls) {
    const key = sideOf(w.raw.e), L0 = w.length, z = 0.03;
    const vents = k.lod === 0 && k.fine ? VENTS[key] ?? [] : [], gaps: [number, number][] = vents.map((c) => [c - 0.4, c + 0.4]);
    for (const d of w.doors) if (d.main) gaps.push([d.s - WAY.half, d.s + WAY.half]);
    gaps.sort((p, q) => p[0] - q[0]);
    const xa = -z, xb = L0 + z;
    part(w, [0, L0, -0.5, FOOT + 0.1, 0, 0.1], OVER, (g) => {
      const spans: [number, number][] = [];
      let a = xa;
      for (const [p, q] of gaps) { spans.push([a, p]); a = q; }
      spans.push([a, xb]);
      g.use(CONC);
      for (const [p, q] of spans) g.front(p, q, -0.6, FOOT, z, 0.55, 1);
      for (const c of vents) { g.front(c - 0.4, c + 0.4, -0.6, 0.3, z, 0.55, 0.85); g.front(c - 0.4, c + 0.4, 0.62, FOOT, z); }
      if (g.lod > 1) return;
      g.use(STONE);
      const door = w.doors.find((d) => d.main), runs = door ? [[xa, door.s - WAY.half], [door.s + WAY.half, xb]] : [[xa, xb]];
      for (const [p, q] of runs) g.block(p < 0 ? -0.06 : p, q > L0 ? L0 + 0.06 : q, FOOT, FOOT + 0.1, 0, 0.06, 0.012, 1, B | T | (p < 0 ? L : 0) | (q > L0 ? R : 0));
      for (const c of vents) {
        g.use(paint(0x26292b, SURF.glass)).front(c - 0.4, c + 0.4, 0.3, 0.62, 0.012, 0.8, 0.6);
        g.use(paint(0x4a4640));
        for (const x of [-0.13, 0.13]) g.front(c + x - 0.015, c + x + 0.015, 0.3, 0.62, 0.02);
        g.use(STONE).frame(c - 0.45, c + 0.45, 0.25, 0.67, 0.05, z + 0.02, z, 1);
        g.use(STONE, 0.95).block(c - 0.48, c + 0.48, 0.21, 0.27, 0, z + 0.05, 0.008);
      }
    });
  }
}

function doorway(w: KitWall, d: KitDoor, kind: DoorKind) {
  const a = d.s - WAY.half, b = d.s + WAY.half, y = d.floor, t = y + WAY.h, o = w.kit.lod > 1 ? 0 : -WAY.d;
  craftDoor(w, { s0: a, s1: b, y0: y, y1: t }, { kind, color: 0x6b3f2a, frame: 0xddd8cc, frameW: 0.06, inside: true, o, over: true, handle: 'grip', layout: [{ h: 0.24, cols: 1, glass: [3, 1] }, { h: 0.46, cols: 2 }, { h: 0.3, cols: 2 }] });
  if (isCol(w)) return;
  part(w, [a, b, y, t, o, 0.1], OVER, (g) => {
    g.use(w.finish).ring(a, b, y, t, 0, 0, o - 0.02, true, 1, 0.6, L | R | T, 0.7);
    g.use(STONE).q([a, y + 0.02, 0.05], [b, y + 0.02, 0.05], [b, y + 0.02, o - 0.02], [a, y + 0.02, o - 0.02], [0, 1, 0]);
    g.use(paint(0x3a2a20)).front(a, b, y, t, o - 0.01);
  });
  lintel(w, { s0: a, s1: b, y0: y, y1: t }, { kind: 'stone', surf: STONE, h: 0.13, d: 0.03, ext: 0.07, over: true });
}

const GREY = paint(0x9a9d9e, SURF.metal), COIL = paint(0x55585a, SURF.metal), CASE = paint(0xa7a8a3, SURF.metal);

function service(k: SiteKit, w: KitWall, s: number) {
  const y = ground(k, w, s + 1, 0.7), x = s + 1.25, z0 = 0.35, z1 = 1.1, h = 0.375, top = y + 0.85;
  part(w, [s - 0.2, s + 1.8, y, w.top, 0, z1 + 0.1], OVER, (g) => {
    if (g.lod > 1) return;
    g.use(CONC).cube(x - h - 0.08, x + h + 0.08, y - 0.3, y + 0.08, z0 - 0.08, z1 + 0.08, 0.01, L | R | T);
    g.use(COIL).cube(x - h, x + h, y + 0.08, top, z0, z1, 0, L | R);
    g.use(CASE).cube(x - h - 0.02, x + h + 0.02, top - 0.05, top + 0.01, z0 - 0.02, z1 + 0.02, 0.01);
    g.use(GREY).block(s - 0.16, s + 0.16, y + 1.2, y + 1.75, 0, 0.12, 0.01);
    if (!g.hi) return;
    g.use(MAT.dark).lathe(x, (z0 + z1) / 2, [[0.3, top + 0.015], [0, top + 0.015]], g.close ? 16 : 10);
    g.use(GREY).bar([s, y - 0.1, 0.05], [s, y + 1.2, 0.05], 0.05);
    const head = w.top - 0.45;
    g.tube([[s, y + 1.75, 0.06], [s, head, 0.06], [s, head + 0.08, 0.1], [s, head + 0.06, 0.2]], 0.028, g.close ? 8 : 4, false);
    g.use(MAT.dark).block(s - 0.06, s + 0.06, head + 0.02, head + 0.14, 0.16, 0.28, 0.01);
    if (g.close) {
      g.use(GREY, 0.8);
      for (let h = y + 2.4; h < head - 0.3; h += 1.4) g.block(s - 0.06, s + 0.06, h, h + 0.03, 0, 0.095, 0);
    }
    g.use(GREY, 0.85).disc(s, y + 1.5, 0.12, 0.15, 0.11, g.close ? 14 : 8);
    g.use(paint(0xb8c0c2, SURF.glass)).disc(s, y + 1.5, 0.15, 0.24, 0.09, g.close ? 14 : 8);
    g.use(GREY).block(s + 0.5, s + 0.72, y + 1.05, y + 1.4, 0, 0.1, 0.008);
    g.use(MAT.dark).bar([s + 0.61, y + 1.05, 0.05], [s + 0.61, y + 0.4, 0.05], 0.03);
    g.bar([s + 0.61, y + 0.4, 0.05], [x - h, y + 0.35, z0 + 0.2], 0.03);
    g.use(paint(0x2e2f31)).tube([[x + 0.15, y + 1.0, 0], [x + 0.15, y + 1.0, 0.12], [x + 0.15, y + 0.92, 0.18], [x + 0.15, y + 0.4, 0.18], [x + 0.15, y + 0.3, 0.26], [x + 0.15, y + 0.3, z0]], 0.035, g.close ? 8 : 4, false);
    g.use(paint(0xb08a5a, SURF.metal)).tube([[x + 0.24, y + 1.0, 0], [x + 0.24, y + 1.0, 0.15], [x + 0.24, y + 0.36, 0.2], [x + 0.24, y + 0.36, z0]], 0.015, 4, false);
    g.use(GREY).block(x + 0.08, x + 0.32, y + 0.92, y + 1.08, 0, 0.04, 0.005);
    if (g.close) {
      g.use(CASE);
      for (const i of [-1, 1]) for (const z of [z0, z1]) g.bar([x + i * h, y + 0.08, z], [x + i * h, top, z], 0.05);
      g.cube(x - h - 0.01, x + h + 0.01, y + 0.08, y + 0.16, z0 - 0.01, z1 + 0.01, 0, L | R);
      g.use(MAT.dark).front(s - 0.04, s + 0.04, y + 1.49, y + 1.53, 0.243);
      g.use(GREY);
      for (const q of [-0.18, -0.06, 0.06, 0.18]) g.bar([x + q, top + 0.025, (z0 + z1) / 2 - 0.25], [x + q, top + 0.025, (z0 + z1) / 2 + 0.25], 0.012);
      g.use(CASE, 0.85);
      for (let v = y + 0.2; v < top - 0.08; v += 0.05) {
        g.front(x - h, x + h, v, v + 0.012, z1 + 0.006);
        for (const i of [-1, 1]) { const u = x + i * (h + 0.006); g.q([u, v, z0], [u, v, z1], [u, v + 0.012, z1], [u, v + 0.012, z0], [i, 0, 0]); }
      }
      for (let q = -0.3; q < 0.31; q += 0.1) g.front(x + q, x + q + 0.012, y + 0.16, top - 0.05, z1 + 0.01);
    }
  }, (g) => g.solid(x - h, x + h, y - 0.3, top, z0, z1));
}

function stack(k: SiteKit, x: number, z: number) {
  const y = k.roofAt(x, z), top = k.walls[0].top + 3.2, brick = k.walls[0].finish, a = 0.36, b = 0.28;
  worldPart(k, x, z, 0, (g) => {
    g.use(brick).cube(-a, a, y - 0.6, top, -b, b, 0, L | R);
    if (g.hi) g.use(FLASH).cube(-a - 0.015, a + 0.015, y - 0.6, y + 0.3, -b - 0.015, b + 0.015, 0, L | R);
    g.use(MAT.stone).cube(-a - 0.05, a + 0.05, top, top + 0.08, -b - 0.05, b + 0.05, 0.01);
    if (!g.hi) return;
    g.use(brick, 0.95).cube(-a - 0.03, a + 0.03, top - 0.16, top - 0.08, -b - 0.03, b + 0.03, 0);
    g.use(paint(0x9a5a40)).cube(-0.14, 0.14, top + 0.08, top + 0.3, -0.12, 0.12, 0.005, L | R);
    g.use(MAT.dark).q([-0.14, top + 0.3, -0.12], [0.14, top + 0.3, -0.12], [0.14, top + 0.3, 0.12], [-0.14, top + 0.3, 0.12], [0, 1, 0]);
  });
}

export function house(h: House) {
  const trim = paint(h.trim, SURF.wood);
  return site({
    id: h.id,
    keepCorrections: true,
    far: true,
    arrange,
    draw: carveWay,
    build(k) {
      for (const { wall: w, door: d } of k.doors) {
        hideDoorLamp(w, d.s0 - 1, d.s1 + 1, d.y0 - 0.5, d.y1 + 0.5, 3);
        if (d.main) {
          doorway(w, d, h.joinery?.door ?? 'toplight');
          porch(k, w, d, h.porch, trim);
          const lamp = d.s + WAY.half + 0.42, box = d.s - WAY.half - 0.45;
          w.castLight(lamp, d.floor + 1.5, 0.8, { color: 0xffc890, intensity: 1.6, range: 6 });
          wash(w, lamp, d.floor + 1.7, 0.25, { intensity: 2, range: 2 });
          downlight(w, d.s, h.porch.ceiling + 0.05, h.porch.depth * 0.5, { intensity: 1.2, range: 3.8, spread: 100 });
          wash(w, d.s, d.floor + 0.9, h.porch.depth + 0.5, { intensity: 0.6, range: 2.2 });
          if (isCol(w)) continue;
          lantern(w, lamp, d.floor + 1.7, { size: 1.15, over: true });
          part(w, [lamp - 0.15, lamp + 0.15, d.floor + 1.5, d.floor + 2.1, 0, 0.4], OVER, (g) => {
            if (g.hi || g.lod > 1) return;
            const y = d.floor + 1.7;
            g.use(MAT.lamp).lathe(lamp, 0.276, [[0.104, y - 0.207], [0.161, y + 0.184]], 4, 1, true, Math.PI / 4);
            g.use(MAT.iron).lathe(lamp, 0.276, [[0.207, y + 0.184], [0, y + 0.39]], 4, 1, true, Math.PI / 4);
          });
          part(w, [box - 0.18, box + 0.18, d.floor + 1, d.floor + 1.35, 0, 0.14], OVER, (g) => { if (g.hi) postBox(g, box, d.floor + 1.15); });
          houseNumber(w, h.number, box, d.floor + 1.72, { h: 0.11 });
        } else if (h.deck) {
          craftDoor(w, d, { kind: 'glazed', casing: 'plain', casingColor: trim, over: true });
          deck(k, w, d, h.deck, true);
          if (!isCol(w)) { lantern(w, d.s1 + 0.4, d.floor + 1.75, { size: 0.85 }); wash(w, d.s1 + 0.4, d.floor + 1.75, 0.2, { intensity: 1.4, range: 1.8 }); }
        }
      }
      if (h.joinery?.service) { const [side, s] = h.joinery.service, w = k.walls.find((q) => q.side === side && q.runs.some((r) => r.s0 <= s && r.s1 >= s + 1.8)); if (w) service(k, w, s); }
      if (k.raw.col) return;
      foundation(k);
      if (h.joinery?.stack) stack(k, ...h.joinery.stack);
      for (const q of h.joinery?.lights ?? []) { const w = k.walls.find((v) => v.side === q.side); if (w) { dormerEave(w, q.s, trim); gableLight(w, q); } }
      if (k.lod < 2) { openings(k); frieze(k, trim); }
    },
  });
}
