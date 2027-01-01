import type { Building, Business, Entrance, Home, Interior, Opening, Polygon, XZ } from '../../core/data.ts';
import { yawFromDir } from '../../core/geo.ts';
import { makeRng } from '../../core/load.ts';
import type { InteriorFloor, InteriorRoom } from './api.ts';
import { Frame2, Grid, clamp, cleanPoly, inPoly, inRect, maxRect, nearestEdge, polyArea, rArea, rd, rectOf, rPoly, rw, type Rect } from './geom.ts';
import { KINDS, guessTenant, isCirculation, tenantKind, useOf, type Kind, type Use } from './kinds.ts';
import { fillFrontage } from './fix/entries-frontage.ts';
import { Fronts } from './gen/storefronts.ts';
import { shellUse } from './v2/sense-type.ts';
import { Partition } from './partition.ts';

export interface GenInput { building: Building; tenants: Business[]; homes: Home[]; entrances: Entrance[] }

interface Slot {
  r: Rect; kind: Kind; name?: string; unit?: string; tenant?: string;
  door?: XZ; to?: Slot; open?: boolean;
  core?: boolean;
  solid?: boolean;
}
interface Band { u0: number; u1: number; v0: number; v1: number;   edge: number; corr?: Slot; ax: Axes; exterior: boolean }
interface Link { kind: 'stairs' | 'elevator'; at: XZ; n: XZ }
type Span = [number, number];

class Axes {
  r: Rect; flip: boolean; rev: boolean; L: number; D: number;
  constructor(r: Rect, alongX = rw(r) >= rd(r), rev = false) {
    this.r = r; this.flip = !alongX; this.rev = rev;
    this.L = this.flip ? rd(r) : rw(r); this.D = this.flip ? rw(r) : rd(r);
  }
  pt(u: number, v: number): XZ {
    const w = this.rev ? this.D - v : v;
    return this.flip ? [this.r.x0 + w, this.r.z0 + u] : [this.r.x0 + u, this.r.z0 + w];
  }
  uv(p: XZ): XZ {
    const u = this.flip ? p[1] - this.r.z0 : p[0] - this.r.x0, v = this.flip ? p[0] - this.r.x0 : p[1] - this.r.z0;
    return [u, this.rev ? this.D - v : v];
  }
  dir(du: number, dv: number): XZ { const a = this.pt(0, 0), c = this.pt(du, dv); return [c[0] - a[0], c[1] - a[1]]; }
  rect(u0: number, v0: number, u1: number, v1: number): Rect { return rectOf([this.pt(u0, v0), this.pt(u1, v1)]); }
  span(r: Rect) {
    const a = this.uv([r.x0, r.z0]), c = this.uv([r.x1, r.z1]);
    return { u0: Math.min(a[0], c[0]), u1: Math.max(a[0], c[0]), v0: Math.min(a[1], c[1]), v1: Math.max(a[1], c[1]) };
  }
}
const facing = (w: Rect, n: XZ) => (Math.abs(n[1]) >= Math.abs(n[0]) ? new Axes(w, true, n[1] < 0) : new Axes(w, false, n[0] < 0));

const minus = (spans: Span[], a: number, c: number, min = 0.1): Span[] =>
  spans.flatMap(([p, q]): Span[] => (c <= p + 0.05 || a >= q - 0.05 ? [[p, q]] : ([[p, a], [c, q]] as Span[]).filter(([m, n]) => n - m > min)));

export function footprintOf(b: Building): Polygon {
  const q = b.polygon?.[0]?.[0] ?? [0, 0];
  return cleanPoly(b.polygon, 0.05) ?? rPoly({ x0: q[0], z0: q[1], x1: q[0] + 6, z1: q[1] + 6 });
}

function regularise(p: Polygon): Polygon {
  const fix = (ax: 0 | 1, src: Polygon): Polygon => {
    const vals = src.flat().map((q) => q[ax]).sort((a, b) => a - b), map = new Map<number, number>();
    for (let i = 0; i < vals.length;) {
      let j = i, s = 0;
      while (j < vals.length && vals[j] - vals[i] < 0.25) s += vals[j++];
      const m = Math.round((s / (j - i)) * 20) / 20;
      for (; i < j; i++) map.set(vals[i], m);
    }
    return src.map((r) => r.map((q): XZ => (ax ? [q[0], map.get(q[1])!] : [map.get(q[0])!, q[1]])));
  };
  const out = cleanPoly(fix(1, fix(0, p)), 0.05);
  return out && Math.abs(polyArea(out) - polyArea(p)) < polyArea(p) * 0.08 + 4 ? out : p;
}

const MIX: Partial<Record<Use, Kind[]>> = {
  academic: ['classroom', 'classroom', 'office', 'classroom', 'meeting', 'office', 'computer_lab', 'lounge'],
  research: ['lab', 'lab', 'office', 'lab', 'meeting', 'computer_lab', 'office'],
  office: ['open_office', 'office', 'meeting', 'office', 'open_office', 'lounge', 'meeting'],
  civic: ['office', 'meeting', 'office', 'open_office'],
  medical: ['clinic', 'clinic', 'office', 'clinic', 'lab', 'lounge'],
  arts: ['studio', 'studio', 'classroom', 'gallery', 'office'],
  dorm: ['dorm'],
  hotel: ['bedroom'],
  apartments: ['bedroom', 'lounge', 'bedroom', 'storage'],
  commercial: ['open_office', 'office', 'meeting', 'office'],
};
const BIG: Partial<Record<Use, Kind>> = { gym: 'gym', arena: 'gym', worship: 'worship', theater: 'theater', industrial: 'workshop', parking: 'garage', dining: 'dining', library: 'library', museum: 'gallery', stadium: 'concourse' };
const DEFAULT: Partial<Record<Use, Kind>> = { ...BIG, house: 'living', apartments: 'living', dorm: 'dorm', hotel: 'bedroom', gym: 'fitness', arena: 'fitness', dining: 'cafe', commercial: 'shop', medical: 'clinic', research: 'lab', arts: 'studio', union: 'lounge', parking: 'storage' };
const SUPPORT: Partial<Record<Use, [Kind, number][]>> = {
  gym: [['restroom', 5], ['fitness', 14], ['locker', 9], ['locker', 9], ['office', 5]],
  arena: [['restroom', 6], ['cafe', 10], ['locker', 10], ['locker', 10], ['restroom', 6], ['shop', 8]],
  worship: [['restroom', 4], ['lounge', 8], ['office', 5], ['meeting', 8]],
  theater: [['restroom', 5], ['storage', 8], ['lounge', 7], ['office', 5]],
  industrial: [['office', 6], ['storage', 8], ['mechanical', 8], ['restroom', 4]],
  dining: [['restroom', 5], ['kitchen_pro', 16], ['storage', 6], ['lounge', 10]],
  library: [['restroom', 5], ['meeting', 7], ['computer_lab', 11], ['office', 5], ['lounge', 8]],
  museum: [['restroom', 5], ['shop', 8], ['office', 5], ['storage', 8]],
  stadium: [['restroom', 6], ['cafe', 10], ['shop', 8], ['locker', 12], ['lounge', 12]],
};
const NUMBERED = new Set<Kind>(['dorm', 'classroom', 'office', 'lab', 'meeting', 'clinic', 'studio', 'lecture', 'computer_lab', 'bedroom']);

export function generate({ building: b, tenants, homes, entrances }: GenInput): Interior {
  const world = footprintOf(b), frame = Frame2.of(world[0]), local = frame.polyToLocal(world);
  const poly = regularise(cleanPoly(local, 0.05) ?? local);
  const areaM = polyArea(poly), bb = rectOf(poly[0]);
  const use = shellUse(b, tenants, areaM, useOf(b, tenants, areaM)), fallbackKind = DEFAULT[use] ?? 'office';
  const residential = use === 'house' || use === 'apartments' || use === 'dorm' || use === 'hotel';
  const recorded = Number.isFinite(b.units) && b.units! >= 1 ? Math.round(b.units!) : 0;
  const flatsUse = use === 'apartments' || (use === 'commercial' && (homes.length > 0 || recorded > 0));
  const counted = flatsUse && recorded > 1;

  const cell = clamp(Math.sqrt(areaM) / 60, 0.25, 2.5);
  const g = new Grid(bb, cell, 0), mask = new Uint8Array(g.n);
  g.fill(poly, (k) => (mask[k] = 1));
  const grow = mask.map((m, k) => m || (k % g.w > 0 && mask[k - 1]) || (k % g.w < g.w - 1 && mask[k + 1]) || mask[k - g.w] || mask[k + g.w] || 0);
  const vx = [...new Set(poly.flat().map((q) => q[0]))], vz = [...new Set(poly.flat().map((q) => q[1]))];
  const snapTo = (v: number, list: number[]) => {
    let best = v, d = cell * 1.6;
    for (const c of list) { const e = Math.abs(c - v); if (e < d) { d = e; best = c; } }
    return best;
  };
  const wings: Rect[] = [];
  for (let n = 0; n < 10; n++) {
    const m = maxRect(grow, g.w, [0, 0, g.w, g.h]);
    if (!m) break;
    for (let j = m[1]; j < m[3]; j++) grow.fill(0, j * g.w + m[0], j * g.w + m[2]);
    const xs = [...wings.flatMap((t) => [t.x0, t.x1]), ...vx], zs = [...wings.flatMap((t) => [t.z0, t.z1]), ...vz];
    const w = { x0: snapTo(g.x0 + m[0] * cell, xs), z0: snapTo(g.z0 + m[1] * cell, zs), x1: snapTo(Math.min(bb.x1, g.x0 + m[2] * cell), xs), z1: snapTo(Math.min(bb.z1, g.z0 + m[3] * cell), zs) };
    if (n > 0 && rArea(w) < 25) break;
    if (n > 0 && (Math.min(rw(w), rd(w)) < 4.5 || rArea(w) < rArea(wings[0]) * 0.06)) continue;
    wings.push(w);
  }
  if (!wings.length || rw(wings[0]) < 1 || rd(wings[0]) < 1) wings.splice(0, wings.length, bb);
  const main = wings[0];

  const ents = entrances.map((e) => {
    const h = nearestEdge(poly, ...frame.toLocal(e.at[0], e.at[1]));
    return { at: [h.x, h.z] as XZ, n: [h.nx, h.nz] as XZ, main: !!e.main, src: e as Entrance | undefined };
  }).sort((p, q) => +q.main - +p.main);
  if (!ents.length) {
    const h = nearestEdge(poly, (main.x0 + main.x1) / 2, main.z1);
    ents.push({ at: [h.x, h.z], n: [h.nx, h.nz], main: true, src: undefined });
  }
  type Venue = { t: Business; kind: Kind; at: XZ; level: number };
  const venues: Venue[] = [];
  for (const t of tenants) { const kind = tenantKind(t); if (kind && t.at) venues.push({ t, kind, at: frame.toLocal(t.at[0], t.at[1]), level: Math.round(Number(t.level) || 0) }); }

  const venues0 = venues.filter((v) => v.level === 0);
  const shops = (use === 'commercial' || use === 'medical' || use === 'civic') && areaM < 1500;
  const mode = areaM < 40 || Math.min(rw(main), rd(main)) < 4.5 ? 'single'
    : use === 'house' || (residential && areaM < 200) ? 'house'
    : shops ? 'shops' : BIG[use] ? 'halls' : Math.min(rw(main), rd(main)) < 7.5 && areaM < 300 ? 'shops' : 'wings';

  let count = clamp(Math.round(b.levels || b.height / 3.8 || 1), 1, 30);
  if (mode === 'single' || use === 'stadium' || use === 'arena' || use === 'worship' || use === 'theater' || (use === 'gym' && b.height <= 11)) count = 1;
  if (mode === 'shops') count = Math.min(count, 8);
  const homeLevels = homes.map((h) => Math.round(Number(h.level) || 0));
  const lo = clamp(Math.min(0, ...homeLevels), -4, 0), hi = Math.min(Math.max(count - 1, ...homeLevels), 80), floorsUp = hi - lo;
  const storey = floorsUp ? clamp((b.height || 12) / Math.max(1, hi + 1), 3.1, 4.6)
    : clamp((b.height || 4) - 0.3, 3, use === 'gym' || use === 'arena' || use === 'stadium' ? 11 : use === 'worship' || use === 'theater' || use === 'industrial' ? 7.5 : 5);

  const corr: Slot[] = [], bands: Band[] = [], cores: Slot[] = [], links: Link[] = [];
  const cw = residential ? 2.2 : use === 'union' ? 4 : areaM > 3000 ? 3.2 : 2.6;

  if (mode === 'wings') {
    const gap = (a: Rect, c: Rect) => Math.hypot(Math.max(0, a.x0 - c.x1, c.x0 - a.x1), Math.max(0, a.z0 - c.z1, c.z0 - a.z1));
    wings.forEach((w, wi) => {
      let alongX = rw(w) >= rd(w);
      if (wi > 0) {
        const p = wings.slice(0, wi).sort((s, t) => gap(w, s) - gap(w, t))[0];
        const ox = Math.min(w.x1, p.x1) - Math.max(w.x0, p.x0), oz = Math.min(w.z1, p.z1) - Math.max(w.z0, p.z0);
        const perpX = ox < oz;
        if ((perpX ? rw(w) : rd(w)) > 8 && (perpX ? rd(w) : rw(w)) < 40) alongX = perpX;
      }
      const ax = new Axes(w, alongX);
      if (ax.D < 7) { bands.push({ u0: 0, u1: ax.L, v0: 0, v1: ax.D, edge: 0, ax, exterior: true }); return; }
      const n = Math.max(1, Math.round(ax.D / (residential ? 17 : use === 'office' ? 26 : 21))), strip = ax.D / n;
      const reach = (dir: number, v: number) => {
        if (!wi) return 0;
        for (let t = 0.25; t < 28; t += 0.25) {
          const [x, z] = ax.pt(dir < 0 ? -t : ax.L + t, v);
          if (corr.some((c) => inRect(c.r, x, z))) return t + 0.3;
          if (t > 1.5 && !inPoly(poly, x, z)) return 0;
        }
        return 0;
      };
      const cs = Array.from({ length: n }, (_, c) => {
        let c0 = c * strip + (strip - cw) / 2;
        if (ax.D < (counted ? 12.4 : 10.5)) c0 = wi && reach(-1, ax.D - cw / 2) + reach(1, ax.D - cw / 2) > reach(-1, cw / 2) + reach(1, cw / 2) ? ax.D - cw : 0;
        const s: Slot = { r: ax.rect(-reach(-1, c0 + cw / 2), c0, ax.L + reach(1, c0 + cw / 2), c0 + cw), kind: 'corridor', name: '' };
        corr.push(s);
        return { c0, c1: c0 + cw, s };
      });
      const nCross = n > 1 ? (ax.L < 34 ? 1 : Math.max(2, Math.round(ax.L / 50))) : Math.floor(ax.L / 70);
      const crosses = Array.from({ length: nCross }, (_, i) => (n > 1 && nCross > 1 ? 10 + ((ax.L - 20) * i) / (nCross - 1) : (ax.L * (i + 1)) / (nCross + 1)));
      for (const u of crosses) corr.push({ r: ax.rect(u - cw / 2, n > 1 ? cs[0].c1 : 0, u + cw / 2, n > 1 ? cs[n - 1].c0 : ax.D), kind: 'corridor', name: '' });
      cs.forEach((c, i) => {
        const top = i === 0 ? 0 : (cs[i - 1].c1 + c.c0) / 2, bot = i === n - 1 ? ax.D : (c.c1 + cs[i + 1].c0) / 2;
        if (c.c0 - top > 1) bands.push({ u0: 0, u1: ax.L, v0: top, v1: c.c0, edge: c.c0, corr: c.s, ax, exterior: i === 0 });
        if (bot - c.c1 > 1) bands.push({ u0: 0, u1: ax.L, v0: c.c1, v1: bot, edge: c.c1, corr: c.s, ax, exterior: i === n - 1 });
      });
    });
    bands.sort((p, q) => +!p.corr - +!q.corr);
    const nStairs = floorsUp ? clamp(Math.round(areaM / 1500), 1, 4) : 0;
    const lift = floorsUp >= 1 && !(flatsUse && floorsUp < 3) && (floorsUp >= 2 || !residential);
    const wc = !flatsUse, cands: { band: Band; u: number }[] = [];
    for (const f of [0.2, 0.8, 0.5, 0.35, 0.65]) for (const band of bands) if (band.corr && band.v1 - band.v0 >= 3.2) cands.push({ band, u: band.ax.L * f });
    const placed: XZ[] = [];
    for (const spacing of [45, 22, 0]) for (const { band, u: uc } of cands) {
      if (placed.length >= Math.max(nStairs, wc ? clamp(Math.round(areaM / 2000), 1, 3) : 0)) break;
      const stairs = placed.length < nStairs, sg = band.edge === band.v0 ? 1 : -1, D = band.v1 - band.v0;
      const parts: [Kind, number, number][] = [];
      if (stairs) parts.push(['stairs', 3.6, 6.5]);
      if (stairs && lift) parts.push(['mechanical', 3, 3]);
      if (wc) parts.push(['restroom', 4.5, 7]);
      const tot = parts.reduce((s, p) => s + p[1], 0);
      if (tot > band.ax.L) continue;
      let u = clamp(uc - tot / 2, 0, band.ax.L - tot);
      const p = band.ax.pt(u + tot / 2, band.edge);
      if (placed.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < Math.max(spacing, tot)) || (spacing && ents.some((e) => Math.hypot(p[0] - e.at[0], p[1] - e.at[1]) < 13))) continue;
      if (corr.some((c) => { const q = band.ax.span(c.r); return c !== band.corr && q.u0 < u + tot && q.u1 > u && q.v0 < band.v1 - 0.2 && q.v1 > band.v0 + 0.2; })) continue;
      placed.push(p);
      const out = band.ax.dir(0, -sg);
      for (const [kind, w, d0] of parts) {
        const solid = kind === 'mechanical', d = D - d0 < 3.5 ? D : d0;
        cores.push({ r: band.ax.rect(u, band.edge, u + w, band.edge + sg * d), kind, core: true, solid, to: band.corr, door: band.ax.pt(u + w / 2, band.edge) });
        if (kind === 'stairs') links.push({ kind: 'stairs', at: band.ax.pt(u + w / 2, band.edge + sg * 1.5), n: out });
        if (solid) links.push({ kind: 'elevator', at: band.ax.pt(u + w / 2, band.edge), n: out });
        u += w;
      }
    }
  }

  const F = facing(main, ents[0].n), eu = F.uv(ents[0].at)[0];
  let core: ReturnType<Axes['span']> | null = null;
  const fronts = new Fronts({ use, poly, tenants, doors: ents, toLocal: (p) => frame.toLocal(p[0], p[1]), upstairs: floorsUp > 0, homes: homeLevels.includes(0) }, mode, areaM);
  const passage = !fronts.claims.length && mode === 'shops' && floorsUp > 0 && F.L > 18 && (venues0.length > 1 || (homes.length > 0 && venues0.length > 0));
  if (floorsUp && !links.some((l) => l.kind === 'stairs')) {
    if (areaM < 45 || F.L < 6 || F.D < 6.5) links.push({ kind: 'stairs', at: F.pt(eu > F.L / 2 ? F.L * 0.25 : F.L * 0.75, F.D * 0.7), n: F.dir(0, -1) });
    else {
      const w = 3.4, d = Math.min(5, F.D * 0.4), v0 = F.D - d;
      const u0 = passage ? clamp(eu - w / 2, 6, F.L - w - 6) : eu > F.L / 2 ? 0 : F.L - w;
      cores.push({ r: F.rect(u0, v0, u0 + w, F.D), kind: 'stairs', core: true, door: F.pt(u0 + w / 2, v0) });
      links.push({ kind: 'stairs', at: F.pt(u0 + w / 2, v0 + Math.min(1.5, d / 2)), n: F.dir(0, -1) });
      if (floorsUp >= 2 && (mode === 'halls' || mode === 'wings')) links.push({ kind: 'elevator', at: F.pt(u0 < 1 ? w : u0, v0 + 1.3), n: F.dir(u0 < 1 ? 1 : -1, 0) });
      core = { u0, u1: u0 + w, v0, v1: F.D };
    }
  }

  const frontage = !homes.length && mode === 'wings' ? fillFrontage<Slot>({ poly, tenants, doors: ents, claims: fronts.claims, corr, cores, links, bands }) : null;
  const world2 = (p: XZ): XZ => { const w = frame.toWorld(p[0], p[1]); return [Math.round(w[0] * 1000) / 1000, Math.round(w[1] * 1000) / 1000]; };
  const yawW = (dx: number, dz: number) => Math.round((yawFromDir(dx, dz) + frame.angle) * 1e4) / 1e4;
  const outline = poly.map((r) => r.map(world2));

  const perFloor = counted ? recorded / Math.max(1, floorsUp + (use === 'apartments' ? 1 : 0)) : 0;
  const floors: InteriorFloor[] = [];
  for (let level = lo; level <= hi; level++) {
    const R = makeRng(11, `floor:${b.id}:${level}`), pick = <T,>(xs: readonly T[]) => xs[Math.floor(R() * xs.length)];
    const ground = level === 0, here = venues.filter((v) => clamp(v.level, lo, hi) === level);
    let no = 0;
    const num = () => (level < 0 ? `B${++no}` : String((level + 1) * 100 + ++no));
    const slots: Slot[] = [], corrOf = new Map(corr.map((c): [Slot, Slot] => [c, { ...c }]));
    const add = (s: Slot) => { slots.push(s); return s; };
    const shareOut = (runs: [number, number][]) => {
      const k = level - lo, target = Math.round(perFloor * (k + 1)) - Math.round(perFloor * k);
      const ns = runs.map(([run, D]) => (run > 0 ? Math.max(1, Math.round(run / clamp(170 / D, 14, 20))) : 0));
      for (let sum = ns.reduce((a, n) => a + n, 0); sum < target; sum++) {
        let best = -1, most = 0;
        runs.forEach(([run, D], i) => {
          const size = (run * D) / (ns[i] + 0.5);
          if (ns[i] && run / (ns[i] + 1) >= Math.max(4.8, 30 / D) && size > most) { most = size; best = i; }
        });
        if (best < 0) break;
        ns[best]++;
      }
      return ns;
    };
    const around = (p: number, q: number) => (core ? minus([[p, q]], core.u0, core.u1, 2.5) : [[p, q] as Span]);
    const stairHall = (v: number, to: Slot, kind: Kind = 'corridor', unit?: string) => {
      if (core && core.v0 > v + 0.4) add({ r: F.rect(core.u0, v, core.u1, core.v0), kind, unit, name: kind === 'hall' ? 'Hallway' : '', to, door: F.pt((core.u0 + core.u1) / 2, v), open: true });
    };

    const apartment = (ax: Axes, u0: number, u1: number, edge: number, back: number, to?: Slot) => {
      const label = num(), W = u1 - u0, D = Math.abs(back - edge), sg = Math.sign(back - edge) || 1;
      const pt = (a: number, c: number) => ax.pt(u0 + a, edge + sg * c);
      const mk = (a: number, c: number, a1: number, c1: number, kind: Kind, name: string, parent: Slot | undefined, door: XZ, open = false) =>
        add({ r: ax.rect(u0 + a, edge + sg * c, u0 + a1, edge + sg * c1), kind, name, unit: label, to: parent, door, open });
      if (counted && W >= 4.5 && W < 7 && D >= 9.5) {
        const e = W - 2.3, v = D - clamp((D - 2.8) * 0.45, 3.4, 5), k = mk(0, 0, e, 2.8, 'kitchen', 'Kitchen', to, pt(e / 2, 0));
        mk(e, 0, W, 2.8, 'bathroom', 'Bathroom', k, pt(e, 1.4));
        const l = mk(0, 2.8, W, v, 'living', `Apt ${label}`, k, pt(e / 2, 2.8), true);
        mk(0, v, W, D, 'bedroom', 'Bedroom', l, pt(W - 1.3, v));
        return;
      }
      if (W < 7 || D < 5.5) { mk(0, 0, W, D, counted ? 'apartment' : 'living', `Apt ${label}`, to, pt(W / 2, 0)); return; }
      const beds = clamp(Math.floor((W - 4.5) / 4), 1, counted && W > 22 ? 4 : 3), lw = clamp(W - beds * 4.3, 3.8, W * 0.58), bw = (W - lw) / beds;
      const kd = D >= 7 ? clamp(D * 0.38, 3, 4.5) : 0, hd = 1.7;
      const first = mk(0, 0, lw, kd || D, kd ? 'kitchen' : 'living', kd ? 'Kitchen' : `Apt ${label}`, to, pt(lw / 2, 0));
      const living = kd ? mk(0, kd, lw, D, 'living', `Apt ${label}`, first, pt(lw / 2, kd), true) : first;
      const hall = mk(lw, 0, W, hd, 'hall', 'Hallway', first, pt(lw, hd / 2), true);
      const rest = D - hd;
      for (let i = 0; i < beds; i++) {
        const a = lw + i * bw, name = beds > 1 ? `Bedroom ${i + 1}` : 'Bedroom';
        if (i === 0 && rest >= 5.8) {
          const bd = hd + clamp(rest * 0.38, 2.5, 3.2);
          mk(a, hd, a + bw, bd, 'bathroom', 'Bathroom', hall, pt(a + bw * 0.6, hd));
          mk(a, bd, a + bw, D, 'bedroom', name, living, pt(a, bd + 1));
        } else if (i === 0 && bw >= 5.4) {
          mk(a, hd, a + 2.5, D, 'bathroom', 'Bathroom', hall, pt(a + 1.25, hd));
          mk(a + 2.5, hd, a + bw, D, 'bedroom', name, hall, pt(a + 3.5, hd));
        } else if (i === 0 && beds > 1) mk(a, hd, a + bw, D, 'bathroom', 'Bathroom', hall, pt(a + 1, hd));
        else mk(a, hd, a + bw, D, 'bedroom', name, hall, pt(a + Math.min(1, bw / 2), hd));
      }
    };

    type Want = { kind: Kind; w: number; name?: string; tenant?: string; at?: XZ };
    const venueWants: Want[] = here.map((v) => ({ kind: v.kind === 'office' ? 'open_office' : v.kind, w: v.kind === 'office' ? 12 : Math.min(KINDS[v.kind].width, 16), name: v.t.name, tenant: v.t.id, at: v.at }));

    const wingFloor = () => {
      if (ground) ents.slice(0, 6).forEach((e, i) => {
        if (slots.some((s) => inRect(s.r, e.at[0] + e.n[0], e.at[1] + e.n[1]))) return;
        const alongX = Math.abs(e.n[0]) > Math.abs(e.n[1]), d: XZ = alongX ? [Math.sign(e.n[0]), 0] : [0, Math.sign(e.n[1])];
        let t = 0.5;
        while (t < 24 && !corr.some((c) => inRect(c.r, e.at[0] + d[0] * t, e.at[1] + d[1] * t))) t += 0.25;
        if (t >= 24) { if (i > 0) return; t = 6; }
        const h = (i === 0 ? (residential ? 5.5 : clamp(Math.sqrt(areaM) / 5, 5.5, 12)) : cw + 0.6) / 2;
        const a: XZ = [e.at[0] - d[0] * 3 - Math.abs(d[1]) * h, e.at[1] - d[1] * 3 - Math.abs(d[0]) * h], c: XZ = [e.at[0] + d[0] * (t + 0.3) + Math.abs(d[1]) * h, e.at[1] + d[1] * (t + 0.3) + Math.abs(d[0]) * h];
        add({ r: rectOf([a, c]), kind: i === 0 ? 'lobby' : 'corridor', name: i === 0 ? 'Lobby' : 'Entrance' });
      });
      const free: Band[] = [];
      for (const band of bands) {
        let spans: Span[] = [[band.u0, band.u1]];
        const mid = band.edge + (band.edge === band.v0 ? 1 : -1);
        for (const s of [...corr, ...cores, ...slots]) { const q = band.ax.span(s.r); if (q.v0 <= mid && q.v1 >= mid) spans = minus(spans, q.u0, q.u1); }
        for (const [p, q] of spans) if (q - p >= 2.8) free.push({ ...band, u0: p, u1: q });
      }
      const scale = clamp(Math.sqrt(areaM / 5000), 1, residential ? 1.5 : 2.2);
      const queue: Want[] = venueWants.filter((v) => v.kind !== 'open_office' || here.length <= 8 || use === 'commercial').slice(0, 30);
      const extra = (kind: Kind, w = KINDS[kind].width) => queue.push({ kind, w });
      if (ground && (use === 'academic' || use === 'research') && areaM > 1200) { extra('lecture'); if (areaM > 2500 && !here.length) extra('cafe', 10); }
      if (use === 'dorm') { extra('lounge'); if (level % 2 === 0 || areaM > 1500) extra('laundry'); else extra('meeting'); }
      if (flatsUse && ground && areaM > 700) { extra('lounge'); extra('laundry'); }
      if (use === 'hotel' && ground) { extra('restaurant'); extra('fitness', 10); }
      if (use === 'union' && !ground) extra('lecture');
      const left = free.map((s) => s.u1 - s.u0), given: Want[][] = free.map(() => []);
      for (const q of queue) {
        let bi = -1, bs = Infinity;
        free.forEach((s, i) => {
          if (left[i] < (q.kind === 'lecture' ? 13 : Math.min(q.w, 7)) || (q.kind === 'lecture' && s.v1 - s.v0 < 7)) return;
          const c = s.ax.pt((s.u0 + s.u1) / 2, s.edge);
          const sc = (q.at ? Math.hypot(c[0] - q.at[0], c[1] - q.at[1]) + (s.exterior ? 0 : 15) : R() * 30 - left[i] * 0.3);
          if (sc < bs) { bs = sc; bi = i; }
        });
        if (bi >= 0) { left[bi] -= q.w; given[bi].push(q); }
      }
      const mix: Kind[] = use === 'union' ? (ground ? ['lounge', 'meeting', 'lounge', 'dining', 'cafe'] : ['meeting', 'lounge', 'office', 'classroom']) : MIX[use] ?? ['office'];
      const shares = counted && (use === 'apartments' || !ground) ? shareOut(free.map((s, i) => [s.v1 - s.v0 >= 4.5 && left[i] > 2 ? left[i] : 0, s.v1 - s.v0])) : [];
      free.forEach((s, i) => {
        const len = s.u1 - s.u0, D = s.v1 - s.v0, list = given[i], flats: boolean[] = list.map(() => false);
        let used = list.reduce((a, q) => a + q.w, 0);
        if (shares[i]) {
          const run = len - used, n = shares[i];
          for (let k = 0; k < n; k++) { list.push({ kind: 'apartment', w: run / n }); flats.push(true); }
          used = len;
        }
        while (len - used > 2) {
          const flat = flatsUse && D >= 5 && (use === 'apartments' || !ground), kind: Kind = D < 3 ? 'storage' : use === 'commercial' && ground && !here.length ? pick(['shop', 'restaurant', 'lounge'] as Kind[]) : use === 'commercial' && flatsUse && ground ? pick(['lounge', 'meeting', 'office'] as Kind[]) : pick(mix);
          const w = (flat ? 12 : kind === 'bedroom' ? 4.6 : KINDS[kind].width) * scale * (flat ? 1 : 0.9 + R() * 0.25);
          if (list.length && len - used < w * 0.55) break;
          list.push({ kind, w }); flats.push(flat); used += w;
        }
        const at = list[0]?.at, flipList = !!at && s.ax.uv(at)[0] > (s.u0 + s.u1) / 2;
        if (flipList) { list.reverse(); flats.reverse(); }
        let u = s.u0;
        const back = s.edge === s.v0 ? s.v1 : s.v0, to = s.corr && corrOf.get(s.corr);
        list.forEach((q, k) => {
          const w = (q.w / used) * len;
          if (flats[k]) apartment(s.ax, u, u + w, s.edge, back, to);
          else add({
            r: s.ax.rect(u, s.v0, u + w, s.v1), kind: q.kind, tenant: q.tenant, to, door: s.ax.pt(u + Math.min(w / 2, 1.8), s.edge),
            name: q.name ?? (q.kind === 'dorm' || q.kind === 'bedroom' ? `Room ${num()}` : NUMBERED.has(q.kind) ? `${KINDS[q.kind].label} ${num()}` : KINDS[q.kind].label),
          });
          u += w;
        });
      });
      for (const c of corr) slots.push(corrOf.get(c)!);
    };

    const houseFloor = () => {
      const { L, D } = F, unit = 'house', flip = eu > L / 2, U = (u: number) => (flip ? L - u : u);
      for (const w of wings.slice(1)) add({ r: w, kind: ground ? 'living' : 'bedroom', unit, name: ground ? 'Den' : 'Bedroom' });
      const mk = (a: number, c: number, a1: number, c1: number, kind: Kind, name: string, to?: Slot, door?: XZ, open = false) =>
        add({ r: F.rect(U(a), c, U(a1), c1), kind, name, unit, to, door: door && F.pt(U(door[0]), door[1]), open });
      if (D < 9.5 || L < 6.5) {
        if (L < 8) { mk(0, 0, L, D, ground ? 'living' : 'bedroom', ground ? 'Living Room' : 'Bedroom'); return; }
        const a = mk(0, 0, L * 0.55, D, ground ? 'living' : 'bedroom', ground ? 'Living Room' : 'Bedroom');
        mk(L * 0.55, 0, L, D, ground ? 'kitchen' : 'bathroom', ground ? 'Kitchen' : 'Bathroom', a, [L * 0.55, Math.min(1.5, D / 2)]);
        return;
      }
      const fd = Math.min(clamp(D * 0.45, 3.6, 9), core ? core.v0 - 1.7 : Infinity), hv = fd + 1.7, end = core ? L - (core.u1 - core.u0) : L, depth = D - hv;
      const nFront = clamp(Math.round(L / 7), 1, 6), fw = L / nFront;
      const hall = mk(0, fd, L, hv, 'hall', 'Hallway');
      stairHall(hv, hall, 'hall', unit);
      let beds = 0;
      for (let i = 0; i < nFront; i++) mk(i * fw, 0, (i + 1) * fw, fd, ground ? (i === 3 ? 'office' : 'living') : 'bedroom', ground ? ['Living Room', 'Dining Room', 'Den', 'Study', 'Parlour', 'Sunroom'][i] : `Bedroom ${++beds}`, hall, [i * fw + Math.min(2, fw / 2), fd], ground && i < 2);
      const ks: [Kind, number][] = ground ? [['kitchen', 5], ['bathroom', 2.8]] : [['bathroom', 2.8]];
      const spare = end - ks.reduce((s, q) => s + q[1], 0);
      for (let i = 0, n = spare > 2.5 ? Math.max(1, Math.round(spare / 4.4)) : 0; i < n; i++) ks.push(i % 4 === 3 ? ['bathroom', 3] : ['bedroom', 4.4]);
      const tot = ks.reduce((s, q) => s + q[1], 0), rows = depth > 13 ? 2 : 1, split = hv + depth / rows;
      let u = 0;
      for (const [kind, w0] of ks) {
        const w = (w0 / tot) * end, name = kind === 'bedroom' ? `Bedroom ${++beds}` : KINDS[kind].label;
        const s = mk(u, hv, u + w, split, kind, name, hall, [u + Math.min(1.2, w / 2), hv], kind === 'kitchen');
        if (rows > 1) mk(u, split, u + w, D, kind === 'kitchen' ? 'living' : 'office', kind === 'kitchen' ? 'Sunroom' : 'Study', s, [u + w / 2, split], kind === 'kitchen');
        u += w;
      }
    };

    const shopFloor = () => {
      for (const w of wings.slice(1)) {
        const v = ground ? venueWants.find((q) => !slots.some((s) => s.tenant === q.tenant)) : undefined;
        add({ r: w, kind: v?.kind ?? (!ground && (flatsUse || (use === 'commercial' && areaM < 900)) ? 'living' : fallbackKind), name: v?.name, tenant: v?.tenant });
      }
    };
    const venue = (u0: number, u1: number, { kind, name, tenant }: Want) => {
      const W = u1 - u0, { D } = F, food = kind === 'restaurant' || kind === 'cafe' || kind === 'bar';
      const backD = D > 11 && W > 4.5 ? clamp(D * 0.3, 3.8, food ? 9 : 7) : 0, v = D - backD;
      const front = add({ r: F.rect(u0, 0, u1, v), kind, name, tenant });
      if (!backD) return;
      const spans = around(u0, u1);
      if (core && core.u0 >= u0 - 0.1 && core.u1 <= u1 + 0.1) stairHall(v, front);
      const back: Kind = food ? 'kitchen_pro' : kind === 'clinic' ? 'clinic' : kind === 'bank' || kind === 'open_office' || kind === 'workshop' ? 'office' : 'storage';
      let wc = false;
      for (const [p, q] of spans) {
        const ks: [Kind, number][] = [];
        if (!wc && q - p >= 6) { ks.push(['restroom', 3.2]); wc = true; }
        const spare = q - p - (ks.length ? 3.2 : 0), wide = spare > 11;
        ks.push([back, Math.max(3, wide ? spare - 5 : spare)]);
        if (wide) ks.push([back === 'office' ? 'storage' : 'office', 5]);
        divide(p, q, ks, (a, c, k) => add({ r: F.rect(a, v, c, D), kind: k, to: front, door: F.pt((a + c) / 2, v), tenant, name: k === 'clinic' ? 'Exam Room' : undefined }));
      }
    };
    const mainShops = () => {
      const list = venueWants.slice(0, Math.max(1, Math.floor(F.L / 6))).sort((p, q) => F.uv(p.at!)[0] - F.uv(q.at!)[0]);
      if (ground && !list.length) list.push({ kind: use === 'medical' ? 'clinic' : use === 'civic' ? 'open_office' : use === 'commercial' ? guessTenant(b) : fallbackKind, name: b.name, w: 1 });
      const row = (p: number, q: number, items: Want[]) => {
        const n = clamp(items.length, 1, Math.max(1, Math.floor((q - p) / 5)));
        for (let i = 0; i < n; i++) venue(p + ((q - p) * i) / n, p + ((q - p) * (i + 1)) / n, items[i]);
      };
      if (list.length) {
        const it = list[0];
        if (core && passage) {
          add({ r: F.rect(core.u0, 0, core.u1, core.v0), kind: 'corridor', name: 'Entrance' });
          const before = list.filter((q) => F.uv(q.at ?? F.pt(0, 0))[0] < core!.u0 + 1.7).length, k = list.length > 1 ? clamp(before, 1, list.length - 1) : before;
          const other: Want[] = [{ kind: 'lounge', name: 'Lobby', w: 1 }];
          row(0, core.u0, list.slice(0, k).length ? list.slice(0, k) : other);
          row(core.u1, F.L, list.slice(k).length ? list.slice(k) : other);
        } else if (list.length === 1 && (it.kind === 'clinic' || it.kind === 'open_office') && F.L > 14 && F.D > 11) {
          const v = Math.min(F.D * 0.45, core?.v0 ?? Infinity), rec = add({ r: F.rect(0, 0, F.L, v), kind: it.kind === 'clinic' ? 'lounge' : it.kind, name: it.name, tenant: it.tenant });
          stairHall(v, rec);
          let n = 0;
          for (const [p, q] of around(0, F.L)) evenly(p, q, 5.5, (a, c) => {
            const kind: Kind = n++ === 0 ? 'restroom' : it.kind === 'clinic' ? (n % 4 ? 'clinic' : 'office') : n === 2 ? 'meeting' : 'office';
            add({ r: F.rect(a, v, c, F.D), kind, to: rec, door: F.pt((a + c) / 2, v), name: kind === 'clinic' ? `Exam Room ${n - 1}` : undefined });
          });
        } else row(0, F.L, list);
        return;
      }
      const flats = flatsUse || (use === 'commercial' && areaM < 900), cv = core?.v0 ?? F.D - 2.2;
      const c = add({ r: F.rect(0, cv - 2.2, F.L, cv), kind: 'corridor', name: '' });
      const m = F.D / 2 - 1.1, shares = counted && cv >= 6 ? shareOut(cv > 16 ? [[F.L, m], ...around(0, F.L).map(([p, q]): [number, number] => [q - p, m])] : [[F.L, cv - 2.2]]) : [];
      const fill = (p: number, q: number, e: number, bk: number) => {
        if (flats) evenly(p, q, shares.length ? (q - p) / shares.shift()! : 11, (a, d) => apartment(F, a, d, e, bk, c));
        else evenly(p, q, 7, (a, d, i) => add({ r: F.rect(a, e, d, bk), kind: i === 0 && q - p > 9 ? 'restroom' : use === 'medical' ? 'clinic' : i % 3 === 2 ? 'meeting' : i === 1 && q - p > 16 ? 'open_office' : 'office', to: c, door: F.pt((a + d) / 2, e) }));
      };
      if (cv < 6) { slots.length = 0; if (flats) apartment(F, 0, F.L, cv, 0, undefined); else add({ r: main, kind: 'office' }); return; }
      if (cv > 16) {
        c.r = F.rect(0, m, F.L, m + 2.2);
        stairHall(m + 2.2, c);
        fill(0, F.L, m, 0);
        for (const [p, q] of around(0, F.L)) fill(p, q, m + 2.2, F.D);
      } else {
        fill(0, F.L, cv - 2.2, 0);
        for (const [p, q] of around(0, F.L)) evenly(p, q, 6, (a, d, i) => add({ r: F.rect(a, cv, d, F.D), kind: flats && !i ? 'laundry' : 'storage', to: c, door: F.pt((a + d) / 2, cv) }));
      }
    };

    const hallFloor = () => {
      const big = BIG[use]!, support = SUPPORT[use] ?? [];
      const wants = venueWants.slice(0, 12);
      wings.forEach((w, wi) => {
        const f = wi === 0 ? F : facing(w, ents[0].n), { L, D } = f;
        if (L * D < 250 || L < 11 || D < 12 || !support.length) { add({ r: w, kind: wi === 0 || !support.length ? big : support[1][0] }); return; }
        const side = L > D * 1.6, sd = clamp((side ? L : D) * 0.24, 6, 14), right = wi === 0 ? eu < L / 2 : true;
        const ld = ground && wi === 0 ? clamp(D * 0.16, 5, 10) : 0;
        const lobby = ld ? add({ r: f.rect(0, 0, L, ld), kind: 'lobby', name: use === 'worship' ? 'Narthex' : 'Lobby' }) : undefined;
        const h0 = side && !right ? sd : 0, hl = side ? L - sd : L, h1 = side ? D : D - sd;
        const bays = use === 'gym' || use === 'museum' || use === 'library' || use === 'stadium' || (use === 'industrial' && !ground) ? Math.max(1, Math.round(hl / (use === 'gym' ? 45 : 32))) : 1, bl = hl / bays;
        const made: Slot[] = [];
        for (let i = 0; i < bays; i++) {
          const a = h0 + i * bl, kind: Kind = use === 'gym' && (i > 0 || !ground || wi > 0) ? 'fitness' : big;
          const name = use === 'arena' ? 'Arena Floor' : kind === 'library' ? (ground && !i ? 'Reading Room' : 'Stacks') : kind === 'concourse' ? 'Concourse' : kind === 'gallery' && bays > 1 ? `Gallery ${i + 1}` : undefined;
          made.push(add({ r: f.rect(a, ld, a + bl, h1), kind, name, to: lobby ?? made[i - 1], door: lobby ? f.pt(a + bl / 2, ld) : f.pt(a, (ld + h1) / 2), open: lobby ? true : undefined }));
        }
        const sLen = side ? D - ld : L, fit: Want[] = [...wants.splice(0, Math.max(1, Math.floor(sLen / 25)))];
        let tot = fit.reduce((s, q) => s + q.w, 0);
        for (let i = 0; i < 30 && tot < sLen - 3; i++) {
          const [kind, sw] = support[i < support.length ? i : 1 + (i % (support.length - 1))];
          fit.push({ kind, w: sw * clamp(sLen / 120, 1, 3) }); tot += fit[fit.length - 1].w;
          if (i === support.length - 1 && tot > sLen * 0.6) break;
        }
        divide(0, sLen, fit.map((q) => [q, q.w]), (a, c, q) => {
          const m = (a + c) / 2, e = right ? L - sd : sd;
          add({
            r: side ? f.rect(e, ld + a, right ? L : 0, ld + c) : f.rect(a, h1, c, D), kind: q.kind, name: q.name, tenant: q.tenant,
            to: made[side ? (right ? bays - 1 : 0) : clamp(Math.floor(m / bl), 0, bays - 1)], door: side ? f.pt(e, ld + m) : f.pt(m, h1),
          });
        });
      });
    };

    if (mode === 'single') add({ r: bb, kind: here[0]?.kind ?? fallbackKind, name: here[0]?.t.name ?? b.name, tenant: here[0]?.t.id });
    else if (mode === 'wings') wingFloor();
    else if (mode === 'house') houseFloor();
    else if (mode === 'shops') { mainShops(); shopFloor(); }
    else hallFloor();
    if (ground && fronts.claims.length) slots.splice(0, slots.length, ...(frontage ?? fronts.apply(slots, cores.map((c) => ({ ...c, to: c.to && corrOf.get(c.to) })), fallbackKind)));
    else for (const c of cores) add({ ...c, to: c.to && corrOf.get(c.to) });
    floors.push(resolveFloor(slots.filter((s) => rw(s.r) > 0.3 && rd(s.r) > 0.3), level));
  }

  function resolveFloor(list: Slot[], level: number): InteriorFloor {
    if (!list.length) list = [{ r: bb, kind: fallbackKind }];
    const snaps = (ks: ['x0' | 'z0', 'x1' | 'z1'], verts: number[], from: number, to: number) => {
      const vals = [...new Set(list.flatMap((s) => ks.map((k) => s.r[k])))].sort((a, c) => a - c), map = new Map<number, number>(), cuts: number[] = [];
      for (let i = 0; i < vals.length;) {
        let j = i;
        while (j < vals.length && vals[j] - vals[i] < 0.35) j++;
        const v = verts.find((c) => c > vals[i] - 0.25 && c < vals[j - 1] + 0.25) ?? Math.round(vals[i] * 100) / 100;
        for (; i < j; i++) map.set(vals[i], v);
        cuts.push(v);
      }
      for (const s of list) ks.forEach((k) => (s.r[k] = map.get(s.r[k])!));
      const step = clamp(Math.sqrt(areaM) / 12, 3, 14);
      const grid = cuts.slice();
      for (let x = from + step; x < to - 1; x += step) if (!grid.some((c) => Math.abs(c - x) < 1)) cuts.push(Math.round(x));
      return cuts;
    };
    list.forEach((s) => (s.r = { ...s.r }));
    const cx = snaps(['x0', 'x1'], vx, bb.x0, bb.x1), cz = snaps(['z0', 'z1'], vz, bb.z0, bb.z1);
    const P = new Partition(poly, cx, cz), pcs = P.pieces, lab = new Int32Array(pcs.length).fill(-1);
    pcs.forEach((p, i) => { for (let k = list.length - 1; k >= 0; k--) if (inRect(list[k].r, p.cx, p.cz)) { lab[i] = k; break; } });
    const spread = (ok: (s: Slot) => boolean) => {
      const dist = new Float32Array(pcs.length).fill(Infinity), heap: [number, number][] = [];
      const less = (i: number) => { while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
      const push = (d: number, i: number) => { heap.push([d, i]); less(heap.length - 1); };
      const free = lab.map((l) => (l < 0 ? 1 : 0));
      pcs.forEach((p, i) => { if (lab[i] >= 0 && ok(list[lab[i]]) && p.nb.some((n) => free[n.p])) push(0, i); });
      while (heap.length) {
        const [d, i] = heap[0], last = heap.pop()!;
        if (heap.length) {
          heap[0] = last;
          for (let k = 0; ;) { let m = k; for (const c of [2 * k + 1, 2 * k + 2]) if (c < heap.length && heap[c][0] < heap[m][0]) m = c; if (m === k) break; [heap[k], heap[m]] = [heap[m], heap[k]]; k = m; }
        }
        if (d > dist[i]) continue;
        for (const n of pcs[i].nb) {
          if (!free[n.p]) continue;
          const nd = d + Math.hypot(pcs[i].cx - pcs[n.p].cx, pcs[i].cz - pcs[n.p].cz);
          if (nd < dist[n.p]) { dist[n.p] = nd; lab[n.p] = lab[i]; push(nd, n.p); }
        }
      }
    };
    spread((s) => !s.core); spread((s) => !s.solid);
    for (let i = 0; i < pcs.length; i++) if (lab[i] < 0) {
      lab[i] = list.push({ r: bb, kind: fallbackKind }) - 1;
      const q = [i];
      while (q.length) for (const n of pcs[q.pop()!].nb) if (lab[n.p] < 0) { lab[n.p] = lab[i]; q.push(n.p); }
    }
    for (let pass = 0; pass < 5; pass++) {
      const seen = new Uint8Array(pcs.length), comps: { l: number; ids: number[]; a: number }[] = [];
      for (let i = 0; i < pcs.length; i++) {
        if (seen[i]) continue;
        const ids = [i]; seen[i] = 1; let a = 0;
        for (let h = 0; h < ids.length; h++) { a += pcs[ids[h]].area; for (const n of pcs[ids[h]].nb) if (!seen[n.p] && lab[n.p] === lab[i]) { seen[n.p] = 1; ids.push(n.p); } }
        comps.push({ l: lab[i], ids, a });
      }
      comps.sort((p, q) => q.a - p.a);
      const kept = new Set<number>();
      let changed = false;
      for (const c of comps) {
        const scrap = kept.has(c.l), s = list[c.l], shared = new Map<number, number>();
        kept.add(c.l);
        for (const i of c.ids) for (const n of pcs[i].nb) if (lab[n.p] !== c.l && !list[lab[n.p]].solid) shared.set(lab[n.p], (shared.get(lab[n.p]) ?? 0) + n.len);
        let best = -1, bl = 0;
        for (const [o, l] of shared) if (l > bl) { bl = l; best = o; }
        let xs0 = Infinity, xs1 = -Infinity, zs0 = Infinity, zs1 = -Infinity;
        for (const i of c.ids) { xs0 = Math.min(xs0, pcs[i].cx); xs1 = Math.max(xs1, pcs[i].cx); zs0 = Math.min(zs0, pcs[i].cz); zs1 = Math.max(zs1, pcs[i].cz); }
        const circ = isCirculation(s.kind), small = c.a < (circ || s.kind === 'bathroom' || s.core ? 3.5 : 6);
        const thin = !circ && Math.max(xs1 - xs0, zs1 - zs0) > 6 && c.a / Math.hypot(xs1 - xs0, zs1 - zs0) < 1.8;
        if (best >= 0 && (small || thin || bl < 1.3 || (scrap && c.a < (circ ? 4 : 20)) || (scrap && s.solid))) { c.ids.forEach((i) => (lab[i] = best)); changed = true; }
        else if (scrap) { const nl = list.push({ ...s, to: undefined, door: undefined, solid: false, kind: s.core ? 'storage' : s.kind, name: s.core ? undefined : s.name }) - 1; c.ids.forEach((i) => (lab[i] = nl)); changed = true; }
      }
      if (!changed) break;
    }
    const fin: { s: Slot; poly: Polygon }[] = [];
    for (const [l, ps] of P.merge(lab)) for (const p of ps) if (!list[l].solid && polyArea(p) > 1) fin.push({ s: list[l], poly: p });
    if (!fin.length) fin.push({ s: { r: bb, kind: fallbackKind }, poly });
    fin.sort((p, q) => +isCirculation(q.s.kind) - +isCirculation(p.s.kind));
    const rooms: InteriorRoom[] = fin.map((f, i) => {
      const r: InteriorRoom = { id: `${level}_${i}`, kind: f.s.kind, polygon: f.poly.map((g2) => g2.map(world2)) };
      const name = f.s.name ?? KINDS[f.s.kind].label;
      if (name) r.name = name;
      if (f.s.unit) r.unit = `${level}:${f.s.unit}`;
      if (f.s.tenant) r.tenant = f.s.tenant;
      return r;
    });
    for (const h of homes) {
      if (clamp(Math.round(Number(h.level) || 0), lo, hi) !== level) continue;
      const [x, z] = frame.toLocal(h.spawn.at[0], h.spawn.at[1]);
      const score = (i: number) => { const f = fin[i]; return (rooms[i].home ? 1e5 : 0) + (f.s.unit || f.s.kind === 'dorm' || f.s.kind === 'bedroom' ? 0 : isCirculation(f.s.kind) || f.s.core ? 2000 : 1000) + (inPoly(f.poly, x, z) ? 0 : 1 + nearestEdge(f.poly, x, z).d); };
      const i = fin.map((_, k) => k).sort((p, q) => score(p) - score(q))[0];
      const unit = rooms[i].unit ?? `${level}:${h.id}`;
      const members = rooms.filter((r, k) => k === i || r.unit === unit);
      members.forEach((r) => { r.unit = unit; r.home = h.id; });
      const lead = members.find((r) => r.kind === 'living') ?? rooms[i];
      if (h.roomId && !rooms.some((r) => r.id === h.roomId && r !== lead)) lead.id = h.roomId;
      lead.name = h.name;
    }
    const index = new Map(fin.map((f, i) => [f.s, i])), boxes = fin.map((f) => rectOf(f.poly[0]));
    const openings: Opening[] = [];
    fin.forEach((f) => {
      const t = f.s.to ? index.get(f.s.to) : undefined;
      if (t === undefined || !f.s.door) return;
      const open = f.s.open ?? !!KINDS[f.s.kind].open, ring = f.poly[0];
      let best: { x: number; z: number; nx: number; nz: number; w: number; sc: number } | undefined;
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], c = ring[(i + 1) % ring.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]);
        if (L < 1.4 || !inRect(boxes[t], (a[0] + c[0]) / 2, (a[1] + c[1]) / 2, L / 2 + 0.3)) continue;
        const dx = (c[0] - a[0]) / L, dz = (c[1] - a[1]) / L, N = Math.ceil(L / 0.4), want = (f.s.door[0] - a[0]) * dx + (f.s.door[1] - a[1]) * dz;
        let s0 = -1;
        for (let k = 0; k <= N; k++) {
          const m = ((k + 0.5) / N) * L, on = k < N && inPoly(fin[t].poly, a[0] + dx * m + dz * 0.15, a[1] + dz * m - dx * 0.15);
          if (on && s0 < 0) s0 = (k / N) * L;
          if (on || s0 < 0) continue;
          const s1 = (k / N) * L, run = s1 - s0;
          if (run >= 1.4) {
            const w = open ? Math.max(1.2, f.s.kind === 'hall' ? Math.min(run - 0.3, 3) : f.s.unit ? Math.min(run - 0.8, 3.2) : isCirculation(fin[t].s.kind) || f.s.tenant ? clamp(run * 0.45, 2.2, 5) : 1.4) : Math.min(run - 0.3, KINDS[f.s.kind].door ?? 1.3);
            const at = clamp(open && !f.s.unit ? (s0 + s1) / 2 : want, s0 + w / 2 + 0.1, s1 - w / 2 - 0.1), x = a[0] + dx * at, z = a[1] + dz * at, sc = Math.hypot(x - f.s.door[0], z - f.s.door[1]);
            if (!best || sc < best.sc) best = { x, z, nx: -dz, nz: dx, w, sc };
          }
          s0 = -1;
        }
      }
      if (best) openings.push({ at: world2([best.x, best.z]), yaw: yawW(best.nx, best.nz), width: Math.round(best.w * 100) / 100, kind: open && (best.w > 1.45 || f.s.unit) ? 'open' : 'door' });
    });
    if (level === 0) ents.forEach((e, i) => openings.push({ at: world2(e.at), yaw: yawW(-e.n[0], -e.n[1]), width: i === 0 && areaM > 400 ? 2.2 : 1.5, kind: 'exit' }));
    const r2 = (v: number) => Math.round(v * 100) / 100;
    const fl: InteriorFloor = { level, y: r2(level * storey), height: r2(floorsUp ? Math.min(storey - 0.3, residential ? 3 : 3.6) : storey), name: level < 0 ? `Basement ${-level}` : `Floor ${level + 1}`, outline, rooms, openings };
    if (level < hi) fl.links = links.map((l) => ({ kind: l.kind, at: world2(l.at), yaw: yawW(l.n[0], l.n[1]) }));
    return fl;
  }

  return {
    id: b.interiorId ?? homes.find((h) => h.interiorId)?.interiorId ?? b.id, buildingId: b.id, name: b.name || tenants[0]?.name || homes[0]?.address || b.address || 'Building', kind: use, floors,
    provenance: { status: 'inferred', sources: [`Procedurally generated from the building footprint, kind "${b.kind}", ${floors.length} level(s)${tenants.length ? ` and ${tenants.length} listed tenant(s)` : ''}. Not a surveyed floor plan.`] },
  };
}

function divide<T>(p: number, q: number, items: [T, number][], f: (a: number, c: number, item: T) => void) {
  const tot = items.reduce((s, i) => s + i[1], 0);
  let u = p;
  for (const [it, w0] of items) { const w = (w0 / tot) * (q - p); f(u, u + w, it); u += w; }
}
function evenly(p: number, q: number, size: number, f: (a: number, c: number, i: number) => void) {
  const n = Math.max(1, Math.round((q - p) / size)), w = (q - p) / n;
  for (let i = 0; i < n; i++) f(p + i * w, p + (i + 1) * w, i);
}
