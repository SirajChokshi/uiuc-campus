
import type { Shop } from '../fittings.ts';
import { SURF, type MeshBuf, type P3, type Surf } from '../mesh.ts';
import type { Detail, Door, Model } from '../model.ts';
import type { Edge } from '../poly.ts';
import { MODE, type Style, type Win } from '../style.ts';
import { ALL, B, L, R, T, paint, type Brush, type Profile } from './mf-parts-core.ts';
import type { KitWall } from './mf-site-kit.ts';
import { BRASS, Joinery, NICKEL, SADDLE, bead, isWood, leaf, leafLook, lean, meeting, muntins, panel, threshold, type DoorKind, type Glaze, type Handle, type LeafLook, type Lights, type Tier } from './mf-craft-doors-leaf.ts';

export type { DoorKind, Handle, Lights, Tier };
export type Finish = number | Surf;

export interface DoorHost extends Shop { model: Model; detail: Detail; close?: boolean; kit?: { id(key: string, w: Win): number } }
export interface DoorSpot { s0: number; s1: number; y0: number; y1: number; floor?: number; o?: number }
export interface EdgeSpot extends DoorSpot { e: Edge; base?: number }

export interface DoorFit {
    s0: number; s1: number; y0: number; y1: number; floor: number; o: number;
    s: number; a: number; b: number; head: number;
    glass: number;
    fixed: [number, number][];
}

export interface TransomOpts {
    h?: number;
    lights?: number;
  rows?: number;
    grille?: boolean | Finish;
    whole?: boolean;
}

export interface DoorOpts {
  kind?: DoorKind;
    color?: Finish;
    frame?: Finish;
    leaves?: number;
    width?: number; height?: number;
    at?: number;
    layout?: Tier[];
    lights?: Lights;
    stile?: number; bottom?: number; rail?: number;
    flat?: boolean;
  handle?: Handle; metal?: Finish;
    latch?: 'left' | 'right';
  kick?: boolean | Finish;
    mid?: number;
  closer?: boolean;
    sidelights?: number | [number, number];
    sideRows?: number;
    base?: number;
  baseColor?: Finish;
    run?: [number, number];
    bay?: number;
  transom?: number | TransomOpts;
    inside?: boolean;
    frameW?: number; depth?: number;
    casing?: 'none' | 'plain' | 'moulded' | 'cap';
  casingColor?: Finish; casingW?: number;
  threshold?: boolean | Finish;
    o?: number;
    keep?: boolean;
    over?: boolean;
  solid?: boolean;
}

const fin = (f: Finish | undefined, d: Surf): Surf => (f === undefined ? d : typeof f === 'number' ? paint(f) : f);
const extra = (f: boolean | Finish | undefined, d: Surf | null, on: Surf): Surf | null => (f === undefined ? d : f === false ? null : f === true ? on : fin(f, on));
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

const COLOR: Record<DoorKind, number> = { panel: 0x5a3424, glazed: 0x7a4a2a, toplight: 0xa86c34, french: 0xe4e0d6, storefront: 0x3d4044, steel: 0x6f6a62 };
const kindOf = (d: Door | undefined): DoorKind => (!d ? 'panel' : d.leaf === 'wood' ? 'panel' : d.leaf === 'glazed_wood' ? 'glazed' : d.leaf === 'metal' ? 'steel' : 'storefront');

function jambOf(d: Door): [number, number] {
  switch (d.kind) {
    case 'store': return [0.1, d.src?.treatment === 'recessed' ? 0.4 : 0.16];
    case 'flush': case 'stoop': return [0.12, 0.18];
    case 'awning': return [0.1, 0.16];
    case 'canopy': return [0.1, 0.2];
    case 'porch': return [0.12, 0.15];
    case 'portico': return [0.3, 0.25];
    default: return [0, 0];
  }
}

export function hideGeneratedDoor(k: DoorHost, d: Door, reach = 0) {
  if (k.col || k.lod > 1 || d.leaf === 'overhead' || d.leaf === 'open') return;
  const m = k.m, f = m.f, c = m.c, idx = m.idx, e = d.wall.e, seat = d.seat ?? 0, E = 0.012;
  const [jw, jd] = jambOf(d), a = d.s - d.w / 2, b = d.s + d.w / 2, y = d.ground + d.rise, top = y + d.h;
  const cx = e.a[0] + e.tx * d.s, cz = e.a[1] + e.tz * d.s, far = d.w / 2 + 1.5 + reach;
  const S = (i: number) => (f[i] - e.a[0]) * e.tx + (f[i + 2] - e.a[1]) * e.tz;
  const O = (i: number) => (f[i] - e.a[0]) * e.nx + (f[i + 2] - e.a[1]) * e.nz - seat;
  const within = (p: number, q: number, r: number, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) => {
    for (const i of [p, q, r]) { const s = S(i), o = O(i), h = f[i + 1]; if (s < s0 - E || s > s1 + E || h < y0 - E || h > y1 + E || o < o0 - E || o > o1 + E) return false; }
    return true;
  };
  const slab = d.rise < 0.08 && d.kind !== 'porch' && k.lod === 0;
  for (let t = m.ni - 3, stop = Math.max(0, m.ni - 400000); t >= stop; t -= 3) {
    const v = idx[t], p = v * 10;
    if (Math.abs(f[p] - cx) > far || Math.abs(f[p + 2] - cz) > far || f[p + 1] < y - 1.1 || f[p + 1] > top + 0.5) continue;
    const q = idx[t + 1] * 10, r = idx[t + 2] * 10, j = v * 4, sf = c[j + 3], rgb = (c[j] << 16) | (c[j + 1] << 8) | c[j + 2];
    let drop = within(p, q, r, a, b, y, top, 0.1, 0.175);
    if (!drop && jw && Math.max(O(p), O(q), O(r)) > 0.03 && within(p, q, r, a - jw, b + jw, y, top + jw, 0, jd)) drop = true;
    if (!drop && reach > 0 && (sf === SURF.lamp || (sf === SURF.metal && rgb === 0x2e3033)) && within(p, q, r, a - reach, b + reach, y + 1.7, y + 2.7, 0, 0.3)) drop = true;
    if (drop) { idx[t + 1] = idx[t + 2] = v; continue; }
    if (slab && sf === SURF.concrete && rgb === 0xa8a49b && within(p, q, r, a - 0.3, b + 0.3, y - 1, y + 0.06, 0, 0.6)) {
      for (const i of [p, q, r]) if (f[i + 1] > y) f[i + 1] = y - 0.005;
    }
  }
}

function doorsOn(model: Model, e: Edge) {
  const out: { d: Door; s: number; o: number }[] = [];
  for (const d of model.doors ?? []) {
    const g = d.wall.e;
    if (g.nx * e.nx + g.nz * e.nz < 0.98) continue;
    const x = g.a[0] + g.tx * d.s - e.a[0], z = g.a[1] + g.tz * d.s - e.a[1], o = x * e.nx + z * e.nz + (d.seat ?? 0);
    if (Math.abs(o) < 3) out.push({ d, s: x * e.tx + z * e.tz, o });
  }
  return out;
}

const bucket = (v: number) => (v < 0.45 ? 0.35 : v < 0.9 ? 0.65 : v < 1.5 ? 1.2 : v < 2.6 ? 2 : 3.2);

function glazer(k: DoorHost, m: MeshBuf, e: Edge, base: number, off: number, like: Win): Glaze {
  return (s0, s1, y0, y1, o, frame, lights) => {
    if (s1 - s0 < 0.02 || y1 - y0 < 0.02) return;
    const out = o + off || 1e-4, Y0 = y0 + base, Y1 = y1 + base;
    if (!k.kit) { k.pane(e, s0, s1, Y0, Y1, out, { ...like, frame }, MODE.punched); m.style = m.bay = 0; return; }
    const w = bucket(s1 - s0), h = bucket(y1 - y0), cols = Math.min(8, lights?.[0] ?? 1), rows = Math.min(6, lights?.[1] ?? 1);
    const fr = lights ? frame : 0x2a2c2e, fw = lights ? 0.04 : 0.012, room = like.room;
    const id = k.kit.id(`craft-door|${w}|${h}|${fr}|${cols}|${rows}|${room}`, { mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.02, cols, rows, trim: fr, trimBits: 0, frame: fr, frameW: fw, seed: 3, lit: 0.9, room, band: 0, glass: 0x2e3a40, group: 1, shutter: 0, accent: 0, lift: h < 1.6 ? 0.9 : 0.25 });
    if (!id) { k.pane(e, s0, s1, Y0, Y1, out, { ...like, frame }, MODE.punched); m.style = m.bay = 0; return; }
    m.paint({ c: fr, s: SURF.plain }, id, w);
    const ax = e.a[0] + e.tx * s0 + e.nx * out, az = e.a[1] + e.tz * s0 + e.nz * out, bx = e.a[0] + e.tx * s1 + e.nx * out, bz = e.a[1] + e.tz * s1 + e.nz * out;
    m.q(m.v(ax, Y0, az, e.nx, 0, e.nz, 0, 0), m.v(bx, Y0, bz, e.nx, 0, e.nz, w, 0), m.v(bx, Y1, bz, e.nx, 0, e.nz, w, h), m.v(ax, Y1, az, e.nx, 0, e.nz, 0, h));
    m.style = m.bay = 0;
  };
}

const brush = new Joinery();

export function craftDoor(w: KitWall, d: DoorSpot, o?: DoorOpts): DoorFit | null;
export function craftDoor(k: DoorHost, d: Door | EdgeSpot, o?: DoorOpts): DoorFit | null;
export function craftDoor(on: KitWall | DoorHost, d: DoorSpot | Door | EdgeSpot, o: DoorOpts = {}): DoorFit | null {
  const wall = 'custom' in on ? on : null, k: DoorHost = wall ? wall.kit : (on as DoorHost);
  let e: Edge, base = k.model.base, spot: DoorSpot, gen: Door | undefined;
  if ('wall' in d) {
    gen = d; e = d.wall.e;
    const fl = d.ground + d.rise - base;
    spot = { s0: d.s - d.w / 2, s1: d.s + d.w / 2, y0: fl, y1: fl + d.h, o: d.seat ?? 0 };
  } else {
    spot = d;
    if (wall) e = wall.raw.e;
    else { e = (d as EdgeSpot).e; base = (d as EdgeSpot).base ?? base; }
  }
  const floor = spot.floor ?? spot.y0, off = o.o ?? spot.o ?? 0;
  if (![spot.s0, spot.s1, floor, spot.y1, off].every(Number.isFinite) || spot.s1 - spot.s0 < 0.4 || spot.y1 - floor < 1) return null;

  const near = doorsOn(k.model, e).filter((n) => Math.abs(n.o - off) < 1.5 && Math.abs(n.d.ground + n.d.rise - base - floor) < 1);
  const mid0 = (spot.s0 + spot.s1) / 2;
  gen ??= near.find((n) => Math.abs(n.s - mid0) < Math.max(0.3, n.d.w / 2))?.d;

  const kind = o.kind ?? kindOf(gen), wood = isWood(kind), alu = kind === 'storefront';
  const own = gen && kindOf(gen) === kind ? gen.color : COLOR[kind];
  const surf = fin(o.color, paint(own));
  const frame = fin(o.frame, wood ? paint(0xe2ded3) : surf);
  const fw = o.frameW ?? (alu ? 0.06 : wood ? 0.08 : 0.06), mw = alu ? Math.max(fw, 0.06) : wood ? 0.1 : fw;
  const bar = alu ? Math.max(fw, 0.07) : 0.1;
  const tr: TransomOpts | null = o.transom === undefined || o.transom === 0 ? null : typeof o.transom === 'number' ? { h: o.transom } : o.transom;
  const th = tr ? tr.h ?? 0.5 : 0;
  let [sl, sr] = o.sidelights === undefined ? [0, 0] : typeof o.sidelights === 'number' ? [o.sidelights, o.sidelights] : o.sidelights;

  let W = o.width ?? spot.s1 - spot.s0, H = o.height ?? spot.y1 - floor - (gen?.kind === 'arch' && !('wall' in d) && wall ? gen.w / 2 : 0), c = o.at ?? mid0;
  if (o.inside) {
    const room = spot.s1 - spot.s0 - 2 * fw - (sl > 0 ? sl + mw : 0) - (sr > 0 ? sr + mw : 0);
    W = o.width ?? room;
    H = o.height ?? H - fw - (tr ? th + bar : 0);
    if (o.at === undefined) c = spot.s0 + fw + (sl > 0 ? sl + mw : 0) + room / 2;
  }
  if (W < 0.4 || H < 1) return null;
  if (o.run) {
    c = clamp(c, o.run[0] + fw + W / 2, o.run[1] - fw - W / 2);
    sl = c - W / 2 - mw - (o.run[0] + fw); sr = o.run[1] - fw - (c + W / 2 + mw);
    if (sl < 0.12) sl = 0;
    if (sr < 0.12) sr = 0;
  }
  const a = c - W / 2, b = c + W / 2, head = floor + H;
  const L0 = sl > 0 ? a - mw - sl : a, R0 = sr > 0 ? b + mw + sr : b;
  const t0 = head + bar, t1 = tr ? t0 + th : head;
  let X0 = L0 - fw, X1 = R0 + fw;
  if (o.run) { X0 = Math.min(X0, o.run[0]); X1 = Math.max(X1, o.run[1]); }
  const top = t1 + fw;

  const n = Math.max(1, Math.round(o.leaves ?? (W < 1.45 ? 1 : Math.max(2, 2 * Math.round(W / 2.2))))), lw = W / n;
  const look = leafLook(kind, lw);
  let tiers = o.layout ?? look.tiers;
  if (o.lights) tiers = kind === 'steel' && !o.layout ? [{ h: 0.35, glass: o.lights }, { h: 0.65, flush: true }] : tiers.map((t) => (t.glass ? { ...t, glass: o.lights } : t));
  const metal = fin(o.metal, look.metal);
  const K: LeafLook = { ...look, surf, tiers, metal, stile: o.stile ?? look.stile, bottom: o.bottom ?? look.bottom, rail: o.rail ?? look.rail, flat: o.flat ?? look.flat,
    handle: o.handle ?? look.handle, kick: extra(o.kick, kind === 'steel' ? NICKEL : null, wood ? BRASS : NICKEL), mid: o.mid ?? 0, closer: o.closer ?? false };

  const G = 0.015, F = wood ? 0.065 : 0.05, D = Math.max(F + 0.02, o.depth ?? (alu ? 0.1 : wood ? 0.12 : 0.09));
  const sill = o.base ?? (alu ? 0.12 : 0.45), solidBase = fin(o.baseColor, frame);
  const pitch = o.bay ?? 1.4;
  const fixed: [number, number][] = [];
  const split = (p: number, q: number) => {
    const cnt = o.run ? Math.max(1, Math.round((q - p) / pitch)) : 1, cw = (q - p - mw * (cnt - 1)) / cnt, res: [number, number][] = [];
    for (let i = 0; i < cnt; i++) res.push([p + i * (cw + mw), p + i * (cw + mw) + cw]);
    return res;
  };
  const left = sl > 0 ? split(L0, a - mw) : [], right = sr > 0 ? split(b + mw, R0) : [];
  fixed.push(...left, ...right);

  const casing = o.casing ?? 'none', cw = casing === 'none' ? 0 : o.casingW ?? (casing === 'plain' ? 0.09 : 0.12);
  const fit: DoorFit = { s0: X0, s1: X1, y0: floor, y1: top, floor, o: off, s: c, a, b, head, glass: off + G, fixed };
  if (wall && !o.over && wall.storefronts.some((f) => f.s0 < X1 && f.s1 > X0 && f.y0 < top && f.y1 > floor)) return null;

  const emit = (draw: (m: MeshBuf) => void) => {
    if (wall) return wall.custom(X0 - cw, X1 + cw, floor, top + cw, off, off + D + 0.1, { over: true, solid: true }, draw);
    draw(k.col ?? k.m); return true;
  };
  if (k.col) {
    if (o.solid === false) return null;
    return emit((m) => m.wall(e, X0, X1, floor + base, top + base, 0, 0, off + F)) ? fit : null;
  }

  if (!o.keep) for (const nb of near) {
    const hw = nb.d.w / 2;
    if (nb.d === gen || (nb.s + hw > X0 && nb.s - hw < X1)) hideGeneratedDoor(k, nb.d, Math.max(X1 - (nb.s + hw), nb.s - hw - X0, 0) + cw + 0.25);
  }
  const style: Style = gen?.wall.style ?? wall?.raw.style ?? k.detail.style;

  const ok = emit((m) => {
    const g = brush;
    g.on(m, e); g.base = base; g.off = off; g.col = false;
    g.lod = k.lod > 0 ? Math.min(2, k.lod) : k.fine ? 0 : 1; g.hi = g.lod === 0; g.close = g.hi && k.close === true;
    m.style = m.bay = 0;
    const glaze = glazer(k, m, e, base, off, style.win);

    if (g.lod > 1) {
      if (alu || o.run) { glaze(X0, X1, floor, top, 0.04, frame.c, [Math.max(1, n + fixed.length), 1]); return; }
      g.use(frame).front(X0 - cw, X1 + cw, floor, top + cw, 0.03);
      g.use(surf).front(a, b, floor, head, 0.05);
      return;
    }

    const saddle = extra(o.threshold, wood ? paint(0xb9b2a4, SURF.dressed) : SADDLE, SADDLE);
    const foot = floor + (saddle && g.hi ? 0.035 : 0);
    for (let i = 0; i < n; i++) {
      const latch = n === 1 ? (o.latch === 'left' ? -1 : 1) : i % 2 ? -1 : 1;
      leaf(g, glaze, K, a + i * lw, a + (i + 1) * lw, foot, head, F, G, latch, floor);
      if (i) meeting(g, K, a + i * lw, foot, head, F);
    }
    if (saddle) threshold(g, a, b, floor, 0, D + 0.1, saddle);

    const member = (p: number, q: number, lo: number, hi: number, sides: number, d = D) => {
      g.use(frame);
      if (g.hi) g.block(p, q, lo, hi, 0, d, 0, 1, sides, 0.65); else g.front(p, q, lo, hi, F + 0.012);
    };
    const outer = casing === 'none' ? L | R : 0;
    member(X0, L0, floor, t1, R | (outer & L));
    member(R0, X1, floor, t1, L | (outer & R));
    member(X0, X1, t1, top, B | (casing === 'none' ? T | L | R : 0));
    const cells = [...left, [a, b] as [number, number], ...right];
    for (let i = 1; i < cells.length; i++) member(cells[i - 1][1], cells[i][0], floor, tr && !tr.whole ? t1 : head, L | R);
    if (tr) {
      if (tr.whole) member(L0, R0, head, t0, B | T);
      else for (const [p, q] of cells) member(p, q, head, t0, B | T);
    }
    if (g.hi) g.paint(0x151515).ring(a, b, foot, head, F + 0.003, 0.015, F + 0.003, true, 1, 1, L | R);

    const sash = (p: number, q: number, lo: number, hi: number, lights: Lights) => {
      if (!g.hi) { glaze(p, q, lo, hi, F, frame.c, lights); return; }
      const w = wood ? Math.min(0.055, (q - p) * 0.15) : 0;
      glaze(p + w, q - w, lo + w, hi - w, G, frame.c);
      g.use(frame);
      if (w) { g.frame(p, q, lo, hi, w, F, G, 0.92, ALL, w, false); bead(g, p + w, q - w, lo + w, hi - w, F, G, true); }
      muntins(g, p + w, q - w, lo + w, hi - w, lights, G, G + 0.03, wood ? 0.03 : 0.045);
    };

    for (const [p, q] of fixed) {
      const lo = floor + clamp(sill, 0.04, H * 0.6);
      g.use(solidBase);
      if (wood && sill > 0.3 && g.hi) {
        const r = Math.min(0.06, (q - p) * 0.15);
        g.ring(p, q, floor, lo, F, r, F, true, 0.92, 0.92);
        panel(g, p + r, q - r, floor + r, lo - r, F, K.flat, solidBase);
      } else if (g.hi) g.block(p, q, floor, lo, 0, alu && sill <= 0.15 ? D : F, 0, 0.95, T, 0.7);
      else g.front(p, q, floor, lo, F);
      if (alu && sill > 0.15) member(p, q, lo - 0.05, lo, T);
      const up = lo;
      sash(p, q, up, head, [1, o.sideRows ?? (wood && kind !== 'toplight' ? Math.max(2, Math.round((head - up) / 0.45)) : 1)]);
    }

    if (tr) {
      const spans: [number, number][] = tr.whole ? [[L0, R0]] : cells;
      for (const [p, q] of spans) {
        const across = tr.lights ?? (wood && !tr.grille ? Math.max(1, Math.round((q - p) / 0.32)) : alu && p === a && q === b && n > 2 ? n : 1);
        sash(p, q, t0, t1, [across, tr.rows ?? 1]);
        if (tr.grille && g.hi && q - p > (t1 - t0) * 1.4) { lean(g, false); grille(g, p, q, t0, t1, G + 0.05, tr.grille === true ? paint(0x232425, SURF.metal) : fin(tr.grille, NICKEL)); lean(g, true); }
      }
    }

    if (casing !== 'none') trim(g, casing, X0, X1, floor, top, cw, D, fin(o.casingColor, frame));
  });
  return ok ? fit : null;
}

function grille(g: Brush, p: number, q: number, lo: number, hi: number, o: number, s: Surf) {
  const c = (p + q) / 2, y = (lo + hi) / 2, rx = Math.min((hi - lo) * 0.36, (q - p) * 0.2), ry = (hi - lo) * 0.34, r = 0.009;
  g.use(s);
  const ring: P3[] = [], N = g.close ? 16 : 8;
  for (let i = 0; i <= N; i++) { const t = (i / N) * Math.PI * 2; ring.push([c + Math.cos(t) * rx, y + Math.sin(t) * ry, o]); }
  g.tube(ring, r, 4, false);
  const seg = (x0: number, y0: number, x1: number, y1: number) => g.tube([[x0, y0, o], [x1, y1, o]], r, 4, false);
  for (const [x, d] of [[p, -1], [q, 1]]) {
    seg(c + d * rx, y, x, lo); seg(c + d * rx, y, x, hi);
    if (g.close) { const m = (c + d * rx + x) / 2; seg(m, y + (y - lo) * 0.5, x, y); seg(m, y - (y - lo) * 0.5, x, y); }
  }
}

function trim(g: Brush, kind: 'plain' | 'moulded' | 'cap', x0: number, x1: number, y0: number, y1: number, w: number, D: number, s: Surf) {
  const path: [number, number][] = [[x0, y0], [x0, y1], [x1, y1], [x1, y0]], d = D + 0.03;
  g.use(s);
  if (!g.hi) g.ring(x0 - w, x1 + w, y0, y1 + w, 0.09, w, 0.09, true, 1, 1, L | R | T, 1, 0);
  else {
    const sec: Profile = kind === 'plain' ? [[0, D - 0.01], [0, d], [w, d], [w, 0]]
      : [[0, D - 0.01], [0, d], [w * 0.3, d], [w, d + 0.035], [w, 0]];
    g.frameOn(path, sec);
  }
  if (kind !== 'cap') return;
  const y = y1 + w, e = w + 0.01;
  if (!g.hi) { g.front(x0 - e - 0.04, x1 + e + 0.04, y, y + 0.2, 0.1); return; }
  g.block(x0 - e, x1 + e, y, y + 0.13, 0, d + 0.02, 0, 0.97, L | R | B, 0.7);
  g.wrap(x0 - e, x1 + e, d + 0.02, [[0, y + 0.13], [0.03, y + 0.16], [0.07, y + 0.17], [0.07, y + 0.22], [0, y + 0.23]]);
  g.quad([x0 - e, y + 0.23, d + 0.02, x1 + e, y + 0.23, d + 0.02, x1 + e, y + 0.23, 0, x0 - e, y + 0.23, 0], 0, 1, 0);
}
