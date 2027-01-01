import { rng } from '../../util.ts';
import { hoist } from './machines.ts';
import type { Stage } from './facts.ts';
import { C, CMU, DEBRIS, GLASS, RUST, matte, metal, paint, sheath, wood, type Mat, type Mdl } from './model.ts';
import { deckStock, forms, lumber, pallet } from './yard.ts';

export interface Frame {
  stage: Stage; x: number; y: number; z: number; yaw: number; w: number; d: number; drop: number;
  floors: number; storey: number; seed: number;
  wings: [number, number, number, number][];
  clad: number;
  flip?: [number, number];
  topped?: boolean;
}

const CONC: Mat = ['concrete', 0xffffff, 0.35], FORM = paint(0xd8861c, 0.35), SAFETY = paint(0xe85a18, 0.2), BLACKISH = matte(0x3a3a3a, 0);
const DARKGAP = matte(0x1c1b1a, 0), TAPE: Mat = ['matte', 0x5d6a74, 0.2], GALV: Mat = ['painted', 0xb8bcc0, 0], MUL = matte(0x3a3c40, 0), STONE: Mat = ['tinted', 0xd8ccb4, 0.15];

export function wingsOf(f: Pick<Frame, 'stage' | 'w' | 'd' | 'flip'>): Frame['wings'] {
  const { w, d } = f;
  if (f.stage === 'wood' && Math.max(w, d) > 36 && Math.min(w, d) > 24) {
    const t = Math.min(16, Math.min(w, d) * 0.42), [sx, sz] = f.flip ?? [1, 1];
    if (d > w) return [[(sx * (w - t)) / 2, 0, t, d], [(-sx * t) / 2, (sz * (d - t)) / 2, w - t, t]];
    return [[0, (sz * (d - t)) / 2, w, t], [(sx * (w - t)) / 2, (-sz * t) / 2, t, d - t]];
  }
  if (f.stage === 'finish' && w > 50) return [[-w * 0.17, -d * 0.12, w * 0.66, d * 0.76], [w * 0.33, d * 0.1, w * 0.34, d * 0.8]];
  if (f.stage === 'concrete' && w > 60) return [[-w * 0.12, 0, w * 0.76, d], [w * 0.38, -d * 0.1, w * 0.24, d * 0.8]];
  return [[0, 0, w, d]];
}

type Span = [number, number];
function sides(m: Mdl, [cx, cz, w, d]: Frame['wings'][0], fn: (len: number, side: number, open: Span[]) => void, all: Frame['wings'] = []) {
  const S: [number, number, number, number][] = [[cx - w / 2, cz - d / 2, 0, w], [cx + w / 2, cz - d / 2, -Math.PI / 2, d], [cx + w / 2, cz + d / 2, Math.PI, w], [cx - w / 2, cz + d / 2, Math.PI / 2, d]];
  S.forEach(([x, z, yaw, len], i) => {
    const c = Math.round(Math.cos(yaw)), s = Math.round(Math.sin(yaw));
    let open: Span[] = [[0, len]];
    for (const [a, b, e, g] of all) {
      const ox = a - (x - 0.3 * s), oz = b - (z - 0.3 * c), mid = ox * c - oz * s, off = ox * s + oz * c, half = (c ? e : g) / 2, deep = (c ? g : e) / 2;
      if (Math.abs(off) >= deep) continue;
      open = open.flatMap(([p, q]): Span[] => [[p, Math.min(q, mid - half)], [Math.max(p, mid + half), q]]).filter(([p, q]) => q - p > 0.05);
    }
    m.sub(x, 0, z, yaw, () => fn(len, i, open));
  });
}
const baysOf = (open: Span[], step: number): Span[] => open.flatMap(([p, q]) => { const n = Math.max(1, Math.round((q - p) / step)), W = (q - p) / n; return Array.from({ length: n }, (_, i): Span => [p + i * W, W]); });
const panel = (m: Mdl, s0: number, s1: number, y0: number, y1: number, out = 0, t = 0.25) => { if (s1 - s0 > 0.01 && y1 - y0 > 0.01) m.box((s0 + s1) / 2, y0, out + t / 2, s1 - s0, y1 - y0, t, 0, false); };

type Open = [number, number, number, number];
interface BayOpts { out?: number; deep?: number; tape?: Mat; frame?: Mat; sill?: Mat; bars?: number; transom?: number; guard?: boolean }

function bay(m: Mdl, s: number, W: number, y: number, H: number, wall: Mat, k: number, [a, b, lo, hi]: Open, pane: Mat | null, o: BayOpts = {}) {
  const out = o.out ?? 0, deep = o.deep ?? 0.3, x0 = s + a, x1 = s + b, y0 = y + lo, y1 = y + hi, zi = out + deep;
  m.mat(wall, k);
  if (m.far) {
    m.wall(s, s + W, y, y + H, out, k);
    m.mat(pane ?? DARKGAP).wall(x0, x1, y0, y1, out - 0.06);
    return;
  }
  m.wall(s, x0, y, y + H, out, k * 0.94, k * 1.03); m.wall(x1, s + W, y, y + H, out, k * 0.94, k * 1.03);
  m.wall(x0, x1, y, y0, out, k * 0.92, k); m.wall(x0, x1, y1, y + H, out, k, k * 1.03);
  const ret = o.tape ?? wall;
  m.mat(ret, k * 0.8).quad([x0, y0, out], [x0, y0, zi], [x0, y1, zi], [x0, y1, out], [1, 0, 0]);
  m.shade(k * 0.72).quad([x1, y0, out], [x1, y0, zi], [x1, y1, zi], [x1, y1, out], [-1, 0, 0]);
  m.shade(k * 0.5).quad([x0, y1, out], [x1, y1, out], [x1, y1, zi], [x0, y1, zi], [0, -1, 0]);
  m.shade(k * 1.05).quad([x0, y0, out], [x1, y0, out], [x1, y0, zi], [x0, y0, zi], [0, 1, 0]);
  if (o.tape) {
    m.mat(o.tape, 1);
    const t = 0.13, z = out - 0.008;
    m.wall(x0 - t, x0, y0 - t, y1, z); m.wall(x1, x1 + t, y0 - t, y1, z); m.wall(x0, x1, y0 - t, y0, z); m.wall(x0 - t - 0.08, x1 + t + 0.08, y1, y1 + t, z);
  }
  if (pane) {
    m.mat(pane, 1.1 + ((s * 7.3 + y * 3.1) % 1) * 0.8).wall(x0, x1, y0, y1, zi, 1, 1.9);
    if (o.frame && m.hi) {
      m.mat(o.frame);
      const z = zi - 0.04, f = 0.07, n = o.bars ?? 1;
      for (let i = 0; i <= n + 1; i++) { const x = Math.min(x1 - f / 2, Math.max(x0 + f / 2, x0 + ((x1 - x0) * i) / (n + 1))); m.bar([x, y0, z], [x, y1, z], 0.08, f); }
      for (const yy of [y0 + f / 2, y1 - f / 2, ...(o.transom ? [y0 + (y1 - y0) * o.transom] : [])]) m.bar([x0, yy, z], [x1, yy, z], 0.08, f);
    }
  } else if (o.guard && m.hi) { m.mat(wood(0xe0c090, 0.3)).bar([x0 - 0.1, y0 + Math.max(0.3, 1.1 - lo), zi], [x1 + 0.1, y0 + Math.max(0.3, 1.1 - lo), zi], 0.04, 0.14); }
  if (o.sill) m.mat(o.sill).box((x0 + x1) / 2, y0 - 0.14, out + deep * 0.4, b - a + 0.16, 0.14, deep + 0.04, 0, true);
}

function studs(m: Mdl, s: number, W: number, y: number, H: number, [a, b, lo, hi]: Open, mat: Mat, z: number) {
  const step = m.hi ? 0.41 : 1.0, w = m.hi ? 0.05 : 0.1, d = 0.15;
  m.mat(mat);
  for (let q = 0.05; q < W; q += step) {
    if (q > a - 0.1 && q < b + 0.1) { m.stud(s + q, y, y + lo, z, w, d); m.stud(s + q, y + hi + 0.16, y + H, z, w, d); } else m.stud(s + q, y, y + H, z, w, d);
  }
  m.stud(s + a - 0.05, y, y + H, z, 0.1, d); m.stud(s + b + 0.05, y, y + H, z, 0.1, d);
  m.box(s + (a + b) / 2, y + hi, z + d / 2, b - a, 0.16, d, 0); m.box(s + (a + b) / 2, y + lo - 0.07, z + d / 2, b - a, 0.07, d, 0);
  m.wall(s, s + W, y, y + 0.08, z - 0.005); m.wall(s, s + W, y + H - 0.08, y + H, z - 0.005);
  if (m.hi) { m.wall(s, s + a, y + H * 0.5, y + H * 0.5 + 0.06, z + 0.02); m.wall(s + b, s + W, y + H * 0.5, y + H * 0.5 + 0.06, z + 0.02); }
}

function veneer(m: Mdl, s: number, W: number, y: number, top: number, [a, b, lo, hi]: Open, out: number, pier: boolean) {
  m.mat(['brick', 0xffffff, 0.1]);
  if (pier || top <= lo) { panel(m, s, s + W, y, y + top, out, 0.2); return; }
  panel(m, s, s + a, y, y + top, out, 0.2); panel(m, s + b, s + W, y, y + top, out, 0.2); panel(m, s + a, s + b, y, y + lo, out, 0.2);
  if (top > hi) m.box(s + (a + b) / 2, y + hi, out + 0.1, b - a, top - hi, 0.2, 0, true);
}

function cage(m: Mdl, x: number, y: number, z: number, h: number, r = 0.22) {
  m.mat(RUST);
  if (m.lod) return m.bar([x, y, z], [x, y + h, z], r * 1.6);
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1]]) m.cur.tube(m.P(x + a * r, y, z + b * r), m.P(x + a * r, y + h - ((a + b) * 0.07), z + b * r), 0.018, 4);
  m.fine(() => { for (let t = 0.25; t < h - 0.2; t += 0.3) for (let i = 0; i < 4; i++) { const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]], p = c[i], q = c[(i + 1) % 4]; m.bar([x + p[0] * r, y + t, z + p[1] * r], [x + q[0] * r, y + t, z + q[1] * r], 0.02); } });
  if (m.hi) { m.mat(matte(0xf06a14, 0)); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) m.box(x + a * r, y + h - (a + b) * 0.07, z + b * r, 0.09, 0.04, 0.09, 0); }
}

export const deckY = (H: number, i: number) => (i ? 0.3 + H + 1.2 + (i - 1) * H : 0.3);

function edgeGuard(m: Mdl, a: number, b: number, y: number, style = 0, z = -0.05) {
  if (m.far) { if (style === 2) m.mat(matte(0xc8602a, 0)).wall(a, b, y, y + 1, z); return; }
  m.mat(style === 1 ? wood(0xe0c090, 0.3) : SAFETY);
  const n = Math.max(1, Math.round((b - a) / (m.hi ? 2.4 : 5)));
  for (let i = 0; i <= n; i++) { const s = a + 0.1 + ((b - a - 0.2) * i) / n; m.bar([s, y - 0.25, z], [s, y + 1.1, z], 0.06); }
  if (style === 0) {
    m.mat(BLACKISH); for (const h of [0.55, 1.07]) m.wall(a, b, y + h - 0.02, y + h + 0.02, z - 0.04), m.wall(a, b, y + h - 0.02, y + h + 0.02, z - 0.04, 1, 1, 1);
  } else { m.mat(wood(0xe8c48c, 0.3)); for (const h of [0.55, 1.05]) m.bar([a, y + h, z - 0.05], [b, y + h, z - 0.05], 0.04, 0.12); }
  m.mat(style === 2 ? matte(0xe0b020, 0.3) : wood(0xd8b888, 0.4)); m.wall(a, b, y, y + 0.16, z - 0.08);
  if (style === 2) m.hang(a, b, y + 0.1, y + 1.05, z - 0.1, 0xd86a2c, DEBRIS, 0.04);
}

function plinth(m: Mdl, f: Frame, [cx, cz, w, d]: Frame['wings'][0], top = 0.3) { m.mat(CONC, 0.9).box(cx, -f.drop - 0.4, cz, w, f.drop + 0.4 + top, d, 0.03, false); }

export function structure(m: Mdl, f: Frame) {
  const R = rng(f.seed);
  m.frame(f.x, f.y, f.z, f.yaw);
  switch (f.stage) {
    case 'foundation': return foundation(m, f, R);
    case 'concrete': return concrete(m, f);
    case 'steel': return steel(m, f);
    case 'wood': return framed(m, f, R);
    case 'finish': return finished(m, f, R);
    case 'none': case 'earth': case 'renew': return;
    default: { const never: never = f.stage; throw never; }
  }
}

function foundation(m: Mdl, f: Frame, R: () => number) {
  const { w, d } = f;
  const H = 1.1;
  m.mat(['ballast', 0xffffff, 0.1], 1.15).box(0, -f.drop - 0.3, 0, w - 0.2, f.drop + 0.38, d - 0.2, 0, false);
  sides(m, f.wings[0], (len, side) => {
    const n = Math.max(2, Math.round(len / 2.4)), W = len / n;
    for (let i = 0; i < n; i++) {
      const s = i * W, state = side < 2 ? 0 : side === 2 ? 1 : 2;
      m.mat(CONC, 0.92 + R() * 0.1);
      if (state === 0) {
        m.box(s + W / 2, -f.drop - 0.3, 0.15, W, f.drop + 0.3 + H, 0.3, 0, false);
        m.fine(() => { m.mat(metal(0x777777, 0.4)); for (const o of [0.4, 1.2, 2.0]) if (o < W) { m.tube([s + o, H, 0.15], [s + o, H + 0.7, 0.15], 0.015, 4); m.mat(matte(0xf06a14, 0)).box(s + o, H + 0.7, 0.15, 0.08, 0.04, 0.08, 0); m.mat(metal(0x777777, 0.4)); } });
      } else if (state === 1) {
        m.box(s + W / 2, -f.drop - 0.3, 0.15, W, f.drop + 0.45, 0.9, 0, false);
        if (m.far) { m.mat(FORM).box(s + W / 2, 0.15, 0.15, W, H, 0.5, 0, false); continue; }
        for (const o of [-0.07, 0.37]) {
          m.mat(wood(0x9a7a5c, 0.6)).box(s + W / 2, 0.15, o, W, H + 0.1, 0.03, 0, false);
          const e = o < 0 ? -0.06 : 0.06; m.mat(FORM);
          for (const y of [0.15, 0.7, H + 0.2]) m.bar([s, y + 0.02, o + e], [s + W, y + 0.02, o + e], 0.1, 0.06);
          for (let k = 0; k < 4; k++) if (m.hi || k % 2 === 0) m.bar([s + (k * W) / 4 + 0.03, 0.15, o + e], [s + (k * W) / 4 + 0.03, H + 0.25, o + e], 0.06, 0.1);
        }
        m.mat(wood()).bar([s + 1, H, -0.15], [s + 1, 0, -1.1], 0.05, 0.09);
      } else {
        m.box(s + W / 2, -f.drop - 0.3, 0.15, W, f.drop + 0.5, 0.9, 0, false);
        if (!m.far) { m.mat(RUST); for (let o = 0.2; o < W; o += m.hi ? 0.4 : 1.2) m.cur.tube(m.P(s + o, 0.2, 0.15), m.P(s + o, 1.3, 0.15), 0.016, 4); for (const y of [0.6, 1.0]) m.bar([s, y, 0.12], [s + W, y, 0.12], 0.025); }
      }
    }
  });
  const nx = Math.max(1, Math.round(w / 7)), nz = Math.max(1, Math.round(d / 7));
  for (let i = 1; i < nx; i++) for (let j = 1; j < nz; j++) {
    const x = -w / 2 + (i * w) / nx, z = -d / 2 + (j * d) / nz;
    m.mat(CONC).box(x, 0, z, 1.8, 0.4, 1.8, 0.03, false); m.box(x, 0.4, z, 0.6, 0.8, 0.6, 0.03, false);
    if (!m.far) cage(m, x, 1.2, z, 1.8);
  }
  if (w > 12) {
    m.mat(CONC, 1.08).box(-w / 4 + 0.4, 0, 0, w / 2 - 1.4, 0.25, d - 0.8, 0.01, false);
    if (m.hi) {
      m.mat(RUST);
      for (let x = 0.3; x < w / 2 - 1; x += 0.45) m.box(x, 0.18, -d / 4, 0.02, 0.02, d / 2 - 1.5, 0, false);
      for (let z = -d / 2 + 0.8; z < -0.7; z += 0.45) m.box(w / 4 - 0.35, 0.2, z, w / 2 - 1.3, 0.02, 0.02, 0, false);
    }
    m.sub(-w / 4, 0.25, d / 5, 0.2, () => forms(m));
  }
}

function grid(len: number, step: number) { const n = Math.max(1, Math.round(len / step)); return Array.from({ length: n + 1 }, (_, i) => -len / 2 + 0.5 + (i * (len - 1)) / n); }

export function lampsOf(f: Frame): number[][] {
  const out: number[][] = [];
  if (f.stage !== 'concrete' && f.stage !== 'steel') return out;
  const [cx, cz, w, d] = f.wings[0], H = f.storey, conc = f.stage === 'concrete', skin = Math.floor(f.floors * 0.55);
  const lvl = (i: number) => (conc ? deckY(H, i) : 0.3 + i * H), slab = conc ? 0.25 : 0.14;
  const n = Math.max(1, Math.round(w / 17));
  const floors = conc ? [skin, skin + 1, f.floors - 2] : [f.floors - 3, f.floors - 2, f.floors - 1];
  for (const i of new Set(floors)) {
    if (i < (conc ? 1 : 0) || i >= f.floors) continue;
    for (let k = 0; k < n * 2; k++) {
      const side = k % 2 ? 1 : -1, x = cx - w / 2 + (w * (Math.floor(k / 2) + 0.5)) / n;
      out.push([x, lvl(i + 1) - 1.2, cz + side * (d / 2 - Math.min(3.6, d / 4)), lvl(i + 1) - slab, lvl(i)]);
    }
  }
  out.push([cx + (conc ? 0 : -w / 4 + 4), lvl(f.floors) + 3.5, cz + d * 0.3, lvl(f.floors), lvl(f.floors)]);
  return out;
}
function lamps(m: Mdl, f: Frame) {
  if (m.far) return;
  const L = lampsOf(f), [, cz, w, d] = f.wings[0], n = Math.max(1, Math.round(w / 17));
  const hw = Math.min(7.5, w / n / 2 - 0.2), hd = Math.min(3.5, d / 4 - 0.1);
  L.forEach(([x, y, z, ceil, floor], i) => {
    if (i === L.length - 1) {
      m.mat(['lamp', 0xf0f0ff, 0]).box(x, y, z, 0.8, 0.4, 0.25, 0);
      m.mat(BLACKISH).bar([x, floor, z], [x, y, z], 0.08);
      m.pool([x, floor + 0.06, z], [hw, 0, 0], [0, 0, Math.min(5, d * 0.18)], [0, 1, 0], 1.6);
      return;
    }
    for (let o = -0.8; o <= 0.81; o += 0.4) {
      const b = ceil - 0.85 - (Math.abs(Math.round(o * 5)) % 4 ? 0.12 : 0);
      m.mat(['lamp', 0xffe2b8, 0]).box(x + o * hw, b - 0.1, z, 1.1, 0.14, 0.25, 0);
      if (m.hi) m.mat(BLACKISH).bar([x + o * hw, b, z], [x + o * hw, ceil, z], 0.03);
    }
    m.pool([x, ceil - 0.04, z], [hw, 0, 0], [0, 0, hd], [0, -1, 0], 1.5);
    m.pool([x, floor + 0.04, z], [hw, 0, 0], [0, 0, hd], [0, 1, 0], 1.6);
    const out = Math.sign(z - cz), mid = (ceil + floor) / 2;
    m.pool([x, mid, z - out * 1.5], [hw, 0, 0], [0, mid - floor, 0], [0, 0, out], 0.6);
  });
}

function litter(m: Mdl, R: () => number, a: number, b: number, y: number, n: number, trade: 'concrete' | 'steel') {
  for (let i = 0; i < n; i++) {
    const s = a + 2.5 + R() * (b - a - 5), z = 1.5 + R() * 1.6, v = Math.floor(R() * 50), t = (R() - 0.5) * 0.6;
    if (b - a > 6 && !m.far && (m.hi || i === 0)) m.sub(s, y, z, t, () => deckStock(m, v, trade));
  }
}

function concrete(m: Mdl, f: Frame) {
  const R = rng(f.seed + 7);
  const H = f.storey, lvl = (i: number) => deckY(H, i), T = 0.25;
  lamps(m, f);
  f.wings.forEach((wing, wi) => {
    const [cx, cz, w, d] = wing, top = wi ? Math.min(f.floors, 4) : f.floors, skin = Math.floor(top * 0.55);
    plinth(m, f, wing);
    const xs = grid(w, 7.5).map((v) => v + cx), zs = grid(d, 7.5).map((v) => v + cz);
    const kx = wi ? 0 : Math.min(8, w * 0.3), kz = Math.min(7, d * 0.35);
    const coreTop = lvl(top) + (wi ? 0 : H * 2.2), inCore = (x: number, z: number) => !wi && Math.abs(x - cx) < kx / 2 + 1 && Math.abs(z - cz) < kz / 2 + 1;
    if (!wi) {
      m.mat(CONC, 0.95).box(cx, 0.3, cz, kx, coreTop - 0.3, kz, 0.05, false);
      if (!m.far) for (let i = 0; i < top; i++) { m.mat(DARKGAP); m.box(cx - 1.2, lvl(i), cz - kz / 2 - 0.01, 1.3, 2.3, 0.03, 0, false); m.box(cx + 1.4, lvl(i), cz + kz / 2 + 0.01, 1.3, 2.3, 0.03, 0, false); m.mat(['tinted', 0x2a4a8a, 0]); m.box(cx + 1, lvl(i) + 1.5, cz - kz / 2 - 0.01, 0.8, 0.8, 0.03, 0, false); }
      m.mat(FORM).box(cx, coreTop - 1.8, cz, kx + 0.5, 2.6, kz + 0.5, 0.03);
      if (!m.far) {
        for (const y of [coreTop - 2.6, coreTop - 0.4]) m.mat(wood(0xc8a878)).box(cx, y, cz, kx + 3, 0.08, kz + 3, 0);
        sides(m, [cx, cz, kx + 3, kz + 3], (len) => { edgeGuard(m, 0, len, coreTop - 0.32, 1); edgeGuard(m, 0, len, coreTop - 2.52, 2); if (m.hi) { m.mat(RUST); for (let s = 1.8; s < len - 1.7; s += 0.5) m.bar([s, coreTop + 0.8, 1.65], [s, coreTop + 2.4, 1.65], 0.03); } });
      }
    }
    const split = cx + w * 0.12;
    for (let i = 1; i <= top; i++) {
      const y = lvl(i), y0 = lvl(i - 1), last = i === top, fresh = i > top - 2;
      m.mat(CONC, 1.0 - (i % 3) * 0.03).box(cx, y - T, cz, w, T, d, 0, true);
      darkenDown(m, 0.55);
      const onTop = last && !wi;
      if (onTop) m.mat(wood(0xb08860, 0.5)).box((split + cx + w / 2) / 2, y, cz, cx + w / 2 - split, 0.03, d - 0.2, 0, false);
      for (const x of xs) for (const z of zs) {
        const edge = x === xs[0] || x === xs[xs.length - 1] || z === zs[0] || z === zs[zs.length - 1];
        if (inCore(x, z) || (m.far && !edge)) continue;
        m.mat(CONC, edge ? 1 : 0.7).box(x, y0, z, 0.6, y - T - y0, 0.6, i < 3 && edge ? 0.03 : 0, false);
        if (last) {
          if (onTop && x > split) { if (Math.abs(Math.floor(x * 0.31 + z * 0.17)) % 3 === 0) m.mat(FORM).box(x, y, z, 0.85, H - 0.4, 0.85, 0.02); else cage(m, x, y, z, H); }
          else if (!m.far || edge) cage(m, x, y, z, onTop ? 2.4 : 1.2);
        }
      }
      if (fresh && !m.far) {
        const st = (m.hi ? 2.2 : 4.5) * (last ? 1 : 1.8);
        for (let x = cx - w / 2 + 1.4; x < cx + w / 2 - 0.5; x += st) for (let z = cz - d / 2 + 1.4; z < cz + d / 2 - 0.5; z += st) {
          if (inCore(x, z) || (Math.min(x - cx + w / 2, w / 2 - x + cx, z - cz + d / 2, d / 2 - z + cz) > 4 && (Math.round(x) + Math.round(z)) % 2)) continue;
          m.mat(last ? metal(0xa8acae) : paint(0xc8a030, 0.3)).bar([x, y0, z], [x, y - T - (last ? 0.2 : 0), z], 0.08);
        }
        if (last) { m.mat(wood(0xe8c060, 0.3)); for (let z = cz - d / 2 + 1.4; z < cz + d / 2 - 0.5; z += st) m.bar([cx - w / 2 + 0.5, y - T - 0.1, z], [cx + w / 2 - 0.5, y - T - 0.1, z], 0.08, 0.2); }
      }
      sides(m, wing, (len, side, sp) => {
        const n = Math.max(1, Math.round(len / 3.6)), W = len / n;
        const reachAt = (j: number) => (wi || j < 2 || j > skin + 1 ? 0 : Math.max(0, n * ((side % 2 ? 0.75 : 1.15) - (j / skin) * 0.75))), upto = reachAt(i);
        for (let b = 0; b < n; b++) {
          const s = b * W, order = side < 2 ? b : n - 1 - b;
          if (order >= upto + 2 || !sp.some(([p, q]) => s + W / 2 > p && s + W / 2 < q)) continue;
          const o: Open = [0.45, W - 0.45, 0.65, H - T - 0.45], hh = y - T - y0, group = Math.floor(b / 3) % 2;
          if (order >= upto) { if (!m.far) studs(m, s, W, y0, hh, o, GALV, 0.15); continue; }
          const cladBay = group === 0 || i === 2;
          const wall = cladBay ? sheath(0xc4b48a) : sheath(0xa7aeb0, 0.25);
          const glazed = order < upto * 0.6 && i < skin;
          bay(m, s, W, y0, hh, wall, 0.95 + ((b * 5 + i) % 4) * 0.03, o, glazed ? GLASS : null, { out: 0.0, tape: TAPE, frame: MUL, bars: 1, transom: 0.7, guard: true });
        }
        for (const [a, b] of sp) {
          const above = Math.max(upto, reachAt(i + 1)), shut = above ? Math.min(len, (Math.ceil(above) + 2) * W) : 0;
          const s0 = side < 2 ? Math.max(a, Math.min(b, shut)) : a, s1 = side < 2 ? b : Math.min(b, Math.max(a, len - shut));
          if (m.hi) {
            for (let s = a; s < b - 0.1; s += 4.8) { const e = Math.min(b, s + 4.8), q = R(); m.mat(['concrete', q < 0.3 ? 0xd8cfc0 : 0xffffff, 0.5 + q * 0.4]).wall(s, e, y - T, y, -0.006, 0.8 + q * 0.25, 1); }
          }
          if (last) {
            m.mat(wood(0xc0a070, 0.5)).box((a + b) / 2, y - T - 0.05, -0.45, b - a, 0.05, 0.9, 0);
            m.mat(wood(0xa08060, 0.6)).box((a + b) / 2, y - T, -0.03, b - a, T + 0.08, 0.06, 0, false);
            if (!m.far) for (let s = a + 0.4; s < b; s += m.hi ? 1.6 : 4) {
              m.mat(paint(0xd8a820, 0.3)).box(s, y - T - 0.25, -0.45, 0.08, 0.2, 0.95, 0);
              m.mat(metal(0x8a8e90, 0.2)).bar([s, y - T - 1.1, -0.02], [s, y - T - 0.25, -0.85], 0.05);
            }
            edgeGuard(m, a, b, y - T, 1, -0.88);
            continue;
          }
          if (s1 - s0 > 2) {
            const style = i === top - 1 || (i + side) % 4 === 1 ? 2 : i === top - 2 ? 1 : 0;
            edgeGuard(m, s0, s1, y, style);
            if (i < top - 1 && R() < 0.9) litter(m, R, s0, s1, y, Math.max(1, Math.round(((s1 - s0) / 16) * (0.7 + R()))), 'concrete');
          }
          if (!wi && i > skin + 2 && i <= skin + 4 && i < top - 1 && side !== 3) {
            const e = side === 2 ? a + (b - a) * 0.55 : b;
            if (m.far) m.mat(matte(0x3a4652, 0)).wall(a, e, y0 - T, y - T, -0.15, 0.8); else m.hang(a, e, y0 - T, y - 0.05, -0.2, 0x3c4c5c, DEBRIS, 0.18);
            if (!m.far) for (let s = a; s <= e; s += 7.5) m.mat(BLACKISH).bar([s, y0 - T, -0.16], [s, y, -0.16], 0.04);
          }
          if (!wi && i === skin && side % 2 === 0) {
            m.mat(metal(0x6a6e72, 0.3)).quad([a, y - T, 0], [b, y - T, 0], [b, y + 0.6, -2.6], [a, y + 0.6, -2.6], [0, 1, 0]);
            m.shade(0.6).quad([a, y - T - 0.05, 0], [b, y - T - 0.05, 0], [b, y + 0.55, -2.6], [a, y + 0.55, -2.6], [0, -1, 0]);
            if (m.hi) for (let s = a; s <= b; s += 3) m.bar([s, y - 1.6, 0], [s, y + 0.4, -2.2], 0.06);
          }
        }
        if (!wi && !m.far && i === top - 2 && side === 1) {
          const s = len / 2;
          m.mat(SAFETY).box(s, y - 0.12, -1.6, 3.6, 0.12, 3.4, 0);
          for (const e of [-1.8, 1.8]) { m.box(s + e, y, -1.6, 0.05, 1.1, 3.2, 0); m.bar([s + e, y + 2.5, 0.2], [s + e, y, -3], 0.03); }
          m.sub(s, y, -1.5, 0.2, () => pallet(m, 1));
        }
      }, sideClosed(f, wi, i));
    }
    if (wi && !m.far) for (let k = 0; k < 6; k++) m.sub(cx + (k % 2 ? 0.15 : -0.2) * w, lvl(top), cz - d / 2.6 + (k % 3) * (d / 2.8) + (k > 2 ? 3 : 0), R() * 3, () => deckStock(m, k * 3 + 2, 'concrete'));
    if (!wi) {
      m.sub(split + 5, lvl(top), cz - d / 4, 0.1, () => lumber(m, 1));
      m.sub(cx - w / 2 + 6, lvl(top), cz + d / 4, 0, () => forms(m));
      if (!m.far) for (let k = 0; k < 5; k++) m.sub(Math.min(cx, cx - w / 2 + 4 + (k % 2) * 5 + R() * 2), lvl(top), cz - d / 3 + k * (d / 7.5), R() * 3, () => deckStock(m, k * 2 + 1, 'concrete'));
      if (m.hi) {
        m.mat(RUST);
        for (let x = split + 9; x < cx + w / 2 - 1; x += 0.5) m.box(x, lvl(top) + 0.1, cz, 0.025, 0.025, d - 2, 0, false);
        for (let z = cz - d / 2 + 1; z < cz + d / 2 - 1; z += 0.5) m.box((split + 9 + cx + w / 2 - 1) / 2, lvl(top) + 0.13, z, cx + w / 2 - 10 - split, 0.025, 0.025, 0, false);
      }
    }
  });
}
const sideClosed = (f: Frame, wi: number, i: number) => (!wi && i > 4 ? [] : f.wings);

function darkenDown(m: Mdl, s: number) {
  const k = m.cur;
  for (let i = Math.max(0, k.n - 24); i < k.n; i++) if (k.nor[i * 3 + 1] < -100) for (let j = 0; j < 3; j++) k.col[i * 4 + j] *= s;
}

function steel(m: Mdl, f: Frame) {
  const wing = f.wings[0], [cx, cz, w, d] = wing, H = f.storey, y0 = 0.3, roof = y0 + f.floors * H, R = rng(f.seed + 3);
  const ST = paint(0x8a6e66, 0.2), ST2 = paint(0x9aa0a4, 0.2), GYP = sheath(0xb4a684);
  plinth(m, f, wing);
  lamps(m, f);
  const xs = grid(w - 0.4, 8.5), zs = grid(d - 0.4, 8.5), nf = f.floors;
  const done = (i: number, side: number) => Math.max(0, Math.min(1, 1.25 - ((i + (side % 3) * 0.35) / nf - 0.15) * 1.9));
  const full = Math.max(1, Math.floor(nf * 0.3));
  m.mat(CMU, 0.9).box(cx + w * 0.1, y0, cz, 7, roof + 1.5, 8, 0.05, false);
  if (!m.far) m.mat(CMU, 0.35).box(cx, y0, cz, w - 12, full * H - 0.2, d - 12, 0, false);
  for (const x of xs) for (const z of zs) {
    const edge = x === xs[0] || x === xs[xs.length - 1] || z === zs[0] || z === zs[zs.length - 1];
    if ((m.far && !edge) || (Math.abs(x - w * 0.1) < 4 && Math.abs(z) < 4.5)) continue;
    m.mat(ST, edge ? 1 : 0.75).ibeam([x, y0, z], [x, roof + 0.6, z], 0.42, 0.42, [0, 0, 1]);
  }
  for (let i = 1; i <= nf; i++) {
    const y = y0 + i * H;
    m.mat(CONC).box(cx, y - 0.14, cz, w - 0.3, 0.14, d - 0.3, 0, false);
    m.mat(['sheetmetal', 0xb0b4b8, 0.1], 0.6).quad([-w / 2 + 0.15, y - 0.14, -d / 2 + 0.15], [w / 2 - 0.15, y - 0.14, -d / 2 + 0.15], [w / 2 - 0.15, y - 0.14, d / 2 - 0.15], [-w / 2 + 0.15, y - 0.14, d / 2 - 0.15], [0, -1, 0]);
    m.mat(i <= full + 2 ? ST2 : ST);
    const X0 = xs[0], X1 = xs[xs.length - 1], Z0 = zs[0], Z1 = zs[zs.length - 1];
    for (const z of zs) if (!m.far || z === Z0 || z === Z1) m.ibeam([X0, y - 0.45, z], [X1, y - 0.45, z], 0.24, 0.6);
    for (const x of xs) if (!m.far || x === X0 || x === X1) m.ibeam([x, y - 0.42, Z0], [x, y - 0.42, Z1], 0.22, 0.55);
    if (m.hi) for (let x = X0 + 2.8; x < X1 - 1; x += 2.8) for (const [a, b] of [[Z0, zs[1]], [zs[zs.length - 2], Z1]]) m.bar([x, y - 0.34, a], [x, y - 0.34, b], 0.15, 0.4);
    m.mat(ST);
    if (!m.far && xs.length > 3) for (const z of [zs[1], zs[zs.length - 2]]) { const a = xs[1], b = xs[2]; m.bar([a, y - H, z], [b, y - 0.7, z], 0.22); m.bar([b, y - H, z], [a, y - 0.7, z], 0.22); }
  }
  sides(m, [cx, cz, w - 0.3, d - 0.3], (len, side) => {
    const n = Math.max(2, Math.round(len / 3.2)), W = len / n, o: Open = [0.6, W - 0.6, 0.9, H - 1.3];
    for (let i = 0; i < nf; i++) {
      const y = y0 + i * H, dn = done(i, side);
      const reach = i === 0 ? 0.85 - side * 0.1 : i === 1 ? 0.5 - side * 0.12 : -1;
      for (let b = 0; b < n; b++) {
        const t = (side % 2 ? n - 1 - b : b) / n, s = b * W, pier = b % 5 === 0 || b === n - 1;
        if (t < dn) {
          const glazed = i < full + 1 && t < reach + 0.25;
          if (pier) { m.mat(GYP); panel(m, s, s + W, y, y + H, 0, 0.3); }
          else bay(m, s, W, y, H, GYP, 0.96 + ((b + i * 3) % 3) * 0.04, o, glazed ? GLASS : null, { deep: 0.22, tape: TAPE, frame: MUL, transom: 0.72, guard: true });
          const top = Math.min(H, Math.max(0, (reach - t) * 3 * H + H * 0.25));
          if (reach > 0 && top > 0.3) {
            const oo: Open = [o[0] + 0.05, o[1] - 0.05, o[2], o[3] - 0.05];
            veneer(m, s, W, y, top, oo, -0.2, pier);
            if (!m.far) {
              m.mat(STONE);
              if (pier) { m.box(s + 0.15, y, -0.14, 0.3, top, 0.28, 0); m.box(s + W - 0.15, y, -0.14, 0.3, top, 0.28, 0); }
              else { if (top > o[2]) m.box(s + W / 2, y + o[2] - 0.18, -0.1, o[1] - o[0] + 0.3, 0.18, 0.36, 0); if (top > o[3] + 0.3) m.box(s + W / 2, y + o[3], -0.13, o[1] - o[0] + 0.4, 0.3, 0.3, 0); }
              if (top >= H) m.box(s + W / 2, y + H - 0.45, -0.15, W, 0.45, 0.3, 0);
              if (i === 0) m.mat(['tinted', 0x8a8580, 0.3]).box(s + W / 2, y - 0.5, -0.2, W, 1.1, 0.2, 0);
            }
            if (m.hi && top < H && !pier) for (let k = 1; k < 4; k++) {
              const l = o[0] - k * 0.15 * 0.9;
              m.mat(['brick', 0xffffff, 0.1]).box(side % 2 ? s + W - l / 2 : s + l / 2, y + top + (k - 1) * 0.23, -0.1, l, 0.23, 0.2, 0, false);
            }
          } else if (m.hi && !pier && i < 2) m.mat(metal(0x705048, 0.3)).box(s + W / 2, y + 0.1, -0.06, W, 0.06, 0.12, 0);
        } else if (t < dn + 0.45 && !m.far) {
          studs(m, s, W, y, H, pier ? [W * 0.5, W * 0.5, 0, 0] : o, GALV, 0.03);
        } else if (t < dn + 0.45) m.mat(matte(0x6e7276, 0)).wall(s, s + W, y, y + H, 0.1);
      }
      const nk = Math.ceil(dn * n - 1e-9);
      if (nk < n && i > 0) {
        const a = side % 2 ? 0 : nk * W, b = side % 2 ? len - nk * W : len;
        edgeGuard(m, a, b, y, i === nf - 1 || i % 3 === 0 ? 2 : 0, 0.05);
        litter(m, R, a, b, y, b - a > 20 ? 2 : 1, 'steel');
      }
      if (i >= full && dn > 0.9) litter(m, R, 0, len, y, 1, 'steel');
      if (i === 1 && reach > 0.25 && len > 16 && side % 2 === 0) m.sub(Math.min(len - 13, Math.max(0.5, reach * len - 7)), -y0, -0.6, 0, () => { scaffold(m, 12.5, Math.max(2, Math.round(H * 0.8))); });
      if (i === 3 && side === 2 && dn < 0.9) m.hang(len * 0.2, len * 0.7, y, y + H, -0.1, 0x39485a, DEBRIS, 0.15);
    }
    edgeGuard(m, 0, len, roof, side % 2);
  });
  m.mat(paint(0xbfc3c4, 0.1));
  const q = Math.min(8, w / 4);
  m.box(-w / 8 - 2, roof, 0, 7, 2.6, 5, 0.08, false); m.box(-w / 6 + 7, roof, 4, 3, 2.2, 2.5, 0.06, false);
  m.mat(['tinted', 0xc4c4c0, 0.2]).box(0, roof, 0, w - 0.6, 0.02, d - 0.6, 0, false);
  m.mat(ST);
  const zz = d / 2 - 6;
  for (let s = -q; s <= q; s += 4) for (const z of [-zz, zz]) m.bar([s - w / 8, roof, z], [s - w / 8, roof + 3.4, z], 0.25);
  for (const z of [-zz, zz]) for (const y of [1.2, 2.3, 3.3]) m.bar([-w / 8 - q, roof + y, z], [-w / 8 + q, roof + y, z], 0.15);
  m.mat(paint(0xf0f0f0, 0.05)).ibeam([xs[xs.length - 2], roof + 0.3, zs[0]], [xs[xs.length - 1], roof + 0.3, zs[0]], 0.3, 0.6);
}

function framed(m: Mdl, f: Frame, R: () => number) {
  const H = f.storey, y0 = 0.25, roof = y0 + f.floors * H, ahead = f.topped ? 0.75 : 0;
  const WRAP = sheath(0xc4c7c6, 0.2), OSB = wood(C.osb, 0.15);
  f.wings.forEach((wing, wi) => {
    const [cx, cz, w, d] = wing, long = w >= d;
    plinth(m, f, wing, y0);
    m.mat(wood(0x6a5440, 0.3), 0.5).box(cx, y0, cz, w - 5, roof - y0 - H - 0.1, d - 5, 0, false);
    for (let i = 1; i < f.floors; i++) m.mat(wood(0xb89870, 0.3)).box(cx, y0 + i * H - 0.3, cz, w - 0.4, 0.3, d - 0.4, 0, true);
    sides(m, wing, (_, side, sp) => {
      const bays = baysOf(sp, 3.6);
      for (let i = 0; i < f.floors; i++) for (const [b, [s, W]] of bays.entries()) {
        const y = y0 + i * H, r = R(), zone = Math.floor((b + wi * 2) / 3), kind = (zone * 7 + side * 3 + wi) % 4;
        if (W < 2.2) { m.mat(WRAP); panel(m, s, s + W, y, y + H, 0, 0.3); continue; }
        const lag = [0.1, 0.55, 0.3, 0.8][(zone * 5 + side + wi * 3) % 4] - ahead * 0.6, prog = lag + (f.topped ? 0 : i / f.floors) * 0.6 + (f.topped ? ((f.floors - i) / f.floors) * 0.45 : 0) + r * 0.05;
        const masonry = i === 0 && (zone + side) % 3 !== 1, raw = !f.topped && prog > 1.0, open = !f.topped && prog > 1.2;
        const clad: Mat = kind === 1 && i < 3 ? ['brick', 0xffffff, 0.05] : matte(kind === 0 ? f.clad : kind === 2 ? 0x4c5258 : 0xa89c88, 0.05);
        const doneClad = masonry || prog < 0.2;
        const wall: Mat = masonry ? ['brick', 0xffffff, 0.05] : raw ? OSB : doneClad ? clad : WRAP;
        const o: Open = i === 0 ? [0.5, W - 0.5, 0.5, H - 0.6] : kind % 2 ? [W * 0.3, W * 0.7, 0.8, H - 0.65] : [W * 0.2, W * 0.8, 0.7, H - 0.65];
        const out = kind === 2 && i > 0 ? -0.35 : 0;
        if (open) {
          if (m.far) { m.mat(wood(0x7a6048), 0.8).wall(s, s + W, y, y + H, 0.1); continue; }
          studs(m, s, W, y, H - 0.3, o, wood(), 0.05);
          m.mat(OSB).wall(s, s + W, y + H - 0.3, y + H, 0);
          continue;
        }
        bay(m, s, W, y, H, wall, 0.95 + r * 0.08, o, raw ? null : GLASS, { out, deep: 0.2, tape: doneClad || raw ? undefined : ['matte', 0x7a8a98, 0.3], frame: MUL, bars: 1, transom: i ? 0.35 : 0.75, sill: masonry ? STONE : undefined, guard: true });
        if (out && !m.far) { m.mat(wall); panel(m, s, s + 0.1, y, y + H, out + 0.01, 0.4); panel(m, s + W - 0.1, s + W, y, y + H, out + 0.01, 0.4); m.quad([s, y, out], [s + W, y, out], [s + W, y, 0.05], [s, y, 0.05], [0, -1, 0]); }
        if (doneClad && wall[0] === 'matte' && m.hi) {
          m.mat(wall);
          for (let q = 0.25; q < H; q += 0.25) {
            const hit = q > o[2] && q < o[3];
            for (const [u, v] of hit ? [[0, o[0]], [o[1], W]] : [[0, W]]) m.wall(s + u, s + v, y + q, y + q + 0.035, out - 0.006, 0.6);
          }
        }
        if (!doneClad && !raw && m.hi && prog < 0.32 && i) { m.mat(clad); panel(m, s, s + W, y + H - 0.5, y + H, out - 0.05, 0.05); }
      }
      for (const [b, [s, W]] of bays.entries()) {
        const zone = Math.floor((b + wi * 2) / 3), hh = (zone % 3 === 1 ? 1.5 : 0.9);
        m.mat(f.topped || (zone % 2) ? matte(f.clad, 0.1) : OSB); panel(m, s, s + W, roof, roof + hh, 0, 0.3);
        if (!m.far && f.topped) m.mat(metal(0x55585c, 0)).box(s + W / 2, roof + hh, 0.15, W, 0.08, 0.4, 0);
      }
    }, f.wings);
    m.mat(['tinted', 0xc0c0bc, 0.2]).box(cx, roof - 0.3, cz, w - 0.3, 0.32, d - 0.3, 0, false);
    if (!m.far) for (let k = -1; k <= 1; k++) m.mat(paint(0xb8bcbe, 0.1)).box(cx + (long ? k * w * 0.28 : 0), roof, cz + (long ? 0 : k * d * 0.28), 1.6, 1.1, 1.2, 0.04, false);
  });
  const [cx, cz] = f.wings[0];
  m.mat(CMU).box(cx, y0, cz, 4, roof + 1.8, 6, 0.02, false);
}

function finished(m: Mdl, f: Frame, R: () => number) {
  const H = f.storey, y0 = 0.3;
  f.wings.forEach((wing, wi) => {
    const [cx, cz, w, d] = wing, top = y0 + H * f.floors + wi * 2.2, wall: Mat = wi ? ['sheetmetal', 0x5a5c5e, 0.05] : ['brick', 0xffffff, 0.05];
    plinth(m, f, wing, y0);
    m.mat(DARKGAP).box(cx, y0, cz, w - 1.2, top - y0, d - 1.2, 0, false);
    m.mat(['tinted', 0xb8b8b4, 0.25]).box(cx, top, cz, w - 0.4, 0.05, d - 0.4, 0, false);
    sides(m, wing, (_, side, sp) => {
      const bays = baysOf(sp, 4.2), n = bays.length;
      for (const [b, [s, W]] of bays.entries()) {
        const glassRun = W > 2.4 && b > 0 && b < n - 1 && (wi ? true : (b + side * 2) % 5 < 3);
        for (let i = 0; i < f.floors; i++) {
          const y = y0 + i * H, fh = i === f.floors - 1 ? top - y : H;
          if (glassRun) bay(m, s, W, y, fh, wi ? wall : STONE, 1, [0.25, W - 0.25, i ? 0.5 : 0.2, fh - (wi ? 1.6 : 1.0)], GLASS, { deep: 0.4, frame: MUL, bars: 2, transom: 0.55 });
          else {
            m.mat(wall); panel(m, s, s + W, y, y + fh, 0, 0.4);
            if (!m.far && !wi) { m.mat(['brick', 0xe6dcd4, 0.1]).box(s + 0.3, y + 0.6, -0.08, 0.6, fh - 0.6, 0.2, 0, false); }
          }
          if (!glassRun && !wi) m.mat(STONE).box(s + W / 2, i ? y : y - 0.3, 0.1, W, i ? 0.3 : 0.9, 0.36, 0);
        }
        m.mat(wall); panel(m, s, s + W, top, top + 0.8, 0, 0.4);
        if (glassRun || !wi) m.mat(wi ? metal(0x6a6c70, 0.2) : STONE).box(s + W / 2, top + (wi ? 0.8 : 0.55), 0.18, W, wi ? 0.1 : 0.33, 0.5, 0);
      }
      const run = [...sp].sort((a, b) => b[1] - b[0] - (a[1] - a[0]))[0];
      if (run && run[1] - run[0] > 14 && (wi ? side === 2 || side === 1 : side === 2)) {
        const c = (run[0] + run[1]) / 2, L = Math.min(16, (run[1] - run[0]) * 0.5);
        m.mat(metal(0x4a4c50, 0.1)).box(c, 3.6, -1.5, L, 0.3, 3, 0.02);
        m.mat(wood(0xc89868, 0.1)).box(c, 3.55, -1.5, L - 0.3, 0.06, 2.8, 0);
        for (let q = -L / 2 + 0.4; q <= L / 2 - 0.3; q += (L - 0.8) / 3) m.mat(paint(0x3a3c40)).box(c + q, -f.drop - 0.3, -2.7, 0.25, 3.9 + f.drop, 0.25, 0);
        if (!m.far) for (let q = -L / 2 + 2; q < L / 2 - 1; q += 3) m.mat(['lamp', 0xffe0b0, 0]).box(c + q, 3.52, -1.5, 0.5, 0.04, 0.5, 0);
      }
    }, f.wings);
    const along = w >= d, L = Math.max(w, d) * 0.55, B = Math.min(w, d) * 0.28;
    if (!wi) m.sub(cx, top, cz, along ? 0 : Math.PI / 2, () => {
      m.mat(GLASS, 1.9).box(0, 0, 0, L, 1.6, B, 0, false);
      m.mat(['sheetmetal', 0x6a6e70, 0.1]).rbox(0, 2.1, 0, L + 1.6, 0.3, B + 2.2, -0.1, 0, 0);
      m.mat(['sheetmetal', 0x5a5c5e, 0.1]).prof([[-B / 2, 1.6], [B / 2, 1.6], [B / 2, 2.0 + B * 0.05], [-B / 2, 2.0 - B * 0.05]], -L / 2, L / 2, 0);
      if (!m.far) { m.mat(MUL); for (let x = -L / 2; x <= L / 2 + 0.01; x += L / Math.round(L / 2)) m.box(x, 0, 0, 0.1, 1.6, B + 0.1, 0, false); }
    });
    for (let k = 0; k < 3; k++) { const x = cx + (R() - 0.5) * w * 0.6, z = cz + (wi ? (R() - 0.5) * d * 0.5 : (k % 2 ? 1 : -1) * d * 0.33), l = 2.4 + R() * 2; if (!m.far && (wi || along)) m.mat(paint(0xa8aaa8, 0.2)).box(x, top, z, l, 1.5, 1.8, 0.05, false); }
  });
}

export function scaffold(m: Mdl, len: number, lifts: number) {
  const n = Math.max(1, Math.round(len / 2.5)), W = len / n, D = 1.4, L = 2;
  const T = metal(0xb4b8ba, 0.15);
  for (let j = 0; j < lifts; j++) {
    const y = j * L;
    m.mat(wood(0xb89870, 0.6)).box(len / 2, y + L - 0.05, -D / 2, len, 0.06, D - 0.1, 0, true);
    if (m.far) continue;
    m.mat(T);
    for (const z of [0, -D]) m.bar([0, y + L - 0.1, z], [len, y + L - 0.1, z], 0.05);
    for (const h of [0.5, 1.0]) m.bar([0, y + L + h, -D], [len, y + L + h, -D], 0.05);
    m.mat(wood(0xd0a060, 0.4)).bar([0, y + L + 0.1, -D], [len, y + L + 0.1, -D], 0.04, 0.15);
    m.mat(T);
    for (let i = j % 2; i < n; i += 3) m.bar([i * W, y, -D - 0.04], [(i + 1) * W, y + L, -D - 0.04], 0.04);
  }
  m.mat(T);
  for (let i = 0; i <= n; i++) { for (const z of [0, -D]) { if (m.far && z === 0) continue; m.bar([i * W, -0.3, z], [i * W, lifts * L + 1, z], m.far ? 0.1 : 0.05); } if (m.hi) for (const z of [0, -D]) m.box(i * W, -0.05, z, 0.25, 0.1, 0.25, 0, false); }
  if (!m.far && lifts > 2) m.hang(0, len, (lifts - 2) * L, lifts * L + 1, -D - 0.1, 0x3e5048, DEBRIS, 0.08);
  if (m.far) m.mat(['cloth', 0x3c4a5a, 0.2]).box(len / 2, lifts * L - 4 > 0 ? lifts * L - 4 : 0, -D, len, Math.min(4, lifts * L), 0.05, 0);
}

function mast(m: Mdl, x: number, z: number, s: number, y0: number, y1: number, step = s) {
  const h = s / 2, c = [[-h, -h], [h, -h], [h, h], [-h, h]], t = m.far ? 0.35 : 0.16;
  for (const [a, b] of c) m.bar([x + a, y0, z + b], [x + a, y1, z + b], t);
  const n = Math.max(1, Math.round((y1 - y0) / (m.far ? step * 3 : step)));
  for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) {
    const p = c[k], q = c[(k + 1) % 4], a = y0 + ((y1 - y0) * i) / n, b = y0 + ((y1 - y0) * (i + 1)) / n, f = i % 2;
    m.bar([x + (f ? q : p)[0], a, z + (f ? q : p)[1]], [x + (f ? p : q)[0], b, z + (f ? p : q)[1]], m.far ? 0.2 : 0.08);
    if (!m.far) m.bar([x + p[0], b, z + p[1]], [x + q[0], b, z + q[1]], 0.08);
  }
}

export function towerCrane(m: Mdl, H: number, J: number, drop: number, trolley: number, B = 6, col = 0xe8b020) {
  const Y = paint(col, 0.15), th = m.far ? 2 : 1;
  m.mat(CONC).box(0, -drop - 0.3, 0, B, drop + 0.9, B, 0.05, false);
  m.mat(CONC, 0.95); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) m.box((a * B) / 3, 0.6, (b * B) / 3, B / 4, 1.2, B / 4, 0.04, false);
  m.mat(Y); mast(m, 0, 0, 2, 0.6, H, 2.4);
  if (m.hi) m.fine(() => { m.mat(BLACKISH); for (const x of [-0.25, 0.25]) m.bar([x, 0.6, 0.5], [x, H, 0.5], 0.04); for (let y = 1; y < H; y += 0.6) m.bar([-0.25, y, 0.5], [0.25, y, 0.5], 0.03); });
  m.mat(paint(0x50565c, 0.2)).post(0, H, 0, 1.3, 0.7, 14);
  const y = H + 0.7;
  m.mat(Y).box(0, y, 0, 2.4, 0.8, 3, 0.04);
  m.box(0, y + 0.8, 0.4, 1.6, 1.6, 1.6, 0.04);
  m.mat(paint(0xeeeeea, 0.1)).box(1.9, y - 1.2, -0.8, 1.5, 2.3, 2.2, 0.1);
  m.mat(GLASS).box(1.9, y - 0.5, -1.92, 1.3, 1.4, 0.04, 0); m.box(2.66, y - 0.3, -1.0, 0.04, 1.2, 1.5, 0);
  m.mat(Y);
  const jy = y + 0.8, hw = 0.75, jh = 1.9, CJ = Math.max(12, J * 0.32);
  for (const s of [-hw, hw]) m.bar([s, jy + 0.1, -1], [s, jy + 0.1, -J], 0.18 * th);
  m.bar([0, jy + jh, -1], [0, jy + jh, -J + 2], 0.2 * th); m.bar([0, jy + jh, -J + 2], [0, jy + 0.2, -J], 0.2 * th);
  const n = Math.round((J - 2) / (m.far ? 5 : 2.5));
  for (let i = 0; i < n; i++) {
    const a = -1 - ((J - 3) * i) / n, b = -1 - ((J - 3) * (i + 1)) / n;
    for (const s of [-hw, hw]) m.bar([s, jy + 0.1, i % 2 ? b : a], [0, jy + jh, i % 2 ? a : b], 0.09 * th);
    if (!m.far) m.bar([-hw, jy + 0.1, a], [hw, jy + 0.1, b], 0.07);
  }
  const peak = jy + 8;
  for (const [a, b] of [[-0.9, -1], [0.9, -1], [0.9, 1.2], [-0.9, 1.2]]) m.bar([a, jy, b], [a * 0.4, peak, 0.4], 0.25 * th);
  m.box(0, peak, 0.4, 1, 0.5, 0.8, 0.05);
  m.mat(BLACKISH);
  m.bar([0, peak, 0.4], [0, jy + jh, -J * 0.62], 0.06 * th * 1.5); m.bar([0, peak, 0.4], [0, jy + jh, -J * 0.28], 0.06 * th * 1.5);
  for (const s of [-1, 1]) m.bar([s * 0.4, peak, 0.4], [s, jy + 0.4, CJ - 1], 0.06 * th * 1.5);
  m.mat(Y); for (const s of [-1.1, 1.1]) { m.bar([s, jy + 0.2, 1.2], [s, jy + 0.2, CJ], 0.2, 0.4); if (!m.far) { m.bar([s, jy + 1.5, 1.2], [s, jy + 1.5, CJ], 0.05); for (let z = 1.5; z < CJ; z += 2) m.bar([s, jy + 0.4, z], [s, jy + 1.5, z], 0.05); } }
  m.mat(metal(0x707478)).box(0, jy + 0.35, CJ / 2 + 0.6, 2, 0.06, CJ - 1.2, 0);
  m.mat(paint(0xeeeeea, 0.2)).box(0, jy + 0.4, 4.5, 1.5, 1.6, 2.2, 0.05);
  for (let i = 0; i < 4; i++) m.mat(CONC, 0.9 + (i % 2) * 0.1).box(0, jy - 0.8, CJ - 0.6 - i * 0.75, 3.2, 2.6, 0.68, 0.04);
  m.mat(paint(col, 0.1)); for (const s of [-1.15, 1.15]) m.box(s, jy + 0.5, 8.5, 0.05, 1.3, 4.5, 0);
  m.mat(['beacon', 0xff2010, 0]); m.box(0, peak + 0.5, 0.4, 0.6, 0.7, 0.6, 0); m.box(0, jy + 0.3, -J, 0.55, 0.6, 0.55, 0); m.box(0, jy + 1.8, CJ - 0.5, 0.55, 0.6, 0.55, 0);
  const tz = -trolley, hy = H - Math.min(14, 9 + B);
  m.mat(paint(0x50565c)).box(0, jy - 0.35, tz, 1.7, 0.35, 2, 0.03);
  m.mat(BLACKISH); for (const s of [-0.2, 0.2]) m.bar([s * 0.5, jy - 0.3, tz + s], [0, hy, tz + s * 0.6], m.far ? 0.15 : 0.04);
  hoist(m, 0, hy, tz);
}
