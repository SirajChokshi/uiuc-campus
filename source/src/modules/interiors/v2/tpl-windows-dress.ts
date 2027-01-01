



import type { Building, Facade } from '../../../core/data.ts';
import type { Item } from '../furnish.ts';
import type { Kind, Use } from '../kinds.ts';
import type { Finish } from '../looks/stage.ts';
import { rgb, shade, type Mat, type Mesher } from '../mesher.ts';
import type { Cut, Plan, PRoom, Wall } from '../plan.ts';
import { ownerOf } from './claimed.ts';

type V = [number, number, number];
type P2 = [number, number];
export type Joinery = 'sash' | 'casement' | 'metal' | 'shop' | 'works';
export type Cover = 'none' | 'curtains' | 'blinds' | 'shade' | 'cafe';
export type Head = 'flat' | 'arch' | 'point';
export type Heater = 'none' | 'radiator' | 'convector' | 'unit';
export interface Dress { joinery: Joinery; cover: Cover; head: Head; frame: number; casing: number; cloth: number; cols: number; rows: number; drop: number; heater: Heater; full: boolean; pelmet: boolean }

export interface Glazing { b: Partial<Building>; use: Use; facade: Partial<Facade>; side: (w: Wall) => Partial<Facade>; owns: (r: PRoom) => boolean; fronts: WeakSet<Wall>; stairs?: { o: [number, number]; run: number }[] }
interface Site { b: Partial<Building>; use: Use; facade: Partial<Facade>; seed: number; old: boolean }
interface Floor extends Glazing, Site { rooms: Map<PRoom, Dress>; items?: Item[][]; of?: Item[] }
const floors = new WeakMap<Plan, Floor>();
const asked = new WeakMap<PRoom, Partial<Dress> & { bare?: boolean }>();

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const hex = (c: string | undefined) => (typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) ? parseInt(c.slice(1), 16) : undefined);
const luma = (c: number) => (((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11) / 255;
const woody = (c: number) => (c >> 16) - (c & 255) > 34 && ((c >> 16) & 255) < 0xa0;
const stuff = (c: number): Mat => (woody(c) ? 'wood' : 'paint');
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h ^= h >>> 15; return Math.imul(h, 2246822507) >>> 0; };

const OLD = /histor|classic|tradition|georgian|colonial|revival|gothic|romanesque|beaux|victo|italianate|queen_anne|tudor|ornate|heritage|deco|craftsman|prairie|foursquare/;
const NEW = /modern|contempor|minimal|industrial|brutal|international|podium|chain|strip/;
const HOME = new Set<Kind>(['bedroom', 'living', 'apartment', 'dining_room']);
const WORK = new Set<Kind>(['office', 'open_office', 'meeting', 'classroom', 'computer_lab', 'lab', 'clinic', 'lecture']);
const SOFT = new Set<Kind>(['lounge', 'ballroom', 'music']);
const TRADE = new Set<Kind>(['shop', 'cafe', 'restaurant', 'bar', 'salon']);
const WARMED = new Set<Kind>(['bedroom', 'living', 'apartment', 'dining_room', 'dorm', 'office', 'open_office', 'meeting', 'classroom', 'library', 'corridor', 'lounge', 'computer_lab']);
const CLOTH = [0xcfc4ae, 0x8a9a86, 0x6f7f96, 0xa8806a, 0xd9d4c8, 0x7d6a5c, 0xa89a78, 0x5f6f6a];
const RICH = [0x7a2e2e, 0x34485e, 0x4f5e3e, 0x8a6a3a, 0x5e4a5e];

function siteOf(b: Partial<Building>, use: Use, facade: Partial<Facade>, family?: 'historic' | 'modern'): Site {
  const style = String(b.style ?? '').toLowerCase(), year = b.yearBuilt;
  const old = family ? family === 'historic' : OLD.test(style) || (!NEW.test(style) && !!year && year < 1945);
  return { b, use, facade, seed: hash(b.id ?? ''), old };
}

export function noteDress(p: Plan, g: Glazing) {
  floors.set(p, { ...g, ...siteOf(g.b, g.use, g.facade, p.family), rooms: new Map() });
}
export function noteStairs(p: Plan, stairs: Glazing['stairs']) { const F = floors.get(p); if (F) F.stairs = stairs; }

export function treatmentFor(kind: Kind, o: { use?: Use; b?: Partial<Building>; old?: boolean; key?: string; raw?: string } = {}): Dress {
  const b = o.b ?? {};
  return choose(siteOf(b, o.use ?? (HOME.has(kind) ? 'house' : 'office'), b.facade ?? {}, o.old === undefined ? undefined : o.old ? 'historic' : 'modern'), kind, o.raw ?? kind, o.key ?? kind, o.key ?? kind);
}

function choose(F: Site, k: Kind, raw: string, group: string, key: string, look?: PRoom['look']): Dress {
  const { facade: f, use, old, seed } = F, st = f.windowStyle ?? 'punched';
  const pick = hash(`${seed}:${group}`), own = hash(`${seed}:${key}`);
  const sheet = st === 'curtain' || st === 'ribbon', home = HOME.has(k) || (use === 'house' && k !== 'garage'), hotel = raw === 'hotel_room' || (use === 'hotel' && HOME.has(k));
  const joinery: Joinery = k === 'workshop' || k === 'garage' || k === 'gym' ? 'works' : sheet ? 'metal' : old || use === 'house' ? 'sash'
    : HOME.has(k) || use === 'apartments' || use === 'dorm' ? ((F.b.yearBuilt ?? 1990) < 2005 ? 'casement' : 'metal') : 'metal';
  const seen = hex(f.frameColor);
  const frame = look?.frame ?? (joinery === 'sash' ? (seen !== undefined && (woody(seen) || luma(seen) > 0.7) ? seen : old && !home ? 0x6e4c34 : 0xeeebe2)
    : joinery === 'casement' ? 0xe6e4de : seen !== undefined ? seen : joinery === 'works' ? 0x5a5e62 : [0x3a3c40, 0x8c8e90, 0x4a4038][seed % 3]);
  const trim = look?.trim;
  const casing = trim !== undefined && (woody(trim) || luma(trim) > 0.7) ? trim : woody(frame) ? frame : 0xf2efe8;
  const head: Head = sheet ? 'flat' : st === 'arched' || st === 'round' ? 'arch' : st === 'pointed' || (k === 'worship' && old) ? 'point' : 'flat';
  let cover: Cover = 'none';
  if (HOME.has(k)) cover = hotel ? 'curtains' : use === 'house' ? (own % 5 ? 'curtains' : 'blinds') : pick % 5 ? 'curtains' : 'blinds';
  else if (k === 'dorm') cover = seed % 3 ? 'blinds' : 'shade';
  else if (WORK.has(k)) cover = sheet || (k === 'classroom' ? seed % 2 === 0 : seed % 3 === 0) ? 'shade' : 'blinds';
  else if (k === 'lobby' && (use === 'hotel' || (old && (use === 'apartments' || use === 'dorm' || use === 'civic')))) cover = 'curtains';
  else if (k === 'lobby' && raw === 'waiting_room') cover = 'shade';
  else if (k === 'library' && !old) cover = 'shade';
  else if (SOFT.has(k)) cover = k === 'ballroom' || old || use === 'hotel' || use === 'house' ? 'curtains' : 'shade';
  else if (k === 'kitchen' && use === 'house') cover = 'cafe';
  else if ((k === 'cafe' || k === 'restaurant') && old && seed % 2 === 0) cover = 'cafe';
  if (look?.drape !== undefined) cover = 'curtains';
  const rich = k === 'ballroom' || k === 'lobby' || (old && !HOME.has(k));
  const cloth = look?.drape ?? (cover === 'curtains' ? (rich ? RICH[seed % RICH.length] : CLOTH[(hotel ? seed : HOME.has(k) ? pick : seed) % CLOTH.length])
    : cover === 'cafe' ? 0xe8e0cc : cover === 'shade' ? [0xd8d2c4, 0xc4c0b8, 0xb8ab94][seed % 3] : [0xe8e6e0, 0xd6d0c2][seed % 2]);
  const m = Array.isArray(f.muntins) ? f.muntins : undefined, panes = (v: unknown) => (typeof v === 'number' && v > 0 ? clamp(Math.round(v), 1, 8) : 0);
  const year = F.b.yearBuilt ?? 1900;
  const heater: Heater = !hotel && WARMED.has(k) && old && year < 1950 ? 'radiator' : 'none';
  return {
    joinery, cover, head, frame, casing, cloth, cols: panes(m?.[0]), rows: panes(m?.[1]),
    drop: [0.18, 0.24, 0.3, 0.36][own % 4], heater, full: true, pelmet: rich || hotel,
  };
}

export function treatWindows(r: PRoom, t: Partial<Dress> = {}) { asked.set(r, { ...asked.get(r), ...t }); }
export const treated = (r: PRoom) => asked.has(r);
const HUNG = /curtain(?!_(privacy|cubicle|hospital))|drape|blinds?\b|blinds_|window_shade|roller_shade/i;

export interface Matching { style: string; trim: { colour: number }; palette: { accent: number; soft: number; wood: number } }

export function matchFinish(kind: Kind, set: Matching, o: { use?: Use; b?: Partial<Building>; key?: string; raw?: string } = {}): Partial<Dress> {
  const classic = set.style === 'classic', D = treatmentFor(kind, { ...o, old: classic }), c = set.trim.colour;
  const joinery: Joinery = D.joinery === 'works' ? 'works' : classic ? 'sash' : set.style === 'warm' ? (D.joinery === 'metal' && !HOME.has(kind) ? 'metal' : 'casement') : 'metal';
  let cover = D.cover;
  if (HOME.has(kind) && set.style !== 'institutional') cover = 'curtains';
  else if (WORK.has(kind)) cover = set.style === 'modern' ? 'shade' : 'blinds';
  else if (SOFT.has(kind)) cover = classic || set.style === 'warm' ? 'curtains' : 'shade';
  else if (kind === 'lobby' && classic) cover = 'curtains';
  const cloth = cover === 'curtains' ? set.palette.accent : cover === 'shade' ? blend(set.palette.soft, 0xe4e0d8, 0.6) : cover === 'blinds' ? 0xe6e3dc : D.cloth;
  const frame = joinery === 'sash' || joinery === 'casement' ? c : joinery === 'metal' && set.style === 'modern' ? 0x3a3c40 : D.frame;
  const t: Partial<Dress> & { bare?: boolean } = { joinery, cover, cloth, frame, casing: c, heater: classic ? D.heater : 'none', pelmet: cover === 'curtains' && classic && !HOME.has(kind), bare: set.style !== 'institutional' };
  return t;
}
const blend = (a: number, b: number, k: number) => [16, 8, 0].reduce((s, q) => s | (Math.round(((a >> q) & 255) * (1 - k) + ((b >> q) & 255) * k) << q), 0);

export function dressOf(p: Plan, r: PRoom): Dress | undefined {
  const t = r && asked.get(r);
  if (t && !floors.has(p)) noteDress(p, { b: {}, use: HOME.has(r.kind) ? 'house' : 'office', facade: {}, side: () => ({}), owns: () => false, fronts: new WeakSet() });
  const F = floors.get(p);
  if (!F || !r || r.src.home || r.kind === 'reserved' || (!t && !F.owns(r))) return undefined;
  let d = F.rooms.get(r);
  if (!d) { const key = String(r.src.id ?? r.i); F.rooms.set(r, (d = choose(F, r.kind, r.src.kind, r.src.unit ?? key, key, r.look))); }
  return t ? { ...d, ...t } : d;
}

export interface Opening { wall: Wall; cut: Cut;   at: [number, number];   n: [number, number]; w: number; sill: number; head: number;
    beside: number; above: number; deep: number }

export function openingsOf(p: Plan, r: PRoom): Opening[] {
  const D = dressOf(p, r), hang = D?.cover === 'curtains';
  return r.windows.flatMap((d) => {
    const w = d.wall, t = (d.at[0] - w.a[0]) * w.dx + (d.at[1] - w.a[1]) * w.dz, cut = w.cuts.find((c) => c.kind === 'window' && t >= c.t0 - 0.01 && t <= c.t1 + 0.01);
    if (d.b >= 0 || !cut) return [];
    return [{ wall: w, cut, at: d.at, n: d.n, w: d.w, sill: cut.y0, head: cut.y1, beside: hang ? 0.45 : 0.15, above: hang ? 0.22 : 0.15, deep: D && D.heater !== 'none' ? 0.25 : hang ? 0.2 : 0.08 }];
  });
}

class Pen {
  M: Mesher; sg: number;
  constructor(M: Mesher, sg: number) { this.M = M; this.sg = sg; }
  front(m: Mat, c: number, a: number, b: number, y0: number, y1: number, o: number, k0 = 1, k1 = k0) {
    if (b - a < 0.004 || y1 - y0 < 0.004) return;
    this.M.quad(m, c, [this.sg > 0 ? a : b, y0, this.sg * o], [this.sg * (b - a), 0, 0], [0, y1 - y0, 0], undefined, k0, k1);
  }
  bar(m: Mat, c: number, a: number, b: number, y0: number, y1: number, o0: number, o1: number, ends = true) {
    const w = b - a, h = y1 - y0, d = o1 - o0;
    if (w < 0.004 || h < 0.004 || d < 0.002) return;
    const M = this.M, z0 = Math.min(this.sg * o0, this.sg * o1), z1 = z0 + d, wide = w >= h;
    this.front(m, c, a, b, y0, y1, o1);
    if (wide || ends) { M.quad(m, c, [a, y1, z1], [w, 0, 0], [0, 0, -d]); M.quad(m, shade(c, 0.85), [a, y0, z0], [w, 0, 0], [0, 0, d]); }
    if (!wide || ends) { M.quad(m, c, [b, y0, z1], [0, 0, -d], [0, h, 0]); M.quad(m, c, [a, y0, z0], [0, 0, d], [0, h, 0]); }
  }
  lite(m: Mat, c: number, a: number, b: number, y0: number, y1: number, o: number) {
    this.front(m, c, a, b, y0, y1, o);
    if (b - a > y1 - y0) this.M.quad(m, shade(c, 0.75), [a, y0, this.sg * o - (this.sg > 0 ? 0.03 : 0)], [b - a, 0, 0], [0, 0, 0.03]);
  }
  poly(m: Mat, c: number, pts: V[], n: V, k = 1) {
    const B = this.M.buf(m), col = rgb(c), i = B.n, s = this.sg, N: V = [n[0], n[1], n[2] * s];
    const [p, q, r] = [pts[0], pts[1], pts[pts.length - 1]].map((v): V => [v[0], v[1], v[2] * s]);
    const e = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], g = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
    const flip = (e[1] * g[2] - e[2] * g[1]) * N[0] + (e[2] * g[0] - e[0] * g[2]) * N[1] + (e[0] * g[1] - e[1] * g[0]) * N[2] < 0;
    for (const v of pts) this.M.vert(B, v[0], v[1], v[2] * s, N[0], N[1], N[2], v[0] + v[2], v[1], col, k);
    for (let j = 1; j + 1 < pts.length; j++) if (flip) B.idx.push(i, i + j + 1, i + j); else B.idx.push(i, i + j, i + j + 1);
  }
  spoke(m: Mat, c: number, a: P2, b: P2, w: number, o: number) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, x = (-dy / l) * w / 2, y = (dx / l) * w / 2, ex = (dx / l) * w * 0.2, ey = (dy / l) * w * 0.2;
    this.poly(m, c, [[a[0] - x - ex, a[1] - y - ey, o], [b[0] - x + ex, b[1] - y + ey, o], [b[0] + x + ex, b[1] + y + ey, o], [a[0] + x - ex, a[1] + y - ey, o]], [0, 0, 1]);
  }
  cloth(c: number, rows: [number, number, number][], folds: number, o: number, deep: number) {
    const B = this.M.buf('fabric'), col = rgb(c), i0 = B.n, n = folds * 4, s = this.sg;
    rows.forEach(([y, a, b], j) => {
      const w = b - a;
      for (let i = 0; i <= n; i++) {
        const u = i / n, ph = u * folds * Math.PI * 2, wave = Math.cos(ph), slope = (-Math.sin(ph) * deep * folds * Math.PI * 2) / w, l = Math.hypot(slope, 1);
        const t = a + u * w;
        this.M.vert(B, t, y, s * (o + wave * deep), -slope / l, 0, s / l, t, y, col, (0.82 + 0.2 * wave) * (j === 0 && y < 0.3 ? 0.8 : 1));
      }
    });
    for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i < n; i++) {
      const p = i0 + j * (n + 1) + i, q = p + n + 1;
      if (s > 0) B.idx.push(p, p + 1, q + 1, p, q + 1, q); else B.idx.push(p, q + 1, p + 1, p, q, q + 1);
    }
  }
}

function rise(head: Head, u: number, most: number) {
  const x = Math.min(1, Math.abs(u));
  if (head === 'point') { const R = 1.7, top = Math.sqrt(R * R - (R - 1) ** 2); return (Math.sqrt(Math.max(0, R * R - (x + R - 1) ** 2)) / top) * most; }
  return Math.sqrt(1 - x * x) * most;
}

function archHead(P: Pen, head: Head, a: number, b: number, y0: number, y1: number, fin: Pick<Finish, 'wall' | 'wc'>, m: Mat, fc: number, o: number) {
  const half = (b - a) / 2, mid = a + half, most = Math.min(head === 'point' ? half * 1.35 : half, (y1 - y0) * 0.4), spring = y1 - most, n = 14;
  const at = (i: number): P2 => { const q = -1 + (2 * i) / n, u = head === 'point' ? q : Math.sin((q * Math.PI) / 2); return [mid + u * half, spring + rise(head, u, most)]; };
  for (let i = 0; i < n; i++) {
    const p = at(i), q = at(i + 1), corner: V = [i < n / 2 ? a : b, y1, 0];
    P.poly(fin.wall, fin.wc, [corner, [p[0], p[1], 0], [q[0], q[1], 0]], [0, 0, 1]);
    const nx = mid - (p[0] + q[0]) / 2, ny = spring - (p[1] + q[1]) / 2 - 0.01, l = Math.hypot(nx, ny) || 1;
    P.poly('paint', shade(fin.wc, 0.9), [[p[0], p[1], 0], [q[0], q[1], 0], [q[0], q[1], -0.3], [p[0], p[1], -0.3]], [nx / l, ny / l, 0]);
    P.spoke(m, fc, p, q, 0.1, o);
  }
  P.bar(m, fc, a, b, spring - 0.03, spring + 0.03, o - 0.05, o + 0.005, false);
  if (head === 'arch') for (const i of [3, 5, 7, 9, 11]) P.spoke(m, fc, [mid, spring], at(i), 0.03, o - 0.01);
  else for (const i of [4, 7, 10]) { const q = at(i); P.spoke(m, fc, [q[0], spring], q, 0.035, o - 0.01); }
  return spring;
}

function curtains(P: Pen, D: Dress, a: number, b: number, top: number, foot: number, left: number, right: number, low: boolean) {
  const w = clamp((b - a) * 0.26, 0.34, 0.62), most = Math.min(w * 0.6, (b - a) * 0.25);
  const lo = Math.min(left, w * 0.7), ro = Math.min(right, w * 0.7), l0 = a - lo, r1 = b + ro, folds = low ? 1 : clamp(Math.round(w / 0.12), 3, 5);
  for (const [x0, x1, dir] of [[l0, a + Math.max(w * 0.3, Math.min(most, w - lo)), 1], [b - Math.max(w * 0.3, Math.min(most, w - ro)), r1, -1]]) {
    if (low) { P.front('fabric', D.cloth, x0, x1, foot, top, 0.12, 0.85, 1); continue; }
    const pinch = (k: number): [number, number] => (dir > 0 ? [x0, x1 - k] : [x0 + k, x1]);
    P.cloth(D.cloth, [[foot, x0, x1], [foot + (top - foot) * 0.42, ...pinch(0.05)], [top, x0, x1]], folds, 0.12, 0.035);
  }
  if (D.pelmet) {
    P.bar('fabric', shade(D.cloth, 0.92), l0 - 0.03, r1 + 0.03, top - 0.2, top + 0.04, 0.02, 0.19);
    if (!low) P.front('fabric', shade(D.cloth, 0.7), l0 - 0.03, r1 + 0.03, top - 0.2, top - 0.17, 0.193);
  } else {
    P.bar('metal', 0x4a4038, l0 - 0.05, r1 + 0.05, top, top + 0.025, 0.108, 0.133);
    if (!low) for (const x of [l0 - 0.07, r1 + 0.07]) P.bar('metal', 0x4a4038, x - 0.022, x + 0.022, top - 0.01, top + 0.035, 0.098, 0.143);
  }
}

function blinds(P: Pen, c: number, a: number, b: number, y0: number, y1: number, drop: number, low: boolean) {
  const foot = y1 - (y1 - y0) * drop, o = -0.04;
  P.bar('paint', c, a + 0.02, b - 0.02, y1 - 0.06, y1, o - 0.06, o + 0.01, false);
  if (low) P.front('paint', shade(c, 0.92), a + 0.03, b - 0.03, foot, y1 - 0.06, o - 0.02);
  else {
    const n = Math.max(2, Math.round((y1 - 0.06 - foot) / 0.08)), step = (y1 - 0.06 - foot) / n;
    for (let i = 0; i < n; i++) { const y = y1 - 0.06 - i * step; P.front('paint', c, a + 0.03, b - 0.03, y - step, y, o - 0.01, 0.74, 1.04); }
    for (const k of [0.2, 0.8]) { const x = a + (b - a) * k; P.front('paint', shade(c, 0.85), x - 0.008, x + 0.008, foot, y1 - 0.06, o - 0.004); }
    P.front('paint', 0xc8c2b6, b - 0.1, b - 0.088, Math.max(y0 + 0.35, foot - 0.55), y1 - 0.06, o + 0.012);
  }
  P.bar('paint', shade(c, 0.92), a + 0.03, b - 0.03, foot - 0.022, foot, o - 0.045, o + 0.005, false);
}

function roller(P: Pen, c: number, a: number, b: number, y0: number, y1: number, drop: number) {
  const foot = y1 - (y1 - y0) * drop;
  P.bar('paint', 0xd8d8d4, a + 0.02, b - 0.02, y1 - 0.08, y1, -0.1, -0.02, false);
  P.front('fabric', c, a + 0.04, b - 0.04, foot, y1 - 0.08, -0.05, 1.1, 0.9);
  P.bar('paint', 0xb0b0ac, a + 0.04, b - 0.04, foot - 0.025, foot, -0.065, -0.04, false);
}

function cafe(P: Pen, c: number, a: number, b: number, y0: number, y1: number) {
  const top = y0 + Math.min(0.7, (y1 - y0) * 0.4);
  P.cloth(c, [[y0 + 0.02, a + 0.03, b - 0.03], [top, a + 0.03, b - 0.03]], clamp(Math.round((b - a) / 0.16), 3, 16), -0.06, 0.018);
  P.bar('metal', 0x9a8458, a, b, top, top + 0.02, -0.07, -0.05, false);
}

function heater(P: Pen, kind: Heater, mid: number, w: number, h: number) {
  const a = mid - w / 2, b = mid + w / 2;
  switch (kind) {
    case 'none': return;
    case 'radiator': {
      const n = Math.max(5, Math.round(w / 0.075)), step = w / n, c = 0xd4cfc2;
      P.front('paint', shade(c, 0.6), a + 0.02, b - 0.02, 0.14, h - 0.02, 0.08);
      for (let i = 0; i < n; i++) P.bar('paint', c, a + i * step + 0.012, a + (i + 1) * step - 0.012, 0.12, h, 0.08, 0.19);
      P.bar('paint', shade(c, 0.92), a, b, 0.16, 0.21, 0.1, 0.17, false);
      P.bar('paint', shade(c, 0.92), a, b, h - 0.09, h - 0.04, 0.1, 0.17, false);
      for (const x of [a + 0.05, b - 0.05]) P.bar('paint', shade(c, 0.85), x - 0.02, x + 0.02, 0, 0.12, 0.11, 0.16, false);
      return;
    }
    case 'convector': {
      const c = 0xcfc8b8;
      P.bar('paint', c, a, b, 0.08, h, 0, 0.2);
      P.front('paint', 0x4a4844, a + 0.06, b - 0.06, 0.08, 0.14, 0.203);
      for (let i = 0; i < 4; i++) P.front('paint', 0x55524c, a + 0.08, b - 0.08, h - 0.2 + i * 0.035, h - 0.18 + i * 0.035, 0.203);
      return;
    }
    case 'unit': {
      const c = 0xd8d2c4, top = Math.min(h, 0.55);
      P.bar('paint', c, a, b, 0.1, top, 0, 0.22);
      for (let i = 0; i < 6; i++) P.front('paint', 0x6a665e, a + 0.06, b - 0.25, 0.16 + i * 0.04, 0.18 + i * 0.04, 0.223);
      P.front('paint', 0x3a3a3a, b - 0.2, b - 0.06, top - 0.14, top - 0.06, 0.223);
      return;
    }
    default: { const never: never = kind; return never; }
  }
}

function crowd(items: Item[], w: Wall, sg: number, a: number, b: number, deep: number, lo = 0.15, hi = 99) {
  let top = 0;
  for (const it of items) {
    if (it.y + it.h < lo || it.y > hi || it.h < 0.05) continue;
    if (/plant|lamp/.test(it.kind) || /plant|lamp/.test(it.src ?? '')) continue;
    const x = it.x - w.a[0], z = it.z - w.a[1], t = x * w.dx + z * w.dz, o = (-x * w.dz + z * w.dx) * sg;
    if (Math.abs(o) > deep + it.w + it.d) continue;
    const k = Math.abs(Math.cos(it.yaw) * w.dx - Math.sin(it.yaw) * w.dz), j = Math.sqrt(Math.max(0, 1 - k * k));
    const ht = (k * it.w + j * it.d) / 2, ho = (j * it.w + k * it.d) / 2;
    if (o - ho < deep && o + ho > -0.05 && t + ht > a && t - ht < b) top = Math.max(top, it.y + it.h);
  }
  return top;
}

export interface Spot {
  a: number; b: number; y0: number; y1: number; inward?: 1 | -1; ceiling?: number;
    side?: number; low?: boolean; old?: boolean; glass?: boolean;
    rim?: number; cap?: number;
  wall?: Mat; wc?: number; vary?: number; stair?: boolean; fixed?: boolean; fixedDrop?: boolean;
    bare?: boolean;
  crowd?: (a: number, b: number, deep: number, lo?: number, hi?: number) => number;
}

export function paintWindow(M: Mesher, D: Dress, s: Spot) {
  const { a, b, y0, y1, inward: sg = 1, side = 0.6, low = false, old = D.joinery === 'sash', glass = false, rim = 0, cap = 0, vary = 0, stair = false, fixed = false, fixedDrop = false, bare = false, crowd = () => 0 } = s;
  const ceiling = s.ceiling ?? y1 + 0.5, fin: Pick<Finish, 'wall' | 'wc'> = { wall: s.wall ?? 'wall_paint', wc: s.wc ?? 0xe0dcd4 };
  const P = new Pen(M, sg), W = b - a, H = y1 - y0, mid = (a + b) / 2, cased = rim > 0 || cap > 0;
  const J = D.joinery, shop = J === 'shop', fc = D.frame, m = stuff(fc);
  const o = -0.11, t = J === 'shop' ? 0.07 : J === 'sash' ? 0.065 : 0.05;

  const head = !shop && !low && D.head !== 'flat' && W <= 2.6 && H > W * 1.15 ? archHead(P, D.head, a, b, y0, y1, fin, m, fc, o) : y1;
  const h = head - y0;
  P.bar(m, fc, a, a + t + 0.01, y0, head, o - 0.08, o, false); P.bar(m, fc, b - t - 0.01, b, y0, head, o - 0.08, o, false);
  P.bar(m, fc, a, b, y0, y0 + t + (J === 'sash' ? 0.02 : 0), o - 0.08, o + 0.01, false);
  if (head === y1) P.bar(m, fc, a, b, y1 - t, y1, o - 0.08, o, false);

  const n = head < y1 ? 1 : Math.max(1, Math.round(W / (J === 'sash' ? 1.0 : J === 'casement' ? 0.85 : J === 'shop' ? 1.5 : 1.2))), u = W / n;
  for (let i = 1; i < n; i++) P.bar(m, fc, a + i * u - 0.035, a + i * u + 0.035, y0, head, o - 0.08, o + 0.01, false);
  if (!low) for (let i = 0; i < n; i++) {
    const l = a + i * u + 0.04, e = a + (i + 1) * u - 0.04;
    if (J === 'sash') {
      const meet = y0 + h / 2;
      P.bar(m, fc, l, e, meet - 0.028, meet + 0.028, o - 0.07, o + 0.015, false);
      const cols = D.cols ? clamp(D.cols, 1, Math.max(1, Math.floor((e - l) / 0.22))) : old ? clamp(Math.round((e - l) / 0.3), 1, 3) : 1;
      const rows = D.rows ? clamp(Math.round(D.rows / 2), 1, Math.max(1, Math.floor(h / 2 / 0.25))) : old ? clamp(Math.round(h / 2 / 0.38), 1, 3) : 1;
      for (let k = 1; k < cols; k++) { const x = l + ((e - l) * k) / cols; P.lite(m, fc, x - 0.013, x + 0.013, y0 + t, head - 0.02, o - 0.02); }
      for (let s = 0; s < 2; s++) for (let k = 1; k < rows; k++) { const y = y0 + (s + k / rows) * (h / 2); P.lite(m, fc, l, e, y - 0.013, y + 0.013, o - 0.022); }
    } else if (J === 'works') {
      for (let y = y0 + 0.45; y < head - 0.2; y += 0.45) P.lite(m, fc, l, e, y - 0.015, y + 0.015, o - 0.02);
      P.lite(m, fc, (l + e) / 2 - 0.015, (l + e) / 2 + 0.015, y0 + t, head, o - 0.022);
    } else if (J === 'casement') P.lite(m, fc, l, e, y0 + h * 0.5 - 0.02, y0 + h * 0.5 + 0.02, o - 0.02);
  }
  if ((J === 'shop' || J === 'metal') && h > 2.1) { const y = clamp(y0 + h * 0.78, Math.min(2.3, head - 0.45), head - 0.4); P.bar(m, fc, a, b, y - 0.03, y + 0.03, o - 0.07, o, false); }
  if (glass) M.quad('glass', 0xffffff, [sg > 0 ? a : b, y0, -sg * 0.15], [sg * W, 0, 0], [0, H, 0]);

  const room = ceiling - y1, cm = stuff(D.casing), cw = Math.min(0.1, side - 0.02);
  if (J === 'sash' || J === 'casement') {
    const ear = Math.max(0, Math.min(J === 'sash' ? Math.max(cw, 0) + 0.03 : 0.04, side - 0.01));
    P.bar(cm, D.casing, a - ear, b + ear, y0 - 0.035, y0 + 0.005, -0.1, 0.06);
    if (J === 'sash' && cw > 0.04 && !cased && !bare) {
      P.bar(cm, D.casing, a - cw * 0.8, b + cw * 0.8, y0 - 0.13, y0 - 0.035, 0, 0.02);
      P.bar(cm, D.casing, a - cw, a + 0.005, y0, head, 0, 0.022, false); P.bar(cm, D.casing, b - 0.005, b + cw, y0, head, 0, 0.022, false);
      if (head === y1 && room > 0.18) {
        P.bar(cm, D.casing, a - cw, b + cw, y1 - 0.005, y1 + 0.11, 0, 0.024);
        if (!low) P.bar(cm, D.casing, a - cw - 0.015, b + cw + 0.015, y1 + 0.11, y1 + 0.14, 0, 0.045);
      }
    }
  } else if (J !== 'shop') P.bar(bare ? cm : 'paint', bare ? D.casing : J === 'works' ? 0x9a9894 : 0xcfcac0, a - 0.02, b + 0.02, y0 - 0.03, y0 + 0.005, -0.1, 0.035);
  else P.bar(m, fc, a, b, y0 - 0.05, y0, 0, 0.025, false);

  let cover: Cover = D.cover;
  if (head < y1 && cover !== 'curtains') cover = 'none';
  if (shop && cover !== 'cafe' && !fixed) cover = 'none';
  let hung = false;
  switch (cover) {
    case 'none': break;
    case 'curtains': {
      const top = Math.min(y1 + Math.max(0.16, cap + 0.06), ceiling - 0.08);
      if (W > 5 || top < y1 + 0.03 || stair) { if (head === y1) roller(P, 0xd8d2c4, a, b, y0, y1, D.drop); break; }
      const out = Math.max(0, side - 0.12), reach = Math.min(out, 0.45);
      const room = (dir: number) => { let k = 0; for (let x = 0.1; x <= reach + 0.05; x += 0.1) { const m = Math.min(x, reach); if (dir < 0 ? crowd(a - m - 0.08, a, 0.2, y0 + 0.4, top) : crowd(b, b + m + 0.08, 0.2, y0 + 0.4, top)) break; k = m; } return k; };
      const left = room(-1), right = room(1);
      if (crowd(a, b, 0.2, y0 + 0.5, top) || (left < 0.1 && right < 0.1 && W < 1.2)) { if (head === y1) blinds(P, 0xe8e6e0, a, b, y0, y1, D.drop, low); break; }
      const under = Math.max(crowd(a - left, a + 0.1, 0.16), crowd(b - 0.1, b + right, 0.16));
      const foot = D.full && under === 0 ? 0.03 : Math.min(y0 - 0.08, Math.max(y0 - 0.3, under + 0.04));
      curtains(P, D, a, b, top, foot, left, right, low);
      hung = foot < 0.5;
      break;
    }
    case 'blinds': case 'shade': {
      const k = W > 2.2 ? Math.max(2, n) : 1, span = W / k;
      for (let i = 0; i < k; i++) {
        const drop = clamp(D.drop + vary + (k > 1 && !fixedDrop ? [0, 0.07, -0.04, 0.03][i % 4] : 0), 0.08, 0.95);
        (cover === 'blinds' ? blinds : roller)(P, D.cloth, a + i * span, a + (i + 1) * span, y0, y1, drop, low);
      }
      break;
    }
    case 'cafe': if (!low && W < 4 && !crowd(a, b, 0.3, y0 + 0.3)) cafe(P, D.cloth, a, b, y0, y1); break;
    default: { const never: never = cover; return never; }
  }
  if (D.heater !== 'none' && !low && !shop && !stair && y0 >= 0.7 && W >= 0.9) {
    const rw = D.heater === 'unit' ? 1.05 : D.heater === 'convector' ? Math.min(2.2, hung ? W - 0.6 : W) : Math.min(hung ? W - 0.6 : 1.3, W * 0.75);
    if (rw >= 0.5 && rw <= (hung ? W - 0.55 : W + 0.1) && !crowd(mid - rw / 2 - 0.1, mid + rw / 2 + 0.1, 0.45, 0.1, 0.9)) heater(P, D.heater, mid, rw, Math.min(0.66, y0 - 0.17));
  }
}

export function drawWindow(M: Mesher, p: Plan, w: Wall, c: Cut, fin: Finish, side: number, low: boolean, rim: number, cap: number): boolean {
  if ((w.left < 0) === (w.right < 0) || w.gap) return false;
  const ri = Math.max(w.left, w.right), r = p.rooms[ri], L = fin.look, D = dressOf(p, r), t = asked.get(r), F = floors.get(p);
  if (!D || !F || (!t && (L.classic || L.stained))) return false;
  const a = c.t0, b = c.t1, y0 = c.y0, y1 = c.y1, W = b - a, H = y1 - y0;
  if (W < 0.6 || H < 0.6 || y1 > r.h - 0.05) return false;
  if (!F.items || F.of !== p.items) { F.of = p.items; F.items = p.rooms.map(() => []); for (const it of p.items) F.items[it.room]?.push(it); }
  const items = F.items[ri], sg = w.left >= 0 ? 1 : -1, mid = (a + b) / 2, cased = rim > 0 || cap > 0;
  const shop = !t?.joinery && (F.fronts.has(w) || (TRADE.has(r.kind) && y0 < 0.7 && W > 1.8)), joinery: Joinery = shop ? 'shop' : D.joinery;

  const later = !t && L.frame !== undefined && L.frame !== r.look?.frame ? L.frame : undefined;
  const own = t?.frame !== undefined || r.look?.frame !== undefined || (later !== undefined && !shop);
  const frame = later !== undefined && !shop && joinery !== 'metal' && joinery !== 'works' ? later : own && later === undefined ? D.frame : shop && luma(D.frame) > 0.6 ? 0x34363a : cased && F.old && joinery === 'sash' && !HOME.has(r.kind) && !woody(D.frame) ? 0x6e4c34 : D.frame;
  const st = F.side(w).windowStyle, head: Head = t?.head ?? (st === 'arched' || st === 'round' ? 'arch' : st === 'pointed' ? 'point' : st === 'curtain' || st === 'ribbon' ? 'flat' : D.head);
  const cx = w.a[0] + w.dx * mid, cz = w.a[1] + w.dz * mid;
  const cover: Cover = !t?.cover && ownerOf(p, ri) && items.some((it) => HUNG.test(`${it.kind} ${it.src ?? ''} ${it.model ?? ''}`)) ? 'none' : D.cover;
  paintWindow(M, { ...D, joinery, frame, head, cover, casing: later ?? D.casing }, {
    bare: t?.bare ?? later !== undefined, fixedDrop: t?.drop !== undefined,
    a, b, y0, y1, inward: sg, ceiling: r.h, side, low, old: F.old, glass: true, rim, cap, wall: fin.wall, wc: fin.wc, fixed: !!t?.cover,
    vary: t?.drop !== undefined ? 0 : ((hash(`${a.toFixed(1)}:${w.a[0].toFixed(0)}:${w.a[1].toFixed(0)}`) % 5) - 2) * 0.035,
    stair: !!F.stairs?.some((s) => Math.hypot(s.o[0] - cx, s.o[1] - cz) < s.run + 1.5),
    crowd: (l, e, deep, lo, hi) => crowd(items, w, sg, l, e, deep, lo, hi),
  });
  return true;
}
