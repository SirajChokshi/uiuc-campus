import { SURF, pt2 } from '../mesh.ts';
import type { City, Door, Model, Wall } from '../model.ts';
import { B, L, R, T, dim, paint } from './mf-parts-core.ts';
import { railOn } from './mf-parts-rail.ts';
import type { KitDoor, SiteKit } from './mf-site-kit.ts';
import { G, cast, clamp, fitOf, fits, groundOf, hostOf, label, level, piece, turned, type Frame, type GarageOpts, type Host, type Surf, type Tool, type XZ } from './mf-craft-garage-core.ts';
import { bollard, leaf, type GateKind } from './mf-craft-garage-gate.ts';
import { wallAt } from './mf-craft-garage-park.ts';

export interface Recess { wall: Wall; s: number; width: number; h: number; y: number; recess: number }
export type Spot = number | KitDoor | Door | Recess;

interface Seat { f: Frame; h: Host; s: number; w: number; H: number; y: number; g: number; d: number; face: number; own: boolean; door?: Door }

export function recess(city: City, m: Model, at: XZ | { wall: Wall; s: number }, o: { width?: number; h?: number; depth?: number; rise?: number } = {}): Recess | undefined {
  const hit = Array.isArray(at) ? wallAt(m, at) : at;
  if (!hit || hit.wall.arc) return undefined;
  const { wall, s } = hit, width = o.width ?? 3, h = o.h ?? 2.6, y = city.groundY(...pt2(wall.e, s, 0.4)) + (o.rise ?? 0);
  if (s - width / 2 < 0.1 || s + width / 2 > wall.e.len - 0.1) return undefined;
  if (m.doors?.some((d) => d.wall === wall && Math.abs(d.s - s) < (d.w + width) / 2 + 0.3)) return undefined;
  fitOf(wall).cuts.push({ s0: s - width / 2, s1: s + width / 2, y0: o.rise ? y : -1e4, y1: y + h });
  return { wall, s, width, h, y: y - m.base, recess: o.depth ?? 0.2 };
}

function hide(f: Frame, s0: number, s1: number, y0: number, y1: number, o0: number, reach: number) {
  const m = f.k.m, e = f.e, Y = f.k.model.base;
  const inside = (i: number) => {
    const p = i * 10, dx = m.f[p] - e.a[0], dz = m.f[p + 2] - e.a[1], o = dx * e.nx + dz * e.nz - o0;
    if (o < 0.005 || o > reach) return false;
    const s = dx * e.tx + dz * e.tz, v = m.f[p + 1] - Y;
    return s > s0 && s < s1 && v > y0 && v < y1;
  };
  for (let t = m.ni - 3, stop = Math.max(0, m.ni - 150000); t >= stop; t -= 3) {
    const i = m.idx[t];
    if (inside(i) && inside(m.idx[t + 1]) && inside(m.idx[t + 2])) m.idx[t + 1] = m.idx[t + 2] = i;
  }
}
function clearFor(k: Seat, o: GarageOpts) {
  if (k.door) hide(k.f, k.s - k.w / 2 - 0.22, k.s + k.w / 2 + 0.22, k.y - 0.02, k.y + k.H + 0.27, k.door.seat ?? 0, 0.3);
  else if (k.f.wall && !o.o && k.d > 0) hide(k.f, k.s - k.w / 2 - 0.3, k.s + k.w / 2 + 0.3, k.y - 0.3, k.y + k.H + 0.3, 0, 0.3);
}

function seat(h: Host | SiteKit, at: Spot, o: GarageOpts & { width?: number; h?: number; recess?: number; rise?: number }, w: number, H: number): Seat {
  let host = h as Host;
  if ('masses' in h) {
    const wall = (at as Recess).wall;
    host = h.walls.find((k) => k.raw === wall) ?? { garage: true, k: h.raw, e: wall.e, wall, kit: h.walls[0], loose: true };
  }
  const f = hostOf(host), s = typeof at === 'number' ? at : at.s, g = groundOf(f, s, 0.4 + (o.o ?? 0));
  if (typeof at !== 'number' && 'leaf' in at) { const Y = f.k.model.base, y = at.ground + at.rise - Y, face = at.seat ?? 0; return { f, h: host, s, w: at.w, H: at.h, y, g: at.ground - Y, d: face + 0.02, face, own: true, door: at }; }
  if (typeof at === 'number') {
    const y = (o.y ?? g) + (o.rise ?? 0), W = o.width ?? w, T0 = y + (o.h ?? H), Y = f.k.model.base;
    let face = 0;
    if (f.wall && !o.o && o.recess === undefined) {
      const q = f.k.model.masses.find((_, i) => f.k.model.detail![i].walls.includes(f.wall!));
      if (q?.grounded && f.wall.style.plinthH > 0.15 && y < q.y0 - Y + f.wall.style.plinthH) face = 0.1;
      for (const b of f.wall.fit?.bands ?? []) if (b.s0 < s + W / 2 && b.s1 > s - W / 2 && b.y0 - Y < T0 && b.y1 - Y > y) face = Math.max(face, Math.min(0.25, b.depth));
    }
    return { f, h: host, s, w: W, H: T0 - y, y, g: o.y ?? g, d: o.recess === undefined ? face + 0.02 : -o.recess, face, own: false };
  }
  if ('recess' in at) return { f, h: host, s, w: at.width, H: at.h, y: at.y, g, d: -at.recess, face: 0, own: true };
  const door = f.k.model.doors?.find((d) => d.wall === f.wall && Math.abs(d.s - s) < 0.05);
  return { f, h: host, s, w: at.s1 - at.s0, H: door?.h ?? at.y1 - at.floor, y: at.floor, g: door ? door.ground - f.k.model.base : g, d: at.o + 0.02, face: at.o, own: true, door };
}

function surround(g: Tool, a: number, b: number, y: number, t: number, d: number, face: number, S: Surf, w: number, proud: number, root = face) {
  const foot = y - 0.3;
  if (d < face) { g.use(S, 0.8).ring(a, b, foot, t, face, 0, d, true, 0.9, 0.55, L | R | T); }
  if (w <= 0) return;
  g.use(S);
  const out = Math.max(face, d) + proud;
  if (g.lod > 1) return;
  if (g.lod) { g.frame(a - w, b + w, foot, t + w, w, out, root, 1, L | R | T); return; }
  g.box(a - w, a, foot, t, root, out, 0.008, L | R);
  g.box(b, b + w, foot, t, root, out, 0.008, L | R);
  g.box(a - w, b + w, t, t + w, root, out, 0.008);
}

function wallPack(g: Tool, s: number, y: number, o: number) {
  if (g.lod > 1) return;
  g.use(paint(0x3a3632, SURF.metal)).box(s - 0.17, s + 0.17, y + 0.05, y + 0.2, o, o + 0.2, 0.02);
  g.use(G.warm).box(s - 0.14, s + 0.14, y - 0.08, y + 0.05, o, o + 0.16, 0.02, L | R | B);
}

const faceOf = (k: Seat) => k.face, rootOf = (k: Seat) => (k.door ? k.face : 0);


export type GarageKind = 'panel' | 'ribbed' | 'flush' | 'rollup' | 'glass' | 'carriage';
export interface GarageDoorOpts extends GarageOpts {
  kind?: GarageKind; width?: number; h?: number;
    recess?: number;
  frame?: Surf | false;
    windows?: boolean;
  lamp?: boolean; bollards?: boolean;
    apron?: number;
}

function curtain(g: Tool, a: number, b: number, y: number, t: number, d: number, kind: GarageKind, S: Surf, win: boolean) {
  const W = b - a, H = t - y, n = Math.max(3, Math.round(H / 0.55)), k = H / n;
  g.use(S);
  if (g.lod > 1) { g.front(a, b, y, t, d); return; }
  const lite = (p: number, q: number, u: number, v: number, o: number) => { g.use(G.glass).front(p, q, u, v, o); g.use(S); };
  switch (kind) {
    case 'rollup': {
      g.front(a, b, y, t, d, 0.8, 0.9);
      if (g.close) for (let v = y + 0.08; v + 0.1 < t; v += 0.1) {
        g.quad([a, v, d, b, v, d, b, v + 0.05, d + 0.018, a, v + 0.05, d + 0.018], 0, -0.3, 1, 0.8, 1);
        g.quad([a, v + 0.05, d + 0.018, b, v + 0.05, d + 0.018, b, v + 0.1, d, a, v + 0.1, d], 0, 0.3, 1, 1, 0.8);
      } else for (let v = y + 0.3; v < t - 0.1; v += g.hi ? 0.3 : 0.6) g.use(S, 0.8).front(a, b, v, v + 0.04, d + 0.012);
      g.use(S, 0.85);
      g.box(a, a + 0.08, y, t, d, d + 0.06, 0.005, R); g.box(b - 0.08, b, y, t, d, d + 0.06, 0.005, L);
      g.box(a, b, t - 0.4, t, d, d + 0.3, 0.03, L | R | B);
      g.use(G.dark).box(a + 0.08, b - 0.08, y, y + 0.08, d, d + 0.04, 0.005, T);
      return;
    }
    case 'glass': {
      const c = Math.max(2, Math.round(W / 0.9)), cw = W / c, m = 0.025;
      g.use(G.glass).front(a, b, y, t, d);
      g.use(S);
      for (let i = 0; i <= c; i++) g.post(clamp(a + i * cw, a + m, b - m), i % c ? m * 2 : m * 3, y, t, d + 0.035, d, 1, !g.hi);
      for (let i = 0; i <= n; i++) g.rail(clamp(y + i * k, y + 0.04, t - 0.04), i % n ? 0.06 : 0.09, a, b, d + 0.04, d, 1, !g.hi);
      return;
    }
    case 'carriage': {
      g.use(S, 0.85).front(a, b, y, t, d, 0.85, 1);
      g.use(S);
      const leaves = W > 3.6 ? 4 : 2, lw = W / leaves, st = 0.13, mid = y + H * 0.68;
      for (let i = 0; i < leaves; i++) {
        const p = a + i * lw, q = p + lw;
        g.frame(p, q, y, t, st, d + 0.03, d, 1, 15, 0.2, g.hi);
        g.rail(mid, st, p + st, q - st, d + 0.03, d);
        if (win) { lite(p + st, q - st, mid + st / 2, t - st, d + 0.01); g.post((p + q) / 2, 0.04, mid, t - st, d + 0.025, d, 1, true); }
        if (g.hi) g.bar([p + st, y + 0.2, d + 0.012], [q - st, mid - st / 2, d + 0.012], 0.02, 0.11);
        if (g.close) { g.use(G.black); const hs = i % 2 ? q - 0.5 : p + 0.02; for (const v of [y + 0.45, mid]) g.box(hs, hs + 0.48, v - 0.03, v + 0.03, d + 0.03, d + 0.045); g.use(S); }
      }
      return;
    }
    case 'panel': case 'ribbed': case 'flush': {
      g.use(S, 0.6).front(a, b, y, t, d);
      const gap = g.hi ? 0.012 : 0.025, c = Math.max(2, Math.round(W / (kind === 'panel' ? 0.7 : 1.1))), cw = W / c;
      for (let i = 0; i < n; i++) {
        const u = y + i * k + (i ? gap : 0), v = y + (i + 1) * k - gap, o = d + 0.025;
        g.use(S);
        if (g.hi) g.box(a, b, u, v, d, o, 0.008, B | T, 0.95); else g.front(a, b, u, v, o);
        if (win && i === n - 1) {
          for (let j = 0; j < c; j++) {
            const p = a + j * cw + 0.08, q = a + (j + 1) * cw - 0.08;
            lite(p, q, u + 0.1, v - 0.1, o + 0.008);
            if (g.close) g.frame(p - 0.03, q + 0.03, u + 0.07, v - 0.07, 0.03, o + 0.02, o);
          }
        } else if (kind === 'panel' && g.hi) {
          for (let j = 0; j < c; j++) {
            const p = a + j * cw + 0.08, q = a + (j + 1) * cw - 0.08;
            g.ring(p, q, u + 0.09, v - 0.09, o, 0.05, o + 0.015, false, 0.8, 1);
            g.front(p + 0.05, q - 0.05, u + 0.14, v - 0.14, o + 0.015);
          }
        } else if (kind === 'ribbed' && g.hi) for (let j = 1; j < 4; j++) g.rail(u + ((v - u) * j) / 4, 0.04, a, b, o + 0.012, o, 1, true);
      }
      if (g.hi) {
        g.use(G.rubber).front(a, b, y - 0.05, y + 0.04, d + 0.03);
        const c0 = (a + b) / 2;
        g.use(G.black).box(c0 - 0.12, c0 + 0.12, y + k * 1.5 - 0.02, y + k * 1.5 + 0.02, d + 0.04, d + 0.08);
      }
      return;
    }
    default: { const never: never = kind; return never; }
  }
}

const DOOR: Record<GarageKind, Surf> = { panel: paint(0xd8d5cc), ribbed: paint(0xb9b8b2), flush: paint(0x6e7072), rollup: paint(0xa4a7a8, SURF.metal), glass: paint(0x2c2e30, SURF.metal), carriage: paint(0x7a5a40, SURF.wood) };

export function garageDoor(h: Host | SiteKit, at: Spot, o: GarageDoorOpts = {}) {
  const k = seat(h, at, o, 3, 2.4), kind = o.kind ?? 'panel', S = o.surf ?? DOOR[kind], a = k.s - k.w / 2, b = k.s + k.w / 2, t = k.y + k.H, face = faceOf(k);
  const fr = o.frame === undefined ? (k.f.wall?.style.trim ?? G.white) : o.frame, apron = o.apron ?? 0;
  const ok = piece(k.h, [a, b, k.y, t, k.d, face + 0.2], o, (g) => {
    clearFor(k, o);
    curtain(g, a, b, k.y, t, k.d, kind, S, o.windows ?? (kind === 'carriage' || kind === 'panel'));
    if (k.d < face) g.use(G.concrete).flat(a, b, k.y, k.d, face);
    surround(g, a, b, k.y, t, k.d, face, fr || G.concrete, fr ? 0.1 : 0, k.d < face ? 0.02 : 0.07, rootOf(k));
    if (o.lamp) wallPack(g, k.s, t + 0.4, rootOf(k));
    if (apron > 0 && g.lod < 2) g.use(G.concrete).box(a - 0.3, b + 0.3, k.g - 0.4, k.y + 0.03, rootOf(k), face + apron, 0.01, L | R | T);
  }, undefined, k.own);
  if (o.bollards && (ok || (k.f.k.col && fits(k.f, a, b, k.y, t, k.own || !!o.over)))) for (const s of [a - 0.3, b + 0.3]) bollard(k.h, s, { o: (o.o ?? 0) + face, out: 0.35, y: o.y, over: true, solid: o.solid });
  return ok;
}


export interface DockOpts extends GarageDoorOpts {
    rise?: number;
    seal?: boolean;
    platform?: number;
}

export function loadingDock(h: Host | SiteKit, at: Spot, o: DockOpts = {}) {
  const k = seat(h, at, { rise: 1.2, ...o }, 2.8, 3), kind = o.kind ?? 'ribbed', S = o.surf ?? DOOR[kind], a = k.s - k.w / 2, b = k.s + k.w / 2, t = k.y + k.H, face = faceOf(k);
  const P = o.platform ?? 0, edge = face + P, rise = k.y - k.g, n = P ? Math.ceil(rise / 0.18) : 0, pa = a - 0.6, pb = b + 0.6, run = n * 0.28;
  return piece(k.h, [a - 0.4, b + 0.4, k.g, t + 0.4, k.d, edge + 0.3], o, (g) => {
    clearFor(k, o);
    curtain(g, a, b, k.y, t, k.d, kind, S, o.windows ?? false);
    surround(g, a, b, k.y + 0.3, t, k.d, face, G.steel, o.seal === false ? 0.1 : 0, 0.06, rootOf(k));
    if (k.d < face) g.use(G.concrete).flat(a, b, k.y, k.d, face);
    if (o.seal !== false && g.lod < 2) {
      g.use(G.rubber);
      g.box(a - 0.25, a + 0.05, k.y, t, rootOf(k), face + 0.28, 0.04); g.box(b - 0.05, b + 0.25, k.y, t, rootOf(k), face + 0.28, 0.04); g.box(a - 0.25, b + 0.25, t - 0.05, t + 0.35, rootOf(k), face + 0.28, 0.04);
      if (g.hi) { g.use(G.yellow); for (const s of [a - 0.1, b + 0.1]) g.front(s - 0.03, s + 0.03, k.y + 0.3, t - 0.3, face + 0.29); }
    }
    if (P) {
      g.use(G.concrete).box(pa, pb, k.g - 0.5, k.y, rootOf(k), edge, 0.01, L | R | T);
      for (let i = 1; i < n; i++) g.box(pb + (i - 1) * 0.28, pb + i * 0.28, k.g - 0.5, k.y - (rise * i) / n, face, face + Math.min(P, 1.2), 0, R | T);
      if (g.lod < 2) railOn(g, [[pb + run - 0.2, k.g + 0.1, face + Math.min(P, 1.2) - 0.05], [pb, k.y, face + Math.min(P, 1.2) - 0.05]], { kind: 'pipe', surf: G.yellow }, G.yellow);
    }
    if (rise > 0.5 && g.lod < 2) {
      g.use(G.steel, 0.7).box(k.s - 1, k.s + 1, k.y - 0.45, k.y, edge, edge + 0.02);
      g.use(G.rubber); for (const s of [a + 0.15, b - 0.15]) g.box(s - 0.13, s + 0.13, k.y - 0.5, k.y - 0.05, edge, edge + 0.14, 0.02);
    }
    if (o.lamp !== false) wallPack(g, k.s, t + 0.65, rootOf(k));
    if (g.hi) {
      g.use(G.black).box(b + 0.45, b + 0.65, k.y + 1.2, k.y + 1.6, rootOf(k), face + 0.12);
      g.use(paint(0xd03020, SURF.lamp)).disc(b + 0.55, k.y + 1.5, face + 0.12, face + 0.13, 0.06, 8);
      g.use(paint(0x2a8a40)).disc(b + 0.55, k.y + 1.3, face + 0.12, face + 0.13, 0.06, 8);
    }
  }, P ? (g) => {
    g.solid(pa, pb, k.g - 0.5, k.y, rootOf(k), edge);
    const w = face + Math.min(P, 1.2);
    g.quad([pb, k.y, face, pb, k.y, w, pb + run, k.g, w, pb + run, k.g, face], 0.5, 1, 0);
    g.face([[pb, k.g - 0.5, w], [pb + run, k.g - 0.5, w], [pb + run, k.g, w], [pb, k.y, w]], [0, 0, 1]);
  } : undefined, k.own);
}


export type ServiceKind = 'steel' | 'lite' | 'louvre' | 'pair';
export interface ServiceDoorOpts extends GarageOpts {
  kind?: ServiceKind; width?: number; h?: number; recess?: number;
    rise?: number;
  frame?: Surf;
    canopy?: number | boolean;
  lamp?: boolean; cast?: boolean;
    text?: string;
    reader?: boolean;
    flip?: boolean;
}

export function serviceDoor(h: Host | SiteKit, at: Spot, o: ServiceDoorOpts = {}) {
  const kind = o.kind ?? 'lite', k = seat(h, at, o, kind === 'pair' ? 1.8 : 0.95, 2.15), S = o.surf ?? paint(0x5d6266, SURF.metal), fr = o.frame ?? dim(S, 0.8);
  const a = k.s - k.w / 2, b = k.s + k.w / 2, t = k.y + k.H, face = faceOf(k), d = k.d, n = k.w > 1.4 ? 2 : 1, lw = k.w / n;
  const rise = k.door ? 0 : k.y - k.g, steps = rise > 0.12 ? Math.ceil(rise / 0.18) : 0, land = 1.1, out = land + Math.max(0, steps - 1) * 0.3;
  const hood = o.canopy === true ? 1.0 : o.canopy || 0, hy = t + 0.25;
  const ok = piece(k.h, [a, b, k.g, t, d, face + 0.2], o, (g) => {
    clearFor(k, o);
    g.use(S, 0.5).front(a, b, k.y, t, d);
    if (g.lod > 1) return;
    surround(g, a, b, k.y, t, d, face, fr, 0.07, d < face ? 0.02 : 0.06, rootOf(k));
    if (d < face) g.use(G.concrete).flat(a, b, k.y, d, face);
    for (let i = 0; i < n; i++) {
      const p = a + i * lw + 0.008, q = a + (i + 1) * lw - 0.008, L0 = d + 0.03, right = n === 2 ? i === 1 : !!o.flip, hx = right ? p + 0.1 : q - 0.1, hg = right ? q : p;
      g.use(S).box(p, q, k.y + 0.01, t - 0.01, d, L0, 0.006);
      if (kind === 'lite' || kind === 'pair') {
        const c = (p + q) / 2;
        g.use(G.glass).front(c - 0.16, c + 0.16, k.y + 1.25, k.y + 1.9, L0 + 0.006);
        if (g.hi) g.use(fr).frame(c - 0.2, c + 0.2, k.y + 1.21, k.y + 1.94, 0.04, L0 + 0.018, L0);
      }
      if (kind === 'louvre') {
        g.use(paint(dim(S, 0.7).c, SURF.louver)).front(p + 0.18, q - 0.18, k.y + 0.25, k.y + 0.75, L0 + 0.006);
        if (g.hi) g.use(fr).frame(p + 0.15, q - 0.15, k.y + 0.22, k.y + 0.78, 0.03, L0 + 0.015, L0);
      }
      if (!g.hi) continue;
      g.use(G.steel);
      if (kind !== 'louvre') g.front(p + 0.03, q - 0.03, k.y + 0.03, k.y + 0.28, L0 + 0.006);
      g.disc(hx, k.y + 1.0, L0, L0 + 0.012, 0.035, 10);
      g.bar([hx, k.y + 1.0, L0 + 0.06], [hx + (right ? 0.13 : -0.13), k.y + 1.0, L0 + 0.06], 0.022, 0.022, 1, true);
      g.bar([hx, k.y + 1.0, L0], [hx, k.y + 1.0, L0 + 0.06], 0.02);
      if (g.close) {
        g.disc(hx, k.y + 1.16, L0, L0 + 0.012, 0.025, 8);
        for (const v of [0.3, 1.1, 1.9]) g.cyl(hg, L0, k.y + v - 0.06, k.y + v + 0.06, 0.012, 6);
        const c0 = right ? q - 0.45 : p + 0.1;
        g.use(G.steel, 0.8).box(c0, c0 + 0.35, t - 0.14, t - 0.07, L0, L0 + 0.06);
      }
    }
    if (o.reader && g.hi) g.use(G.dark).box(b + 0.25, b + 0.35, k.y + 1.05, k.y + 1.2, rootOf(k), rootOf(k) + 0.03);
    if (o.lamp !== false) {
      if (hood) g.use(G.warm).flat(k.s - 0.15, k.s + 0.15, hy - 0.01, face + hood / 2 - 0.1, face + hood / 2 + 0.1, -1);
      else wallPack(g, k.s, t + 0.35, rootOf(k));
    }
    if (hood) {
      g.use(fr).box(a - 0.4, b + 0.4, hy, hy + 0.12, rootOf(k), face + hood);
      if (g.hi) for (const s of [a - 0.3, b + 0.3]) g.bar([s, hy + 0.1, face + hood - 0.1], [s, hy + 0.8, rootOf(k)], 0.025);
    }
    if (!k.door) {
      g.use(G.concrete);
      if (steps) {
        g.box(a - 0.35, b + 0.35, k.g - 0.5, k.y, rootOf(k), face + land, 0.01, L | R | T);
        for (let i = 1; i < steps; i++) g.box(a - 0.35, b + 0.35, k.g - 0.5, k.y - (rise * i) / steps, face + land + (i - 1) * 0.3, face + land + i * 0.3, 0.01, L | R | T);
        if (steps >= 3) for (const s of [a - 0.3, b + 0.3]) railOn(g, [[s, k.y, face + 0.1], [s, k.y, face + land], [s, k.g + rise / steps, face + out - 0.1]], { kind: 'pipe', surf: G.black }, G.black);
      } else g.box(a - 0.25, b + 0.25, k.g - 0.4, k.y + 0.04, rootOf(k), face + 0.9, 0.01, L | R | T);
    }
  }, steps ? (g) => {
    g.solid(a - 0.35, b + 0.35, k.g - 0.5, k.y, rootOf(k), face + land);
    if (steps > 1) {
      g.ramp(a - 0.35, b + 0.35, k.y, k.g, face + land, face + out + 0.3);
      for (const [s, sg] of [[a - 0.35, -1], [b + 0.35, 1]]) g.face([[s, k.g - 0.5, face + land], [s, k.g - 0.5, face + out + 0.3], [s, k.g, face + out + 0.3], [s, k.y, face + land]], [sg, 0, 0]);
    }
  } : undefined, k.own);
  if (ok) {
    if (o.text) label(k.f, o.text, n === 2 ? a + lw / 2 : k.s, k.y + (kind === 'lite' || kind === 'pair' ? 1.13 : 1.55), (o.o ?? 0) + d + 0.045, Math.min(0.5, lw - 0.3), 0.14, 0x222222, 0xe8e6e0);
    if (o.cast && o.lamp !== false) cast(k.f, k.s, t + 0.2, (o.o ?? 0) + face + 0.8, 0xffd29a, 1, 7);
  }
  return ok;
}


export interface EnclosureOpts extends GarageOpts {
  width?: number; depth?: number; h?: number;
  gate?: GateKind; gateSurf?: Surf;
    open?: number;
    out?: number;
}

export function enclosure(h: Host, s: number, o: EnclosureOpts = {}) {
  const f = hostOf(h), W = o.width ?? 3.8, D = o.depth ?? 3, H = o.h ?? 1.9, d0 = o.out ?? 0, d1 = d0 + D, a = s - W / 2, b = s + W / 2, th = 0.2;
  const y = o.y ?? groundOf(f, s, d0 + D / 2 + (o.o ?? 0)), S = o.surf ?? paint(0xa8a294, SURF.block), GS = o.gateSurf ?? paint(0x3d4a40, SURF.metal), open = o.open ?? 0;
  const walls: [number, number, number, number][] = [[a, b, d0, d0 + th], [a, a + th, d0 + th, d1], [b - th, b, d0 + th, d1]];
  const ok = piece(h, [a, b, y, y + H, d0, d1], o, (g) => {
    g.use(S);
    for (const [p, q, u, v] of walls) g.solidBox(p, q, y - 0.5, y + H, u, v, 1, 1, 0);
    if (g.lod > 1) { g.use(GS).front(a + th, b - th, y, y + H - 0.1, d1 - 0.05); return; }
    g.use(G.concrete, 1.1);
    g.solidBox(a - 0.03, b + 0.03, y + H, y + H + 0.08, d0 - 0.03, d0 + th + 0.03);
    for (const p of [a, b - th]) g.solidBox(p - 0.03, p + th + 0.03, y + H, y + H + 0.08, d0 + th + 0.03, d1 + 0.03);
    g.use(G.concrete).solidBox(a + th, b - th, y - 0.4, y + 0.06, d0 + th, d1 + 0.6, 1, 1, 0);
  }, (g) => { for (const [p, q, u, v] of walls) g.solid(p, q, y - 0.5, y + H, u, v); });
  if (!ok && (!f.k.col || o.solid === false || !fits(f, a, b, y, y + H, !!o.over))) return false;
  if (!f.k.col && level(f) > 1) return true;
  const len = (W - 2 * th) / 2, t = open * 1.6, gd = d1 - 0.08 + (o.o ?? 0);
  for (const [p, sg] of [[a + th, 1], [b - th, -1]]) piece(turned(f, p, gd, sg * Math.cos(t), Math.sin(t)), [0, len, y, y + H, 0, 0], { solid: o.solid },
    (g) => leaf(g, 0.03, len - 0.02, y + 0.15, y + H - 0.08, o.gate ?? 'panel', GS), (g) => g.solid(0, len, y - 0.5, y + H, -0.05, 0.05));
  return true;
}
