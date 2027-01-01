import { SURF, type Surf } from '../mesh.ts';
import { FINISH, around, bend, paint, piece, rng, type Common, type Draw, type Host, type P2, type V } from './mf-craft-rails-core.ts';

export type SeatKind = 'lattice' | 'cross' | 'slat' | 'bistro' | 'folding' | 'adirondack' | 'rocker' | 'lounge' | 'lounger';
export type TableKind = 'round' | 'square' | 'bistro' | 'coffee' | 'picnic';

const FABRIC = [0x3d5a78, 0x8c3b32, 0xc9bfa8, 0x4f6b55, 0x6d6f73, 0xb08a3e, 0x2f6f73];
const pickOf = <T>(R: () => number, l: T[]) => l[Math.floor(R() * l.length) % l.length];

export interface SeatOpts extends Common {
  kind?: SeatKind;
    face?: P2;
    width?: number;
    cloth?: Surf;
  seed?: number;
}

const SEAT: Record<SeatKind, { w: number; d: number; frame: Surf }> = {
  lattice: { w: 0.56, d: 0.55, frame: FINISH.iron }, cross: { w: 0.58, d: 0.55, frame: FINISH.iron },
  slat: { w: 0.56, d: 0.55, frame: FINISH.teak }, bistro: { w: 0.44, d: 0.46, frame: FINISH.iron },
  folding: { w: 0.56, d: 0.55, frame: FINISH.steel }, adirondack: { w: 0.74, d: 0.85, frame: FINISH.white },
  rocker: { w: 0.62, d: 0.8, frame: FINISH.white }, lounge: { w: 0.82, d: 0.8, frame: paint(0x4a4038) },
  lounger: { w: 0.66, d: 1.9, frame: FINISH.aluminium },
};

const FZ: V = [0, 0, 1], FX: V = [1, 0, 0], FY: V = [0, 1, 0];

function leg(g: Draw, a: V, b: V, w: number) {
  if (g.near) g.bar(a, b, w);
  else g.strip(a, b, w * 1.6, Math.abs(b[2] - a[2]) > Math.abs(b[1] - a[1]) ? FX : [0.6, 0, 0.8]);
}
const quad = (x0: number, x1: number, y0: number, z0: number, y1: number, z1: number): V[] => [[x0, y0, z0], [x1, y0, z0], [x1, y1, z1], [x0, y1, z1]];

function clip(c: number, k: number, u0: number, u1: number, h: number): [P2, P2] | null {
  let a = (u0 - c) / k, b = (u1 - c) / k;
  if (a > b) [a, b] = [b, a];
  a = Math.max(0, a); b = Math.min(h, b);
  return b - a > 0.02 ? [[c + k * a, a], [c + k * b, b]] : null;
}

function lattice(g: Draw, x0: number, x1: number, at: (x: number, v: number) => V, h: number, n: V, gap: number, w: number) {
  for (const k of [1, -1]) for (let c = x0 - h + gap / 2; c < x1 + h; c += gap) {
    const s = clip(c, k, x0, x1, h);
    if (s) g.strip(at(...s[0]), at(...s[1]), w, n);
  }
}

function cushion(g: Draw, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
  if (!g.close) { g.box(x0, y0, z0, x1, y1, z1, 1); return; }
  const e = 0.025, m = y1 - e;
  g.box(x0, y0, z0, x1, m, z1, 3);
  const A: V[] = [[x0, m, z0], [x1, m, z0], [x1, m, z1], [x0, m, z1]], B: V[] = [[x0 + e, y1, z0 + e], [x1 - e, y1, z0 + e], [x1 - e, y1, z1 - e], [x0 + e, y1, z1 - e]];
  const N: V[] = [[0, 1, -1], [1, 1, 0], [0, 1, 1], [-1, 1, 0]];
  for (let i = 0; i < 4; i++) g.face([A[i], A[(i + 1) % 4], B[(i + 1) % 4], B[i]], N[i]);
  g.face(B, FY);
}

function chairFrame(g: Draw, hw: number, seat: number, top: number, w: number, arms: boolean, lean = 0.1) {
  const zb = -0.22, zf = 0.22, back = (y: number) => zb - ((y - seat) / (top - seat)) * lean;
  for (const s of [-1, 1]) {
    const x = s * hw;
    leg(g, [x, 0, zf + 0.02], [x, arms ? seat + 0.2 : seat, zf], w);
    leg(g, [x, 0, zb - 0.06], [x, seat, zb], w);
    leg(g, [x, seat, zb], [x, top, back(top)], w);
    if (arms && g.near) g.bar([x, seat + 0.2, back(seat + 0.2)], [x, seat + 0.21, zf + 0.04], w * 1.5, w, g.close);
    if (g.close) g.bar([x, 0.16, zb - 0.04], [x, 0.16, zf + 0.01], w * 0.7);
  }
  return (x: number, y: number): V => [x, y, back(y)];
}

function seatOn(g: Draw, kind: SeatKind, W: number, frame: Surf, cloth: Surf | undefined, R: () => number) {
  const hw = W / 2;
  g.use(frame);
  switch (kind) {
    case 'lattice': case 'cross': case 'slat': {
      const seat = 0.44, top = 0.92, wood = kind === 'slat', w = wood ? 0.04 : 0.024;
      const B = chairFrame(g, hw, seat, top, w, true);
      const y0 = seat + 0.1, y1 = top - 0.02, n: V = [0, 0.2, 1];
      if (wood) {
        const k = g.pick(5, 3, 1);
        for (let i = 0; i < k; i++) { const z = -0.22 + (0.46 * i) / k; g.use(frame, 0.93 + R() * 0.12); g.box(-hw, seat - 0.025, z, hw, seat, z + 0.46 / k - (k > 1 ? 0.012 : 0)); }
        const m = g.near ? Math.round(W / g.pick(0.1, 0.16, 1)) : 1;
        for (let i = 0; i < m; i++) {
          const x = -hw + (W * i) / m, e = x + W / m - (m > 1 ? 0.02 : 0);
          g.use(frame, 0.93 + R() * 0.12);
          g.slab([B(x + 0.01, y0), B(e, y0), B(e, y1), B(x + 0.01, y1)], 0.018, n);
        }
        g.use(frame).bar(B(-hw, top), B(hw, top), 0.03, 0.07, false, FZ);
      } else {
        for (const z of [-0.22, 0.22]) g.bar([-hw, seat, z], [hw, seat, z], w);
        for (const s of [-1, 1]) g.bar([s * hw, seat, -0.22], [s * hw, seat, 0.22], w);
        g.bar(B(-hw, top), B(hw, top), w * 1.2, w * 1.4, false, FZ);
        if (g.near) g.bar(B(-hw, y0), B(hw, y0), w, w, false, FZ);
        const H = y1 - y0, at = (x: number, v: number) => B(x, y0 + v);
        if (!g.near) g.sheet([at(-hw, 0), at(hw, 0), at(hw, H), at(-hw, H)], n);
        else if (kind === 'lattice') lattice(g, -hw, hw, at, H, n, g.pick(0.1, 0.16, 1), g.pick(0.016, 0.026, 0));
        else {
          const cells = Math.max(1, Math.round(W / 0.45)), cw = W / cells;
          for (let i = 0; i < cells; i++) {
            const a = -hw + i * cw, b = a + cw;
            if (i) g.rod(at(a, 0), at(a, H), 0.018, n);
            g.rod(at(a, 0), at(b, H), 0.016, n); g.rod(at(b, 0), at(a, H), 0.016, n);
            if (g.close) g.ribbon(Array.from({ length: 13 }, (_, j) => at(a + cw / 2 + Math.cos(j * 0.5236) * 0.06, H / 2 + Math.sin(j * 0.5236) * 0.06)), 0.012, n);
          }
        }
        if (!cloth) {
          const k = g.pick(6, 3, 1);
          if (k === 1) g.sheet(quad(-hw, hw, seat, -0.22, seat, 0.22), FY);
          else for (let i = 0; i < k; i++) { const z = -0.2 + (0.4 * (i + 0.5)) / k; g.strip([-hw, seat, z], [hw, seat, z], 0.3 / k, FY); }
        }
      }
      if (cloth) { g.use(cloth); cushion(g, -hw + 0.02, seat, -0.2, hw - 0.02, seat + 0.06, 0.23); }
      return;
    }
    case 'bistro': {
      const seat = 0.46;
      for (const s of [-1, 1]) {
        leg(g, [s * 0.2, 0, 0.2], [s * 0.15, seat, 0.13], 0.018);
        leg(g, [s * 0.2, 0, -0.24], [s * 0.15, seat, -0.13], 0.018);
      }
      const hoop: V[] = [[-0.15, seat, -0.13], [-0.18, 0.78, -0.22], [-0.1, 0.88, -0.25], [0.1, 0.88, -0.25], [0.18, 0.78, -0.22], [0.15, seat, -0.13]];
      g.tube(g.close ? bend(hoop, 0.08, 2) : hoop, g.near ? 0.012 : 0.02, 5, false);
      if (g.near) g.bar([-0.17, 0.7, -0.2], [0.17, 0.7, -0.2], 0.012, 0.05, false, FZ);
      if (g.close) for (const s of [-1, 1]) g.bar([s * 0.178, 0.2, -0.192], [s * 0.178, 0.2, 0.17], 0.012);
      g.use(cloth ?? frame).lathe(0, 0, [[0, seat - 0.02], [0.2, seat - 0.02], [0.2, seat], [0, seat]], 12);
      return;
    }
    case 'folding': {
      const c = cloth ?? paint(pickOf(R, FABRIC)), seat = 0.4;
      for (const s of [-1, 1]) {
        leg(g, [s * hw, 0, 0.25], [s * hw, 0.6, -0.2], 0.016); leg(g, [s * hw, 0, -0.25], [s * hw, 0.6, 0.22], 0.016);
        leg(g, [s * hw, seat, -0.22], [s * hw, 0.88, -0.32], 0.016);
      }
      if (g.near) { leg(g, [-hw, 0, 0.25], [hw, seat, 0.22], 0.014); leg(g, [hw, 0, 0.25], [-hw, seat, 0.22], 0.014); }
      g.use(c);
      g.sheet([[-hw, seat, 0.24], [0, seat - 0.04, 0.24], [0, seat - 0.04, -0.22], [-hw, seat, -0.22]], FY);
      g.sheet([[hw, seat, 0.24], [0, seat - 0.04, 0.24], [0, seat - 0.04, -0.22], [hw, seat, -0.22]], FY);
      g.sheet(quad(-hw, hw, seat + 0.02, -0.22, 0.88, -0.32), FZ);
      if (g.near) for (const s of [-1, 1]) g.sheet(quad(s * hw - 0.04, s * hw + 0.04, 0.6, -0.26, 0.6, 0.24), FY);
      return;
    }
    case 'adirondack': {
      const x = 0.28;
      for (const s of [-1, 1]) {
        g.bar([s * x, 0, 0.25], [s * x, 0.58, 0.25], 0.035, 0.08, false, FX);
        g.bar([s * (x - 0.03), 0.04, -0.45], [s * (x - 0.03), 0.36, 0.3], 0.03, 0.1, g.close, FX);
        g.box(s * (x + 0.03) - 0.065, 0.58, -0.3, s * (x + 0.03) + 0.065, 0.605, 0.36);
      }
      const k = g.pick(6, 3, 1);
      for (let i = 0; i < k; i++) {
        const f0 = i / k, f1 = (i + (k > 1 ? 0.85 : 1)) / k, P = (f: number): [number, number] => [0.4 - f * 0.14, 0.32 - f * 0.5];
        g.use(frame, 0.95 + R() * 0.06); g.slab(quad(-x, x, ...P(f0), ...P(f1)), 0.02, FY);
      }
      const m = g.pick(7, 4, 1);
      for (let i = 0; i < m; i++) {
        const f = m > 1 ? (i / (m - 1)) * 2 - 1 : 0, hi = 0.98 - 0.14 * f * f, bw = m > 1 ? 0.26 / m : 0.26, cx = f * 0.23;
        g.use(frame, 0.95 + R() * 0.06);
        g.slab([[cx - bw, 0.24, -0.18], [cx + bw, 0.24, -0.18], [cx * 1.25 + bw, hi, -0.52], [cx * 1.25 - bw, hi, -0.52]], 0.02, [0, 0.5, 1]);
      }
      if (g.near) g.use(frame).bar([-x - 0.03, 0.57, -0.34], [x + 0.03, 0.57, -0.34], 0.03, 0.06, false, FZ);
      return;
    }
    case 'rocker': {
      const seat = 0.44;
      for (const s of [-1, 1]) {
        const x = s * 0.25;
        g.ribbon([[x, 0.1, -0.45], [x, 0.04, -0.25], [x, 0.02, 0], [x, 0.04, 0.22], [x, 0.1, 0.4]], 0.045, FX, 0.025);
        leg(g, [x, 0.04, 0.22], [x, 0.66, 0.22], 0.035);
        leg(g, [x, 0.04, -0.2], [x, seat, -0.18], 0.035);
        leg(g, [x, seat, -0.18], [x, 1.1, -0.34], 0.035);
        g.box(x - 0.035, 0.66, -0.23, x + 0.035, 0.685, 0.27);
      }
      g.box(-0.25, seat - 0.03, -0.18, 0.25, seat, 0.25);
      const z = (y: number) => -0.18 - ((y - seat) / 0.66) * 0.16;
      g.bar([-0.25, 1.06, z(1.06)], [0.25, 1.06, z(1.06)], 0.025, 0.09, false, FZ);
      const m = g.pick(7, 4, 1);
      for (let i = 0; i < m; i++) {
        const x = m > 1 ? -0.19 + (0.38 * i) / (m - 1) : 0;
        g.strip([x, seat + 0.08, z(seat + 0.08)], [x, 1.03, z(1.03)], m > 1 ? g.pick(0.025, 0.05, 0) : 0.45, FZ);
      }
      if (cloth) { g.use(cloth); cushion(g, -0.22, seat, -0.15, 0.22, seat + 0.05, 0.24); }
      return;
    }
    case 'lounge': {
      const c = cloth ?? paint(0xc9bfa8);
      g.box(-hw, 0.06, -0.4, hw, 0.28, 0.4, 1, 0.9);
      g.box(-hw, 0.28, -0.4, hw, 0.68, -0.28);
      for (const s of [-1, 1]) g.box(s * hw, 0.28, -0.28, s * (hw - 0.12), 0.56, 0.4, 1);
      if (g.near) { g.use(FINISH.iron); for (const s of [-1, 1]) for (const z of [-0.35, 0.35]) g.box(s * (hw - 0.06) - 0.025, 0, z - 0.025, s * (hw - 0.06) + 0.025, 0.06, z + 0.025, 3); }
      const n = Math.max(1, Math.round((W - 0.24) / 0.65)), cw = (W - 0.24) / n;
      for (let i = 0; i < n; i++) {
        const a = -hw + 0.12 + i * cw + 0.005, b = a + cw - 0.01;
        g.use(c, 0.97 + R() * 0.05);
        cushion(g, a, 0.28, -0.28, b, 0.42, 0.4);
        g.slab([[a, 0.42, -0.13], [b, 0.42, -0.13], [b, 0.8, -0.2], [a, 0.8, -0.2]], 0.12, FZ);
      }
      if (g.close && n > 1) { g.use(paint(pickOf(R, FABRIC))); const x = -hw + 0.2; g.slab([[x, 0.42, -0.06], [x + 0.36, 0.42, -0.08], [x + 0.36, 0.74, -0.16], [x, 0.74, -0.14]], 0.08, FZ); }
      return;
    }
    case 'lounger': {
      const c = cloth ?? paint(0xd8d3c6);
      for (const s of [-1, 1]) {
        leg(g, [s * hw, 0.3, -0.9], [s * hw, 0.3, 0.9], 0.03);
        for (const z of [-0.75, 0.75]) leg(g, [s * hw, 0, z], [s * hw, 0.3, z], 0.03);
        leg(g, [s * hw, 0.3, -0.3], [s * hw, 0.78, -0.8], 0.03);
      }
      g.use(c);
      g.sheet(quad(-hw, hw, 0.31, -0.3, 0.31, 0.9), FY);
      g.sheet(quad(-hw, hw, 0.31, -0.3, 0.78, -0.8), [0, 1, 1]);
      return;
    }
    default: { const never: never = kind; return never; }
  }
}

const seedOf = (p: V, s?: number) => s ?? p[0] * 12.9898 + p[2] * 78.233 + p[1] * 3.7;

export function seat(host: Host, p: V, o: SeatOpts = {}) {
  const kind = o.kind ?? 'lattice', S = SEAT[kind], W = o.width ?? S.w, [fx, fz] = o.face ?? [0, 1], r = Math.max(W, S.d) / 2;
  return piece(host, around([p], r, 0.9), o, (g) => {
    if (g.q > 2) return;
    g.at(p, fx, fz, () => seatOn(g, kind, W, o.surf ?? S.frame, o.cloth, rng(seedOf(p, o.seed))));
  }, (g) => g.at(p, fx, fz, () => g.box(-W / 2, 0, -S.d / 2, W / 2, 0.8, S.d / 2)));
}


export interface TableOpts extends Common {
  kind?: TableKind;
    size?: number;
  face?: P2;
    parasol?: Surf;
}

const TABLE: Record<TableKind, { r: number; h: number; frame: Surf }> = {
  round: { r: 0.5, h: 0.73, frame: FINISH.iron }, square: { r: 0.45, h: 0.73, frame: FINISH.teak },
  bistro: { r: 0.3, h: 0.72, frame: FINISH.iron }, coffee: { r: 0.5, h: 0.42, frame: FINISH.teak }, picnic: { r: 0.9, h: 0.75, frame: FINISH.cedar },
};

function parasolOn(g: Draw, c: Surf, h: number) {
  g.use(FINISH.white).tube([[0, h, 0], [0, 2.45, 0]], 0.018, 6, false);
  const n = 8, R = 1.25, P = (i: number, r: number, y: number): V => [Math.cos((i / n) * 6.2832) * r, y, Math.sin((i / n) * 6.2832) * r];
  for (let i = 0; i < n; i++) {
    g.use(c, i % 2 ? 0.93 : 1);
    const a = P(i, R, 2.05), b = P(i + 1, R, 2.05), t: V = [0, 2.45, 0];
    g.sheet([t, a, b], [a[0] + b[0], 3, a[2] + b[2]]);
    if (g.near) g.sheet([a, b, [b[0], 1.95, b[2]], [a[0], 1.95, a[2]]], [a[0] + b[0], 0, a[2] + b[2]], 0.9);
  }
}

function tableOn(g: Draw, kind: TableKind, r: number, frame: Surf, R: () => number) {
  const h = TABLE[kind].h;
  g.use(frame);
  const slats = (hw: number, hd: number, y: number, n: number) => {
    const k = g.pick(n, Math.ceil(n / 2), 1);
    for (let i = 0; i < k; i++) { g.use(frame, 0.93 + R() * 0.12); const z = -hd + (2 * hd * i) / k; g.box(-hw, y - 0.035, z, hw, y, z + (2 * hd) / k - (k > 1 ? 0.012 : 0)); }
    g.use(frame);
  };
  switch (kind) {
    case 'round': case 'bistro': {
      g.lathe(0, 0, g.near ? [[0, h - 0.025], [r, h - 0.025], [r, h], [0, h]] : [[r, h - 0.03], [r, h], [0, h]], 18);
      if (kind === 'round' && g.close) g.use(frame, 0.7).lathe(0, 0, [[r * 0.9, h + 0.003], [0, h + 0.003]], 18);
      g.use(frame);
      if (!g.near) { leg(g, [0, 0, 0], [0, h, 0], 0.05); return; }
      g.tube([[0, 0.3, 0], [0, h - 0.02, 0]], 0.025, 6, false);
      const k = kind === 'round' ? 4 : 3;
      for (let i = 0; i < k; i++) {
        const a = (i / k) * 6.2832 + 0.4, c = Math.cos(a), s = Math.sin(a), f = r * 0.75;
        g.tube([[0, 0.45, 0], [c * f * 0.4, 0.25, s * f * 0.4], [c * f * 0.85, 0.08, s * f * 0.85], [c * f, 0, s * f]], 0.016, 5, false);
      }
      return;
    }
    case 'square': case 'coffee': {
      const hd = kind === 'coffee' ? r * 0.55 : r;
      slats(r, hd, h, 7);
      for (const a of [-1, 1]) for (const b of [-1, 1]) leg(g, [a * (r - 0.05), 0, b * (hd - 0.05)], [a * (r - 0.05), h - 0.03, b * (hd - 0.05)], 0.045);
      if (g.near) for (const b of [-1, 1]) g.bar([-r + 0.05, h - 0.07, b * (hd - 0.05)], [r - 0.05, h - 0.07, b * (hd - 0.05)], 0.02, 0.07, false, FZ);
      return;
    }
    case 'picnic': {
      slats(r, 0.38, h, 5);
      for (const b of [-1, 1]) g.box(-r, 0.41, b * 0.62 - 0.13, r, 0.45, b * 0.62 + 0.13);
      for (const a of [-1, 1]) {
        const x = a * (r - 0.25);
        for (const b of [-1, 1]) g.bar([x, 0, b * 0.7], [x, h - 0.03, b * 0.25], 0.045, 0.09, false, FX);
        if (g.near) g.bar([x, 0.37, -0.75], [x, 0.37, 0.75], 0.045, 0.08, false, FX);
      }
      return;
    }
    default: { const never: never = kind; return never; }
  }
}

export function table(host: Host, p: V, o: TableOpts = {}) {
  const kind = o.kind ?? 'round', T = TABLE[kind], r = o.size ?? T.r, [fx, fz] = o.face ?? [0, 1];
  const hd = kind === 'coffee' ? r * 0.55 : kind === 'picnic' ? 0.75 : r;
  return piece(host, around([p], r, T.h), o, (g) => {
    if (g.q > 2) return;
    g.at(p, fx, fz, () => { tableOn(g, kind, r, o.surf ?? T.frame, rng(seedOf(p))); if (o.parasol) parasolOn(g, o.parasol, T.h); });
  }, (g) => g.at(p, fx, fz, () => g.box(-r, 0, -hd, r, T.h, hd)));
}

export type ExtraKind = 'pot' | 'mat' | 'cooler' | 'grill' | 'bike';

function extraOn(g: Draw, kind: ExtraKind, surf: Surf | undefined, R: () => number) {
  switch (kind) {
    case 'pot': {
      const k = 0.8 + R() * 0.5;
      g.use(surf ?? paint(pickOf(R, [0xa5603f, 0x4a4d50, 0x8d8a80, 0x3f5f6a])));
      g.lathe(0, 0, [[0.14 * k, 0], [0.2 * k, 0.32 * k], [0.22 * k, 0.33 * k], [0.22 * k, 0.38 * k], [0.19 * k, 0.38 * k]], 10);
      g.use(paint(0x3a2c22)).lathe(0, 0, [[0.19 * k, 0.35 * k], [0, 0.35 * k]], 10);
      const n = g.pick(16, 8, 4), tall = (0.3 + R() * 0.35) * k, green = pickOf(R, [0x3f5a2c, 0x4d6a30, 0x36502e]);
      for (let i = 0; i < n; i++) {
        const a = i * 2.4, c = Math.cos(a), s = Math.sin(a), l = tall * (0.6 + R() * 0.5), out = (0.12 + R() * 0.18) * k, w = g.pick(0.035, 0.06, 0.1);
        const P = (d: number, y: number, t: number): V => [c * d - s * t, 0.35 * k + y, s * d + c * t];
        g.use(paint(green, SURF.foliage), 0.8 + R() * 0.4);
        g.sheet([P(0.05, 0, -w), P(0.05, 0, w), P(out * 0.6, l * 0.65, w), P(out, l, 0), P(out * 0.6, l * 0.65, -w)], [c, 1, s]);
      }
      return;
    }
    case 'mat':
      g.use(surf ?? paint(0x7a6244)).box(-0.4, 0, -0.25, 0.4, 0.015, 0.25, 1);
      if (g.close) g.use(paint(0x2e2a26)).box(-0.34, 0.015, -0.19, 0.34, 0.018, 0.19, 1);
      return;
    case 'cooler':
      g.use(surf ?? paint(pickOf(R, [0x2f5d8a, 0x9a3a30, 0x5d6b4a]))).box(-0.3, 0, -0.18, 0.3, 0.3, 0.18, 3);
      g.use(FINISH.white).box(-0.31, 0.3, -0.19, 0.31, 0.37, 0.19, 1);
      return;
    case 'grill':
      g.use(surf ?? FINISH.iron);
      g.lathe(0, 0, [[0.05, 0.66], [0.2, 0.72], [0.28, 0.84], [0.29, 0.86], [0.25, 0.98], [0.14, 1.06], [0, 1.08]], 12);
      for (let i = 0; i < 3; i++) { const a = i * 2.094; leg(g, [Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3], [Math.cos(a) * 0.15, 0.72, Math.sin(a) * 0.15], 0.025); }
      return;
    case 'bike': {
      const c = surf ?? paint(pickOf(R, [0x8a2f2a, 0x2f5d7a, 0x3d6a4a, 0xc8c4b8])), P = (x: number, y: number): V => [x, y, 0.12 - y * 0.18];
      const n = g.pick(16, 10, 6);
      g.use(FINISH.iron);
      for (const x of [-0.52, 0.52]) g.ribbon(Array.from({ length: n + 1 }, (_, i) => P(x + Math.cos((i / n) * 6.2832) * 0.32, 0.34 + Math.sin((i / n) * 6.2832) * 0.32)), 0.035, FZ, 0.03);
      g.box(-0.32, 0.93, -0.1, -0.1, 0.97, 0.0);
      const hb = P(0.36, 0.98); g.bar([hb[0], hb[1], hb[2] - 0.25], [hb[0], hb[1], hb[2] + 0.25], 0.025);
      g.use(c);
      const A = P(-0.52, 0.34), B = P(-0.05, 0.3), C = P(-0.2, 0.82), D = P(0.36, 0.8), E = P(0.52, 0.34);
      for (const [p, q] of [[A, B], [A, C], [B, C], [C, D], [B, D], [E, hb], [C, P(-0.23, 0.94)]]) leg(g, p, q, 0.03);
      return;
    }
    default: { const never: never = kind; return never; }
  }
}

export function extra(host: Host, p: V, kind: ExtraKind, o: Common & { face?: P2; seed?: number } = {}) {
  const [fx, fz] = o.face ?? [0, 1];
  return piece(host, around([p], 0.3, 0.5), o, (g) => {
    if (g.q > 2 || (!g.near && kind !== 'pot')) return;
    g.at(p, fx, fz, () => extraOn(g, kind, o.surf, rng(seedOf(p, o.seed))));
  });
}


const turn = (a: number): P2 => [Math.sin(a), Math.cos(a)];
const off = (p: V, x: number, z: number): V => [p[0] + x, p[1], p[2] + z];

export interface SetOpts extends Common {
  seat?: SeatKind; table?: TableKind;
    chairs?: number;
  cloth?: Surf; parasol?: Surf;
    angle?: number;
  seed?: number;
}

export function diningSet(host: Host, p: V, o: SetOpts = {}) {
  const tk = o.table ?? 'round', T = TABLE[tk], R = rng(seedOf(p, o.seed)), base = { solid: o.solid, over: o.over }, a0 = o.angle ?? R() * 1.5;
  const ok = table(host, p, { ...base, kind: tk, surf: o.surf, parasol: o.parasol, face: turn(a0) });
  if (!ok || tk === 'picnic') return ok;
  const sk = o.seat ?? (tk === 'bistro' ? 'bistro' : tk === 'square' ? 'slat' : 'lattice'), n = o.chairs ?? (tk === 'bistro' ? 2 : 4);
  for (let i = 0; i < n; i++) {
    const a = a0 + (i / n) * Math.PI * 2 + (R() - 0.5) * 0.25, d = T.r + 0.2 + R() * 0.12;
    seat(host, off(p, Math.sin(a) * d, Math.cos(a) * d), { ...base, kind: sk, surf: o.surf, cloth: o.cloth, face: turn(a + Math.PI + (R() - 0.5) * 0.4), seed: R() * 100 });
  }
  return true;
}

export function terrace(host: Host, x0: number, x1: number, z0: number, z1: number, y: number, o: SetOpts & { spacing?: number } = {}) {
  const sp = o.spacing ?? (o.table === 'bistro' ? 1.9 : 2.6), nx = Math.max(1, Math.floor((x1 - x0) / sp)), nz = Math.max(1, Math.floor((z1 - z0) / sp));
  const R = rng(o.seed ?? x0 + z0 * 3);
  let n = 0;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x = x0 + ((i + 0.5) / nx) * (x1 - x0) + (R() - 0.5) * 0.3, z = z0 + ((j + 0.5) / nz) * (z1 - z0) + (R() - 0.5) * 0.3;
    if (diningSet(host, [x, y, z], { ...o, seed: R() * 1000 })) n++;
  }
  return n;
}

export interface PorchOpts extends Common {
  kind?: 'porch' | 'balcony' | 'lounge';
    chance?: number;
    seat?: SeatKind;
  cloth?: Surf;
  seed?: number;
}

export function furnish(host: Host, s0: number, s1: number, o0: number, o1: number, y: number, o: PorchOpts = {}) {
  const kind = o.kind ?? 'porch', R = rng(o.seed ?? s0 * 7.13 + y * 3.31 + o0), W = s1 - s0, D = o1 - o0, c = (s0 + s1) / 2;
  if (W < 0.9 || D < 0.7 || R() >= (o.chance ?? (kind === 'balcony' ? 0.5 : 1))) return false;
  const base = { solid: o.solid, over: o.over }, at = (x: number, z: number): V => [x, y, z], flip = R() < 0.5 ? 1 : -1;
  const X = (f: number) => c + flip * f;
  const jit = (a: number): P2 => turn(a * flip + (R() - 0.5) * 0.3);
  const cloth = o.cloth ?? paint(pickOf(R, FABRIC));
  switch (kind) {
    case 'porch': {
      const sk = o.seat ?? pickOf<SeatKind>(R, ['rocker', 'cross', 'slat', 'adirondack']);
      if (W > 2.4 && sk !== 'rocker' && sk !== 'adirondack' && R() < 0.5) {
        seat(host, at(X(-0.3), o0 + 0.4), { ...base, kind: sk, width: 1.4, surf: o.surf, cloth: o.cloth, face: [0, 1] });
        extra(host, at(X(0.85), o0 + 0.35), 'pot');
      } else {
        const gap = Math.min(0.65, W / 2 - 0.4);
        for (const s of [-1, 1]) seat(host, at(c + s * gap, o0 + Math.min(0.6, D / 2)), { ...base, kind: sk, surf: o.surf, cloth: o.cloth, face: turn(-s * 0.35 + (R() - 0.5) * 0.2) });
        if (gap > 0.6 && D > 1.3) table(host, at(c, o0 + 0.95), { ...base, kind: 'bistro', size: 0.22, surf: o.surf });
      }
      return true;
    }
    case 'lounge': {
      const w = Math.min(2, W - 0.4);
      seat(host, at(c, o0 + 0.5), { ...base, kind: 'lounge', width: w, surf: o.surf, cloth: o.cloth });
      if (D > 1.8) table(host, at(c, o0 + 1.5), { ...base, kind: 'coffee' });
      if (D > 2.8) for (const s of [-1, 1]) seat(host, at(c + s * 0.6, o0 + 2.4), { ...base, kind: 'lounge', surf: o.surf, cloth: o.cloth, face: turn(Math.PI + s * 0.3) });
      return true;
    }
    case 'balcony': {
      const what = R(), z = o0 + D / 2, edge = W / 2 - 0.4;
      if (what < 0.35 && W > 1.6) diningSet(host, at(X(edge - 0.4), z), { ...base, table: 'bistro', seat: o.seat ?? 'bistro', cloth, angle: Math.PI / 2 + (R() - 0.5) * 0.5 });
      else if (what < 0.7) {
        const sk = o.seat ?? pickOf<SeatKind>(R, ['folding', 'folding', 'adirondack', 'bistro']);
        seat(host, at(X(edge), z), { ...base, kind: sk, cloth, face: jit(-0.6) });
        if (W > 2 && R() < 0.6) seat(host, at(X(edge - 0.9), z), { ...base, kind: sk, cloth, face: jit(0.3) });
      } else if (what < 0.85 && W > 2) extra(host, at(X(edge - 0.5), o0 + 0.3), 'bike');
      else extra(host, at(X(edge), o0 + 0.3), R() < 0.5 ? 'cooler' : 'grill');
      if (R() < 0.6) extra(host, at(X(-edge - 0.1), o1 - 0.3), 'pot');
      return true;
    }
    default: { const never: never = kind; return never; }
  }
}
