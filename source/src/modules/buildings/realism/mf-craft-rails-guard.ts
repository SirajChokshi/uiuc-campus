import type { Surf } from '../mesh.ts';
import { FINISH, add, around, bend, blend, flat, paint, piece, unit, up, type Common, type Draw, type Host, type P2, type V } from './mf-craft-rails-core.ts';

export type ScrollKind = 'scroll' | 'rings' | 'fret';
export type GuardKind = 'picket' | 'mesh' | 'bars' | ScrollKind;

export interface GuardOpts extends Common {
  kind?: GuardKind;
    h?: number;
    pitch?: number;
    gap?: number;
    foot?: number;
    round?: boolean;
    infill?: Surf;
    ends?: 'post' | 'butt' | 'round';
    rise?: number;
}

const orn = (k: GuardKind): k is ScrollKind => k === 'scroll' || k === 'rings' || k === 'fret';

class Run {
  readonly a: V; readonly L: number; readonly t: V; readonly n: V; readonly rise: number;
  constructor(a: V, b: V) {
    this.a = a; this.L = flat(a, b); this.rise = b[1] - a[1];
    this.t = [(b[0] - a[0]) / this.L, 0, (b[2] - a[2]) / this.L]; this.n = [-this.t[2], 0, this.t[0]];
  }
  p(u: number, v: number, d = 0): V { return [this.a[0] + this.t[0] * u + this.n[0] * d, this.a[1] + (this.rise * u) / this.L + v, this.a[2] + this.t[2] * u + this.n[2] * d]; }
}


const arc = (cx: number, cy: number, r: number, a0: number, a1: number, n: number): P2[] =>
  Array.from({ length: n + 1 }, (_, i): P2 => { const a = a0 + ((a1 - a0) * i) / n; return [cx + Math.cos(a) * r, cy + Math.sin(a) * r]; });

function curl(cx: number, cy: number, r: number, a0: number, dir: number, turns: number, n: number): P2[] {
  return Array.from({ length: n + 1 }, (_, i): P2 => { const t = i / n, a = a0 + dir * t * turns * Math.PI * 2, q = r * (1 - 0.72 * t); return [cx + Math.cos(a) * q, cy + Math.sin(a) * q]; });
}

function strokes(kind: ScrollKind, w: number, h: number, fine: boolean): P2[][] {
  const out: P2[][] = [], c = w / 2, m = h / 2, both = (s: P2[]) => { out.push(s, s.map(([x, y]): P2 => [w - x, y])); };
  switch (kind) {
    case 'rings': {
      const band = Math.min(0.1, h * 0.13), edge = Math.min(0.07, w * 0.1), hw = (w - 2 * edge) / 4, r = Math.min(hw * 0.7, h * 0.14);
      out.push([[0, band], [w, band]], [[0, h - band], [w, h - band]], [[c, 0], [c, h]], [[edge, 0], [edge, h]], [[w - edge, 0], [w - edge, h]]);
      for (const x of [c - hw, c + hw]) {
        out.push(arc(x, m, r, 0, Math.PI * 2, fine ? 14 : 8));
        out.push([[x, h - band], [x + hw, m], [x, band], [x - hw, m], [x, h - band]]);
        if (fine) out.push([[x, m + r], [x, h - band]], [[x, m - r], [x, band]]);
      }
      return out;
    }
    case 'scroll': {
      const rows = h > w * 1.25 ? 2 : 1, rh = h / rows, r = Math.min(w * 0.22, rh * 0.23), n = fine ? 10 : 5, turns = fine ? 1.1 : 0.8;
      out.push([[c, 0], [c, h]]);
      for (let i = 0; i < rows; i++) {
        const y0 = i * rh, y1 = y0 + rh, mid = y0 + rh / 2;
        const top = curl(c + r + 0.01, y1 - r - 0.01, r, Math.PI, -1, turns, n), low = curl(c + r + 0.01, y0 + r + 0.01, r, Math.PI, 1, turns, n);
        both([...top.reverse(), [c + 0.01, mid], ...low]);
        if (fine) both(arc(c, mid, Math.min(w * 0.42, rh * 0.3), -Math.PI / 2, Math.PI / 2, 8));
        if (i) out.push([[0, y0], [w, y0]]);
      }
      return out;
    }
    case 'fret': {
      const k = (x: number, y: number): P2 => [x * w, y * h];
      out.push([k(0.1, 0), k(0.1, 0.88), k(0.88, 0.88), k(0.88, 0.25), k(0.35, 0.25), k(0.35, 0.65), k(0.62, 0.65), k(0.62, 0.45)]);
      return out;
    }
    default: { const never: never = kind; return never; }
  }
}

function fillScroll(g: Draw, R: Run, kind: ScrollKind, u0: number, u1: number, v0: number, v1: number, cell?: number) {
  const W = u1 - u0, H = v1 - v0;
  if (W < 0.08 || H < 0.08) return;
  const want = cell ?? (kind === 'rings' ? H * 1.05 : kind === 'fret' ? H : H * 0.55), n = Math.max(1, Math.round(W / want)), w = W / n;
  const S = strokes(kind, w, H, g.close), th = g.close ? 0.018 : 0.024;
  for (let i = 0; i < n; i++) {
    const x = u0 + i * w;
    if (i && kind !== 'fret') g.rod(R.p(x, v0), R.p(x, v1), 0.02, R.n);
    for (const s of S) g.ribbon(s.map(([a, b]) => R.p(x + a, v0 + b)), th, R.n, kind === 'scroll' ? 0 : 0.01);
  }
}

export function scrollwork(host: Host, a: V, b: V, v0: number, v1: number, o: Common & { kind?: ScrollKind; cell?: number; framed?: boolean } = {}) {
  if (flat(a, b) < 0.08) return false;
  return piece(host, around([up(a, v0), up(b, v1)], 0.03), o, (g) => {
    if (!g.near) return;
    const R = new Run(a, b);
    g.use(o.surf ?? FINISH.iron);
    if (o.framed) {
      const c = [R.p(0, v0), R.p(R.L, v0), R.p(R.L, v1), R.p(0, v1)];
      for (let i = 0; i < 4; i++) g.bar(c[i], c[(i + 1) % 4], 0.025, 0.025, false, R.n);
    }
    fillScroll(g, R, o.kind ?? 'scroll', 0, R.L, v0, v1, o.cell);
  });
}


function infill(g: Draw, R: Run, kind: GuardKind, u0: number, u1: number, v0: number, v1: number, o: GuardOpts, s: Surf) {
  const W = u1 - u0, H = v1 - v0;
  if (W < 0.05) return;
  switch (kind) {
    case 'picket': {
      const n = Math.max(1, Math.round(W / ((o.gap ?? 0.115) * g.pick(1, 1.5, 4))));
      for (let i = 1; i < n; i++) { const u = u0 + (W * i) / n; g.rod(R.p(u, v0), R.p(u, v1), g.pick(0.016, 0.017, 0.03), R.n, 1.25); }
      return;
    }
    case 'mesh': {

      const gap = (o.gap ?? 0.11) * g.pick(1, 1.4, 3.5), th = g.pick(0.017, 0.022, 0.03);
      g.use(o.infill ?? paint(blend(s, 0x8a8c8e, 0.6).c));
      const nu = Math.max(1, Math.round(W / gap)), nv = Math.max(1, Math.round(H / gap));
      for (let i = 1; i < nu; i++) g.strip(R.p(u0 + (W * i) / nu, v0), R.p(u0 + (W * i) / nu, v1), th, R.n);
      for (let j = 1; j < nv; j++) g.strip(R.p(u0, v0 + (H * j) / nv, 0.004), R.p(u1, v0 + (H * j) / nv, 0.004), th, R.n);
      return;
    }
    case 'bars': {
      const n = Math.max(1, Math.round(H / ((o.gap ?? 0.13) * (g.near ? 1 : 3))));
      for (let j = 1; j < n; j++) {
        const v = v0 + (H * j) / n;
        if (g.close) g.bar(R.p(u0, v), R.p(u1, v), 0.012, 0.035, false, R.n);
        else g.strip(R.p(u0, v), R.p(u1, v), 0.035, R.n);
      }
      return;
    }
    case 'scroll': case 'rings': case 'fret':
      if (g.near) fillScroll(g, R, kind, u0, u1, v0, v1, o.gap);
      else { const n = Math.max(1, Math.round(W / 0.4)); for (let i = 1; i < n; i++) g.strip(R.p(u0 + (W * i) / n, v0), R.p(u0 + (W * i) / n, v1), 0.03, R.n); }
      return;
    default: { const never: never = kind; return never; }
  }
}

export function guardOn(g: Draw, path: V[], o: GuardOpts = {}) {
  const kind = o.kind ?? 'picket', H = o.h ?? 1.05, foot = o.foot ?? 0.08, s = o.surf ?? FINISH.iron, ends = o.ends ?? 'post';
  const P = path.filter((p, i) => !i || flat(path[i - 1], p) > 0.05);
  if (P.length < 2 || g.q > 2) return;
  const top = H - 0.015, round = o.round || ends === 'round';
  g.use(s);
  if (round) {
    let line = P.map((p) => up(p, top));
    if (ends === 'round') {
      const back = (a: V, b: V) => { const d = unit([a[0] - b[0], 0, a[2] - b[2]]); return [add(up(a, -0.12), d, 0.06), add(a, d, 0.06)]; };
      const A = back(line[0], line[1]), B = back(line[line.length - 1], line[line.length - 2]);
      line = [A[0], A[1], ...line, B[1], B[0]];
    }
    g.tube(g.near ? bend(line, 0.06, g.pick(3, 1, 0)) : line, 0.021, 8);
  }
  for (let i = 0; i + 1 < P.length; i++) {
    const R = new Run(P[i], P[i + 1]), first = i === 0, last = i === P.length - 2;
    g.use(s);
    if (!round) g.bar(R.p(first ? 0 : -0.02, top), R.p(last ? R.L : R.L + 0.02, top), g.near ? 0.045 : 0.05, 0.025, g.close, R.n);
    if (g.near) g.bar(R.p(0, foot), R.p(R.L, foot), 0.03, 0.02, false, R.n);
    else g.strip(R.p(0, foot), R.p(R.L, foot), 0.035, R.n);
    const n = Math.max(1, Math.round(R.L / (o.pitch ?? (orn(kind) ? 1.2 : 1.8))));
    for (let j = first ? 0 : 1; j <= n; j++) {
      const end = (first && j === 0) || (last && j === n), u = (R.L * j) / n;
      if (end && ends === 'butt') { if (g.near) g.bar(R.p(u, foot), R.p(u, top), 0.025, 0.025, false, R.n); continue; }
      const hi = top + (o.rise ?? 0);
      if (g.near) g.bar(R.p(u, 0), R.p(u, hi), 0.038, 0.038, !!o.rise && g.close, R.n);
      else g.strip(R.p(u, 0), R.p(u, hi), 0.05, R.n);
      if (g.close) g.bar(R.p(u, 0), R.p(u, 0.008), 0.08, 0.08, true, R.n);
    }
    g.use(o.infill ?? s);
    for (let j = 0; j < n; j++) infill(g, R, kind, (R.L * j) / n, (R.L * (j + 1)) / n, foot, top, o, o.infill ?? s);
  }
}

export function wallOn(g: Draw, path: V[], H: number) {
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i], b = path[i + 1];
    if (flat(a, b) >= 0.05) g.bar(up(a, H / 2), up(b, H / 2), 0.06, H, true);
  }
}

export function guard(host: Host, path: V[], o: GuardOpts = {}) {
  const H = o.h ?? 1.05;
  if (path.length < 2) return false;
  return piece(host, around(path, 0.05, H), o, (g) => guardOn(g, path, o), (g) => wallOn(g, path, H));
}


export type RailEnd = 'loop' | 'down' | 'post' | 'curl' | 'join';
export interface HandrailOpts extends Common {
    h?: number;
    r?: number;
    ext?: number | [number, number];
    ends?: RailEnd | [RailEnd, RailEnd];
    pitch?: number;
    fill?: 'none' | 'mid' | 'low' | 'picket' | 'scroll';
    gap?: number;
    low?: number;
    wall?: number;
}

const pair = <T>(v: T | [T, T] | undefined, d: T): [T, T] => (Array.isArray(v) ? v : [v ?? d, v ?? d]);

export function handrailOn(g: Draw, path: V[], o: HandrailOpts = {}) {
  const P = path.filter((p, i) => !i || flat(path[i - 1], p) > 0.02);
  if (P.length < 2 || g.q > 2) return;
  const H = o.h ?? 0.9, r = o.r ?? 0.02, fill = o.fill ?? 'none', low = o.low ?? (fill === 'mid' ? H * 0.5 : 0.14);
  const [e0, e1] = pair<RailEnd>(o.ends, o.wall ? 'down' : 'loop'), [x0, x1] = pair<number>(o.ext, 0.25);
  const s = o.surf ?? FINISH.iron, N = P.length, rr = g.near ? r : r * 1.3;
  g.use(s);
  const dir = (a: V, b: V): V => unit([b[0] - a[0], 0, b[2] - a[2]]);
  const grip = P.map((p) => up(p, H));

  const tail = (p: V, d: V, kind: RailEnd, x: number, sign: number): V[] => {
    const q = add(p, d, Math.max(x, 0.1));
    switch (kind) {
      case 'join': return o.ext !== undefined && x > 0 ? [add(p, d, x)] : [];
      case 'post': return [];
      case 'down': return o.wall ? [q, add(q, [-d[2], 0, d[0]], o.wall * sign)] : [q, up(q, -0.1)];
      case 'loop': { const drop = fill === 'none' ? Math.min(0.3, H * 0.4) : H - low; return [q, up(q, -drop), up(p, -drop)]; }
      case 'curl': return Array.from({ length: 11 }, (_, i) => { const t = i / 10, an = Math.PI / 2 - t * 5, k = 0.08 - 0.03 * t; return add(up(q, Math.sin(an) * k - 0.08), d, Math.cos(an) * k); });
      default: { const never: never = kind; return never; }
    }
  };
  const line = [...tail(grip[0], dir(P[1], P[0]), e0, x0, -1).reverse(), ...grip, ...tail(grip[N - 1], dir(P[N - 2], P[N - 1]), e1, x1, 1)];
  g.tube(g.near ? bend(line, 0.07, g.pick(3, 1, 0)) : line, rr, 10);

  for (let i = 0; i + 1 < N; i++) {
    const R = new Run(P[i], P[i + 1]), n = Math.max(1, Math.ceil(R.L / (o.pitch ?? 1.6) - 0.05));
    for (let j = i ? 1 : 0; j <= n; j++) {
      const u = (R.L * j) / n;
      if (o.wall) {
        if (!g.near) continue;
        const c = Math.min(R.L - 0.1, Math.max(0.1, u));
        g.tube([R.p(c, H), R.p(c, H - 0.07), R.p(c, H - 0.07, o.wall)], 0.008, 5, false);
        if (g.close) g.tube([R.p(c, H - 0.07, o.wall), R.p(c, H - 0.07, o.wall * 0.9)], 0.035, 8);
        continue;
      }
      if ((i === 0 && j === 0 && e0 === 'join') || (i === N - 2 && j === n && e1 === 'join')) continue;
      g.tube([R.p(u, -0.02), R.p(u, H)], rr, 8, false);
      if (g.close) { const f = R.p(u, 0); g.lathe(f[0], f[2], [[0.04, f[1] - 0.01], [0.04, f[1] + 0.006], [r, f[1] + 0.02]], 8); }
    }
    if (o.wall || fill === 'none') continue;
    if (g.near) g.tube([R.p(0, low), R.p(R.L, low)], r * 0.7, 6, false);
    else g.strip(R.p(0, low), R.p(R.L, low), 0.035, R.n);
    if (fill === 'picket' || fill === 'scroll') for (let j = 0; j < n; j++) infill(g, R, fill, (R.L * j) / n, (R.L * (j + 1)) / n, low, H, { gap: o.gap }, s);
  }
}

export function handrail(host: Host, path: V[], o: HandrailOpts = {}) {
  const H = o.h ?? 0.9;
  if (path.length < 2) return false;
  return piece(host, around(path, 0.05, H), o, (g) => handrailOn(g, path, o), (g) => wallOn(g, path, H), false);
}

export function juliet(host: Host, s0: number, s1: number, y: number, o: Common & { kind?: GuardKind; depth?: number; h?: number; bow?: number } = {}) {
  const D = o.depth ?? 0.3, H = o.h ?? 0.95, bow = o.bow ?? 0.08, kind = o.kind ?? 'scroll';
  return piece(host, [s0, s1, y, y + H, 0, D + bow], o, (g) => {
    if (g.q > 2) return;
    const n = g.pick(6, 4, 2), W = s1 - s0;
    const at = (t: number, h: number, out = 0): V => [s0 + W * t, y + h, D + bow * Math.sin(Math.PI * t) + out];
    const ring: V[] = [[s0, y, 0], ...Array.from({ length: n + 1 }, (_, i) => at(i / n, 0)), [s1, y, 0]];
    g.use(o.surf ?? FINISH.iron);
    for (const h of [0.06, H]) g.tube(ring.map((p) => up(p, h)), 0.018, 6, false);
    const k = g.pick(Math.round(W / 0.12), Math.round(W / 0.2), 4);
    for (let i = 0; i <= k; i++) {
      const t = i / k, belly = g.near ? [at(t, 0.06), at(t, 0.25, 0.07), at(t, 0.45, 0.05), at(t, 0.65), at(t, H)] : [at(t, 0.06), at(t, H)];
      g.ribbon(belly, g.pick(0.016, 0.02, 0.03), [0, 0, 1], 0.012);
    }
    if (g.near) for (const x of [s0, s1]) for (const f of [0.33, 0.66]) g.rod([x, y + 0.06, D * f], [x, y + H, D * f], 0.016, [1, 0, 0]);
    if (g.near && orn(kind)) {
      const cells = Math.max(1, Math.round(W / 0.45));
      for (let i = 0; i < cells; i++) { const R = new Run(at(i / cells, 0, 0.01), at((i + 1) / cells, 0, 0.01)); fillScroll(g, R, kind, 0, R.L, H * 0.62, H - 0.02, 10); }
    }
    g.sheet(ring.map((p) => up(p, 0.05)), [0, 1, 0], 0.8);
  });
}
