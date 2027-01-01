import { SURF } from '../mesh.ts';
import { dim, paint, type P2 } from './mf-parts-core.ts';
import { G, clamp, fits, groundOf, hostOf, label, level, piece, turned, type Frame, type GarageOpts, type Host, type P3, type Surf, type Tool } from './mf-craft-garage-core.ts';
import { parking, type ParkingOpts } from './mf-craft-garage-park.ts';

const base = (f: Frame, o: GarageOpts, s: number, d = 0) => o.y ?? groundOf(f, s, d + (o.o ?? 0));


export type BollardKind = 'pipe' | 'steel' | 'lit' | 'classic' | 'square';
export interface BollardOpts extends GarageOpts { kind?: BollardKind; h?: number; r?: number;   band?: Surf | false;   out?: number }

const BOLLARD: Record<BollardKind, [Surf, number, number]> = { pipe: [G.yellow, 1.1, 0.085], steel: [G.steel, 1.0, 0.1], lit: [G.black, 0.95, 0.1], classic: [G.black, 0.95, 0.09], square: [G.concrete, 0.9, 0.14] };

function post(g: Tool, s: number, d: number, y: number, o: BollardOpts) {
  const kind = o.kind ?? 'pipe', [def, dh, dr] = BOLLARD[kind], S = o.surf ?? def, h = o.h ?? dh, r = o.r ?? dr, t = y + h, lo = y - 0.15;
  if (g.lod > 1) return;
  g.use(S);
  const band = o.band === undefined ? (kind === 'pipe' ? G.red : kind === 'steel' ? G.white : false) : o.band;
  switch (kind) {
    case 'square': g.solidBox(s - r, s + r, lo, t, d - r, d + r, 1, 1, 0.02); return;
    case 'lit':
      g.lathe(s, d, [[r, lo], [r, t - 0.25]], 12);
      g.use(G.warm).lathe(s, d, [[r * 0.85, t - 0.25], [r * 0.85, t - 0.07]], 12);
      g.use(S).lathe(s, d, [[r, t - 0.07], [r, t], [0, t]], 12);
      return;
    case 'classic':
      if (!g.hi) { g.pillar(s, d, lo, t, r); return; }
      g.lathe(s, d, [[r * 1.4, lo], [r * 1.4, y + 0.12], [r, y + 0.2], [r * 0.8, t - 0.3], [r * 1.1, t - 0.27], [r * 1.1, t - 0.22], [r * 0.7, t - 0.2]], 12);
      g.ball(s, t - 0.11, d, r * 1.15, 10);
      return;
    case 'pipe': case 'steel':
      g.pillar(s, d, lo, t, r, kind === 'pipe', 12);
      if (band && g.hi) g.use(band).lathe(s, d, [[r + 0.006, t - 0.26], [r + 0.006, t - 0.18]], 12);
      if (g.close && kind === 'steel') g.use(S, 0.8).lathe(s, d, [[r + 0.04, lo], [r + 0.04, y + 0.02], [r, y + 0.02]], 12);
      return;
    default: { const never: never = kind; return never; }
  }
}

export function bollard(h: Host, s: number, o: BollardOpts = {}) {
  const f = hostOf(h), d = o.out ?? 0, y = base(f, o, s, d), [, dh, dr] = BOLLARD[o.kind ?? 'pipe'], H = o.h ?? dh, r = o.r ?? dr;
  if (!f.k.col && level(f) > 1) return false;
  return piece(h, [s - r, s + r, y, y + H, d - r, d + r], o, (g) => post(g, s, d, y, o), (g) => g.solid(s - r, s + r, y - 0.2, y + H, d - r, d + r));
}

export function bollards(h: Host, s0: number, s1: number, o: BollardOpts & { pitch?: number; count?: number; chain?: boolean; rail?: boolean } = {}) {
  const f = hostOf(h), d = o.out ?? 0, n = Math.max(2, o.count ?? Math.round((s1 - s0) / (o.pitch ?? 1.5)) + 1);
  const [def, dh, dr] = BOLLARD[o.kind ?? 'pipe'], H = o.h ?? dh, r = o.r ?? dr;
  const at = Array.from({ length: n }, (_, i) => { const s = s0 + ((s1 - s0) * i) / (n - 1); return [s, base(f, o, s, d)] as P2; });
  const lo = Math.min(...at.map((p) => p[1]));
  if (!f.k.col && level(f) > 1) return false;
  return piece(h, [s0 - r, s1 + r, lo, lo + H, d - r, d + r], o, (g) => {
    for (const [s, y] of at) post(g, s, d, y, o);
    for (let i = 1; i < n; i++) {
      const [a, ya] = at[i - 1], [b, yb] = at[i];
      if (o.rail) { g.use(o.surf ?? def); for (const v of [H * 0.45, H * 0.8]) g.tube([[a, ya + v, d], [b, yb + v, d]], r * 0.55, 8, false); }
      if (o.chain && g.hi) {
        g.use(G.black);
        const path: P3[] = [];
        for (let j = 0; j <= 6; j++) { const t = j / 6; path.push([a + (b - a) * t, ya + (yb - ya) * t + H - 0.15 - Math.sin(t * Math.PI) * 0.25, d]); }
        g.tube(path, 0.014, 4, false);
      }
    }
  }, (g) => {
    if (o.rail) g.solid(s0 - r, s1 + r, lo - 0.2, lo + H, d - r, d + r);
    else for (const [s, y] of at) g.solid(s - r, s + r, y - 0.2, y + H, d - r, d + r);
  });
}


export interface BarrierOpts extends GarageOpts {
    lanes?: 1 | 2;
    side?: 'left' | 'right';
    raised?: number;
  stripe?: Surf;
    reader?: boolean;
    island?: number; ahead?: number;
    shut?: boolean;
}

function arm(g: Tool, s: number, dir: number, len: number, y: number, o: BarrierOpts) {
  const S = o.surf ?? G.yellow, up = clamp(o.raised ?? 0, 0, 1) * 1.4, py = y + 0.92;
  g.use(S).solidBox(s - 0.17, s + 0.17, y, y + 1.05, -0.32, -0.02, 1, 1, 0.02);
  const c = Math.cos(up) * dir, v = Math.sin(up), P = (t: number): P3 => [s + c * t, py + v * t, 0.05];
  if (g.lod) { g.use(G.white).bar(P(0), P(len), 0.06, 0.1); return; }
  g.use(G.dark).solidBox(s - 0.19, s + 0.19, y + 1.05, y + 1.11, -0.34, 0, 0, 1, 0.015);
  g.disc(s, py, -0.02, 0.02, 0.1, 12);
  const n = Math.max(4, Math.round(len / 0.45));
  for (let i = 0; i < n; i++) g.use(i % 2 ? o.stripe ?? G.red : G.white).bar(P(-0.2 + ((len + 0.2) * i) / n), P(-0.2 + ((len + 0.2) * (i + 1)) / n), 0.05, 0.1, 1, i === 0 || i === n - 1);
  if (g.close) {
    g.use(S, 0.8).front(s - 0.12, s + 0.12, y + 0.12, y + 0.72, -0.012);
    g.use(G.steel).disc(s + 0.08, y + 0.45, -0.012, 0, 0.015, 6);
    g.use(paint(up > 0.5 ? 0x30d060 : 0xe03020, SURF.lamp)).front(s - 0.06, s + 0.06, y + 1.065, y + 1.095, 0.006);
  }
  if (len > 2.2) {
    const t = s + dir * (len - 0.15);
    g.use(S).bar([t, y - 0.1, 0.05], [t, py - 0.08, 0.05], 0.06);
    g.use(G.dark).solidBox(t - 0.05, t + 0.05, py - 0.1, py - 0.05, -0.02, 0.12, 0, 1, 0);
  }
}

function reader(g: Tool, s: number, y: number, d: number, face: number) {
  g.use(paint(0x3c4046, SURF.metal)).solidBox(s - 0.16, s + 0.16, y, y + 1.35, d - 0.2, d + 0.2, 1, 1, 0.02);
  if (g.lod) return;
  g.use(G.yellow).solidBox(s - 0.19, s + 0.19, y + 1.35, y + 1.45, d - 0.23, d + 0.23, 0, 1, 0.015);
  const x = s + face * 0.17;
  g.use(paint(0x8fc0e0, SURF.lamp)).side(x, y + 1.02, y + 1.22, d - 0.12, d + 0.12, face);
  if (g.close) { g.use(G.steel).side(x, y + 0.85, y + 0.95, d - 0.08, d + 0.08, face); g.use(G.dark).side(x + face * 0.005, y + 0.89, y + 0.91, d - 0.05, d + 0.05, face); }
}

export function barrier(h: Host, s0: number, s1: number, o: BarrierOpts = {}) {
  const f = hostOf(h), W = s1 - s0, mid = (s0 + s1) / 2, y = base(f, o, mid), two = (o.lanes ?? (W > 5.5 ? 2 : 1)) === 2, isl = o.island ?? 3.2;
  if (W < 2) return false;
  const dir = o.side === 'right' ? -1 : 1;
  const arms: [number, number, number][] = two ? [[mid - 0.22, -1, W / 2 - 0.5], [mid + 0.22, 1, W / 2 - 0.5]] : [[dir > 0 ? s0 + 0.35 : s1 - 0.35, dir, W - 0.6]];
  const c = two ? mid : arms[0][0], hw = two ? 0.5 : 0.3, fy = y + 0.15, front = o.ahead ?? isl - 0.9, rd = front >= 2 ? front - 0.9 : Math.min(-1.6, front - isl + 0.6);
  if (!f.k.col && level(f) > 1) return false;
  return piece(h, [s0, s1, y, y + 1.5, front - isl, front], o, (g) => {
    g.use(G.concrete).solidBox(c - hw, c + hw, y - 0.3, fy, front - isl, front, 1, 1, 0.02);
    if (g.hi) g.use(G.yellow).solidBox(c - hw - 0.01, c + hw + 0.01, y - 0.1, fy - 0.02, front - 0.4, front + 0.01, 3, 1, 0);
    for (const [s, d, len] of arms) arm(g, s, d, len, fy, o);
    if (o.reader !== false) reader(g, c, fy, rd, two ? 1 : dir);
    if (g.hi) post(g, c, front >= 0.7 ? front - 0.25 : front - isl + 0.2, fy, { h: 0.9 });
  }, (g) => {
    g.solid(c - hw, c + hw, y - 0.3, fy, front - isl, front);
    g.solid(c - hw + 0.08, c + hw - 0.08, fy, fy + 1.1, -0.35, 0);
    if (o.reader !== false) g.solid(c - 0.16, c + 0.16, fy, fy + 1.4, rd - 0.2, rd + 0.2);
    if (o.shut) g.solid(s0, s1, y - 0.3, y + 1.2, -0.05, 0.1);
  }, true);
}


export interface ClearanceOpts extends GarageOpts {
    clear?: number;
    from?: number;
    posts?: boolean;
  text?: string;
}

const feet = (m: number) => { const i = Math.floor(m / 0.0254); return `${Math.floor(i / 12)}'-${i % 12}"`; };

export function clearanceBar(h: Host, s0: number, s1: number, o: ClearanceOpts = {}) {
  const f = hostOf(h), mid = (s0 + s1) / 2, y = base(f, o, mid), clear = o.clear ?? 2.1, b = y + clear, t = b + 0.2, S = o.surf ?? G.yellow;
  const a0 = o.posts ? s0 : s0 + 0.2, a1 = o.posts ? s1 : s1 - 0.2, tw = Math.min(2.4, (a1 - a0) * 0.6);
  if (!f.k.col && level(f) > 1) return false;
  const ok = piece(h, [s0, s1, y, t, -0.1, 0.1], o, (g) => {
    g.use(S).solidBox(a0, a1, b, t, -0.05, 0.05, 0, 1, 0.01);
    if (g.hi) {
      g.use(G.dark);
      for (const [p, q] of [[a0 + 0.05, mid - tw / 2 - 0.05], [mid + tw / 2 + 0.05, a1 - 0.05]]) for (let s = p; s + 0.25 < q; s += 0.3) {
        const pts: P2[] = [[s, b + 0.01], [s + 0.12, b + 0.01], [s + 0.24, t - 0.01], [s + 0.12, t - 0.01]];
        g.poly(pts, 0.056); g.sheet(pts, -0.056, -1);
      }
    }
    if (o.posts) { g.use(S); for (const s of [s0, s1]) g.pillar(s, 0, y - 0.2, t + 0.1, 0.08, false); }
    else {
      g.use(G.dark);
      const hang = o.from ?? t + 0.5;
      for (const s of [a0 + 0.4, a1 - 0.4]) g.bar([s, t, 0], [s, hang, 0], 0.025);
    }
  }, o.posts ? (g) => { for (const s of [s0, s1]) g.solid(s - 0.08, s + 0.08, y - 0.2, t, -0.08, 0.08); } : undefined, true);
  if (ok) label(f, o.text ?? `CLEARANCE ${feet(clear)}`, mid, b + 0.1, 0.065 + (o.o ?? 0), tw, 0.17, 0x151515, S.c);
  return ok;
}


function letterP(g: Tool, s: number, y: number, d: number, h: number) {
  const w = h * 0.2, x0 = s - h * 0.3, x1 = x0 + w, y0 = y - h / 2, y1 = y + h / 2, r = h * 0.3, cx = x1 + h * 0.12, cy = y1 - r;
  g.front(x0, x1, y0, y1, d);
  g.front(x1, cx, y1 - w, y1, d); g.front(x1, cx, cy - r, cy - r + w, d);
  const n = g.hi ? 8 : 4, at = (i: number, q: number): [number, number] => { const t = -Math.PI / 2 + (Math.PI * i) / n; return [cx + Math.cos(t) * q, cy + Math.sin(t) * q]; };
  for (let i = 0; i < n; i++) g.poly([at(i, r - w), at(i, r), at(i + 1, r), at(i + 1, r - w)], d);
}

export function parkingSign(h: Host, s: number, y: number, o: GarageOpts & { kind?: 'blade' | 'wall' | 'post'; size?: number; text?: string; lit?: boolean } = {}) {
  const f = hostOf(h), kind = o.kind ?? 'blade', z = o.size ?? (kind === 'post' ? 0.5 : 0.9), S = o.surf ?? G.blue, off = o.o ?? 0, lit = o.lit ?? kind !== 'post';
  const sub = o.text ?? '', H = sub ? z * 1.25 : z, y0 = y - H / 2, y1 = y + H / 2, ink = lit ? paint(0xffffff, SURF.lamp) : G.white;
  const face = (q: Frame, c: number, d: number) => {
    piece(q, [c - z / 2, c + z / 2, y0, y1, d, d], undefined, (g) => { g.use(ink); letterP(g, c, y1 - z / 2, d, z * 0.66); }, undefined, true);
    if (sub) label(q, sub, c, y0 + z * 0.2, d + 0.01, z * 0.86, z * 0.22, 0xffffff, S.c, lit);
  };
  if (kind === 'blade') {
    const d0 = 0.25, d1 = d0 + z;
    const ok = piece(h, [s - 0.1, s + 0.1, y0, y1, 0, d1], o, (g) => {
      g.use(S).solidBox(s - 0.08, s + 0.08, y0, y1, d0, d1, 0, 1, 0.02);
      if (g.lod < 2) { g.use(G.black); for (const v of [y0 + 0.15, y1 - 0.15]) g.bar([s, v, 0], [s, v, d0], 0.06); g.box(s - 0.08, s + 0.08, y0 + 0.05, y1 - 0.05, 0, 0.03); }
    });
    if (ok) { face(turned(f, s, off + d1, 0, -1), z / 2, 0.095); face(turned(f, s, off + d0, 0, 1), z / 2, 0.095); }
    return ok;
  }
  const gy = kind === 'post' ? base(f, o, s) : y0, d = kind === 'post' ? 0.03 : 0;
  const ok = piece(h, [s - z / 2, s + z / 2, gy, y1, 0, d + 0.08], o, (g) => {
    g.use(S).solidBox(s - z / 2, s + z / 2, y0, y1, d, d + 0.05, 0, 1, 0.01);
    if (kind === 'post' && g.lod < 2) g.use(G.steel).bar([s, gy - 0.2, 0], [s, y1 - 0.05, 0], 0.05);
  }, kind === 'post' ? (g) => g.solid(s - 0.05, s + 0.05, gy - 0.2, y1, -0.05, 0.05) : undefined);
  if (ok) face(f, s, off + d + 0.065);
  return ok;
}


export type GateKind = 'bars' | 'slats' | 'panel' | 'mesh';
export interface GateOpts extends GarageOpts {
  kind?: GateKind; h?: number;
    move?: 'swing' | 'slide';
  leaves?: 1 | 2;
    open?: number;
    side?: 'left' | 'right';
    posts?: boolean | Surf;
    header?: boolean;
}

export function leaf(g: Tool, a: number, b: number, y0: number, y1: number, kind: GateKind, S: Surf) {
  const W = b - a;
  if (W < 0.2) return;
  g.use(S);
  if (g.lod > 1) { if (kind === 'slats' || kind === 'panel') { g.front(a, b, y0, y1, 0); g.back(a, b, y0, y1, 0); } return; }
  const t = 0.07, fr = (p: number, q: number, u: number, v: number) => g.solidBox(p, q, u, v, -0.03, 0.03, 0, 1, 0.006);
  fr(a, b, y0, y0 + t); fr(a, b, y1 - t, y1); fr(a, a + t, y0 + t, y1 - t); fr(b - t, b, y0 + t, y1 - t);
  const p = a + t, q = b - t, u = y0 + t, v = y1 - t;
  switch (kind) {
    case 'bars': {
      const n = Math.max(2, Math.round((q - p) / (g.close ? 0.13 : g.hi ? 0.16 : 0.3)));
      for (let i = 1; i < n; i++) { const s = p + ((q - p) * i) / n; if (g.close) g.bar([s, u, 0], [s, v, 0], 0.025); else g.strip(s, u, v, 0, g.hi ? 0.03 : 0.05, 0, 1); }
      if (v - u > 1.4) fr(p, q, v - 0.35, v - 0.3);
      return;
    }
    case 'slats': {
      if (!g.hi) { g.front(p, q, u, v, 0.01); g.back(p, q, u, v, -0.01); return; }
      const n = Math.max(3, Math.round((v - u) / 0.16)), k = (v - u) / n;
      for (let i = 0; i < n; i++) g.solidBox(p, q, u + i * k + 0.01, u + (i + 1) * k - 0.01, -0.015, 0.015, 0, 1, 0);
      return;
    }
    case 'panel': {
      g.use(S, 0.9).solidBox(p, q, u, v, -0.012, 0.012, 3, 1, 0);
      g.use(S);
      const m = (u + v) / 2;
      fr(p, q, m - 0.03, m + 0.03);
      if (g.hi) g.bar([p + 0.03, u + 0.03, 0.015], [q - 0.03, m - 0.03, 0.015], 0.02, 0.06);
      return;
    }
    case 'mesh': {
      g.bar([p, u, 0], [q, v, 0], 0.03, 0.04);
      const step = g.close ? 0.2 : g.hi ? 0.35 : 0.7;
      for (const sg of [1, -1]) for (let c = -(v - u); c < q - p; c += step) {
        const i0 = Math.max(0, -c), i1 = Math.min(v - u, q - p - c);
        if (i1 - i0 < 0.05) continue;
        const X = (i: number) => (sg > 0 ? p + c + i : q - c - i);
        g.ribbon(X(i0), u + i0, X(i1), u + i1, 0, g.hi ? 0.012 : 0.03);
      }
      return;
    }
    default: { const never: never = kind; return never; }
  }
}

export function gate(h: Host, s0: number, s1: number, o: GateOpts = {}) {
  const f = hostOf(h), W = s1 - s0, y = base(f, o, (s0 + s1) / 2), H = o.h ?? 1.8, kind = o.kind ?? 'bars', S = o.surf ?? (kind === 'mesh' ? G.steel : G.black);
  const open = clamp(o.open ?? 0, 0, 1), off = o.o ?? 0, pw = o.posts === false ? 0 : 0.07, a = s0 + pw * 2, b = s1 - pw * 2;
  if (W < 0.8) return false;
  const P = typeof o.posts === 'object' ? o.posts : dim(S, 0.9);
  const root = turned(f, 0, off, 1, 0);
  const ok = piece(h, [s0, s1, y, y + H, -0.1, 0.1], o, (g) => {
    g.use(P);
    if (pw && g.lod < 2) for (const s of [s0 + pw, s1 - pw]) { g.solidBox(s - pw, s + pw, y - 0.3, y + H + 0.1, -pw, pw, 1); if (g.hi) g.solidBox(s - pw - 0.015, s + pw + 0.015, y + H + 0.1, y + H + 0.14, -pw - 0.015, pw + 0.015); }
    if (o.header) g.solidBox(s0, s1, y + H + 0.1, y + H + 0.22, -0.06, 0.06);
    if (o.move === 'slide' && g.hi) {
      const m = o.side === 'right' ? s1 + 0.4 : s0 - 0.4;
      g.use(paint(0x6a6e72, SURF.metal)).solidBox(m - 0.22, m + 0.22, y - 0.1, y + 0.75, -0.6, -0.25, 1, 1, 0.03);
    }
  }, pw ? (g) => { for (const s of [s0 + pw, s1 - pw]) g.solid(s - pw, s + pw, y - 0.3, y + H, -pw, pw); } : undefined);
  if (!ok && !f.k.col) return false;
  if (f.k.col && (o.solid === false || !fits(f, s0, s1, y, y + H, !!o.over))) return false;
  const one = (q: Frame, len: number) => piece(q, [0, len, y, y + H, -0.05, 0.05], { solid: o.solid }, (g) => {
    leaf(g, 0.02, len - 0.02, y + 0.08, y + H, kind, S);
    if (g.close) { g.use(G.steel); for (const v of [y + 0.4, y + H - 0.3]) g.cyl(0.02, 0, v - 0.06, v + 0.06, 0.035, 6); g.solidBox(len - 0.16, len - 0.06, y + 1.0, y + 1.08, -0.06, 0.06); }
  }, (g) => g.solid(0, len, y - 0.3, y + H, -0.05, 0.05));
  if (o.move === 'slide') { const len = b - a; one(turned(root, a + (o.side === 'right' ? 1 : -1) * open * len, -0.14, 1, 0), len); return true; }
  const n = o.leaves ?? (W > 2.4 ? 2 : 1), len = (b - a) / n, t = open * 1.5;
  one(turned(root, a, 0, Math.cos(t), -Math.sin(t)), len);
  if (n === 2) one(turned(root, b, 0, -Math.cos(t), -Math.sin(t)), len);
  return true;
}


export interface EntranceOpts extends ParkingOpts {
    barrier?: boolean | BarrierOpts;
    clear?: number | false;
  bollards?: boolean;
    sign?: 'left' | 'right' | false;
    grille?: boolean;
}

export function vehicleEntrance(h: Host, s0: number, s1: number, o: EntranceOpts = {}) {
  const f = hostOf(h), mid = (s0 + s1) / 2, y = base(f, o, mid, 0.3), top = o.top ?? y + 3, D = o.depth ?? 12, off = o.o ?? 0;
  parking(h, s0, s1, { stalls: false, spacing: 0, header: false, depth: D, top, ...o });
  const inner = (d: number) => turned(f, 0, off + d, 1, 0);
  const common: GarageOpts = { y: o.y, solid: o.solid };
  const clear = o.clear === false ? 0 : o.clear ?? Math.min(2.3, top - y - 0.45);
  if (clear > 1.8) clearanceBar(inner(-0.35), s0, s1, { ...common, clear, from: top });
  if (o.barrier !== false) barrier(inner(-Math.min(4.2, D - 1.2)), s0 + 0.1, s1 - 0.1, { ...common, ...(typeof o.barrier === 'object' ? o.barrier : {}) });
  if (o.grille !== false) piece(h, [s0, s1, top - 0.4, top, -1.2, -0.6], o, (g) => {
    if (g.lod > 1) return;
    g.use(G.steel, 0.8).solidBox(s0 + 0.05, s1 - 0.05, top - 0.4, top, -1.15, -0.7, 2);
    for (const s of [s0 + 0.1, s1 - 0.1]) g.solidBox(s - 0.05, s + 0.05, y - 0.2, top - 0.4, -0.98, -0.86, 3);
  }, undefined, true);
  if (o.bollards !== false) for (const s of [s0 - 0.25, s1 + 0.25]) bollard(h, s, { ...common, o: off, out: 0.6, over: true });
  if (o.sign !== false) parkingSign(h, s0 + (o.sign === 'left' ? -0.9 : s1 - s0 + 0.9), Math.max(y + 3, top + 0.2), { o: off, over: true });
  return true;
}
