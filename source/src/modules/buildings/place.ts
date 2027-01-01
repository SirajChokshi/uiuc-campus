import type { HallMark } from './gameplay/garage-fit.ts';
import type { Building, GableSpec, DormerSpec, BalconySpec, BuildingCanopy, CanopySpec, Entrance, Facade, FacadePanel, ParapetSpec, Road, WallPlace, XZ } from '../../core/data.ts';
import { laneTop, pavingRoad, throughLanes } from './lead-facades/drivethrough.ts';
import { oncePerMap } from '../interiors/climb/prep-exteriors.ts';
import { boundsOf, inPolygon, isDrivable, yawForward } from '../../core/geo.ts';
import { planTucks, tucksOf } from './lead-facades/tuck-under.ts';
import { crestSpans } from './lead-facades/crest-span.ts';
import { makeRng } from '../../core/load.ts';
import { bayAcross, bayAlong } from './lead-facades/passage-size.ts';
import { compass, forced, inMass, isOpen, layout, type City, type Door, type Mass, type Model, type Run, type Wall } from './model.ts';
import { SURF, bowArc, mixc, pt2, shade, type Cut, type Surf } from './mesh.ts';
import { corridor, cover, cutSpans, inPiece, linings, meet, outside, piece, straighten, union, type Piece } from './carve.ts';
import { doorGap, type GlazedDoor } from './fixes/toolkit-doors.ts';
import { fact } from './fixes/toolkit-table.ts';
import { clearLights, followsRoof, gableList, kitOf, rakeOf, type GableKit } from './fixes/toolkit-gable.ts';
import { besideGables, inGable } from './fixes/dormers.ts';
import { clearEntrances, noteBalcony } from './lead-facades/entry-balconies.ts';
import { isAccess, layAccess, type Access, type Reach } from './fixes/galleries.ts';
import { hoodDepth } from './lead-facades/door-covers.ts';
import { layFascias } from './lead-facades/fascias.ts';
import { isWalkUp } from './lead-facades/gallery-stairs.ts';
import { edgesOf, segDist, type Edge } from './poly.ts';
import { clearDoorways, noteDeck } from './lead-facades/ground-decks.ts';
import { noteHung } from './lead-facades/hung-doors.ts';
import { gableOf, gablesOf, heightOn, type GableEnd, type Seg } from './gable.ts';
import { MODE, ROOM, TRIM, hasWindows, hex, isGlassy, makeStyle, material, num, overlay, overlaySide, parseColor, windowPattern, type Style, type Win, type Zone } from './style.ts';


export interface Panel {
  src: FacadePanel; index: number; s0: number; s1: number; y0: number; y1: number;
  wall: Surf; glass?: number; depth: number;
  win?: Win; id: number; rows: number; n: number; bw: number; a: number; base: number; pattern: string; blank: boolean;
  loft?: { from: number; segs: Seg[] };
  holes?: Cut[];
  glazedDoors?: GlazedDoor[];
  entered?: boolean;
}
export type Rail = NonNullable<BalconySpec['rail']>;
export interface Balcony { kind: 'balcony' | 'loggia' | 'frame'; s0: number; s1: number; y: number; h: number; depth: number; rail: Rail; surf: Surf; railSurf: Surf; arch: boolean; thick: number; curved?: boolean; access?: Access }
export interface Shade { kind: 'canopy' | 'awning'; s0: number; s1: number; y: number; depth: number; fascia: number; surf: Surf; under: Surf; posts: number[]; postSurf: Surf; ground: number; curved?: boolean }
export interface Crest { kind: NonNullable<ParapetSpec['kind']>; s0: number; s1: number; y: number; rise: number; steps: number; surf: Surf; cap: Surf; window: boolean;   back: number; gable?: Gable }
export interface Lights { id: number; win: Win; pat: string; a: number; n: number; bw: number; y: number;   fill?: boolean }
export interface Gable { end: GableEnd; surf?: Surf; timber?: number;   band?: [number, number]; infill?: Surf; cross?: boolean;   reach?: boolean; lights?: Lights;   under: Surf; kit?: GableKit }
export interface Dormer { kind: NonNullable<DormerSpec['kind']>; s0: number; s1: number; inset: number; y: number; head: number; rise: number; slope: number;   back: number; surf: Surf; timber?: number; lights?: Lights }
export interface Bow { kind: 'canted' | 'bow' | 'box'; s0: number; s1: number; y0: number; y1: number; depth: number; lift: number;   outline: XZ[]; surf: Surf; faces: (Lights | undefined)[]; rows: number; grounded: boolean }
export interface Band { s0: number; s1: number; y0: number; y1: number; depth: number; surf: Surf }
export interface Fit { cuts: Cut[]; panels: Panel[]; balconies: Balcony[]; shades: Shade[]; crests: Crest[]; portals: Portal[]; dormers: Dormer[]; bows: Bow[]; bands: Band[];   crossings: [number, number][] }
export interface Hollow { ground(x: number, z: number): number; kind: 'tuck_under' | 'passage'; top: number; floor: number; pieces: Piece[]; roof: XZ[][]; sides: { e: Edge; s0: number; s1: number }[]; posts: XZ[]; postSurf: Surf; road?: string; dark?: boolean;   hall?: HallMark }
export interface Portal { s0: number; s1: number; top: number; arch: boolean; trim: boolean;   vault: number }
export interface Spot { mass: number; wall: Wall; s: number }


const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const pair = (v: unknown): [number, number] | undefined => (Array.isArray(v) && fin(v[0]) && fin(v[1]) ? [v[0], v[1]] : undefined);
const frac = (v: unknown) => (fin(v) ? Math.min(1, Math.max(0, v)) : undefined);
const list = <T,>(v: T[] | undefined, max = 200): T[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object').slice(0, max) : []);
const MINOR = /chimney|smokestack|silo|spire|cupola|penthouse|_tower|turret/;

type Where = Omit<WallPlace, 'width'>;

interface Host { mi: number; q: Mass; w: Wall;   o: number; k: number }
interface Frame { hosts: Host[]; t0: number; t1: number; at?: number }

const along = (h: Host, t: number) => (t - h.o) / h.k;
const across = (h: Host, s: number) => h.o + h.k * s;

function wallsOf(m: Model, p: Where): { mi: number; q: Mass; w: Wall }[] {
  const out: { mi: number; q: Mass; w: Wall }[] = [];
  m.masses.forEach((q, mi) => {
    if (m.detail![mi].style.arch === 'canopy' || isOpen(q)) return;
    if (fin(p.part) ? q.part !== p.part : MINOR.test(q.kind)) return;
    for (const w of m.detail![mi].walls) if (!w.ring || p.at) out.push({ mi, q, w });
  });
  return out;
}

function frameOf(hs: { mi: number; q: Mass; w: Wall }[]): Frame {
  const main = hs.reduce((a, b) => (b.w.e.len > a.w.e.len ? b : a)).w.e, { tx, tz } = main;
  const T = (p: XZ) => (p[0] - main.a[0]) * tx + (p[1] - main.a[1]) * tz;
  let t0 = Infinity, t1 = -Infinity;
  const hosts = hs.map((h) => { const o = T(h.w.e.a), k = h.w.e.tx * tx + h.w.e.tz * tz; t0 = Math.min(t0, o); t1 = Math.max(t1, o + k * h.w.e.len); return { ...h, o, k }; });
  return { hosts, t0, t1 };
}

function dirOf(m: Model, p: Where): XZ {
  return (typeof p.side === 'string' && compass(p.side)) || (fin(p.yaw) ? yawForward(p.yaw) : m.front ?? [0, 1]);
}
const hasAt = (p: { at?: XZ }): p is { at: XZ } => Array.isArray(p.at) && fin(p.at[0]) && fin(p.at[1]);

function nearest(m: Model, p: Where & { at: XZ }, ok: (q: Mass) => boolean = () => true) {
  const dir = (typeof p.side === 'string' && compass(p.side)) || (fin(p.yaw) ? yawForward(p.yaw) : undefined);
  let best: { mi: number; q: Mass; w: Wall } | undefined, bd = 30;
  for (const h of wallsOf(m, p)) {
    if (!ok(h.q) || (dir && h.w.e.nx * dir[0] + h.w.e.nz * dir[1] < 0.5)) continue;
    const { d, t } = segDist(p.at[0], p.at[1], h.w.e.a, h.w.e.b), s = t * h.w.e.len;
    const r = h.w.runs.find((r) => s >= r.s0 - 1e-6 && s <= r.s1 + 1e-6);
    const score = d + (r && r.hide >= h.q.y1 - 0.5 ? 10 : 0) + (h.w.e.len < 1 ? 3 : 0);
    if (score < bd) { bd = score; best = h; }
  }
  return best;
}

function frames(m: Model, p: Where, ok: (q: Mass) => boolean = () => true): Frame[] {
  if (hasAt(p)) {
    const h = nearest(m, p, ok);
    if (!h) return [];
    const f = frameOf([h]);
    f.at = segDist(p.at[0], p.at[1], h.w.e.a, h.w.e.b).t * h.w.e.len;
    return [f];
  }
  const all = wallsOf(m, p).filter((h) => ok(h.q));
  if (!all.length) return [];
  const facing = (d: XZ) => {
    let hs = all.filter((h) => h.w.e.nx * d[0] + h.w.e.nz * d[1] > 0.72);
    if (!hs.length) hs = all.filter((h) => h.w.e.nx * d[0] + h.w.e.nz * d[1] > 0.4 && h.w.e.len > 2);
    return hs.length ? [frameOf(hs)] : [];
  };
  if (p.side === 'all') {
    const e = all.reduce((a, b) => (b.w.e.len > a.w.e.len ? b : a)).w.e;
    const out: Frame[] = [];
    for (const d of [[e.nx, e.nz], [-e.nz, e.nx], [-e.nx, -e.nz], [e.nz, -e.nx]] as XZ[]) {
      const hs = all.filter((h) => h.w.e.nx * d[0] + h.w.e.nz * d[1] >= 0.7071 && !out.some((f) => f.hosts.some((o) => o.w === h.w)));
      if (hs.length) out.push(frameOf(hs));
    }
    return out;
  }
  return facing(dirOf(m, p));
}

function stretch(f: Frame, p: { span?: [number, number]; along?: number; width?: unknown }, dflt?: number): [number, number] {
  const L = f.t1 - f.t0, sp = pair(p.span);
  if (sp) { const a = frac(Math.min(...sp))!, b = frac(Math.max(...sp))!; return [f.t0 + a * L, f.t0 + b * L]; }
  const w = num(p.width, 0.1, 500) ?? dflt;
  if (w === undefined) return [f.t0, f.t1];
  const c = frac(p.along), mid = c !== undefined ? f.t0 + c * L : f.at ?? (f.t0 + f.t1) / 2, hw = Math.min(w, L) / 2;
  const cc = Math.min(f.t1 - hw, Math.max(f.t0 + hw, mid));
  return [cc - hw, cc + hw];
}

function pieces(f: Frame, a: number, b: number, min = 0.2, above = false) {
  const out: (Host & { r: Run; s0: number; s1: number })[] = [];
  for (const h of f.hosts) for (const r of h.w.runs) {
    const s0 = Math.max(r.s0, along(h, a)), s1 = Math.min(r.s1, along(h, b));
    if (s1 - s0 >= min && (above || r.hide < h.q.y1 - 0.3)) out.push({ ...h, r, s0, s1 });
  }
  return out.sort((p, q) => across(p, p.s0) - across(q, q.s0));
}

const fitOf = (w: Wall): Fit => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });

export function storeyLines(q: Mass, st: Style): [number, number][] {
  const out: [number, number][] = [];
  let y = q.y0;
  const add = (fh: number, n: number) => { for (let i = 0; i < n && fh > 0.5; i++) { out.push([y, y + fh]); y += fh; } };
  if (st.ground) add(st.ground.win.floorH, Math.max(1, Math.round(st.ground.h / st.ground.win.floorH)));
  add(st.floorH, st.floors);
  if (st.top) add(st.top.win.floorH, Math.max(1, Math.round(st.top.h / st.top.win.floorH)));
  if (!out.length) out.push([q.y0, q.y1]);
  return out;
}
const firstStorey = (q: Mass, st: Style) => storeyLines(q, st)[0][1] - q.y0;
const crown = (m: Model, h: { mi: number; q: Mass }) => h.q.y1 + (m.detail![h.mi].roof.shape === 'flat' ? m.detail![h.mi].style.parapet : 0);

export const zoneMargin = (st: Style, z: Zone) => (z.win.mode === MODE.store ? (z.win.fit ? 0.1 : 0.2) : z.win.mode === MODE.curtain ? 0 : z.win.fit ? 0.1 : st.margin || 0.6);
const isRun = (w: Win) => (w.mode === MODE.ribbon || w.mode === MODE.curtain) && w.lift !== -2;

function baysOn(w: Wall, r: Run): [number, number, number] {
  const st = w.style;
  let l = st.floors > 0 && st.win.mode ? layout(r.s0, r.s1, st.bay, st.margin, st.win, forced(w, r)) : st.ground?.win.mode ? layout(r.s0, r.s1, st.ground.bay, zoneMargin(st, st.ground), st.ground.win, forced(w, r, st.ground)) : [0, 0, 0] as [number, number, number];
  if (!l[0]) { const n = Math.floor((r.s1 - r.s0) / 3.2); l = [n, n ? (r.s1 - r.s0) / n : 0, r.s0]; }
  return l;
}
interface Bay extends Host { r: Run; s0: number; s1: number }
function sideBays(f: Frame, y0 = -Infinity, y1 = Infinity): Bay[] {
  const out: Bay[] = [];
  for (const h of f.hosts) for (const r of h.w.runs) {
    if (r.hide >= Math.min(h.q.y1, y1) - 1 || h.q.y1 <= y0 + 0.5 || h.q.y0 >= y1 - 0.5) continue;
    const [n, bw, a] = baysOn(h.w, r);
    for (let i = 0; i < n; i++) out.push({ ...h, r, s0: a + i * bw, s1: a + (i + 1) * bw });
  }
  out.sort((p, q) => across(p, p.s0) - across(q, q.s0));
  return out.filter((b) => !out.some((o) => o.w !== b.w && o.w.e.len > b.w.e.len + 0.01 && Math.min(across(o, o.s1), across(b, b.s1)) - Math.max(across(o, o.s0), across(b, b.s0)) > (b.s1 - b.s0) * 0.5));
}

export function locate(m: Model, p: WallPlace, y?: number, roof = false): (Spot & { r: [number, number] }) | undefined {
  for (const f of frames(m, p)) {
    const c = frac(p.along), t = Math.min(f.t1 - 0.05, Math.max(f.t0 + 0.05, c !== undefined ? f.t0 + c * (f.t1 - f.t0) : f.at ?? (f.t0 + f.t1) / 2));
    let best: (Spot & { r: [number, number] }) | undefined, bs = -Infinity;
    for (const h of f.hosts) for (const r of h.w.runs) {
      const L = r.s1 - r.s0, want = along(h, t), s = Math.min(r.s1, Math.max(r.s0, want)), top = crown(m, h);
      if (L < 1 || r.hide >= h.q.y1 - 0.5) continue;
      const e = h.w.e, ahead = (e.a[0] + e.tx * s - m.c[0]) * e.nx + (e.a[1] + e.tz * s - m.c[1]) * e.nz;
      const miss = y === undefined ? 0 : Math.max(0, Math.max(h.q.y0, r.hide) - y, y - top);
      const sc = -Math.abs(want - s) * 10 - miss * 20 + (roof ? top * 2 : ahead * 0.2) + Math.min(L, 20) * 0.05 - (r.hide > h.q.y0 + 1 && y === undefined && !roof ? 50 : 0);
      if (sc > bs) { bs = sc; best = { mass: h.mi, wall: h.w, s, r: [r.s0, r.s1] }; }
    }
    if (best) return best;
  }
  return undefined;
}


function facadeOf(m: Model, q: Mass, w: Wall): Partial<Facade> {
  if (w.side === undefined) return q.facade;
  const src = q.part >= 0 ? m.b.parts?.[q.part]?.facade : undefined, s = (src?.sides ?? m.b.facade?.sides)?.[w.side];
  return s ? overlaySide(q.facade, s) : q.facade;
}

const PLACE_KEYS = ['side', 'yaw', 'at', 'part', 'span', 'along', 'width', 'heights', 'storeys', 'bayRange', 'depth', 'ground', 'top', 'sides', 'floors', 'plinth', 'features', 'accent', 'doors', 'aboveEaves'];

function rangeOf(m: Model, f: Frame, p: { heights?: [number, number]; storeys?: [number, number] }, dflt?: [number, number], lofted = false): [number, number] | undefined {
  const hs = pair(p.heights);
  if (hs) return [m.base + Math.min(...hs), m.base + Math.max(...hs)];
  const sr = pair(p.storeys) ?? dflt;
  if (!sr) return undefined;
  const main = f.hosts.reduce((a, b) => ((b.q.grounded ? 1e4 : 0) + b.w.e.len > (a.q.grounded ? 1e4 : 0) + a.w.e.len ? b : a));
  const lines = storeyLines(main.q, main.w.style);
  const over = f.hosts.filter((h) => !h.q.grounded && h.q.y0 >= main.q.y1 - 1).sort((a, b) => b.w.e.len - a.w.e.len)[0];
  if (over) lines.push(...storeyLines(over.q, over.w.style));
  else if (lofted) {
    const [lo, hi] = lines[lines.length - 1], more = Math.min(8, Math.round(Math.max(...sr)) - lines.length);
    const fh = Math.max(2.4, hi - lo);
    for (let i = 0; i < more; i++) lines.push([main.q.y1 + i * fh, main.q.y1 + (i + 1) * fh]);
  }
  const n = lines.length, a = Math.round(Math.min(...sr)), b = Math.min(n, Math.round(Math.max(...sr)));
  if (a > n || b < 1) return [Infinity, Infinity];
  return [a <= 1 ? lines[0][0] - 0.001 : lines[a - 1][0], b >= n ? lines[n - 1][1] + 0.001 : lines[b - 1][1]];
}

function panels(city: City, m: Model) {
  list(m.b.panels).forEach((src, index) => {
    const o: Partial<Facade> = { ...src };
    for (const k of PLACE_KEYS) delete (o as Record<string, unknown>)[k];
    const pat = windowPattern(o.windowStyle), depth = fin(src.depth) ? Math.max(-6, Math.min(4, src.depth)) : 0;
    const owns = !!(o.windowStyle && pat !== 'none') || (pat !== 'none' && (hasWindows(o) || o.frameColor || o.glassColor || o.muntins || o.surround || o.groupSize || o.spandrelColor || o.shutterColor || o.sillHeight !== undefined || (!o.windowStyle && isGlassy(o.material))));
    const br = pair(src.bayRange);
    for (const f of frames(m, src)) {
      const up = src.aboveEaves === true, rng = rangeOf(m, f, src, undefined, up);
      if (rng?.[0] === Infinity) continue;
      let hosts: (Host & { r: Run; s0: number; s1: number })[];
      if (br) {
        const picked = (up ? sideBays(f) : sideBays(f, rng?.[0], rng?.[1])).slice(Math.max(0, Math.round(Math.min(...br)) - 1), Math.round(Math.max(...br)));
        hosts = [];
        for (const b of picked) { const l = hosts[hosts.length - 1]; if (l && l.r === b.r && Math.abs(l.s1 - b.s0) < 0.01) l.s1 = b.s1; else hosts.push({ ...b }); }
      } else hosts = pieces(f, ...stretch(f, src), 0.1, up);
      for (const h of hosts) {
        const { q, w, r } = h, top = crown(m, h), flat = m.detail![h.mi].roof.shape === 'flat';
        const lines = storeyLines(q, w.style);
        let y0 = rng ? Math.max(q.y0, rng[0]) : q.y0;
        let y1 = rng ? Math.min(flat ? top : q.y1, rng[1]) : q.y1 + (owns ? 0 : top - q.y1);
        if (r.hide > y0) y0 = Math.max(r.hide, q.y0);
        const loft = up && !flat ? loftOf(m, h) : undefined;
        if (loft) {
          let want = rng ? Math.min(loft.crest, rng[1]) : loft.crest;
          if (owns && Math.max(y0, r.hide) >= q.y1 - 0.3) {
            const need = Math.min(want, rng && pair(src.storeys) && !pair(src.heights) ? rng[1] - 0.5 : y0 + 0.6);
            const fits = loft.spans(need);
            if (!fits) continue;
            h.s0 = fits[0]; h.s1 = fits[1];
            want = Math.min(want, levelUnder(loft.segs, h.s0, h.s1));
            y0 = Math.max(y0, q.y1);
          }
          if (want > q.y1 + 0.05) y1 = want;
          else if (r.hide >= q.y1 - 0.3) continue;
          const fh = Math.max(2.4, lines[lines.length - 1][1] - lines[lines.length - 1][0]);
          for (let y = q.y1; y < y1 - 1; y += fh) lines.push([y, y + fh]);
        } else if (up && r.hide >= q.y1 - 0.3) continue;
        if (y1 - y0 < 0.05) continue;
        const base = facadeOf(m, q, w), low = w.style.ground && y1 <= q.y0 + w.style.ground.h + 0.01 ? w.style.ground : undefined;
        const like = low?.wall ?? w.style.wall, surf = material(o.material, o.color, like);
        const P: Panel = { src, index, s0: h.s0, s1: h.s1, y0, y1, wall: surf, depth, id: 0, n: 0, bw: 0, a: h.s0, base: y0, rows: 0, pattern: 'none', blank: pat === 'none' };
        if (depth < 0) P.depth = Math.min(0, -Math.min(-depth, inward(q, w.e, (h.s0 + h.s1) / 2) - 0.5));
        if (loft && y1 > q.y1 + 0.05) { P.depth = 0; P.loft = { from: q.y1, segs: loft.segs.filter((k) => k.s1 > h.s0 && k.s0 < h.s1) }; }
        const carried = src.doors === true && Math.abs(P.depth) > 0.01 ? m.doors!.filter((o) => o.wall === w && !o.cols && o.s > h.s0 && o.s < h.s1 && o.ground + o.rise >= y0 - 0.6 && o.ground + o.rise + o.h <= y1 + 0.1) : [];
        if (Math.abs(P.depth) > 0.01) {
          const heads = [...m.doors!.filter((o) => o.wall === w && !carried.includes(o)).map((o) => [o.s - o.w / 2, o.s + o.w / 2, o.ground + o.rise + o.h]), ...w.taken.map(([a, b]) => [a, b, q.y0 + firstStorey(q, w.style)]), ...(w.fit?.portals ?? []).map((p) => [p.s0, p.s1, p.top])].filter(([a, b, t]) => b > h.s0 && a < h.s1 && t > y0);
          if (heads.length) {
            const up = Math.max(...heads.map((p) => p[2])), next = lines.find(([a]) => a >= up - 0.4)?.[0] ?? up;
            if (next > y1 - 0.5) P.depth = 0; else y0 = P.y0 = P.base = next;
          }
        }
        const deep = Math.abs(P.depth) > 0.01;
        const under = low ?? (w.style.floors > 0 || !w.style.ground ? w.style : w.style.ground);
        if (owns || (deep && !P.blank && under.win.mode !== MODE.none && y1 - y0 > 2)) {
          const inT = lines.filter(([a, b]) => (a + b) / 2 > y0 && (a + b) / 2 < y1);
          const H = y1 - y0, shop = (pat === 'storefront' || (!owns && under.win.mode === MODE.store)) && H >= 2, n = shop || !inT.length ? 1 : Math.max(1, Math.min(inT.length, Math.floor(H / 1.6 + 0.3)));
          const fh = H / n;
          const src0 = under.win, glazed = under.glass !== undefined;
          const zf: Partial<Facade> = { material: glazed ? 'glass' : (low ? base.ground?.material : undefined) ?? base.material ?? 'paint', color: hex(under.glass ?? like.c), trimColor: hex(src0.trim), glassColor: hex(src0.glass), windowStyle: under.pattern === 'storefront' || under.pattern === 'none' ? 'punched' : under.pattern };
          if (under.pattern !== 'storefront' && under.pattern !== 'none') {
            Object.assign(zf, { windowWidth: src0.w, widthIsGroup: true, windowHeight: src0.h, sillHeight: src0.sill, bayWidth: under.bay, muntins: [src0.cols, src0.rows], surround: Object.entries(TRIM).filter(([k, b]) => k !== 'rail' && src0.trimBits & b).map(([k]) => k) });
            if (src0.group > 1) zf.groupSize = src0.group;
            if (src0.trimBits & TRIM.spandrel) zf.spandrelColor = hex(src0.accent);
            if (src0.deep) { zf.recessDepth = src0.recess; zf.recessSplay = src0.splay; }
            if (isRun(src0)) { delete zf.windowWidth; delete zf.widthIsGroup; }
          }
          const face: Partial<Facade> = shop ? { material: zf.material, color: zf.color, trimColor: zf.trimColor, features: [], ...o, ...(o.material && !o.color ? { color: undefined } : {}), windowStyle: 'storefront' } : overlay(zf, o);
          if (!shop) {
            if (pat === 'storefront' || (!face.windowStyle && !isGlassy(face.material))) face.windowStyle = 'punched';
            if (o.glazing !== undefined && o.windowWidth === undefined) { delete face.windowWidth; delete face.widthIsGroup; if (o.windowHeight === undefined) delete face.windowHeight; }
            face.frameColor ??= hex(src0.frame);
          }
          const L = h.s1 - h.s0;
          const count = o.bays ? Math.round(num(o.bays, 1, 100) ?? 0) : 0;
          if (count) face.bayWidth = L / count;
          const st = makeStyle({ b: m.b, f: face, roof: q.roofIn, area: m.area, height: fh * n, levels: n, grounded: true, fixedLevels: true, shopOnly: shop, shops: false, rng: makeRng(3, `${m.id}/p${index}`), seed: m.seed + index * 1.3, arch: w.style.arch, zone: shop ? undefined : 'top', side: true });
          const z = st.ground ?? st;
          P.wall = (o.material || o.color) ? (z.glass !== undefined || /^tile/.test(o.material ?? '') ? z.wall : surf) : glazed ? z.wall : like; P.glass = z.glass; P.pattern = z.pattern;
          const win: Win = { ...z.win, base: q.grounded ? m.base : undefined };
          if (!shop) { win.room = src0.room; win.lit = src0.lit; if (!o.muntins && !src0.barred) delete win.barred; }
          const cont = isRun(win);
          const margin = cont || shop ? 0 : Math.min(0.4, L * 0.1);
          const off = !inT.length || Math.abs(inT[0][0] - y0) > 0.3 || Math.abs(fh - (inT[0][1] - inT[0][0])) > 0.3;
          if (off && !shop && win.mode && !fin(o.sillHeight)) {
            if (win.mode === MODE.curtain && !fin(o.windowHeight) && H < 6) { win.sill = Math.min(0.1, H * 0.05); win.h = H - 2 * win.sill; }
            else win.sill = (fh - win.h) / 2;
          }
          const want = !cont && !shop ? count : 0;
          let [cnt, bw, a] = want ? [want, L / want, h.s0] : layout(h.s0, h.s1, z.bay, margin, win);
          if (!cnt && win.mode && (cont || shop || !o.bayWidth) && L >= 0.5) { cnt = 1; bw = L; a = h.s0; }
          if (!cont && bw < win.w + 0.1) win.w = Math.max(0.2, bw - Math.min(0.2, bw * 0.2));
          if (cont) win.w = bw;
          if (win.mode && cnt) { P.win = win; P.id = city.addStyle(win); P.n = cnt; P.bw = bw; P.a = a; P.base = y0; P.rows = n; }
          else P.blank = true;
        } else if (surf.s === SURF.glass) P.glass = surf.c;
        else if (under.glass !== undefined) P.blank = true;
        if (!deep && !P.win) { if (y0 <= q.y0 + 0.01 && q.grounded) P.y0 = -1e4; if (!P.loft || y0 < q.y1 - 0.01) fitOf(w).cuts.push({ s0: P.s0, s1: P.s1, y0: P.y0, y1: P.loft ? q.y1 : P.y1, coat: P.wall, blank: P.blank }); }
        else if (!P.loft || P.y0 < q.y1 - 0.01) fitOf(w).cuts.push({ s0: P.s0, s1: P.s1, y0: P.depth < -0.01 && y0 <= q.y0 + 0.01 && q.grounded ? -1e4 : P.y0, y1: P.loft ? q.y1 : P.y1 });
        if (deep) for (const d of carried) seat(d, P, y0);
        fitOf(w).panels.push(P);
      }
    }
  });
}

function levelUnder(segs: Seg[], s0: number, s1: number) {
  let y = Infinity;
  for (const k of segs) {
    const a = Math.max(s0, k.s0), b = Math.min(s1, k.s1);
    if (b > a) for (const s of [a, b]) y = Math.min(y, k.y0 + ((k.y1 - k.y0) * (s - k.s0)) / (k.s1 - k.s0));
  }
  return y;
}

function loftOf(m: Model, h: { mi: number; q: Mass; w: Wall; s0: number; s1: number }) {
  if (m.detail![h.mi].roof.skirt) return undefined;
  const segs = endsOf(m, h.mi).filter((g) => g.host === h.w || (g.e.nx * h.w.e.nx + g.e.nz * h.w.e.nz > 0.95 && Math.abs((g.e.a[0] - h.w.e.a[0]) * h.w.e.nx + (g.e.a[1] - h.w.e.a[1]) * h.w.e.nz) < 0.5))
    .flatMap((g) => { const k = (g.e.a[0] - h.w.e.a[0]) * h.w.e.tx + (g.e.a[1] - h.w.e.a[1]) * h.w.e.tz; return g.segs.map((s) => ({ ...s, s0: s.s0 + k, s1: s.s1 + k })); })
    .filter((k) => k.s1 > h.s0 + 0.01 && k.s0 < h.s1 - 0.01).sort((a, b) => a.s0 - b.s0);
  if (!segs.length) return undefined;
  const at1 = (k: Seg, s: number) => k.y0 + ((k.y1 - k.y0) * (s - k.s0)) / (k.s1 - k.s0);
  const crest = Math.max(...segs.flatMap((k) => [at1(k, Math.max(h.s0, k.s0)), at1(k, Math.min(h.s1, k.s1))]));
  const spans = (y: number) => {
    const out: [number, number][] = [];
    for (const k of segs) {
      let a = Math.max(h.s0, k.s0), b = Math.min(h.s1, k.s1);
      if (b <= a) continue;
      const ya = at1(k, a), yb = at1(k, b);
      if (ya < y && yb < y) continue;
      if (ya < y) a += ((b - a) * (y - ya)) / (yb - ya); else if (yb < y) b = a + ((b - a) * (y - ya)) / (yb - ya);
      if (b > a) out.push([a, b]);
    }
    return union(out, 0.05).filter(([a, b]) => b - a > 0.5).sort((p, q) => q[1] - q[0] - (p[1] - p[0]))[0];
  };
  return { segs, crest, spans };
}

function seat(d: Door, P: Panel, y0: number) {
  const hw = Math.min(d.w, P.s1 - P.s0 - 0.2) / 2;
  d.w = hw * 2;
  d.s = Math.min(P.s1 - hw - 0.1, Math.max(P.s0 + hw + 0.1, d.s));
  d.seat = P.depth; P.entered = true;
  d.room = P.depth < 0 ? [P.s0, P.s1] : undefined;
  d.span = Math.max(d.w, Math.min(d.span, 2 * Math.min(d.s - P.s0, P.s1 - d.s) - 0.1));
  if (P.depth < 0) {
    if (['recess', 'portico', 'porch'].includes(d.kind) || (!d.src.treatment && ['surround', 'arch', 'vestibule'].includes(d.kind))) d.kind = 'flush';
    if (d.kind === 'canopy' || d.kind === 'awning') d.depth = Math.min(8, d.depth - P.depth);
    if (d.rise < 0.08) d.ground = Math.max(d.ground, Math.min(y0, d.ground + 0.3));
  }
  if (P.win && P.pattern !== 'storefront') {
    const head = d.ground + d.rise + d.h, fh = P.win.floorH;
    const gap = doorGap(P, d, { s0: Math.max(P.s0, d.s - d.w / 2 - 0.15), s1: Math.min(P.s1, d.s + d.w / 2 + 0.15), y0: P.y0, y1: Math.min(P.y1, P.base + Math.ceil((head - P.win.sill - P.base) / fh) * fh), coat: P.wall, blank: true });
    if (gap) (P.holes ??= []).push(gap);
  }
}

function ray(poly: Mass['poly'], x: number, z: number, dx: number, dz: number, skip = 0.05) {
  let best = Infinity;
  for (const r of poly) for (const e of edgesOf(r)) {
    const den = dx * e.tz - dz * e.tx;
    if (Math.abs(den) < 1e-9) continue;
    const ax = e.a[0] - x, az = e.a[1] - z, t = (ax * e.tz - az * e.tx) / den, u = (ax * dz - az * dx) / den;
    if (t > skip && u >= 0 && u <= e.len && t < best) best = t;
  }
  return best;
}
const inward = (q: Mass, e: Edge, s: number) => { const [x, z] = pt2(e, s); return ray(q.poly, x, z, -e.nx, -e.nz); };


const metal = (c: number): Surf => ({ c, s: SURF.metal });

function balconies(m: Model) {
  for (const src of list(m.b.balconies)) {
    if (isAccess(src) || isWalkUp(m, src)) continue;
    const kind = src.kind === 'loggia' || src.kind === 'frame' ? src.kind : 'balcony';
    const wide = Math.round(num(src.baysWide, 1, 60) ?? 1), sizedByBay = Array.isArray(src.bays) || fin(src.baysWide) || fin(src.every);
    const width = num(src.width, 0.6, 200);
    for (const f of frames(m, src)) {
      const rng = rangeOf(m, f, src, [2, 999])!;
      if (rng[0] === Infinity) continue;
      const units: Bay[] = [], free = !sizedByBay && (width !== undefined || (kind === 'frame' && !!pair(src.span)));
      let grid: (Bay & { i: number })[] = [];
      if (free) {
        const u = pieces(f, ...stretch(f, src), 0.6).filter((h) => h.q.y1 > rng[0] + 1 && h.q.y0 < rng[1] - 1 && h.r.hide < rng[1] - 1);
        units.push(...u);
      } else {
        const [a, b] = stretch(f, { span: src.span });
        grid = sideBays(f, rng[0], rng[1]).map((g, i) => ({ ...g, i: i + 1 })).filter((g) => { const t = across(g, (g.s0 + g.s1) / 2); return t >= a && t <= b; });
        const pitch = wide * Math.round(num(src.every, 1, 100) ?? 1);
        const starts = Array.isArray(src.bays) ? new Set(src.bays.filter(fin).map(Math.round)) : new Set(grid.filter((_, i) => i % pitch === 0).map((g) => g.i));
        grid.forEach((g, i) => {
          if (!starts.has(g.i)) return;
          let end = g;
          for (let k = 1; k < wide; k++) { const nx = grid[i + k]; if (!nx || nx.r !== g.r) break; end = nx; }
          const mid = (g.s0 + end.s1) / 2, hw = (width ?? end.s1 - g.s0) / 2;
          units.push({ ...g, s0: Math.max(g.r.s0, mid - hw), s1: Math.min(g.r.s1, mid + hw) });
        });
        if (!grid.length && pair(src.span) && !Array.isArray(src.bays)) {
          const h = pieces(f, a, b, 1.5).filter((h) => h.q.y1 > rng[0] + 1 && h.q.y0 < rng[1] - 1 && h.r.hide < rng[1] - 1).sort((p, q) => q.s1 - q.s0 - (p.s1 - p.s0))[0];
          if (h) { const mid = (h.s0 + h.s1) / 2, hw = Math.min(h.s1 - h.s0, 3.2 * wide) / 2; units.push({ ...h, s0: mid - hw, s1: mid + hw }); }
        }
      }
      for (const u of units) {
        const { q, w, r } = u, st = w.style;
        const lines = storeyLines(q, st).filter(([lo, hi]) => (lo + hi) / 2 > rng[0] && (lo + hi) / 2 < rng[1] && lo >= r.hide - 0.3);
        if (!lines.length) continue;
        const surf: Surf = material(src.material, src.color, kind === 'frame' ? st.trim : { s: SURF.concrete, c: 0xa8a49b });
        const rail: Rail = src.rail && ['bars', 'light', 'solid', 'glass', 'none'].includes(src.rail) ? src.rail : kind === 'frame' ? 'none' : st.arch === 'tower' && kind === 'balcony' && !src.railColor ? 'glass' : 'bars';
        const rc = parseColor(src.railColor);
        const railSurf: Surf = rail === 'glass' ? { s: SURF.glass, c: rc ?? 0x55666e } : rail === 'solid' ? { s: SURF.plain, c: rc ?? surf.c } : metal(rc ?? 0x2e3033);
        let depth = num(src.depth, 0.2, 8) ?? (kind === 'frame' ? 0.6 : kind === 'loggia' ? 1.5 : 1.4);
        if (kind === 'loggia') depth = Math.min(depth, inward(q, w.e, (u.s0 + u.s1) / 2) - 0.5);
        if (depth < 0.2) continue;
        const fit = fitOf(w), inset = free || width ? 0 : kind === 'balcony' ? Math.min(0.2, (u.s1 - u.s0) * 0.06) : kind === 'loggia' ? Math.min(0.3, (u.s1 - u.s0) * 0.1) : 0;
        const unit = { kind, s0: u.s0 + inset, s1: u.s1 - inset, depth, rail, surf, railSurf, arch: kind === 'loggia' && src.arch === true, thick: num(src.thickness, 0.05, 1.5) ?? 0.3, curved: kind === 'balcony' && src.curved === true } as const;
        if (kind === 'frame') {
          const y0 = lines[0][0], y1 = lines[lines.length - 1][1];
          fit.balconies.push({ ...unit, y: y0, h: y1 - y0 });
          continue;
        }
        for (const [lo, hi] of lines) {
          const h = hi - lo;
          if (kind === 'loggia' && m.doors!.some((o) => o.wall === w && o.s + o.w / 2 > unit.s0 && o.s - o.w / 2 < unit.s1 && o.ground + o.rise + o.h > lo)) continue;
          if (kind === 'loggia') {
            const s0 = unit.s0, s1 = unit.s1, y = lo + 0.05, top = hi - Math.min(0.4, h * 0.12);
            fit.balconies.push({ ...unit, y, h: top - y });
            fit.cuts.push({ s0, s1, y0: y, y1: top });
          } else { const b = { ...unit, y: lo, h }; noteBalcony(src, b); noteDeck(b); fit.balconies.push(b); }
        }
      }
    }
  }
}


function postsAlong(n: number, s0: number, s1: number, doors: { s: number; w: number }[]) {
  const a = s0 + Math.min(0.3, (s1 - s0) / 4), b = s1 - Math.min(0.3, (s1 - s0) / 4), out: number[] = [];
  for (let i = 0; i < n; i++) {
    let s = n === 1 ? (a + b) / 2 : a + ((b - a) * i) / (n - 1);
    for (const o of doors) if (Math.abs(s - o.s) < o.w / 2 + 0.3) s = o.s + (s < o.s ? -1 : 1) * (o.w / 2 + 0.4);
    out.push(s);
  }
  return out;
}

function shadeOf(w: Wall, src: CanopySpec, kind: Shade['kind'], s0: number, s1: number, y: number, ground: number, doors: Door[], room: number): Shade {
  const st = w.style, ways = [...doors, ...(w.fit?.portals ?? []).map((p) => ({ s: (p.s0 + p.s1) / 2, w: p.s1 - p.s0 }))];
  const awn = kind === 'awning';
  const fb: Surf = awn ? { s: SURF.plain, c: st.awning } : st.arch === 'modern' || st.arch === 'tower' ? metal(0x3c4044) : { s: SURF.plain, c: st.trim.c };
  const surf = material(src.material, src.color, fb), L = s1 - s0;
  const depth = Math.max(0.3, Math.min(num(src.depth, 0.3, 20) ?? (awn ? 1.3 : L > 8 ? 3 : 2.4), Math.max(room - 0.3, 0.6)));
  const fascia = src.fascia === 0 ? 0.04 : num(src.fascia, 0.05, 4) ?? (awn ? 0.3 : L > 8 || depth > 3 ? 0.6 : 0.3);
  const n = src.posts === 0 ? 0 : Math.round(num(src.posts, 1, 60) ?? (!awn && depth >= 3.5 ? Math.max(2, Math.round(L / 8) + 1) : 0));
  const uc = parseColor(src.undersideColor), pc = parseColor(src.postColor);
  return { kind, s0, s1, y, depth, fascia, surf, under: { s: SURF.plain, c: uc ?? shade(surf.c, awn ? 0.7 : 0.85) }, posts: postsAlong(n, s0, s1, ways), postSurf: pc !== undefined ? { s: SURF.plain, c: pc } : awn ? metal(0x2e3033) : metal(shade(surf.c, 0.8)), ground, curved: !awn && src.curved === true };
}

function canopies(city: City, m: Model) {
  for (const src of list<BuildingCanopy>(m.b.canopies)) {
    const kind = src.kind === 'awning' ? 'awning' : 'canopy', hy = fin(src.height) ? m.base + src.height : undefined;
    for (const f of frames(m, src, (q) => (hy === undefined ? q.grounded : hy >= q.y0 && hy <= q.y1 + 1))) for (const h of pieces(f, ...stretch(f, src), 0.6)) {
      const st = h.w.style, doors = m.doors!.filter((o) => o.wall === h.w && o.s > h.s0 && o.s < h.s1), [x, z] = pt2(h.w.e, (h.s0 + h.s1) / 2, 1.5), g = city.groundY(x, z);
      const over = Math.max(0, ...doors.map((o) => o.ground + o.rise + o.h + 0.3));
      const y = hy ?? (Math.max(h.q.y0, g) + (over > h.q.y0 ? Math.max(2.5, over - Math.max(h.q.y0, g)) : Math.min(3.2, Math.max(2.4, firstStorey(h.q, st) - 0.4))));
      if (h.r.hide > y) continue;
      for (const o of doors) if (!o.src.treatment && !o.cols && ['surround', 'arch', 'awning', 'canopy', 'stoop'].includes(o.kind) && y < o.ground + o.rise + o.h + 2) { o.kind = 'flush'; o.span = o.w + 1; o.depth = Math.min(o.depth, 1.3); }
      fitOf(h.w).shades.push(shadeOf(h.w, src, kind, h.s0, h.s1, y, g, doors, city.clearAhead(h.w.e, (h.s0 + h.s1) / 2)));
    }
  }
  for (const o of m.doors!) {
    const src = o.hood;
    if (!src) continue;
    const kind = src.kind === 'awning' || src.kind === 'canopy' ? src.kind : o.kind === 'awning' || o.src.treatment === 'awning' ? 'awning' : 'canopy';
    const r = o.wall.runs.find((r) => o.s >= r.s0 && o.s <= r.s1) ?? o.wall.runs[0], L = r.s1 - r.s0;
    const hw = Math.min(L, num(src.width, 0.6, 300) ?? o.w + (kind === 'awning' ? 0.8 : o.w > 2.5 ? 3 : 1.2)) / 2;
    const c = Math.min(r.s1 - hw, Math.max(r.s0 + hw, o.s)), doors = m.doors!.filter((d) => d.wall === o.wall);
    const y = o.ground + o.rise + o.h + (kind === 'awning' ? 0.2 : 0.35);
    o.shade = shadeOf(o.wall, src, kind, src.width === 'full' ? r.s0 : c - hw, src.width === 'full' ? r.s1 : c + hw, y, o.ground, doors, city.clearAhead(o.wall.e, o.s));
    if (kind === 'canopy' && src.depth === undefined && !o.shade.posts.length) o.shade.depth = hoodDepth(o, o.shade.s1 - o.shade.s0, o.shade.depth);
    if (o.seat && o.seat < 0) { o.shade.depth -= o.seat; o.shade.s0 = Math.max(o.shade.s0, o.room![0] + 0.05); o.shade.s1 = Math.min(o.shade.s1, o.room![1] - 0.05); o.shade.posts = o.shade.posts.filter((p) => p > o.shade!.s0 && p < o.shade!.s1); }
    if (o.wall.arc) { const hw = Math.max(o.w, o.wall.arc.R) / 2; o.shade.s0 = Math.max(o.shade.s0, o.s - hw); o.shade.s1 = Math.min(o.shade.s1, o.s + hw); o.shade.posts = o.shade.posts.filter((p) => p > o.shade!.s0 && p < o.shade!.s1); }
    o.span = o.shade.s1 - o.shade.s0; o.depth = o.shade.depth;
  }
}

export function yieldShades(m: Model) {
  const hung = (m.cover ?? []).flatMap((c) => (c.shade ? [{ ...c.shade, n: yawForward(c.yaw) }] : []));
  if (!hung.length) return;
  const carried = (m.b.signs ?? []).flatMap((g) => (g?.mount === 'canopy' || g?.mount === 'canopy_top') && Array.isArray(g.at) ? [g.at] : []);
  for (const d of m.detail ?? []) for (const w of d.walls) {
    const e = w.e, fit = w.fit;
    if (!fit?.shades.length || w.arc) continue;
    const along = (c: XZ) => (c[0] - e.a[0]) * e.tx + (c[1] - e.a[1]) * e.tz, out = (c: XZ) => (c[0] - e.a[0]) * e.nx + (c[1] - e.a[1]) * e.nz;
    const here = hung.filter((h) => h.n[0] * e.nx + h.n[1] * e.nz > 0.85 && Math.abs(out(h.center)) < 2);
    if (!here.length) continue;
    fit.shades = fit.shades.flatMap((k) => {
      if (k.curved || carried.some((c) => Math.abs(out(c)) < k.depth + 2 && along(c) > k.s0 && along(c) < k.s1)) return [k];
      const cut = union(here.filter((h) => Math.abs(h.y - k.y) < 1.7).map((h): [number, number] => [along(h.center) - h.width / 2 - 0.1, along(h.center) + h.width / 2 + 0.1]).filter(([a, b]) => Math.min(b, k.s1) - Math.max(a, k.s0) > 0.8));
      if (!cut.length) return [k];
      return outside(k.s0, k.s1, cut).filter(([a, b]) => b - a >= 3).map(([s0, s1]) => ({ ...k, s0, s1, posts: k.posts.filter((q) => q > s0 && q < s1) }));
    });
  }
}


const CRESTS: Crest['kind'][] = ['raised', 'stepped', 'peaked', 'arched', 'curved', 'gable', 'railing'];

function crests(m: Model) {
  for (const src of list(m.b.parapets)) for (const f of frames(m, src)) {
    const L = f.t1 - f.t0, rails = src.kind === 'railing', guess = rails ? undefined : src.kind === 'gable' ? Math.min(8, Math.max(4, L * 0.3)) : Math.min(Math.max(4, L * 0.4), 14);
    const open = pieces(f, ...stretch(f, src, guess), rails ? 0.8 : 0.01).filter((h) => !m.masses.some((o) => o !== h.q && o.y0 < h.q.y1 + 1 && o.y1 > h.q.y1 + 0.5 && inPolygon(o.poly, ...pt2(h.w.e, (h.s0 + h.s1) / 2, -0.5))));
    const cand = rails ? open : crestSpans(open, 0.8);
    const score = (h: (typeof cand)[number]) => (h.s1 - h.s0) * 2 + ((h.w.e.a[0] - m.c[0]) * h.w.e.nx + (h.w.e.a[1] - m.c[1]) * h.w.e.nz) * 0.5;
    if (rails) {
      for (const h of cand) {
        const R = m.detail![h.mi].roof;
        if (R.shape !== 'flat') continue;
        const surf: Surf = src.material ? material(src.material, src.color, metal(0x2e3033)) : metal(parseColor(src.color) ?? 0x2e3033);
        fitOf(h.w).crests.push({ kind: 'railing', s0: h.s0, s1: h.s1, y: crown(m, h), rise: num(src.rise, 0.3, 6) ?? 1.07, steps: 0, surf, cap: surf, window: false, back: 0 });
      }
      continue;
    }
    const h = cand.sort((p, q) => score(q) - score(p))[0];
    if (!h) continue;
    const R = m.detail![h.mi].roof, flat = R.shape === 'flat', st = h.w.style;
    const kind = src.kind && CRESTS.includes(src.kind) ? src.kind : flat ? 'raised' : 'gable';
    const W = h.s1 - h.s0, rise = num(src.rise, 0.2, 20) ?? (kind === 'gable' ? Math.min(6, W * 0.45) : kind === 'raised' ? 1 : kind === 'stepped' ? 1.5 : Math.min(2.5, W * 0.22));
    const like = st.top?.wall ?? st.wall;
    const back = kind === 'gable' && !flat ? backOf(m, h, rise) : 0;
    const tc = parseColor(src.trimColor);
    fitOf(h.w).crests.push({ kind, s0: h.s0, s1: h.s1, y: kind === 'gable' ? h.q.y1 : crown(m, h), rise, steps: Math.round(num(src.steps, 1, 8) ?? 2), surf: material(src.material, src.color, like), cap: { s: SURF.dressed, c: tc ?? (st.trimGiven ? st.trim.c : mixc(st.trim.c, 0x777777, 0.4)) }, window: src.window === true, back });
    if (src.rake && (kind === 'gable' || kind === 'peaked')) {
      const c = fitOf(h.w).crests[fitOf(h.w).crests.length - 1], end = gableOf(h.w.e, c.y, [[[c.s0, c.y], [c.s1, c.y], [(c.s0 + c.s1) / 2, c.y + c.rise]]]), rake = rakeOf(m, h.mi, end, src.rake, undefined, st, c);
      if (rake) c.gable = { end, kit: { rake }, under: like };
    }
  }
}

function backOf(m: Model, h: Bay, rise: number) {
  const R = m.detail![h.mi].roof, c = (h.s0 + h.s1) / 2, far = Math.min(14, inward(h.q, h.w.e, c));
  let back = 0.5;
  for (; back < far; back += 0.25) if (R.heightAt(...pt2(h.w.e, c, -back)) >= h.q.y1 + rise) break;
  return Math.min(back + 0.25, far);
}

function wallGable(m: Model, src: GableSpec, d: XZ): { h: Bay; crest: Crest } | undefined {
  const pitched = (q: Mass) => { const R = m.detail![m.masses.indexOf(q)].roof; return (R.shape === 'gabled' || R.shape === 'hipped') && !R.skirt && R.faces.length > 0 && R.top - R.eave >= 1.2; };
  const given = num(src.width, 2, 60), fixed = !!pair(src.span) || (fin(src.along) && given !== undefined);
  let best: { h: Bay; rise: number } | undefined, bs = -Infinity;
  for (const f of frames(m, src, pitched)) {
    const aim = f.t0 + (frac(src.along) ?? 0.5) * (f.t1 - f.t0);
    for (const p of pieces(f, ...stretch(f, fixed ? src : {}), 3)) {
      const R = m.detail![p.mi].roof, e = p.w.e, L = p.s1 - p.s0, W = fixed ? L : Math.min(L, given ?? Math.min(9, Math.max(4, (R.top - R.eave) * 2.4)));
      const c = fixed || (!fin(src.along) && L < W * 1.6) ? (p.s0 + p.s1) / 2 : Math.min(p.s1 - W / 2, Math.max(p.s0 + W / 2, along(p, aim)));
      if (p.w.fit?.crests.some((o) => o.s1 > c - W / 2 && o.s0 < c + W / 2)) continue;
      if (m.masses.some((o) => o !== p.q && o.y0 < p.q.y1 + 1 && o.y1 > p.q.y1 + 0.5 && inPolygon(o.poly, ...pt2(e, c, -0.5)))) continue;
      const h = { ...p, s0: c - W / 2, s1: c + W / 2 };
      const far = Math.min(10, inward(p.q, e, c) * 0.6);
      let top = 0;
      for (let k = 0.5; k <= far; k += 0.5) top = Math.max(top, R.heightAt(...pt2(e, c, -k)) - p.q.y1);
      if (R.heightAt(...pt2(e, c, -0.1)) - p.q.y1 > 0.6) continue;
      const rise = Math.min(top * 0.9, W * 0.6, 6);
      if (rise < 1.2) continue;
      const score = rise * W + ((e.a[0] - m.c[0]) * d[0] + (e.a[1] - m.c[1]) * d[1]) * 0.5 - (fixed ? 0 : Math.abs(across(p, c) - aim) * (fin(src.along) ? 5 : 0.5));
      if (score > bs) { bs = score; best = { h, rise }; }
    }
  }
  if (!best) return undefined;
  const { h, rise } = best, st = h.w.style;
  return { h, crest: { kind: 'gable', s0: h.s0, s1: h.s1, y: h.q.y1, rise, steps: 2, surf: st.top?.wall ?? st.wall, cap: { s: SURF.dressed, c: st.trimGiven ? st.trim.c : mixc(st.trim.c, 0x777777, 0.4) }, window: false, back: backOf(m, h, rise) } };
}


export const isPassage = (r: Road) => !!r.tags && (r.tags.tunnel === 'building_passage' || r.tags.covered === 'yes') && !r.bridge && r.tags.indoor !== 'yes' && r.tags.highway !== 'corridor' && !(Number(r.layer ?? 0) > 0) && r.points?.length > 1;

const through = new WeakMap<City, { road: Road; box: Model['box'] }[]>();
const allThrough = (geo: City['geo']) => [...geo.roadsNear(0, 0, 1e6, isPassage).map((h) => h.road), ...throughLanes(geo, isPassage)].map((road) => ({ road, box: boundsOf(road.points) }));
export function waysNear(city: City, b: Model['box']): Road[] {
  let all = through.get(city);
  if (!all) through.set(city, (all = oncePerMap(city.geo, allThrough)));
  return all.length ? all.filter(({ box: o }) => o.minX < b.maxX + 2 && o.maxX > b.minX - 2 && o.minZ < b.maxZ + 2 && o.maxZ > b.minZ - 2).map((o) => o.road) : [];
}

export const planOpenings = (city: City, m: Model, ents: Entrance[]) => planTucks(city, m, ents, () => waysNear(city, m.box).length > 0);

const LANE = 1.8;
const atGrade = (r: Road) => isDrivable(r) && !r.bridge && !r.tunnel && !(Number(r.layer ?? 0) > 0) && r.tags?.indoor !== 'yes' && r.tags?.location !== 'underground' && r.points?.length > 1;

export const markedDrives = (city: City, b: Model['box']) => waysNear(city, b).filter(isDrivable);

export function drivesNear(city: City, b: Model['box']): Road[] {
  const cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2, R = Math.hypot(b.maxX - cx, b.maxZ - cz);
  return city.geo.roadsNear(cx, cz, R + 3, atGrade).map((h) => h.road);
}

function areaIn(poly: Mass['poly'], ks: Piece[], less?: Piece[]) {
  let a = 0;
  for (const r of cover(poly, ks, less)) { let t = 0; for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; t += p[0] * q[1] - q[0] * p[1]; } a += Math.abs(t) / 2; }
  return a;
}
function headOf(pts: XZ[], len: number): XZ[] {
  const out = [pts[0]];
  for (let i = 1; i < pts.length && len > 0; i++) {
    const [x, z] = pts[i - 1], dx = pts[i][0] - x, dz = pts[i][1] - z, l = Math.hypot(dx, dz);
    if (l <= len) out.push(pts[i]); else out.push([x + (dx * len) / l, z + (dz * len) / l]);
    len -= l;
  }
  return out;
}

function wallBeside(x: number, z: number, nx: number, nz: number, solidAt: (x: number, z: number) => boolean) {
  for (let d = 0; d < LANE; d += 0.3) if (solidAt(x + nx * d, z + nz * d) || solidAt(x - nx * d, z - nz * d)) return d;
  return Infinity;
}

function pointOn(pts: XZ[], t: number): [number, number, number, number] | undefined {
  for (let i = 1; i < pts.length; i++) {
    const [x, z] = pts[i - 1], dx = pts[i][0] - x, dz = pts[i][1] - z, l = Math.hypot(dx, dz);
    if (l > 1e-4 && t <= l) return [x + (dx * t) / l, z + (dz * t) / l, dx / l, dz / l];
    t -= l;
  }
  return undefined;
}

function leadsFrom(city: City, p: XZ): XZ[][] {
  const touches = (o: XZ) => Math.hypot(o[0] - p[0], o[1] - p[1]) < 1;
  return city.geo.roadsNear(p[0], p[1], 1, (r) => atGrade(r) && !isPassage(r)).flatMap(({ road: { points } }) => (touches(points[0]) ? [points] : touches(points[points.length - 1]) ? [[...points].reverse()] : []));
}

export function laneAhead(drives: Road[], e: Edge, s: number) {
  let free = Infinity;
  for (const road of drives) for (let d = 0.25; d < Math.min(free, 6); d += 0.25) {
    const [x, z] = pt2(e, s, d);
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1], b = road.points[i], dx = b[0] - a[0], dz = b[1] - a[1], par = Math.abs(dx * e.tx + dz * e.tz) / (Math.hypot(dx, dz) || 1);
      if (par > 0.5 && segDist(x, z, a, b).d < LANE) { free = d - 0.25; break; }
    }
  }
  return free;
}

export function slotsOver(city: City, poly: Mass['poly'], masses: Mass[]): { ring: XZ[]; like: Mass; top: number }[] {
  const out: { ring: XZ[]; like: Mass; top: number }[] = [];
  const drives = masses.some((q) => q.part < 0) ? [] : markedDrives(city, boundsOf(poly[0]));
  if (!drives.length) return out;
  const face = (x: number, z: number, dx: number, dz: number) => {
    let hit: { q: Mass; d: number } | undefined;
    for (const q of masses) { const d = ray(q.poly, x, z, dx, dz, -0.05); if (d < 5 && (!hit || d < hit.d)) hit = { q, d }; }
    return hit && hit.q.grounded && !isOpen(hit.q) && !MINOR.test(hit.q.kind) && (hit.q.roofIn.shape ?? 'flat') === 'flat' ? hit : undefined;
  };
  for (const road of drives) for (const run of within(poly, road.points)) {
    if (run.len < 4) continue;
    const A = run.pts[0], B = run.pts[run.pts.length - 1], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (L < run.len * 0.98) continue;
    const nx = -(B[1] - A[1]) / L, nz = (B[0] - A[0]) / L;
    const at = (t: number): XZ => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t];
    const secs = [0.2, 0.5, 0.8].map((t) => { const [x, z] = at(t); return masses.some((q) => inMass(q, x, z)) ? undefined : { l: face(x, z, nx, nz), r: face(x, z, -nx, -nz) }; });
    const mid = secs[1];
    if (!mid?.l || !mid.r || mid.l.d + mid.r.d > 6 || Math.min(mid.l.d, mid.r.d) >= LANE || !secs.every((s) => s?.l?.q === mid.l!.q && s.r?.q === mid.r!.q)) continue;
    const like = mid.l.q.area < mid.r.q.area ? mid.l.q : mid.r.q, top = Math.min(mid.l.q.y1, mid.r.q.y1);
    if (top - like.y0 < 7.5) continue;
    const corner = (t: number, u: number, k: number, fb: number): XZ => {
      const p = at(t), s = at(u), h = face(s[0], s[1], nx * k, nz * k), d = (h && Math.abs(h.d - fb) < 1 ? h.d : fb) + 0.1;
      return [p[0] + nx * k * d, p[1] + nz * k * d];
    };
    out.push({ ring: [corner(0, 0.1, 1, mid.l.d), corner(1, 0.9, 1, mid.l.d), corner(1, 0.9, -1, mid.r.d), corner(0, 0.1, -1, mid.r.d)], like, top });
  }
  return out;
}

export const isBay = (e: Entrance) => e.door === 'overhead' || /gate/.test(e.kind ?? '') || (!e.door && /garage|loading|vehicle/.test(`${e.kind ?? ''} ${e.treatment ?? ''}`));

function within(poly: Mass['poly'], path: XZ[]): { pts: XZ[]; len: number; shut: [boolean, boolean] }[] {
  const out: { pts: XZ[]; len: number; shut: [boolean, boolean] }[] = [], es = poly.flatMap(edgesOf);
  let cur: XZ[] | null = null, len = 0, shut0 = false;
  const flush = (shut1: boolean) => { if (cur && len > 0.2) out.push({ pts: cur, len, shut: [shut0, shut1] }); cur = null; len = 0; };
  for (let i = 1; i < path.length; i++) {
    const A = path[i - 1], B = path[i], dx = B[0] - A[0], dz = B[1] - A[1], L = Math.hypot(dx, dz);
    if (L < 1e-4) continue;
    const ts = [0, 1], ux = dx / L, uz = dz / L;
    for (const e of es) {
      const den = ux * e.tz - uz * e.tx;
      if (Math.abs(den) < 1e-9) continue;
      const ax = e.a[0] - A[0], az = e.a[1] - A[1], t = (ax * e.tz - az * e.tx) / den, u = (ax * uz - az * ux) / den;
      if (t > 0 && t < L && u >= 0 && u <= e.len) ts.push(t / L);
    }
    ts.sort((a, b) => a - b);
    for (let k = 1; k < ts.length; k++) {
      const a = ts[k - 1], b = ts[k];
      if ((b - a) * L < 1e-3) continue;
      const P = (t: number): XZ => [A[0] + dx * t, A[1] + dz * t];
      if (inPolygon(poly, ...P((a + b) / 2))) {
        if (!cur) { cur = [P(a)]; shut0 = i === 1 && a === 0; }
        cur.push(P(b)); len += (b - a) * L;
      } else flush(false);
    }
  }
  flush(true);
  return out;
}

function headroom(q: Mass, st: Style, want: number | undefined, least: number) {
  const H = q.y1 - q.y0, fh = firstStorey(q, st);
  return want !== undefined ? Math.min(H - 0.3, want) : Math.max(Math.min(least + 0.3, H - 0.3), Math.min(fh - 0.3, least + 1.5, H - 0.3));
}

interface Void { half?: number; from?: Wall; len?: number; kind: Hollow['kind']; top: number; floor: number; pieces: Piece[]; posts: XZ[]; postSurf: Surf; road?: string; arch: boolean; dark?: boolean }

function carve(city: City, m: Model, ents: Entrance[]) {
  const voids = new Map<number, Void[]>();
  const add = (mi: number, v: Void) => { const l = voids.get(mi); if (l) l.push(v); else voids.set(mi, [v]); };
  const solid = (q: Mass, mi: number) => q.y0 - m.base < 2.25 && q.y1 - q.y0 > 2.6 && !isOpen(q) && !MINOR.test(q.kind) && m.detail![mi].style.arch !== 'canopy';
  const CONC: Surf = { s: SURF.concrete, c: 0xa8a49b };

  for (const src of list(m.b.openings, 20)) for (const f of frames(m, src, (q) => solid(q, m.masses.indexOf(q)))) {
    const kind = src.kind === 'passage' ? 'passage' : 'tuck_under';
    const hs = pieces(f, ...stretch(f, src, kind === 'passage' ? 5 : Math.min(24, f.t1 - f.t0)), 1).filter((h) => h.r.hide === -Infinity);
    if (kind === 'passage' && hs.length > 1) hs.splice(0, hs.length, hs.reduce((p, q) => (q.s1 - q.s0 > p.s1 - p.s0 ? q : p)));
    for (const h of hs) {
      const e = h.w.e, mid = (h.s0 + h.s1) / 2, [gx, gz] = pt2(e, mid, 1), floor = city.groundY(gx, gz), reach = inward(h.q, e, mid);
      const clear = headroom(h.q, h.w.style, num(src.height, 2, 20), kind === 'passage' ? 3.2 : 2.5);
      if (clear < 2 || reach < 1.5) continue;
      const top = Math.min(h.q.y1 - 0.3, Math.max(h.q.y0, floor) + clear);
      let d: number;
      if (kind === 'passage') {
        d = reach;
        for (let k = 0; k < 8; k++) {
          const [x, z] = pt2(e, mid, -d), [x2, z2] = pt2(e, mid, -d - 0.6), nxt = m.masses.find((o, j) => solid(o, j) && inPolygon(o.poly, x2, z2));
          if (!nxt) break;
          const more = ray(nxt.poly, x, z, -e.nx, -e.nz, 0.7);
          if (!(more < 1000)) break;
          d += more;
        }
      } else d = Math.min(num(src.depth, 1.5, 100) ?? 6, reach);
      const through = kind === 'passage' || d > reach - 0.8, far = d + (through ? 6 : 0);
      const s0 = kind === 'tuck_under' && h.s0 < 0.8 ? -20 : h.s0, s1 = kind === 'tuck_under' && h.s1 > e.len - 0.8 ? e.len + 20 : h.s1;
      const ks = [piece([pt2(e, s0, 3), pt2(e, s1, 3), pt2(e, s1, -far), pt2(e, s0, -far)])];
      const W = h.s1 - h.s0, n = src.posts === 0 ? 0 : Math.round(num(src.posts, 1, 60) ?? (kind === 'tuck_under' && W > 4 ? Math.max(1, Math.ceil(W / 5.6)) + 1 - (s0 >= 0 ? 1 : 0) - (s1 <= e.len ? 1 : 0) : 0));
      const posts: XZ[] = [];
      for (let i = 0; i < n; i++) {
        const lo = h.s0 + (s0 < 0 ? 0.45 : 0), hi = h.s1 - (s1 > e.len ? 0.45 : 0);
        const spans = n - 1 + (s0 >= 0 ? 1 : 0) + (s1 <= e.len ? 1 : 0), k = i + (s0 >= 0 ? 1 : 0);
        const p = pt2(e, spans > 0 ? lo + ((hi - lo) * k) / spans : mid, -0.45);
        if (inPolygon(h.q.poly, ...p)) posts.push(p);
      }
      const pc = parseColor(src.postColor), postSurf: Surf = pc !== undefined ? { s: SURF.plain, c: pc } : CONC;
      m.masses.forEach((o, j) => {
        if (!solid(o, j)) return;
        if (j !== h.mi) {
          let on = false;
          for (let t = 0.5; t < d && !on; t += 1) on = inPolygon(o.poly, ...pt2(e, mid, -t));
          if (!on) return;
        }
        add(j, { kind, top: Math.min(top, o.y1 - 0.3), floor, pieces: ks, posts: j === h.mi ? posts : [], postSurf, arch: src.arch === true, dark: src.dark === true, from: h.w, len: d });
      });
    }
  }
  for (const { mi, more, ...t } of tucksOf(m)) for (const j of [mi, ...more]) if (solid(m.masses[j], j)) add(j, { ...t, posts: j === mi ? t.posts : [], kind: 'tuck_under', arch: false });

  const roads = waysNear(city, m.box);
  const bays = roads.length ? ents.filter(isBay) : [];
  const gates = new Map(roads.map((r) => [r, bayAlong(bays, m.masses.filter(solid), (q) => within(q.poly, r.points), straighten)]));
  if (roads.length) m.masses.forEach((q, mi) => {
    if (!solid(q, mi)) return;
    for (const road of roads) for (const run of within(q.poly, road.points)) {
      const joins = (p: XZ) => roads.some((r) => r !== road && r.points.some((t, k) => k > 0 && segDist(p[0], p[1], r.points[k - 1], t).d < 1.5));
      if (run.len < 0.8 && !joins(run.pts[run.shut[0] ? 0 : run.pts.length - 1])) continue;
      const pts = straighten(run.pts), drive = isDrivable(road), W = road.width > 0 ? road.width : 2;
      const bay = bayAcross(bays, pts) ?? gates.get(road);
      const gate = num(bay?.width, 2.4, 14);
      const hw = drive ? (gate ? gate / 2 : Math.min(7, Math.max(LANE, W / 2))) : Math.min(7, Math.max(1.1, W / 2 + 0.3));
      let g = -Infinity, lo = Infinity;
      for (const [x, z] of pts) { const y = city.groundY(x, z); g = Math.max(g, y); lo = Math.min(lo, y); }
      if (q.y1 - 0.3 - g < 2.1) continue;
      const top = laneTop(road, Math.min(q.y1 - 0.3, Math.max(g + 2.3, Math.max(q.y0, lo) + headroom(q, m.detail![mi].style, drive ? num(bay?.height, 2.4, 12) : undefined, drive ? 3.4 : 2.7))), g);
      const ext = (i: 0 | 1) => {
        const out = Math.max(4, hw * 3);
        if (!run.shut[i]) return out;
        const p = i ? pts[pts.length - 1] : pts[0], o = i ? pts[pts.length - 2] : pts[1];
        const l = Math.hypot(p[0] - o[0], p[1] - o[1]) || 1, dx = (p[0] - o[0]) / l, dz = (p[1] - o[1]) / l, gap = Math.max(0, ray(q.poly, p[0] - dx * 0.2, p[1] - dz * 0.2, dx, dz, 0) - 0.2);
        const onward = city.geo.roadsNear(p[0], p[1], 1, (r) => r !== road);
        if (!onward.length) return gap < 4 ? gap + out : 0.5;
        if (gap < 2.5) return gap + out;
        return hw;
      };
      add(mi, { kind: 'passage', top, floor: lo, pieces: corridor(pts, hw, ext(0), ext(1)), posts: [], postSurf: CONC, road: road.id, arch: false, half: hw });
    }
  });

  const standsAt = (x: number, z: number) => m.masses.some((q, mi) => inMass(q, x, z) && solid(q, mi));
  for (const road of roads) {
    if (!isDrivable(road)) continue;
    const line = straighten(road.points);
    const made = [...voids].flatMap(([mi, vs]) => vs.filter((v) => v.road === road.id).map((v) => ({ q: m.masses[mi], v })));
    const hw = made[0]?.v.half ?? Math.min(7, Math.max(LANE, (road.width > 0 ? road.width : 2) / 2));
    const ends = [line[0], line[line.length - 1]];
    const past = (p: XZ, most: number) => (city.geo.roadsNear(p[0], p[1], 1, (r) => r !== road && isDrivable(r)).length ? most : 0);
    const open = (pts: XZ[], half: number, need: number, e0: number, e1: number, all = false) => {
      const ks = corridor(pts, half, e0, e1), core = corridor(pts, need, 0, 0), b = boundsOf(pts), R = half + Math.max(e0, e1);
      let g = -Infinity, lo = Infinity;
      for (const [x, z] of pts) { const y = city.groundY(x, z); g = Math.max(g, y); lo = Math.min(lo, y); }
      m.masses.forEach((q, mi) => {
        if (!solid(q, mi) || (!all && made.some((k) => k.q === q)) || q.y1 - 0.3 - g < 2.1 || q.box.minX > b.maxX + R || q.box.maxX < b.minX - R || q.box.minZ > b.maxZ + R || q.box.maxZ < b.minZ - R) return;
        const had = (voids.get(mi) ?? []).flatMap((v) => v.pieces);
        if (areaIn(q.poly, core, had) < 0.3) return;
        const top = Math.min(q.y1 - 0.3, made[0]?.v.top ?? Math.max(g + 2.3, Math.max(q.y0, lo) + headroom(q, m.detail![mi].style, undefined, 3.4)));
        add(mi, { kind: 'passage', top, floor: lo, pieces: ks, posts: [], postSurf: CONC, road: road.id, arch: false });
      });
    };
    let squeezed = made.length > 0;
    const beside = (p: number[], k: number) => { for (let d = 0.5; d <= hw + 0.5; d += 0.5) if (standsAt(p[0] - p[3] * d * k, p[1] + p[2] * d * k)) return true; return false; };
    for (let t = 0.5, p = pointOn(line, t); p && !squeezed; p = pointOn(line, (t += 1))) squeezed = wallBeside(p[0], p[1], -p[3], p[2], standsAt) < LANE && beside(p, 1) && beside(p, -1);
    const half = squeezed ? hw : LANE, on = squeezed ? hw : 1;
    open(line, half, squeezed ? LANE : 1, past(line[0], on), past(line[line.length - 1], on));
    for (const end of ends) for (const path of leadsFrom(city, end)) {
      const lead = headOf(path, 30);
      let reach = 0;
      for (let t = 0; t <= 30 && t < reach + 1.5; t += 0.5) { const p = pointOn(lead, t); if (!p) break; if (wallBeside(p[0], p[1], -p[3], p[2], standsAt) < LANE - 0.5) reach = t; }
      if (reach >= 1 && reach < 29.5) open(straighten(headOf(lead, reach + 0.5)), hw, 1.3, 0.5, Math.max(1.5, hw), true);
    }
  }

  const all = [...voids].flatMap(([mi, vs]) => vs.map((v) => ({ v, cap: m.masses[mi].y1 - 0.3 })));
  const seen = new Set<Void>();
  const group = (i: number, out: typeof all) => {
    seen.add(all[i].v); out.push(all[i]);
    all.forEach((o, j) => { if (!seen.has(o.v) && meet(all[i].v.pieces, o.v.pieces)) group(j, out); });
    return out;
  };
  all.forEach((o, i) => {
    if (seen.has(o.v)) return;
    const set = group(i, []);
    const top = Math.min(Math.max(...set.map((k) => k.v.top)), ...set.map((k) => k.cap)), floor = Math.min(...set.map((k) => k.v.floor));
    for (const k of set) { k.v.top = top; k.v.floor = floor; }
  });
  for (const [mi, vs] of voids) {
    const q = m.masses[mi], d = m.detail![mi];
    const done: Piece[] = [];
    d.hollows = [];
    for (const v of vs) {
      const roof = cover(q.poly, v.pieces, done);
      if (!roof.length) continue;
      d.hollows.push({ ground: city.groundY, kind: v.kind, top: v.top, floor: v.floor, pieces: v.pieces, roof, sides: linings(q.poly, v.pieces, vs.filter((o) => o !== v).flatMap((o) => o.pieces)), posts: v.posts.filter(([x, z]) => !done.some((k) => inPiece(k, x, z))), postSurf: v.postSurf, road: pavingRoad(v.road), dark: v.dark });
      for (const w of d.walls) for (let [s0, s1] of cutSpans(w.e, v.pieces)) {
        if (s1 - s0 < 0.2) continue;
        if (s0 < 0.3) s0 = 0;
        if (s1 > w.e.len - 0.3) s1 = w.e.len;
        const fit = fitOf(w);
        fit.cuts.push({ s0, s1, y0: -1e4, y1: v.top });
        fit.portals.push({ s0, s1, top: v.top, arch: v.arch, vault: w === v.from ? v.len ?? 0 : 0, trim: v.kind === 'passage' && s0 > 0.3 && s1 < w.e.len - 0.3 });
      }
      done.push(...v.pieces);
    }
  }
}


type Small = Pick<Facade, 'windowStyle' | 'windowWidth' | 'windowHeight' | 'sillHeight' | 'bays' | 'muntins' | 'frameColor' | 'glassColor'>;
const wantsWindow = (s: Small) => windowPattern(s.windowStyle) !== 'none' && s.bays !== 0 && !!(windowPattern(s.windowStyle) || num(s.bays, 1, 40) || num(s.windowWidth, 0.2, 60) || num(s.windowHeight, 0.2, 30));
const PAD = 0.3;

function smallWin(m: Model, src: Win, o: Small, index: number): Win & { pat: string } {
  const pat = windowPattern(o.windowStyle) || (src.mode === MODE.arched ? 'arched' : src.mode === MODE.pointed ? 'pointed' : src.mode === MODE.round ? 'round' : 'punched');
  const mode: number = pat === 'round' ? MODE.round : pat === 'arched' ? MODE.arched : pat === 'pointed' ? MODE.pointed : pat === 'ribbon' ? MODE.ribbon : pat === 'curtain' ? MODE.curtain : MODE.punched;
  const group = pat === 'paired' ? 2 : pat === 'grouped' ? 3 : !o.windowStyle && mode !== MODE.ribbon && mode !== MODE.curtain && src.mode !== MODE.curtain && src.mode !== MODE.ribbon && src.mode !== MODE.store ? Math.min(4, src.group || 1) : 1;
  const mu = pair(o.muntins);
  const bits = mode === MODE.curtain ? 0 : (src.mode && src.mode !== MODE.store ? src.trimBits & (TRIM.sill | TRIM.surround | TRIM.lintel | TRIM.transom | TRIM.rail | TRIM.keystone) : TRIM.sill) | (mode === MODE.round ? TRIM.surround : 0);
  return {
    ...src, ...(src.frameW < 0 ? { frameW: 0.06 } : {}), deep: undefined, splay: undefined, slab: undefined, barred: mu ? true : undefined, pat, mode, group, band: 0, lift: 0, uneven: 0, fit: 0,
    trimBits: mode === MODE.round ? bits & TRIM.surround : mode === MODE.arched || mode === MODE.pointed ? bits & ~(TRIM.lintel | TRIM.rail) : mode === MODE.ribbon ? bits & TRIM.transom : mode === src.mode ? bits : bits & ~TRIM.rail,
    frame: parseColor(o.frameColor) ?? src.frame, glass: parseColor(o.glassColor) ?? src.glass,
    cols: mu ? Math.round(Math.min(16, Math.max(1, mu[0]))) : mode === MODE.round || group > 1 ? 1 : mode === src.mode ? src.cols : 1,
    rows: mu ? Math.round(Math.min(16, Math.max(1, mu[1]))) : mode === MODE.round ? 1 : mode === src.mode ? src.rows : src.room === ROOM.home ? 2 : 1,
    seed: m.seed + index * 1.7, recess: Math.min(src.recess || 0.1, 0.25),
  };
}
const likeOf = (st: Style) => (st.top?.win.mode ? st.top : st.floors > 0 && st.win.mode ? st : st.ground?.win.mode ? st.ground : st);

function opening(city: City, w: Win & { pat: string }, a: number, n: number, bw: number, ww: number, wh: number, y: number): Lights {
  const { pat, ...rest } = w;
  const win: Win = { ...rest, w: ww, h: wh, sill: PAD, floorH: wh + 2 * PAD, base: undefined };
  return { id: city.addStyle(win), win, pat, a, n, bw, y: y - PAD };
}

function gableLights(city: City, m: Model, g: GableEnd, o: Small, st: Style, index: number, floor: number): Lights | undefined {
  const like = likeOf(st).win, w = smallWin(m, like, o, index), W = g.s1 - g.s0, H = g.top - g.base;
  const gw = num(o.windowWidth, 0.2, 60), gh = num(o.windowHeight, 0.2, 30), gs = fin(o.sillHeight) ? Math.max(floor - g.base, o.sillHeight) : undefined;
  const edge = Math.min(0.3, H * 0.1);
  let y = g.base + (gs ?? Math.min(0.5, H * 0.12));
  if (w.mode === MODE.curtain) {
    const bw = 1.5, n = Math.ceil(W / bw) + 1;
    const L = opening(city, w, (g.s0 + g.s1) / 2 - (n * bw) / 2, n, bw, bw, g.top - Math.min(y, g.base) + 0.5, Math.min(y, g.base));
    return { ...L, fill: true };
  }
  const ribbon = w.mode === MODE.ribbon;
  const n = ribbon ? 1 : Math.round(num(o.bays, 1, 40) ?? 1);
  const round = w.mode === MODE.round;
  let wh = gh ?? (round ? gw ?? Math.min(1.2, H * 0.35) : gs !== undefined && gs < 0 ? Math.min(12, H * 0.45 - gs) : ribbon ? Math.min(1.2, H * 0.3) : Math.min(Math.max(0.6, Math.min(like.h || 1.3, H * 0.42)), 2.4));
  const roomAt = (top: number, c: number) => {
    const fits = (s: number) => s >= g.s0 && s <= g.s1 && heightOn(g, s) >= top + edge;
    if (!fits(c)) return 0;
    let d = 0;
    const step = Math.max(0.05, W / 200);
    while (d < W && fits(c - d - step) && fits(c + d + step)) d += step;
    return d * 2;
  };
  const c = g.apex;
  if (gs === undefined && round) y = g.base + Math.max(0.2, (H - wh) * 0.35);
  const joined = !gw && !round && !ribbon && w.group > 1 && (like.group || 1) < w.group, groupW = joined ? w.group * Math.max(0.7, Math.min(0.9, (like.w || 1) * 0.8)) : 0;
  if (!gh) while (wh > 0.4 && roomAt(y + wh, c) < Math.min(gw ? n * gw : n * Math.max(wh * 0.8, groupW), W * 0.6)) wh *= 0.92;
  const room = roomAt(y + wh, c);
  if (ribbon) {
    const L = gw ?? room;
    if (L < 0.5) return undefined;
    const k = Math.max(1, Math.round(L / 1.5));
    return opening(city, w, c - L / 2, k, L / k, L / k, wh, y);
  }
  const ww = gw ?? (round ? wh * w.group : Math.min(joined ? groupW : Math.max(0.5, Math.min(like.w || 1, 1.6 * w.group)), (room / n) * (n > 1 ? 0.7 : 1)));
  if (joined) w.group = Math.max(1, Math.min(w.group, Math.floor(ww / 0.6)));
  if (ww < 0.3 || wh < 0.3) return undefined;
  const want = Math.max(ww * 1.5, Math.min(likeOf(st).bay, ww * 2.5));
  const pitch = n === 1 ? ww + 2 * PAD : Math.max(ww + 0.2, Math.min(want, room > ww ? (room - ww) / (n - 1) : ww * 1.4));
  if (!fin(o.muntins?.[0]) && w.mode === MODE.punched && w.group === 1) w.cols = Math.max(1, Math.min(w.cols || 1, Math.round(ww / 0.45)));
  return opening(city, w, c - (n * pitch) / 2, n, pitch, ww, wh, y);
}


interface End extends GableEnd { m: number; q: Mass; host?: Wall; shift: number; crest?: Crest }
const timberOf = (o: { halfTimber?: boolean; timberColor?: string; material?: string }) => (o.halfTimber === false ? undefined : o.halfTimber === true || parseColor(o.timberColor) !== undefined || /half_?timber/i.test(typeof o.material === 'string' ? o.material : '') ? parseColor(o.timberColor) ?? 0x3b2c22 : undefined);
function clad(o: { material?: string; color?: string }, like: Surf, timber: boolean): Surf {
  if (/half_?timber/i.test(typeof o.material === 'string' ? o.material : '')) return { s: SURF.stucco, c: parseColor(o.color) ?? (like.s === SURF.stucco ? like.c : 0xd6cbb2) };
  const s = material(o.material, o.color, like);
  return timber && !o.material && s.s !== SURF.stucco && s.s !== SURF.plain ? { s: SURF.stucco, c: parseColor(o.color) ?? 0xd6cbb2 } : s;
}
const everywhere = (p: Where): Where => (p.side === undefined && !fin(p.yaw) && !hasAt(p) ? { ...p, side: 'all' } : p);

function endsOf(m: Model, mi: number): End[] {
  const d = m.detail![mi], q = m.masses[mi], out: End[] = [];
  if (d.style.arch === 'canopy') return out;
  for (const g of gablesOf(d.roof)) {
    const [x, z] = pt2(g.e, g.apex);
    let host: Wall | undefined, bd = 1.2;
    for (const w of d.walls) {
      if (w.e.nx * g.e.nx + w.e.nz * g.e.nz < 0.95) continue;
      const { d: dist } = segDist(x, z, w.e.a, w.e.b);
      if (dist < bd) { bd = dist; host = w; }
    }
    out.push({ ...g, m: mi, q, host, shift: host ? (g.e.a[0] - host.e.a[0]) * host.e.tx + (g.e.a[1] - host.e.a[1]) * host.e.tz : 0 });
  }
  return out;
}

const dresses = (g: GableSpec) => !!(g.material || g.color || timberOf(g) !== undefined || pair(g.timberRange) || g.timberPattern || wantsWindow(g) || followsRoof(g));
const sideOf = (g: Where): XZ | undefined => (hasAt(g) || g.side === 'all' ? undefined : (typeof g.side === 'string' && compass(g.side)) || (fin(g.yaw) ? yawForward(g.yaw) : undefined));
const lacksGable = (ends: End[], g: GableSpec, d: XZ) => !ends.some((e) => e.e.nx * d[0] + e.e.nz * d[1] > 0.6 && (fin(g.part) ? e.q.part === g.part : !MINOR.test(e.q.kind)));

export function turnGables(m: Model) {
  const all = list(m.b.gables);
  if (m.arch === 'canopy' || list(m.b.parapets).length || !all.some(sideOf)) return;
  const described = all.map(sideOf).filter((d): d is XZ => !!d);
  for (const g of all) {
    const d = sideOf(g);
    if (!d || !dresses(g) || pair(g.span) || fin(g.along)) continue;
    const ends = m.masses.flatMap((_, mi) => (m.detail![mi].roof.skirt ? [] : endsOf(m, mi)));
    if (!lacksGable(ends, g, d)) continue;
    const hosts = m.masses.map((q, mi) => ({ q, mi })).filter(({ q, mi }) => m.detail![mi].roof.withGable && m.detail![mi].style.arch !== 'canopy' && !isOpen(q) && (fin(g.part) ? q.part === g.part : !MINOR.test(q.kind))).sort((a, b) => b.q.area - a.q.area);
    for (const { mi } of hosts.slice(0, 2)) {
      const D = m.detail![mi], old = D.roof;
      D.roof = old.withGable!(d, (e) => described.some((o) => e.nx * o[0] + e.nz * o[1] > 0.6)) ?? old;
      if (D.roof !== old && endsOf(m, mi).some((e) => e.e.nx * d[0] + e.e.nz * d[1] > 0.6 && !buried(e))) break;
      D.roof = old;
    }
  }
}

const buried = (g: End) => !!g.host && !g.crest && g.host.runs.every((r) => r.s1 < g.s0 + g.shift + 0.5 || r.s0 > g.s1 + g.shift - 0.5 || r.hide > g.base + (g.top - g.base) * 0.6);

function gables(city: City, m: Model) {
  const ends = m.masses.flatMap((q, mi) => (m.detail![mi].roof.skirt ? [] : endsOf(m, mi)));
  m.masses.forEach((q, mi) => {
    for (const w of m.detail![mi].walls) for (const c of w.fit?.crests ?? []) {
      if (c.kind !== 'gable' && c.kind !== 'peaked') continue;
      const g = gableOf(w.e, c.y, [[[c.s0, c.y], [c.s1, c.y], [(c.s0 + c.s1) / 2, c.y + c.rise]]]);
      ends.push({ ...g, m: mi, q, host: w, shift: 0, crest: c });
    }
  });
  const done = new Map<End, Gable>();
  list(gableList(m.b)).forEach((src, index) => {
    const where = everywhere(src);
    let picked = ends.filter((g) => (fin(src.part) ? g.q.part === src.part : !MINOR.test(g.q.kind)));
    if (hasAt(where)) {
      const dist = (g: End) => { const t = (where.at![0] - g.e.a[0]) * g.e.tx + (where.at![1] - g.e.a[1]) * g.e.tz; const p = pt2(g.e, Math.min(g.s1, Math.max(g.s0, t))); return Math.hypot(p[0] - where.at![0], p[1] - where.at![1]); };
      const dir = typeof src.side === 'string' ? compass(src.side) : undefined;
      picked = picked.filter((g) => dist(g) < 30 && (!dir || g.e.nx * dir[0] + g.e.nz * dir[1] > 0.5)).sort((a, b) => dist(a) - dist(b)).slice(0, 1);
    } else {
      if (where.side !== 'all') { const [dx, dz] = dirOf(m, where); picked = picked.filter((g) => g.e.nx * dx + g.e.nz * dz > 0.6); }
      if (pair(src.span) || fin(src.along)) {
        const fs = frames(m, where);
        const t = (g: End) => { for (const f of fs) { const h = f.hosts.find((h) => h.w === g.host); if (h) return { f, t: across(h, g.apex + g.shift) }; } return undefined; };
        if (pair(src.span)) picked = picked.filter((g) => { const k = t(g); if (!k) return false; const [a, b] = stretch(k.f, src); return k.t >= a && k.t <= b; });
        else picked = picked.filter((g) => t(g)).sort((a, b) => { const off = (g: End) => { const k = t(g)!; return Math.abs(k.t - (k.f.t0 + frac(src.along)! * (k.f.t1 - k.f.t0))); }; return off(a) - off(b); }).slice(0, 1);
      }
    }
    const d = sideOf(src);
    if (!picked.length && d && dresses(src)) {
      const made = wallGable(m, src, d);
      if (made) {
        const { h, crest } = made, end: End = { ...gableOf(h.w.e, crest.y, [[[crest.s0, crest.y], [crest.s1, crest.y], [(crest.s0 + crest.s1) / 2, crest.y + crest.rise]]]), m: h.mi, q: h.q, host: h.w, shift: 0, crest };
        fitOf(h.w).crests.push(crest); ends.push(end); picked = [end];
      }
    }
    for (const g of picked) {
      const st = g.host?.style ?? m.detail![g.m].style;
      if (buried(g)) continue;
      const glazed = typeof src.material === 'string' && isGlassy(src.material) && src.windowStyle === undefined;
      const ask: Small = glazed ? { ...src, windowStyle: 'curtain', glassColor: src.glassColor ?? src.color } : src;
      const own = glazed ? { ...src, material: undefined, color: undefined } : src;
      const tr = pair(src.timberRange), H = g.top - g.base, part: [number, number] | undefined = tr && Math.abs(tr[1] - tr[0]) > 0.05 && frac(Math.min(...tr))! + (1 - frac(Math.max(...tr))!) > 0.02 ? [g.base + frac(Math.min(...tr))! * H, g.base + frac(Math.max(...tr))! * H] : undefined;
      const pattern = src.timberPattern === 'studs' || src.timberPattern === 'cross' ? src.timberPattern : undefined, asked = !!tr || !!pattern;
      const prev = done.get(g) ?? g.crest?.gable, timber = src.halfTimber === false ? undefined : timberOf(src) ?? (asked ? prev?.timber ?? 0x3b2c22 : own.material ? undefined : prev?.timber);
      const like = prev?.surf ?? g.crest?.surf ?? st.top?.wall ?? st.wall;
      const band = timber === undefined ? undefined : part ?? (tr ? undefined : prev?.band);
      const touched = !part && !!(own.material || own.color || (timber !== undefined && !band));
      const infill = part && timber !== undefined ? clad(own, like, true) : band ? prev?.infill : undefined;
      const cross = timber !== undefined && (pattern ? pattern === 'cross' : prev?.cross);
      const surf = touched ? clad(own, like, timber !== undefined && (prev?.timber === undefined || !!prev?.band)) : prev?.surf ?? (g.crest ? g.crest.surf : undefined);
      const run = g.host?.runs.find((r) => g.apex + g.shift >= r.s0 && g.apex + g.shift <= r.s1);
      const floor = fin(src.sillHeight) ? Math.max(g.q.y0, run?.hide ?? -Infinity) : g.base;
      const K = src.rake || followsRoof(src) || prev?.kit ? kitOf(city, m, g.m, g, src, prev, st, likeOf(st).win.mode ? likeOf(st).win : m.detail![0].style.win, index, fitOf, g.crest, wantsWindow(ask) || windowPattern(src.windowStyle) === 'none' || src.bays === 0 || followsRoof(src)) : undefined;
      const lights = K?.lights ?? (wantsWindow(ask) ? gableLights(city, m, g, part && !fin(src.sillHeight) && part[0] > g.base + 0.1 ? { ...ask, sillHeight: part[0] - g.base + 0.4 } : ask, st, index, floor) : windowPattern(src.windowStyle) === 'none' || src.bays === 0 || followsRoof(src) ? undefined : prev?.lights);
      if (K && !K.kit && !done.has(g) && !dresses(src)) continue;
      done.set(g, { end: g, ...(K?.kit ? { kit: K.kit } : {}), surf, timber, ...(band ? { band, infill } : {}), ...(cross ? { cross } : {}), ...(m.detail![g.m].roof.lopsided ? { reach: true } : {}), lights, under: st.top?.wall ?? st.wall });
    }
  });
  for (const [g, G] of done) {
    if (G.kit) clearLights(G.kit, G.lights);
    if (G.surf && !g.crest) for (const p of g.pieces) p.surf = G.surf;
    if (g.crest) { if (G.surf) g.crest.surf = G.surf; g.crest.gable = G; if (G.lights) g.crest.window = false; continue; }
    (m.detail![g.m].gables ??= []).push(G);
    if (g.host && G.lights && !G.kit?.sheet && G.lights.y + PAD < g.base - 0.05) {
      const L = G.lights, ww = L.fill ? L.n * L.bw : (L.n - 1) * L.bw + L.win.w, c = L.a + (L.n * L.bw) / 2 + g.shift;
      const fit = fitOf(g.host);
      fit.crossings.push([c - ww / 2, c + ww / 2]);
      if (!L.fill) fit.cuts.push({ s0: c - ww / 2, s1: c + ww / 2, y0: L.y + PAD, y1: g.base, coat: g.host.style.top?.wall ?? g.host.style.wall, blank: true });
    }
  }
}


const DORMERS: Dormer['kind'][] = ['gabled', 'shed', 'wall', 'arched', 'hipped', 'flat'];

function dormersAt(city: City, m: Model) {
  list(m.b.dormers).forEach((src, index) => {
    const kind = src.kind && DORMERS.includes(src.kind) ? src.kind : 'gabled', count = Math.round(num(src.count, 1, 40) ?? 1), walled = kind === 'wall';
    const pitched = (q: Mass) => { const R = m.detail![m.masses.indexOf(q)].roof; return R.shape !== 'flat' && R.faces.length > 0 && !R.grid; };
    for (const f of frames(m, src, pitched)) {
      const L = f.t1 - f.t0, width = num(src.width, 0.8, 100) ?? (kind === 'shed' && count === 1 ? Math.min(12, Math.max(3, L * 0.5)) : walled ? 2.2 : kind === 'shed' ? 3.6 : 1.8);
      const [a, b] = count === 1 ? stretch(f, src, width) : stretch(f, pair(src.span) ? src : f.at !== undefined || fin(src.along) ? { along: src.along, width: count * (width + 1.2) } : { span: [0.08, 0.92] });
      const slopes = (h: Bay) => {
        const R = m.detail![h.mi].roof, c = (h.s0 + h.s1) / 2, reach = Math.min(inward(h.q, h.w.e, c) * 0.5, 6);
        return R.heightAt(...pt2(h.w.e, c, -reach)) - Math.max(h.q.y1, R.heightAt(...pt2(h.w.e, c, -0.1))) > 0.25;
      };
      const score = (h: Bay) => (h.s1 - h.s0) * 2 + ((h.w.e.a[0] - m.c[0]) * h.w.e.nx + (h.w.e.a[1] - m.c[1]) * h.w.e.nz) * 0.5;
      const slots: [number, number][] = count > 1 ? Array.from({ length: count }, (_, i) => { const c = a + ((b - a) * (i + 0.5)) / count, hw = Math.min(width, ((b - a) / count) * 0.95) / 2; return [c - hw, c + hw]; }) : [[a, b]];
      let seats = slots.map(([t0, t1]) => pieces(f, t0, t1, 0.7).filter(slopes).sort((p, q) => score(q) - score(p))[0]).filter((h) => !!h);
      const half = count > 1 ? slots[0][1] - slots[0][0] : 0;
      if (count > 1 && (seats.length < count || seats.some(inGable)) && seats.length >= count / 2 && (pair(src.span) || (f.at === undefined && !fin(src.along)))) {
        const [lo, hi] = pair(src.span) ? [a, b] : seats.length === count ? [slots[0][0], slots[count - 1][1]] : [f.t0 + Math.min(0.08 * L, 0.8), f.t1 - Math.min(0.08 * L, 0.8)];
        const open = besideGables(pieces(f, lo, hi, half + 1), half + 1).filter(slopes).filter((p, _, ps) => !ps.some((o) => o !== p && o.s1 - o.s0 > p.s1 - p.s0 + 0.01 && across(o, o.s0) < across(p, p.s1) - 0.1 && across(o, o.s1) > across(p, p.s0) + 0.1));
        const room = open.map((p) => Math.floor((p.s1 - p.s0 + 0.6) / (half + 0.6))), share = open.map(() => 0);
        if (room.reduce((t, k) => t + k, 0) >= count) {
          for (let k = 0; k < count; k++) {
            let pick = -1;
            open.forEach((p, i) => { if (share[i] < room[i] && (pick < 0 || (p.s1 - p.s0) / (share[i] + 0.5) > (open[pick].s1 - open[pick].s0) / (share[pick] + 0.5))) pick = i; });
            share[pick]++;
          }
          const moved = open.flatMap((p, i) => Array.from({ length: share[i] }, (_, k) => { const c = p.s0 + ((p.s1 - p.s0) * (k + 0.5)) / share[i]; return { ...p, s0: c - half / 2, s1: c + half / 2 }; }));
          if (moved.every(slopes)) seats = moved;
        }
      }
      for (const h of seats) {
        const R = m.detail![h.mi].roof, e = h.w.e, st = h.w.style, c = (h.s0 + h.s1) / 2, W = h.s1 - h.s0;
        const roofAt = (k: number) => R.heightAt(...pt2(e, c, -k));
        const far = Math.min(30, inward(h.q, e, c) - 0.1);
        let ridge = 0.25, crestY = roofAt(0.25);
        for (let k = 0.5; k <= far; k += 0.25) { const y = roofAt(k); if (y > crestY + 0.01) { crestY = y; ridge = k; } else if (y < crestY - 0.05) break; }
        const inset = walled ? 0 : Math.min(ridge * 0.6, src.setback === 0 ? 0 : num(src.setback, 0, 20) ?? (R.shape === 'mansard' ? 0.3 : Math.min(1, ridge * 0.22)));
        const y = walled ? h.q.y1 : roofAt(inset);
        const pitchOf = (y2: number) => (crestY - y2) / Math.max(0.5, ridge - inset);
        const up = crestY - y;
        const face = num(src.height, 0.5, 10) ?? Math.max(1, Math.min(kind === 'shed' || walled ? 2.2 : 1.7, up * (kind === 'shed' ? 0.7 : walled ? 0.55 : 0.65)));
        const head = y + face;
        const rise = kind === 'shed' || kind === 'flat' ? 0 : kind === 'arched' ? Math.min(W * 0.4, 1.6) : Math.min(3, W * (walled ? 0.55 : 0.4));
        const slope = kind === 'shed' ? Math.min(0.3, Math.max(0.12, pitchOf(y) * 0.4)) : 0;
        let back = inset + 0.25;
        while (back < ridge && roofAt(back) < head + rise + slope * (back - inset)) back += 0.2;
        back = Math.max(inset + 0.6, Math.min(back + 0.1, ridge + 0.3, far));
        const trad = st.arch === 'georgian' || st.arch === 'classical' || st.arch === 'gothic', like = st.top?.wall ?? st.wall;
        const timber = timberOf(src);
        const surf = clad(src, walled || !trad ? like : { s: SURF.plain, c: 0xe4e0d6 }, timber !== undefined);
        const fit = fitOf(h.w);
        const D: Dormer = { kind, s0: h.s0, s1: h.s1, inset, y, head, rise, slope, back, surf, timber };
        if (windowPattern(src.windowStyle) !== 'none' && src.bays !== 0) {
          const w = smallWin(m, likeOf(st).win, { ...src, windowStyle: src.windowStyle ?? (likeOf(st).pattern === 'paired' && W > 2.2 && W < 3.2 ? 'paired' : kind === 'arched' ? 'arched' : 'punched') }, index + 50);
          const drop = fin(src.sillHeight) ? src.sillHeight : walled ? -Math.min(0.7, st.floorH * 0.25) : Math.min(0.3, face * 0.2);
          const y0 = y + drop, room = head - 0.15 - y0, wh = Math.min(num(src.windowHeight, 0.3, 10) ?? room, room);
          const inner = W - Math.min(0.5, W * 0.25);
          if (wh > 0.3) {
            const gh = w.mode === MODE.round ? Math.min(wh, inner) : wh;
            if (w.mode === MODE.ribbon || w.mode === MODE.curtain) { const Lr = Math.min(inner, num(src.windowWidth, 0.5, 100) ?? inner), k = Math.max(1, Math.round(Lr / 1.4)); D.lights = opening(city, w, c - Lr / 2, k, Lr / k, Lr / k, gh, y0); }
            else {
              const gw = num(src.windowWidth, 0.3, 60), n = Math.round(num(src.bays, 1, 40) ?? Math.max(1, Math.floor((inner + 0.4) / ((gw ?? 1) + 0.5))));
              const ww = Math.min(gw ?? (w.mode === MODE.round ? gh : n > 1 ? 1.1 : (w.group > 1 ? 2 : 1.4)), (inner + 0.2) / n - 0.2), bw = n > 1 ? (inner + 0.3) / n : ww + 2 * PAD;
              if (!pair(src.muntins) && w.group === 1 && w.mode !== MODE.round) w.cols = Math.max(1, Math.round(ww / 0.9));
              if (ww > 0.25) D.lights = opening(city, w, c - (n * bw) / 2, n, bw, ww, w.mode === MODE.round ? Math.min(gh, ww / w.group) : gh, y0);
            }
            const L = D.lights;
            if (L && drop < 0 && inset < 0.05) {
              const ext = (L.n - 1) * L.bw + L.win.w;
              fit.cuts.push({ s0: c - ext / 2, s1: c + ext / 2, y0, y1: h.q.y1, coat: like, blank: true });
            }
          }
        }
        if (walled) fit.crossings.push([h.s0, h.s1]);
        fit.dormers.push(D);
      }
    }
  });
}


function bows(city: City, m: Model) {
  list(m.b.bayWindows).forEach((src, index) => {
    const kind = src.kind === 'bow' || src.kind === 'box' ? src.kind : 'canted';
    for (const f of frames(m, src)) {
      const rng = rangeOf(m, f, src, [1, 1]);
      if (rng?.[0] === Infinity) continue;
      const cand = pieces(f, ...stretch(f, src, kind === 'bow' ? 4 : 3.2), 1).filter((h) => h.q.y1 > rng![0] + 1 && h.q.y0 < rng![1] - 1);
      const h = cand.sort((p, q) => q.s1 - q.s0 - (p.s1 - p.s0))[0];
      if (!h) continue;
      const { q, w } = h, st = w.style, W = h.s1 - h.s0, lines = storeyLines(q, st).filter(([lo, hi]) => (lo + hi) / 2 > rng![0] && (lo + hi) / 2 < rng![1]);
      const last = storeyLines(q, st).pop()!, y0 = Math.max(q.y0, h.r.hide, rng![0]);
      let y1 = Math.min(q.y1, rng![1] >= last[1] && !pair(src.heights) ? q.y1 : rng![1]);
      const roofed = src.roof === 'flat' || src.roof === 'hipped' ? src.roof : 'hipped';
      const depth = Math.min(num(src.depth, 0.2, 8) ?? (kind === 'bow' ? Math.min(2.5, Math.max(0.8, W * 0.3)) : Math.min(1.2, Math.max(0.6, W * 0.24))), Math.max(0.4, city.clearAhead(w.e, (h.s0 + h.s1) / 2) - 0.2));
      const lift = roofed === 'hipped' ? Math.min(1.6, depth * 0.9) : 0;
      if (lift && !pair(src.heights) && y1 > q.y1 - lift && y1 - y0 > 2.2) y1 = q.y1 - Math.min(lift, 1) * 0.6;
      if (y1 - y0 < 1) continue;
      const g = st.ground && y1 <= q.y0 + st.ground.h + 0.01 ? st.ground : undefined;
      const surf = material(src.material, src.color, g?.wall ?? st.wall);
      const outline: XZ[] = [];
      if (kind === 'box') outline.push([h.s0, 0], [h.s0, depth], [h.s1, depth], [h.s1, 0]);
      else if (kind === 'canted') { const k = Math.min(depth, W * 0.3); outline.push([h.s0, 0], [h.s0 + k, depth], [h.s1 - k, depth], [h.s1, 0]); }
      else {
        const arc = bowArc(h.s0, h.s1, depth, 64), total = arc.reduce((t, p, i) => (i ? t + Math.hypot(p[0] - arc[i - 1][0], p[1] - arc[i - 1][1]) : 0), 0);
        outline.push(...bowArc(h.s0, h.s1, depth, Math.round(num(src.count, 3, 24) ?? Math.max(3, Math.min(12, total / 1.1)))));
      }
      const rows = Math.max(1, lines.length), fh = (y1 - y0) / rows;
      const faces: (Lights | undefined)[] = outline.slice(1).map((p, i) => {
        const L = Math.hypot(p[0] - outline[i][0], p[1] - outline[i][1]);
        if (L < 0.45 || windowPattern(src.windowStyle) === 'none' || src.bays === 0) return undefined;
        const like = (g ?? likeOf(st)).win;
        const win = smallWin(m, like, { ...src, windowStyle: src.windowStyle ?? 'punched' }, index + 80 + i);
        const sill = Math.min(fh - 0.6, fin(src.sillHeight) ? Math.max(0, src.sillHeight) : Math.min(0.85, fh * 0.28));
        let wh = Math.min(fh - sill - 0.2, num(src.windowHeight, 0.3, 20) ?? 2.6), ww = Math.min(L - 0.16, num(src.windowWidth, 0.2, 20) ?? L - Math.min(0.4, Math.max(0.2, L * 0.2)));
        const n = Math.max(1, Math.min(Math.floor(L / 0.6), Math.round(num(src.bays, 1, 10) ?? (num(src.windowWidth, 0.2, 20) ? 1 : L > 4 ? Math.round(L / 2.5) : 1))));
        const bw = n > 1 ? (L - 0.2) / n : L;
        if (n > 1) ww = Math.min(ww, bw - 0.25);
        if (win.mode === MODE.round) { wh = Math.min(wh, ww); ww = wh; }
        if (!pair(src.muntins)) win.cols = Math.max(1, Math.round(ww / win.group / 1.2));
        const { pat, ...rest } = win;
        const full: Win = { ...rest, mode: win.mode === MODE.ribbon ? MODE.punched : win.mode, lift: win.mode === MODE.curtain ? -2 : 0, trimBits: win.trimBits & ~TRIM.shutters, w: ww, h: wh, sill, floorH: fh, base: q.grounded ? m.base : undefined };
        return { id: city.addStyle(full), win: full, pat, a: (L - n * bw) / 2, n, bw, y: y0 };
      });
      fitOf(w).bows.push({ kind, s0: h.s0, s1: h.s1, y0, y1, depth, lift, outline, surf, faces, rows, grounded: q.grounded && y0 <= q.y0 + 0.3 });
      fitOf(w).cuts.push({ s0: h.s0, s1: h.s1, y0, y1, coat: surf, blank: true });
    }
  });
}


function bands(m: Model) {
  for (const src of list(m.b.bands, 100)) {
    if (src.fascia) continue;
    const th = num(src.thickness, 0.03, 20) ?? 0.3, depth = src.depth === 0 ? 0 : num(src.depth, 0.01, 1.5) ?? 0.06;
    const every = num(src.every, 0.2, 100), at0 = fin(src.height) ? src.height : undefined, per = src.perStorey === true || (src.perStorey !== false && !!pair(src.storeys) && every === undefined);
    const many = Array.isArray(src.heights) ? src.heights.filter(fin).slice(0, 200) : undefined, count = Math.round(num(src.count, 1, 200) ?? 200);
    const range = pair(src.storeys) ?? [2, 999];
    for (const f of frames(m, everywhere(src))) {
      const where = pieces(f, ...stretch(f, src), 0.1), topY = Math.max(-Infinity, ...where.map((h) => crown(m, h)));
      let fixed: number[] = [];
      if (many?.length) fixed = many.map((v) => m.base + v);
      else if (!per) {
        if (at0 === undefined) continue;
        for (let i = 0; i < (every ? count : 1); i++) { const y = m.base + at0 + i * (every ?? 0); if (y > topY) break; fixed.push(y); }
      }
      const stack = Math.min(...f.hosts.map((h) => h.q.y0));
      for (const h of where) {
        const st = h.w.style, top = crown(m, h), like = { s: st.trim.s, c: st.trim.c };
        const surf = material(src.material, src.color, like);
        let ys = fixed;
        if (per && !many?.length) {
          const below = h.q.y0 > stack + 1 ? Math.round((h.q.y0 - stack) / Math.max(2, st.floorH)) : 0;
          ys = storeyLines(h.q, st).filter((_, i) => below + i + 1 >= Math.min(...range) - 0.01 && below + i + 1 <= Math.max(...range) + 0.01).slice(0, count).map(([lo]) => lo + (at0 ?? -th / 2));
        }
        for (const y of ys) {
          const y0 = Math.max(y, h.q.grounded ? Math.min(y, h.q.y0) : h.q.y0, h.r.hide), y1 = Math.min(y + th, top);
          if (y > top || y1 - y0 < 0.02 || y + th < h.q.y0 - 0.01) continue;
          const fit = fitOf(h.w), B: Band = { s0: h.s0, s1: h.s1, y0, y1, depth, surf };
          fit.bands.push(B);
          if (depth <= 0.005) fit.cuts.push({ s0: h.s0, s1: h.s1, y0: y0 <= h.q.y0 + 0.01 && h.q.grounded ? -1e4 : y0, y1, coat: surf, blank: st.glass !== undefined || th > 1 });
        }
      }
    }
    if (per && everywhere(src).side === 'all') for (const d of m.detail!) for (const s of d.ids.keys()) { s.bands = false; s.feat.delete('belt'); }
  }
}

export function carveOpenings(city: City, m: Model, ents: Entrance[]) { if (m.arch !== 'canopy') carve(city, m, ents); }
export const furnished = (b: Building) => !!(b.panels || b.balconies || b.canopies || b.parapets || b.gables || fact(b, 'rakes') || b.dormers || b.bayWindows || b.bands);
export function furnish(city: City, m: Model) {
  if (m.arch === 'canopy') return;
  noteHung(city, m);
  if (m.b.panels) panels(city, m);
  if (m.b.balconies) balconies(m);
  if (m.b.bayWindows) bows(city, m);
  if (m.b.panels) for (const d of m.detail!) for (const w of d.walls) {
    const fit = w.fit;
    if (!fit?.panels.length) continue;
    for (const o of m.doors!) {
      if (o.wall !== w || o.seat) continue;
      const head = o.ground + o.rise + o.h, p = fit.panels.filter((p) => o.s + o.w / 2 > p.s0 && o.s - o.w / 2 < p.s1 && head > p.y0).pop();
      if (p?.win && p.pattern !== 'storefront' && Math.abs(p.depth) <= 0.01) {
        const gap = doorGap(p, o, { s0: Math.max(p.s0, o.s - o.w / 2 - 0.15), s1: Math.min(p.s1, o.s + o.w / 2 + 0.15), y0: p.y0, y1: Math.min(p.y1, p.base + Math.ceil((head - p.win.sill - p.base) / p.win.floorH) * p.win.floorH), coat: p.wall, blank: true });
        if (gap) fit.cuts.push(gap);
      }
    }
    for (const p of fit.portals) fit.cuts.push({ s0: p.s0, s1: p.s1, y0: -1e4, y1: p.top });
  }
  canopies(city, m);
  if (m.b.parapets) crests(m);
  if (m.b.gables || fact(m.b, 'rakes')) gables(city, m);
  if (m.b.dormers) dormersAt(city, m);
  if (m.b.bands) bands(m);
  layFascias(m, fitOf);
  if (m.b.balconies) { clearEntrances(city, m); clearDoorways(m); }
  if (m.b.balconies) layAccess(city, m, reachOn(m));
}

const reachOn = (m: Model): Reach => ({
  fit: fitOf, locate: (g, y) => locate(m, g, y), margin: (w, z) => zoneMargin(w.style, z),
  on: (src) => frames(m, src).flatMap((f) => {
    const rng = rangeOf(m, f, src, [2, 999])!, a = frac(src.along), c = a !== undefined ? f.t0 + a * (f.t1 - f.t0) : f.at ?? (f.t0 + f.t1) / 2;
    return pieces(f, ...stretch(f, src), 1).map((h) => ({ ...h, mid: along(h, c), lines: storeyLines(h.q, h.w.style).filter(([lo, hi]) => (lo + hi) / 2 > rng[0] && (lo + hi) / 2 < rng[1] && lo >= h.r.hide - 0.3) }));
  }),
});
