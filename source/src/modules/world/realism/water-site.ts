import type { XZ } from '../../../core/data.ts';
import { waterY, zoneBox, type Zone } from '../areas.ts';
import type { Model } from '../model.ts';
import type { Barrier } from '../props.ts';
import { mownDepth } from './water-edge-shore.ts';
import { seatShore, slopeAt } from '../terrainfix/water/bed.ts';
import { clearOfLaid, onLaid } from '../underpass.ts';
import { Grid, area, cellKey, clamp, dist, hash2, inPoly, lerp, noise, obbPt, segDist } from '../util.ts';
import { channelsOf, type Channels, type Reach } from './water-channel.ts';

export const KINDS = ['pond', 'lake', 'creek', 'canal', 'ditch', 'pool', 'garden'] as const;
export type Kind = (typeof KINDS)[number];

export type Edge = 'natural' | 'mown' | 'stone' | 'sheet' | 'concrete' | 'kept';

export interface KindLook {
  depth: number;
  shelf: number;
  speed: number;
}

const LOOK: Record<Kind, KindLook> = {
  pond: { depth: 1.8, shelf: 7, speed: 0 },
  lake: { depth: 2.6, shelf: 11, speed: 0 },
  creek: { depth: 0.55, shelf: 2.4, speed: 0.32 },
  canal: { depth: 0.6, shelf: 1.6, speed: 0.2 },
  ditch: { depth: 0.35, shelf: 1.8, speed: 0.22 },
  pool: { depth: 1.6, shelf: 0.5, speed: 0 },
  garden: { depth: 1.5, shelf: 6, speed: 0 },
};

interface Known { kind?: Kind; edge?: Edge; flow?: XZ; terraces?: boolean; meadow?: number }
const KNOWN: Record<string, Known> = {
  'osm:way/1312530652': { kind: 'canal', edge: 'stone', flow: [1, 0], terraces: true },
  'osm:way/1312530651': { kind: 'canal', edge: 'sheet', flow: [1, 0] },
  'osm:way/1326419194': { kind: 'canal', edge: 'sheet', flow: [1, 0] },
  'osm:way/1326419195': { kind: 'canal', edge: 'sheet', flow: [1, 0] },
  'osm:way/1528926494': { kind: 'canal', edge: 'sheet', flow: [1, -0.8] },
  'osm:way/1518710666': { kind: 'canal', edge: 'concrete', flow: [1, -0.3] },
  'osm:way/737699699': { flow: [0, 1] },
  'osm:way/138484198': { flow: [0, 1] },
  'osm:way/1499794480': { flow: [-1, 0] },
  'osm:way/1539604705': { flow: [1, -0.3] },
  'osm:way/1539604706': { flow: [1, 0] },
  'osm:way/1539604707': { flow: [0.4, -1] },
  'osm:way/138484193': { edge: 'mown' },
  'osm:way/138484224': { edge: 'mown' },
  'osm:way/138260149': { kind: 'garden' },
  'osm:relation/19661219#0': { kind: 'garden' },
  'osm:way/468699913': { kind: 'garden' },
  'osm:relation/19661219#1': { kind: 'garden' },
  'osm:way/906289680': { meadow: 14 },
  'osm:way/906289686': { meadow: 12 },
  'osm:way/138383887': { meadow: 7 },
  'osm:way/137480087': { meadow: 12 },
  'osm:way/224035008': { meadow: 18 },
};

export interface Body extends KindLook {
  i: number;
  z: Zone;
  kind: Kind;
  edge: Edge;
  width: number;
  flow: XZ | null;
  terraces: boolean;
  meadow?: number;
  hidden: boolean;
  jets: XZ[];
  channel?: Reach;
}

export interface Piece {
  body: Body;
  ax: number; az: number; bx: number; bz: number;
  nx: number; nz: number;
  m0: XZ; m1: XZ;
}

export interface Seg { ax: number; az: number; bx: number; bz: number; dx: number; dz: number; body: Body }

const inside = (z: Zone, x: number, y: number) => x >= z.b.minX && x <= z.b.maxX && y >= z.b.minZ && y <= z.b.maxZ && (z.index ? z.index.has(x, y) : inPoly(z.poly, x, y));
const mapped = (z: Zone) => (z.a.tags?.inferred === 'outline' ? 0 : 2) + (z.a.tags?.water || z.a.tags?.waterway ? 1 : 0) + (KNOWN[z.a.id] ? 1 : 0);

export let authoredLive = false;
const cache = new WeakMap<Model, Waters>();
export function watersOf(M: Model) {
  let w = cache.get(M);
  if (!w) cache.set(M, (w = new Waters(M)));
  if (!authoredLive) authoredLive = !!(w as { channels?: { list: unknown[] } }).channels?.list.length;
  return w;
}

export const REACH = 24;

export class Waters {
  M: Model;
  bodies: Body[] = [];
  byZone = new Map<Zone, Body>();
  private grid = new Grid<Body>(64);
  private segs = new Grid<Seg>(16);
  private open: Body[] = [];
  private tiles = new Map<number, Piece[]>();
  private walls = new WeakMap<Barrier, boolean>();
  channels?: Channels;

  constructor(M: Model) {
    this.M = M;
    const zs = M.zones.list.filter((z) => z.water && !z.bare).sort((a, b) => mapped(b) - mapped(a) || b.size - a.size || (a.a.id < b.a.id ? -1 : 1));
    for (const z of zs) {
      const b = this.describe(z, this.bodies.length);
      this.bodies.push(b); this.byZone.set(z, b); this.grid.addB(b, z.b);
      if (b.hidden) continue;
      this.open.push(b);
      for (const s of this.outline(b)) this.segs.add(s, Math.min(s.ax, s.bx), Math.min(s.az, s.bz), Math.max(s.ax, s.bx), Math.max(s.az, s.bz));
    }
    if ((this.channels = channelsOf(M))) this.rebuild(this.channels);
    for (const it of M.F.items) if (it.kind === 'jet') this.at(it.x, it.z)?.jets.push([it.x, it.z]);
  }

  private rebuild(C: Channels) {
    const old = [...this.open], mine = C.list.map((r) => r.body);
    this.bodies = [...mine, ...this.bodies];
    this.bodies.forEach((b, i) => (b.i = i));
    for (const b of mine) { this.byZone.set(b.z, b); this.grid.addB(b, b.z.b); }
    this.open = [...mine, ...old];
    this.segs = new Grid<Seg>(16);
    C.link(this, old.flatMap((b) => [...this.outline(b)]), (s) => this.segs.add(s, Math.min(s.ax, s.bx), Math.min(s.az, s.bz), Math.max(s.ax, s.bx), Math.max(s.az, s.bz)));
  }

  private describe(z: Zone, i: number): Body {
    const t = z.a.tags ?? {}, k = KNOWN[z.a.id] ?? {};
    const w = t.water ?? t.waterway ?? '';
    const prior = this.grid.box(z.b.minX, z.b.minZ, z.b.maxX, z.b.maxZ);
    let per = 0;
    const r = z.poly[0];
    for (let j = 0; j < r.length; j++) per += dist(r[j], r[(j + 1) % r.length]);
    const width = (2 * z.size) / Math.max(per, 1);
    const linear = /river|stream|canal|ditch|drain/.test(w);
    let kind: Kind = 'pond';
    if (z.basin) kind = 'pool';
    else if (w === 'canal') kind = 'canal';
    else if (/ditch|drain/.test(w)) kind = 'ditch';
    else if (linear) kind = !z.a.name && width < 6 && this.rural(z) ? 'ditch' : 'creek';
    else if (w === 'lake' || w === 'reservoir' || z.size > 15000) kind = 'lake';
    const twin = t.inferred === 'outline' && z.a.name ? prior.find((p) => p.z.a.name === z.a.name && p.z.a.tags?.water) : undefined;
    kind = k.kind ?? twin?.kind ?? kind;
    let edge: Edge = z.basin ? 'kept' : /yes|wall|concrete/.test(t.embankment ?? t.wall ?? '') || kind === 'canal' ? 'concrete' : w === 'basin' ? 'mown' : 'natural';
    edge = k.edge ?? twin?.edge ?? edge;
    let covered = 0, n = 0;
    if (prior.length) {
      const sg = area(r) > 0 ? 1 : -1, step = Math.max(1, Math.floor(r.length / 16));
      for (let j = 0; j < r.length; j += step) {
        const a = r[j], c = r[(j + 1) % r.length], l = dist(a, c) || 1, o = Math.min(0.4, width * 0.3);
        const x = (a[0] + c[0]) / 2 - ((c[1] - a[1]) / l) * sg * o, y = (a[1] + c[1]) / 2 + ((c[0] - a[0]) / l) * sg * o;
        if (!inside(z, x, y)) continue;
        n++;
        if (prior.some((p) => inside(p.z, x, y))) covered++;
      }
    }
    const look = LOOK[kind], scale = kind === 'pool' ? 1 : clamp(width / (look.shelf * 2.2), 0.45, 1);
    return {
      i, z, kind, edge, width, terraces: !!k.terraces, ...(k.meadow ? { meadow: k.meadow } : {}), hidden: n > 0 && covered === n && !z.basin, jets: [],
      depth: look.depth * scale, shelf: look.shelf * scale, speed: look.speed,
      flow: look.speed ? this.course(z, k.flow ?? twin?.flow ?? undefined) : null,
    };
  }

  private rural(z: Zone) {
    const r = z.poly[0];
    let farm = 0, n = 0;
    for (let j = 0; j < r.length; j += Math.max(1, Math.floor(r.length / 8)), n++) {
      const [x, y] = r[j];
      if (this.M.zones.grid.near(x, y, 1).some((q) => !q.water && q.s.key === 'dirt' && q.size > 5000 && inside(q, x, y))) farm++;
    }
    return farm * 2 > n;
  }

  private course(z: Zone, known?: XZ): XZ {
    const o = zoneBox(z), a = obbPt(o, -o.hl * 0.9, 0), c = obbPt(o, o.hl * 0.9, 0);
    let s: number;
    if (known) s = Math.sign(o.ux * known[0] + o.uz * known[1]) || 1;
    else {
      const drop = this.M.t.at(a[0], a[1]) - this.M.t.at(c[0], c[1]);
      if (Math.abs(drop) > 0.8) s = Math.sign(drop);
      else s = Math.sign(o.ux + o.uz) || 1;
    }
    return [o.ux * s, o.uz * s];
  }

  private joined(b: Body, x: number, y: number, nx: number, nz: number) {
    const ox = x - nx * 0.35, oy = y - nz * 0.35;
    for (const o of this.grid.at(ox, oy)) {
      if (o === b || o.hidden) continue;
      if (!!o.z.basin !== !!b.z.basin) continue;
      if (inside(o.z, ox, oy)) return true;
      if (o.i < b.i && inside(o.z, x + nx * 0.5, y + nz * 0.5)) return true;
    }
    return false;
  }

  private *outline(b: Body): Generator<Seg> {
    for (const [ri, r] of b.z.poly.entries()) {
      const sg = (area(r) > 0 ? 1 : -1) * (ri ? -1 : 1);
      for (let j = 0; j < r.length; j++) {
        const a = r[j], c = r[(j + 1) % r.length], l = dist(a, c);
        if (l < 1e-3) continue;
        const nx = (-(c[1] - a[1]) / l) * sg, nz = ((c[0] - a[0]) / l) * sg, n = Math.ceil(l / 4);
        for (let q = 0; q < n; q++) {
          const ax = lerp(a[0], c[0], q / n), az = lerp(a[1], c[1], q / n), bx = lerp(a[0], c[0], (q + 1) / n), bz = lerp(a[1], c[1], (q + 1) / n);
          if (this.joined(b, (ax + bx) / 2, (az + bz) / 2, nx, nz)) continue;
          yield { ax, az, bx, bz, dx: (c[0] - a[0]) / l, dz: (c[1] - a[1]) / l, body: b };
        }
      }
    }
  }

  at(x: number, y: number): Body | undefined {
    if (this.channels?.gone(x, y)) return this.channels.at(x, y)?.body;
    let best: Body | undefined;
    for (const b of this.grid.at(x, y)) if (!b.hidden && (!best || b.i < best.i) && inside(b.z, x, y)) best = b;
    return best;
  }
  near(x: number, y: number, r: number) { return this.grid.near(x, y, r).filter((b) => !b.hidden); }
  segsIn(x0: number, z0: number, x1: number, z1: number) { return this.segs.box(x0, z0, x1, z1); }
  wet(x: number, y: number) { const b = this.at(x, y); return !!b && !(b.z.laid && onLaid(b.z.laid, x, y)); }
  surface(b: Body, x: number, y: number) { return b.channel ? b.channel.level(x, y) : waterY(b.z, this.M.t, x, y); }

  depth(b: Body, d: number, x: number, y: number) {
    if (b.channel) return b.channel.sample(x, y, d).depth;
    const wob = b.edge === 'natural' ? 0.75 + 0.5 * noise(x / 9, y / 9, 31) : 1;
    if (b.edge === 'mown') return mownDepth(b, d);
    return b.depth * (1 - Math.exp((-Math.max(d, 0) * wob) / (b.shelf * 0.45)));
  }

  pieces(i: number, j: number, size = TILE_M): Piece[] {
    const key = cellKey(i, j);
    let out = this.tiles.get(key);
    if (out) return out;
    out = [];
    const x0 = i * size, z0 = j * size, x1 = x0 + size, z1 = z0 + size;
    for (const b of this.grid.box(x0, z0, x1, z1)) {
      if (b.hidden || b.edge === 'kept' || b.channel) continue;
      for (const [ri, r] of b.z.poly.entries()) {
        const sg = (area(r) > 0 ? 1 : -1) * (ri ? -1 : 1), N = r.length;
        const nrm = (q: number): XZ => { const a = r[(q + N) % N], c = r[(q + 1 + N) % N], l = dist(a, c) || 1; return [(-(c[1] - a[1]) / l) * sg, ((c[0] - a[0]) / l) * sg]; };
        for (let q = 0; q < N; q++) {
          const a = r[q], c = r[(q + 1) % N];
          if (Math.max(a[0], c[0]) < x0 || Math.min(a[0], c[0]) >= x1 || Math.max(a[1], c[1]) < z0 || Math.min(a[1], c[1]) >= z1) continue;
          const l = dist(a, c), n = Math.max(1, Math.ceil(l / 1.2)), [nx, nz] = nrm(q);
          const miter = (o: XZ): XZ => { let mx = nx + o[0], mz = nz + o[1]; const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml; const k = Math.min(2, 1 / Math.max(0.2, mx * nx + mz * nz)); return [mx * k, mz * k]; };
          const nn: XZ = [nx, nz];
          for (let s = 0; s < n; s++) {
            const ax = lerp(a[0], c[0], s / n), az = lerp(a[1], c[1], s / n), bx = lerp(a[0], c[0], (s + 1) / n), bz = lerp(a[1], c[1], (s + 1) / n);
            const mx = (ax + bx) / 2, mz = (az + bz) / 2;
            if (mx < x0 || mx >= x1 || mz < z0 || mz >= z1 || this.joined(b, mx, mz, nx, nz)) continue;
            const m0 = s ? nn : miter(nrm(q - 1)), m1 = s < n - 1 ? nn : miter(nrm(q + 1));
            if (!b.z.laid) { out.push({ body: b, ax, az, bx, bz, nx, nz, m0, m1 }); continue; }
            for (const [t0, t1] of clearOfLaid(b.z.laid, ax, az, bx, bz)) if (((t1 - t0) * l) / n > 0.03)
              out.push({ body: b, ax: lerp(ax, bx, t0), az: lerp(az, bz, t0), bx: lerp(ax, bx, t1), bz: lerp(az, bz, t1), nx, nz, m0: t0 ? nn : m0, m1: t1 < 1 ? nn : m1 });
          }
        }
      }
    }
    if (this.channels) out = this.unreplaced(this.channels, out);
    seatShore(this.M, out);
    this.tiles.set(key, out);
    return out;
  }

  private unreplaced(C: Channels, ps: Piece[]) {
    return ps.flatMap((p) => {
      const l = Math.hypot(p.bx - p.ax, p.bz - p.az) || 1, nn: XZ = [p.nx, p.nz];
      return C.banked(p.ax, p.az, p.bx, p.bz).filter(([a, b]) => (b - a) * l > 0.03).map(([a, b]): Piece => (a === 0 && b === 1 ? p : {
        ...p, ax: lerp(p.ax, p.bx, a), az: lerp(p.az, p.bz, a), bx: lerp(p.ax, p.bx, b), bz: lerp(p.az, p.bz, b), m0: a ? nn : p.m0, m1: b < 1 ? nn : p.m1,
      })).filter((q) => !C.hugs((q.ax + q.bx) / 2, (q.az + q.bz) / 2, (p.bx - p.ax) / l, (p.bz - p.az) / l));
    });
  }

  soft(x: number, y: number) {
    if (this.channels?.gone(x, y)) return false;
    const g = this.M.ground(x, y, -1e9);
    if (g.key === 'water') return slopeAt(this.M, x, y) !== undefined;
    return !g.st && !/^(asphalt|concrete|sidewalk|pavers|wood|limestone|water)$/.test(g.key) && !this.M.F.inBuilding(x, y);
  }

  terrace(w: Barrier) {
    let v = this.walls.get(w);
    if (v !== undefined) return v;
    v = false;
    if ((w.kind === 'wall' || w.kind === 'curbwall') && !w.asset && !w.tags?.material) {
      const [x, y] = w.pts[0];
      for (const b of this.near(x, y, 16)) if (b.terraces && b.z.poly[0].some((p, k, r) => segDist(x, y, p, r[(k + 1) % r.length]) < 15)) { v = true; break; }
    }
    this.walls.set(w, v);
    return v;
  }
  get any() { return this.open.length > 0; }
}

export const TILE_M = 32;
export const seedAt = (x: number, y: number, s = 0) => hash2(Math.round(x * 8), Math.round(y * 8), s);
