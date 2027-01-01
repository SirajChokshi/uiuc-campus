
import type { XZ } from '../../../core/data.ts';
import { layFacade } from '../build.ts';
import type { CastLight } from './mf-site-lights.ts';
import { outside, union } from '../carve.ts';
import { MeshBuf, SURF, at, edgeAB, shade, type P3, type Surf } from '../mesh.ts';
import { compass, compassOf, inMass, type Detail, type Door, type Ids, type Mass, type Model, type Wall } from '../model.ts';
import { takenOn } from '../named.ts';
import { storeyLines } from '../place.ts';
import { areaCentroid, edgesOf, normalize, triangulate, type Edge } from '../poly.ts';
import type { MassSite, Site } from '../sites/_api.ts';
import { MODE, ROOM, material, parseColor, surfacesIn, within, type Style, type Win } from '../style.ts';
import { standIn } from './mf-standin.ts';
import { inSteps, runDraw, startDraw, type Steps } from '../sites/_steps.ts';

export type { Surf, XZ, P3 };
export type Side = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW' | 'front' | 'back';
export interface Rect { s0: number; s1: number; y0: number; y1: number }
export interface Opts {
  solid?: boolean;
  over?: boolean;
  under?: boolean;
  back?: boolean;
  split?: boolean;
}
export interface PaneOpts extends Opts {
  frame?: string;
  shape?: 'punched' | 'arched' | 'pointed' | 'round';
  room?: keyof typeof ROOM;
}

export const CAPS = [240000, 48000, 3600];
const REACH = 2.5, TOL = 0.01;

const warned = new Set<string>();
function warn(id: string, what: string, more = '') {
  const env = (import.meta as { env?: { DEV?: boolean } }).env;
  if (env && !env.DEV) return;
  const key = `${id}|${what}`;
  if (warned.has(key)) return;
  warned.add(key);
  console.warn(`site ${id}: ${what}${more ? ` (${more})` : ''}`);
}
const r1 = (v: number) => Math.round(v * 100) / 100;

class Run {
  readonly model: Model;
  readonly shop: MassSite;
  readonly out: MeshBuf;
  readonly solidOnly: boolean;
  readonly cap: number;
  readonly start: number;
  full = false;
  walls: KitWall[] = [];
  constructor(shop: MassSite) {
    this.shop = shop; this.model = shop.model;
    this.solidOnly = !!shop.col; this.out = shop.col ?? shop.m;
    this.cap = CAPS[Math.min(2, Math.max(0, shop.lod))]; this.start = this.out.ni;
  }
  get used() { return (this.out.ni - this.start) / 3; }
  up(y: number) { return y - this.model.base; }

  put(surf: Surf | null, o: Opts | undefined, draw: (b: MeshBuf) => void, gr = 0): boolean {
    if (this.full || (this.solidOnly && !o?.solid)) return false;
    const b = this.out, nv = b.nv, ni = b.ni;
    if (surf) b.paint(surf, 0, gr);
    draw(b);
    if (this.used > this.cap) {
      b.nv = nv; b.ni = ni; this.full = true;
      warn(this.model.id, `over the cap of ${this.cap} triangles at lod ${this.shop.lod}; later pieces dropped`);
      return false;
    }
    return true;
  }

  freeInWorld(pts: XZ[], y0: number, y1: number, o: Opts | undefined) {
    if (o?.over || (this.solidOnly && !o?.solid)) return true;
    for (const w of this.walls) {
      if (!w.keep.length) continue;
      const e = w.raw.e;
      let s0 = Infinity, s1 = -Infinity, o0 = Infinity, o1 = -Infinity;
      for (const [x, z] of pts) {
        const s = (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz, d = (x - e.a[0]) * e.nx + (z - e.a[1]) * e.nz;
        s0 = Math.min(s0, s); s1 = Math.max(s1, s); o0 = Math.min(o0, d); o1 = Math.max(o1, d);
      }
      if (o1 > TOL && !w.free(s0, s1, y0, y1, o0, o1, o)) return false;
    }
    return true;
  }
}


export interface KitWindow extends Rect {
  s: number; bay: number;
  floor: number;
  o: number;
}

class Probe extends MeshBuf {
  readonly e: Edge; readonly wins: (Win | undefined)[]; readonly base: number; readonly found: KitWindow[] = [];
  constructor(e: Edge, wins: (Win | undefined)[], base: number) { super(256); this.e = e; this.wins = wins; this.base = base; }
  override wall(e: Edge, s0: number, s1: number, y0: number, y1: number, u0: number, v0: number, o = 0, y1b = y1, y0b = y0) {
    if (!this.style) return;
    if (this.cuts?.e === e && this.cuts.list.some((k) => k.s0 < s1 - 1e-4 && k.s1 > s0 + 1e-4 && k.y0 < y1 - 1e-4 && k.y1 > y0 + 1e-4)) {
      this.nv = this.ni = 0;
      super.wall(e, s0, s1, y0, y1, u0, v0, o, y1b, y0b);
      const f = this.f, along = (k: number) => (f[k] - e.a[0]) * e.tx + (f[k + 2] - e.a[1]) * e.tz;
      for (let i = 0; i + 3 < this.nv; i += 4) { const A = i * 10, B = A + 20; this.keep(e, along(A), along(B), f[A + 1], f[B + 1], f[A + 6], f[A + 7], o, f[A + 9], f[A + 8]); }
      return;
    }
    this.keep(e, s0, s1, y0, y1, u0, v0, o, this.style, this.bay);
  }
  private keep(e: Edge, s0: number, s1: number, y0: number, y1: number, u0: number, v0: number, off: number, id: number, bw: number) {
    const E = this.e, w = this.wins[id];
    if (!w || !(bw > 0) || !(w.floorH > 0.1) || w.mode === MODE.none || w.mode === MODE.parking || e.tx * E.tx + e.tz * E.tz < 0.95) return;
    const dx = e.a[0] - E.a[0], dz = e.a[1] - E.a[1], shift = dx * E.tx + dz * E.tz, o = off + dx * E.nx + dz * E.nz;
    const half = (w.mode === MODE.ribbon || w.mode === MODE.curtain) && w.lift !== -2 ? bw / 2 : Math.min(w.w, bw) / 2;
    for (let k = Math.floor(u0 / bw + 1e-3); k * bw < u0 + s1 - s0 - 1e-3; k++) {
      const mid = s0 + (k + 0.5) * bw - u0, a = Math.max(s0, mid - half), b = Math.min(s1, mid + half);
      if (b - a < 0.05) continue;
      for (let r = Math.floor(v0 / w.floorH + 1e-3); r * w.floorH < v0 + y1 - y0 - 1e-3; r++) {
        const fl = y0 - v0 + r * w.floorH, p = Math.max(y0, fl + w.sill), q = Math.min(y1, fl + w.sill + w.h);
        if (q - p > 0.05) this.found.push({ s: mid + shift, bay: bw, s0: a + shift, s1: b + shift, y0: p - this.base, y1: q - this.base, floor: fl - this.base, o });
      }
    }
  }
}

const probed = new WeakMap<Wall, KitWindow[]>();
function windowsOn(m: Model, mi: number, w: Wall): KitWindow[] {
  const had = probed.get(w);
  if (had) return had;
  const d = m.detail![mi], wins: (Win | undefined)[] = [undefined];
  const id = (x: Win | undefined) => (x && x.mode !== MODE.none ? wins.push(x) - 1 : 0);
  const was = new Map<Style, Ids>(d.ids), panels = (w.fit?.panels ?? []).map((p) => [p, p.id] as const);
  const probe = new Probe(w.e, wins, m.base);
  try {
    for (const st of was.keys()) d.ids.set(st, [id(st.win), id(st.ground?.win), id(st.top?.win)]);
    for (const [p] of panels) p.id = id(p.win);
    layFacade(m, mi, w, probe, probe, new MeshBuf(256), { id: () => 0 });
  } catch { probe.found.length = 0; }
  finally { for (const [st, ids] of was) d.ids.set(st, ids); for (const [p, i] of panels) p.id = i; }
  probe.found.sort((a, b) => a.floor - b.floor || a.s - b.s);
  probed.set(w, probe.found);
  return probe.found;
}


export interface KitRun { s0: number; s1: number;   y0: number;   ground: number;   clear: number; street: boolean }
export interface KitDoor extends Rect { s: number; main: boolean;   floor: number;   o: number }
interface Keep extends Rect { what: string }

const topOf = (q: Mass, d: Detail) => q.y1 + (d.roof.shape === 'flat' ? d.style.parapet : 0);

export class KitWall {
  readonly side: string; readonly front: boolean; readonly courtyard: boolean; readonly curved: boolean;
  readonly mass: number;
  readonly length: number; readonly bottom: number;   readonly top: number;   readonly crown: number;
  readonly runs: KitRun[];
  readonly exposed: number;
  readonly storeys: number[];
  readonly doors: KitDoor[];
  readonly storefronts: Rect[];
  readonly finish: Surf; readonly trim: Surf;
  readonly raw: Wall;
    readonly keep: Keep[];
  private readonly run: Run;
  private readonly gr: number;

  constructor(run: Run, mi: number, w: Wall) {
    const m = run.model, q = m.masses[mi], d = m.detail![mi], e = w.e, st = w.style, up = (y: number) => y - m.base;
    this.run = run; this.raw = w; this.mass = mi;
    this.side = compassOf(e.nx, e.nz); this.front = w.front; this.courtyard = w.ring > 0; this.curved = !!w.arc;
    this.length = e.len; this.bottom = up(q.y0); this.top = up(q.y1); this.crown = up(topOf(q, d));
    this.gr = q.grounded ? m.base || 1e-3 : 0;
    this.finish = st.wall; this.trim = st.trim;
    this.runs = w.runs.filter((r) => r.hide < q.y1 - 0.5).map((r) => ({ s0: r.s0, s1: r.s1, y0: up(Math.max(q.y0, r.hide)), ground: up(r.g1), clear: r.clear, street: r.street }));
    this.exposed = this.runs.reduce((t, r) => t + r.s1 - r.s0, 0);
    const lines = storeyLines(q, st);
    this.storeys = [...lines.map((l) => up(l[0])), up(lines[lines.length - 1][1])];

    this.doors = [];
    for (const o of m.doors ?? []) {
      if (o.mass !== mi) continue;
      const s = o.wall === w ? o.s : w.arc && o.wall.arc === w.arc ? this.seat(o) : undefined;
      if (s === undefined) continue;
      const fl = up(o.ground + o.rise);
      this.doors.push({ s, s0: s - o.w / 2, s1: s + o.w / 2, y0: up(Math.min(o.ground, q.y0)), y1: fl + o.h + (o.kind === 'arch' ? o.w / 2 : 0), floor: fl, main: o.main, o: o.seat ?? 0 });
    }
    this.storefronts = [];
    const covers = q.grounded ? takenOn(m.cover, e) : [];
    const shopTop = Math.min(this.top, Math.max(this.storeys[1], this.bottom + 4));
    for (const [s0, s1] of w.taken) {
      const hi = Math.max(shopTop, ...covers.filter((c) => c.c.modelled && c.a < s1 && c.b > s0).map((c) => up(c.hi)));
      this.storefronts.push({ s0, s1, y0: this.bottom, y1: hi });
    }
    for (const c of covers) if (!w.taken.some(([a, b]) => a <= c.a + 0.3 && b >= c.b - 0.3 && up(c.hi) <= shopTop + 0.01)) this.storefronts.push({ s0: Math.max(0, c.a), s1: Math.min(e.len, c.b), y0: up(c.lo), y1: up(c.hi) });
    this.keep = [
      ...this.doors.map((k) => ({ ...k, y0: -1e4, what: 'doorway' })),
      ...(w.fit?.portals ?? []).map((p) => ({ s0: p.s0, s1: p.s1, y0: -1e4, y1: up(p.top), what: 'passage' })),
      ...this.storefronts.map((k) => ({ ...k, y0: k.y0 <= this.bottom + 0.5 ? -1e4 : k.y0, what: 'storefront' })),
    ];
  }
  private seat(o: Door) {
    const e = this.raw.e, p = at(o.wall.e, o.s, 0), s = (p[0] - e.a[0]) * e.tx + (p[2] - e.a[1]) * e.tz;
    return s + o.w / 2 > 0 && s - o.w / 2 < e.len ? s : undefined;
  }

  get windows(): KitWindow[] { return this.curved ? [] : windowsOn(this.run.model, this.mass, this.raw); }
  get bays(): number[] {
    const out: number[] = [];
    for (const s of this.windows.map((w) => w.s).sort((a, b) => a - b)) if (!out.length || s - out[out.length - 1] > 0.2) out.push(s);
    return out;
  }

  at(s: number, y = 0, o = 0): P3 { return at(this.raw.e, s, y, o); }
  castLight(s: number, y: number, o = 0.8, light?: CastLight) { this.run.shop.castLight(at(this.raw.e, s, y + this.run.model.base, o), light); }
  locate(x: number, z: number) { const e = this.raw.e, dx = x - e.a[0], dz = z - e.a[1]; return { s: dx * e.tx + dz * e.tz, o: dx * e.nx + dz * e.nz }; }
  clear(y0: number, y1: number, s0 = 0, s1 = this.length, pad = 0): [number, number][] {
    return outside(s0, s1, union(this.keep.filter((k) => k.y0 < y1 - TOL && k.y1 > y0 + TOL).map((k): [number, number] => [k.s0 - pad, k.s1 + pad])));
  }
  isClear(s0: number, s1: number, y0: number, y1: number) { return !this.hit(s0, s1, y0, y1); }
  private hit(s0: number, s1: number, y0: number, y1: number) { return this.keep.find((k) => k.s0 < s1 - TOL && k.s1 > s0 + TOL && k.y0 < y1 - TOL && k.y1 > y0 + TOL); }
  free(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, o: Opts | undefined) {
    if (o?.over || o0 > REACH || o1 < -1) return true;
    const k = this.hit(s0, s1, y0, y1);
    if (k) warn(this.run.model.id, `dropped geometry crossing a ${k.what}`, `first on ${this.side} wall at s ${r1(s0)}..${r1(s1)}, y ${r1(y0)}..${r1(y1)}; pass { over: true } to allow`);
    return !k;
  }
  private put(surf: Surf | null, o: Opts | undefined, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, draw: (b: MeshBuf, Y: number) => void, gr = 0) {
    if (this.run.full || (this.run.solidOnly && !o?.solid)) return false;
    if (![s0, s1, y0, y1, o0, o1].every(Number.isFinite)) { warn(this.run.model.id, 'dropped geometry with a non-finite coordinate'); return false; }
    return this.free(s0, s1, y0, y1, o0, o1, o) && this.run.put(surf, o, (b) => draw(b, this.run.model.base), gr);
  }

  get kit(): MassSite { return this.run.shop; }
  custom(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, o: Opts | undefined, draw: (b: MeshBuf, base: number) => void): boolean {
    return this.put(null, o, s0, s1, y0, y1, o0, o1, draw);
  }

  box(surf: Surf, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, o?: Opts): boolean {
    if (s1 < s0) [s0, s1] = [s1, s0];
    if (y1 < y0) [y0, y1] = [y1, y0];
    if (o1 < o0) [o0, o1] = [o1, o0];
    if (s1 - s0 < 1e-3 || y1 - y0 < 1e-3 || o1 - o0 < 1e-3) return false;
    if (o?.split && !o.over && o0 <= REACH && o1 >= -1) {
      const rest = { ...o, split: false };
      let any = false;
      for (const [a, b] of this.clear(y0, y1, s0, s1)) if (b - a > 0.02) any = this.box(surf, a, b, y0, y1, o0, o1, rest) || any;
      return any;
    }
    const e = this.raw.e, back = o?.back ?? o0 > 0.01, open = o?.under === false ? 1 : 0;
    return this.put(surf, o, s0, s1, y0, y1, o0, o1, (b, Y) => {
      const lo = y0 + Y, hi = y1 + Y;
      if (this.run.solidOnly || back || b.coarse) { b.ebox(e, s0, s1, lo, hi, o0, o1, this.run.solidOnly ? 0 : open); return; }
      if (b.facade?.ebox(b, e, s0, s1, lo, hi, o0, o1, open)) return;
      const P = (s: number, y: number, d: number) => at(e, s, y, d);
      b.wall(e, s0, s1, lo, hi, s0, y0, o1);
      b.faceTo([P(s0, hi, o0), P(s1, hi, o0), P(s1, hi, o1), P(s0, hi, o1)], 0, 1, 0);
      if (!open) b.faceTo([P(s0, lo, o0), P(s1, lo, o0), P(s1, lo, o1), P(s0, lo, o1)], 0, -1, 0);
      b.faceTo([P(s0, lo, o0), P(s0, lo, o1), P(s0, hi, o1), P(s0, hi, o0)], -e.tx, 0, -e.tz);
      b.faceTo([P(s1, lo, o0), P(s1, lo, o1), P(s1, hi, o1), P(s1, hi, o0)], e.tx, 0, e.tz);
    });
  }

  face(surf: Surf, shape: [number, number, number, number] | [number, number][], o = 0.01, opt?: Opts & { depth?: number; twoSided?: boolean }): boolean {
    const e = this.raw.e, depth = opt?.depth ?? 0;
    if (typeof shape[0] === 'number') {
      const [s0, s1, y0, y1] = shape as [number, number, number, number];
      if (depth > 0) return this.box(surf, s0, s1, y0, y1, o - depth, o, opt);
      if (s1 - s0 < 1e-3 || y1 - y0 < 1e-3) return false;
      return this.put(surf, opt, s0, s1, y0, y1, o, o, (b, Y) => {
        b.wall(e, s0, s1, y0 + Y, y1 + Y, s0, y0, o || 1e-4);
        if (opt?.twoSided) b.faceTo([at(e, s0, y0 + Y, o), at(e, s1, y0 + Y, o), at(e, s1, y1 + Y, o), at(e, s0, y1 + Y, o)], -e.nx, 0, -e.nz);
      }, this.gr);
    }
    const pts = shape as [number, number][];
    if (pts.length < 3) return false;
    const ss = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    return this.put(surf, opt, Math.min(...ss), Math.max(...ss), Math.min(...ys), Math.max(...ys), o - depth, o, (b, Y) => {
      const tris = triangulate([pts]);
      const sheet = (d: number, sg: number) => {
        for (const t of tris) {
          const i = t.map(([s, y]) => b.v(...at(e, s, y + Y, d), e.nx * sg, 0, e.nz * sg, s, y));
          const cr = (t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[1][1] - t[0][1]) * (t[2][0] - t[0][0]);
          if (cr * sg > 0) b.tri(i[0], i[1], i[2]); else b.tri(i[0], i[2], i[1]);
        }
      };
      sheet(o, 1);
      if (opt?.twoSided || (depth > 0 && o - depth > 0.01)) sheet(o - depth, -1);
      if (depth <= 0) return;
      let area = 0;
      pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; area += p[0] * q[1] - q[0] * p[1]; });
      const sg = area > 0 ? 1 : -1;
      pts.forEach((p, i) => {
        const q = pts[(i + 1) % pts.length], ds = (q[1] - p[1]) * sg, dy = (p[0] - q[0]) * sg;
        b.faceTo([at(e, p[0], p[1] + Y, o - depth), at(e, q[0], q[1] + Y, o - depth), at(e, q[0], q[1] + Y, o), at(e, p[0], p[1] + Y, o)], e.tx * ds, dy, e.tz * ds);
      });
    });
  }

  quad(surf: Surf, pts: P3[], dir: P3 = [0, 0, 1], o?: Opts): boolean {
    const e = this.raw.e, [a, b, c] = [0, 1, 2].map((i) => pts.map((p) => p[i]));
    return this.put(surf, o, Math.min(...a), Math.max(...a), Math.min(...b), Math.max(...b), Math.min(...c), Math.max(...c), (buf, Y) =>
      buf.faceTo(pts.map(([s, y, d]) => at(e, s, y + Y, d)), e.tx * dir[0] + e.nx * dir[2], dir[1], e.tz * dir[0] + e.nz * dir[2]));
  }

  beam(surf: Surf, a: P3, b: P3, w: number, o?: Opts): boolean {
    const e = this.raw.e, h = w / 2, lo = (i: number) => Math.min(a[i], b[i]) - h, hi = (i: number) => Math.max(a[i], b[i]) + h;
    return this.put(surf, o, lo(0), hi(0), lo(1), hi(1), lo(2), hi(2), (buf, Y) => buf.beam(at(e, a[0], a[1] + Y, a[2]), at(e, b[0], b[1] + Y, b[2]), w));
  }

  cyl(surf: Surf, s: number, o: number, y0: number, y1: number, r: number, opt?: Opts & { r1?: number; sides?: number }): boolean {
    if (y1 - y0 < 1e-3) return false;
    const R = Math.max(r, opt?.r1 ?? r);
    return this.put(surf, opt, s - R, s + R, y0, y1, o - R, o + R, (b, Y) => { const p = at(this.raw.e, s, 0, o); b.cyl(p[0], y0 + Y, p[2], r, opt?.r1 ?? r, y1 - y0, sides(this.run, opt?.sides)); });
  }

  pane(s0: number, s1: number, y0: number, y1: number, o = 0.02, opt?: PaneOpts): boolean {
    if (s1 - s0 < 0.1 || y1 - y0 < 0.1 || this.run.solidOnly) return false;
    const st = this.raw.style, win: Win = { ...st.win, frame: parseColor(opt?.frame) ?? st.win.frame, room: opt?.room ? ROOM[opt.room] : st.win.room };
    return this.put(null, opt, s0, s1, y0, y1, o, o, (_, Y) => this.run.shop.pane(this.raw.e, s0, s1, y0 + Y, y1 + Y, o || 1e-4, win, opt?.shape ? MODE[opt.shape] : undefined));
  }

  lamp(s: number, y: number, o = 0.15, w = 0.16, h = 0.28, color = '#ffc98a', opt?: Opts): boolean {
    return this.box({ c: parseColor(color) ?? 0xffc98a, s: SURF.lamp }, s - w / 2, s + w / 2, y - h / 2, y + h / 2, o - w / 2, o + w / 2, opt);
  }

  sign(text: string, s: number, y: number, w: number, h: number, opt?: Opts & { o?: number; fg?: string; bg?: string; serif?: boolean; lit?: boolean }): boolean {
    const o = opt?.o ?? 0.05, e = this.raw.e;
    if (this.run.solidOnly || !this.free(s - w / 2, s + w / 2, y - h / 2, y + h / 2, o, o, opt)) return false;
    this.run.shop.signs.push({ text, p: at(e, s, y + this.run.model.base, o), nx: e.nx, nz: e.nz, w, h, fg: parseColor(opt?.fg) ?? 0x222222, bg: parseColor(opt?.bg) ?? 0xd8d2c4, serif: !!opt?.serif, lit: !!opt?.lit });
    return true;
  }
}

const sides = (run: Run, n = 12) => Math.max(4, Math.round(run.solidOnly || run.shop.lod ? Math.min(n, 6) : n));


export interface KitMass {
  index: number;   part: number; kind: string;
    ring: XZ[]; center: XZ; area: number;
  bottom: number; top: number; crown: number; roof: string; flat: boolean;
  finish: Surf; trim: Surf; roofFinish: Surf;
  walls: KitWall[];
  roofAt(x: number, z: number): number;
}

export class SiteKit {
  readonly lod: number;
  readonly fine: boolean;
  readonly id: string;
  readonly center: XZ;
  readonly height: number;
  readonly masses: KitMass[];
  readonly walls: KitWall[];
  readonly raw: MassSite;
  private readonly run: Run;
  private own?: Set<number>;

  constructor(shop: MassSite) {
    const m = shop.model, run = (this.run = new Run(shop));
    this.raw = shop; this.lod = shop.lod; this.fine = shop.col ? true : shop.fine; this.id = m.id; this.center = m.c; this.height = m.height;
    this.masses = m.masses.flatMap((q, i) => {
      const d = m.detail![i];
      if (d.style.arch === 'canopy') return [];
      const walls = d.walls.map((w) => new KitWall(run, i, w)).filter((w) => w.exposed > 0), flat = d.roof.shape === 'flat';
      return [{ index: i, part: q.part, kind: q.kind, ring: q.poly[0], center: areaCentroid(q.poly[0]), area: q.area, bottom: run.up(q.y0), top: run.up(q.y1), crown: run.up(topOf(q, d)),
        roof: d.roof.shape, flat, finish: d.style.wall, trim: d.style.trim, roofFinish: flat ? d.style.deck : d.style.roof, walls, roofAt: (x: number, z: number) => run.up(d.roof.heightAt(x, z)) }];
    });
    this.walls = run.walls = this.masses.flatMap((q) => q.walls);
  }

  get triangles() { return this.run.used; }
  get close(): boolean { return this.raw.close; }
  standIn(business: string, draw: () => void): boolean { return standIn(business, this.walls, draw); }

  wallsOn(side: Side, mass?: number): KitWall[] {
    const f = this.run.model.front ?? [0, 1];
    const d: XZ | undefined = side === 'front' ? f : side === 'back' ? [-f[0], -f[1]] : compass(side);
    if (!d) { warn(this.id, `unknown side ${side}`); return []; }
    return this.walls.filter((w) => !w.courtyard && (mass === undefined || w.mass === mass) && w.raw.e.nx * d[0] + w.raw.e.nz * d[1] > 0.7).sort((a, b) => b.exposed - a.exposed);
  }
  wall(side: Side = 'front', mass?: number): KitWall | undefined { return this.wallsOn(side, mass)[0]; }
  wallNear(x: number, z: number, y?: number): KitWall | undefined {
    let best: KitWall | undefined, bd = Infinity;
    for (const w of this.walls) {
      if (y !== undefined && (y < w.bottom - 0.5 || y > w.crown + 0.5)) continue;
      const { s, o } = w.locate(x, z), d = Math.hypot(o, Math.max(0, -s, s - w.length));
      if (d < bd) { bd = d; best = w; }
    }
    return best;
  }
  get doors() { return this.walls.flatMap((wall) => wall.doors.map((door) => ({ wall, door }))).sort((a, b) => +b.door.main - +a.door.main); }

  surf(name: string, color?: string): Surf {
    const miss: Surf = { s: -1, c: 0xb0aca4 };
    const got = within(this.id, () => material(name, color, miss));
    if (got.s < 0) {
      const fixed = (SURF as Record<string, number>)[name];
      if (fixed === undefined) warn(this.id, `unknown material ${name}`);
      got.s = fixed ?? SURF.plain;
    }
    if (got.s > SURF.wood_slat && !(this.own ??= surfacesIn(this.run.model.b)).has(got.s)) got.s = SURF.plain;
    return got;
  }
  shade(s: Surf, k: number): Surf { return { s: s.s, c: shade(s.c, k) }; }

  groundAt(x: number, z: number) { return this.run.up(this.raw.groundY(x, z)); }

  roofAt(x: number, z: number) {
    let y = 0;
    for (const q of this.masses) if (inMass(this.run.model.masses[q.index], x, z)) y = Math.max(y, q.roofAt(x, z));
    return y;
  }


  prism(surf: Surf, ring: XZ[], y0: number, y1: number, o?: Opts & { top?: Surf }): boolean {
    const poly = ring.length >= 3 ? normalize([ring], 0.005) : [];
    if (!poly.length || y1 - y0 < 1e-3 || !this.run.freeInWorld(ring, y0, y1, o)) return false;
    return this.run.put(surf, o, (b) => {
      const Y = this.run.model.base;
      for (const e of edgesOf(poly[0])) b.wall(e, 0, e.len, y0 + Y, y1 + Y, 0, y0, 0);
      if (o?.top) b.paint(o.top);
      b.cap(poly, y1 + Y);
      if (o?.under || this.run.solidOnly) b.paint(surf).cap(poly, y0 + Y, true);
    });
  }
  box(surf: Surf, x: number, z: number, y0: number, y1: number, w: number, d: number, along: KitWall | number = 0, o?: Opts): boolean {
    const a = typeof along === 'number' ? (along * Math.PI) / 180 : 0;
    const ux = typeof along === 'number' ? Math.cos(a) : along.raw.e.tx, uz = typeof along === 'number' ? Math.sin(a) : along.raw.e.tz;
    const ring = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]): XZ => [x + (ux * i * w - uz * j * d) / 2, z + (uz * i * w + ux * j * d) / 2]);
    return this.prism(surf, ring, y0, y1, o);
  }
  cyl(surf: Surf, x: number, z: number, y0: number, y1: number, r: number, o?: Opts & { r1?: number; sides?: number }): boolean {
    const R = Math.max(r, o?.r1 ?? r);
    if (y1 - y0 < 1e-3 || !this.run.freeInWorld([[x - R, z - R], [x + R, z - R], [x + R, z + R], [x - R, z + R]], y0, y1, o)) return false;
    return this.run.put(surf, o, (b) => b.cyl(x, y0 + this.run.model.base, z, r, o?.r1 ?? r, y1 - y0, sides(this.run, o?.sides)));
  }
  beam(surf: Surf, a: P3, b: P3, w: number, o?: Opts): boolean {
    if (!this.run.freeInWorld([[a[0], a[2]], [b[0], b[2]]], Math.min(a[1], b[1]), Math.max(a[1], b[1]), o)) return false;
    const Y = this.run.model.base;
    return this.run.put(surf, o, (buf) => buf.beam([a[0], a[1] + Y, a[2]], [b[0], b[1] + Y, b[2]], w));
  }
  quad(surf: Surf, pts: P3[], dir: P3 = [0, 1, 0], o?: Opts): boolean {
    const ys = pts.map((p) => p[1]);
    if (!this.run.freeInWorld(pts.map((p): XZ => [p[0], p[2]]), Math.min(...ys), Math.max(...ys), o)) return false;
    const Y = this.run.model.base;
    return this.run.put(surf, o, (b) => b.faceTo(pts.map(([x, y, z]): P3 => [x, y + Y, z]), dir[0], dir[1], dir[2]));
  }
  pane(a: XZ, b: XZ, y0: number, y1: number, opt?: PaneOpts): boolean {
    if (this.run.solidOnly || !this.masses.length || !this.run.freeInWorld([a, b], y0, y1, opt)) return false;
    const e = edgeAB(a, b), st = this.run.model.detail![this.masses[0].index].style, Y = this.run.model.base;
    const win: Win = { ...st.win, frame: parseColor(opt?.frame) ?? st.win.frame, room: opt?.room ? ROOM[opt.room] : st.win.room };
    return this.run.put(null, opt, () => this.run.shop.pane(e, 0, e.len, y0 + Y, y1 + Y, 1e-4, win, opt?.shape ? MODE[opt.shape] : undefined));
  }
}

export interface KitSite extends Site {
  build(k: SiteKit): void | Steps;
  far?: boolean;
}

export function site({ build, far = false, ...rest }: KitSite): Site {
  const once = (k: MassSite) => k.model.detail!.findIndex((d) => d.style.arch !== 'canopy') === k.index;
  const s: Site = {
    ...rest,
    draw: inSteps(function (this: Site, k: MassSite) {
      if (rest.draw) runDraw(this, rest.draw, k);
      if ((k.lod < 2 || far) && once(k)) runDraw(undefined, build, new SiteKit(k));
    }, function* (k: MassSite) {
      const a = rest.draw && startDraw(s, rest.draw, k);
      if (a) yield* a;
      const b = (k.lod < 2 || far) && once(k) ? startDraw(undefined, build, new SiteKit(k)) : undefined;
      if (b) yield* b;
    }),
    collide(k) {
      rest.collide?.call(this, k);
      if (once(k)) runDraw(undefined, build, new SiteKit(k));
    },
  };
  return s;
}
