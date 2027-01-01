
import type { Building, Entrance, Polygon, XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import { makeRng } from '../../../core/load.ts';
import type { InteriorLayout, InteriorRoom } from '../api.ts';
import type { FurnishOpts, Item } from '../furnish.ts';
import { approach } from '../gen/ease-clear.ts';
import { Grid, clamp, inPoly, inRect, inRing, inset, overlaps, polyArea, rArea, rCenter, rd, rectOf, rw, segDist, type Rect } from '../geom.ts';
import { normKind } from '../kinds.ts';
import type { Door, PLink, PRoom, Plan, Wall } from '../plan.ts';

export type DeckItem = Item & { deck?: 'stall' | 'post' | 'ramp' | 'pay' };
export { deckDrawn } from './drawn-apart.ts';

export interface Stall { x: number; z: number; n: XZ; w: number; d: number; access?: boolean }
export interface Aisle { box: Rect; along: XZ; cross?: boolean }
export interface Ramp { o: XZ; dir: XZ; w: number; len: number; up: boolean; down: boolean; link?: PLink; box: Rect }
export interface Deck {
  room: number; along: XZ; stalls: Stall[]; aisles: Aisle[]; ramps: Ramp[];
  bents: number[];
  lights: XZ[];
  pay?: { at: XZ; n: XZ };
  stacked: boolean; public: boolean;
}

interface Site { id: string; name: string; host: string; above: boolean; below: boolean; ground: boolean; level: number; ents: Entrance[]; open: (x: number, z: number) => boolean }
const sites = new WeakMap<Plan, Site>();
const decks = new WeakMap<Plan, Map<number, Deck>>();
export const deckOf = (plan: Plan, r: PRoom | number) => decks.get(plan)?.get(typeof r === 'number' ? r : r.i);
export const decksOf = (plan: Plan): Deck[] => [...(decks.get(plan)?.values() ?? [])];
export const stands = (plan: Plan, q: Ramp) => plan.items.some((it) => (it as DeckItem).deck === 'ramp' && inRect(q.box, it.x, it.z));
export const rampLink = (plan: Plan, l: PLink) => decksOf(plan).some((d) => d.ramps.some((q) => q.link === l && stands(plan, q)));

const said = (r: InteriorRoom) => `${r.name ?? ''} ${r.use ?? ''}`.toLowerCase().replace(/[_–—-]+/g, ' ');
const THROUGH = /\b(ramp|passage|access|driveway|drive thru|drive through)\b/;
const OTHER = /\b(zamboni|resurfacer|farm|machinery|implements?|tractors?|turf|harvest|former|vacant|bicycles?|bikes?|boats?|aircraft|locomotive)\b/;
const through = (r: InteriorRoom) => THROUGH.test(said(r)) && !/\band parking\b/.test(said(r));
const isDeck = (r: InteriorRoom, host?: string) => !!r?.polygon?.[0] && normKind(r.kind, host) === 'garage';
const plainDeck = (r: InteriorRoom) => !Array.isArray(r.furniture) && !r.unit && !r.home && r.space?.ceilingShape !== 'open_air' && !OTHER.test(said(r));

export const laysDeck = (r: PRoom) => r.kind === 'garage' && r.reached && r.area >= 40 && plainDeck(r.src) && !r.look?.set;

export function openRampCores(src: InteriorRoom[], L: InteriorLayout, gone: Set<string>): InteriorRoom[] {
  const cores = src.filter((r) => /\bramps?\b/i.test(r.name ?? '') && normKind(r.kind, L.kind) === 'stairs' && polyArea(r.polygon) < 60 && !r.space);
  if (!cores.length) return src;
  const swap = new Map<InteriorRoom, InteriorRoom>();
  for (const c of cores) {
    const [x, z] = rCenter(rectOf(c.polygon[0]));
    for (const d of src) {
      if (!isDeck(d, L.kind) || !plainDeck(d) || through(d)) continue;
      const now = swap.get(d) ?? d, hole = now.polygon.findIndex((h, i) => i > 0 && inRing(h, x, z));
      if (hole < 0 || polyArea(now.polygon) < 700 || polyArea([now.polygon[hole]]) > polyArea(c.polygon) * 1.3) continue;
      const around = [[9, 0], [-9, 0], [0, 9], [0, -9]].filter(([a, b]) => inPoly(now.polygon, x + a, z + b)).length;
      if (around < 2) continue;
      swap.set(d, { ...now, polygon: now.polygon.filter((_, i) => i !== hole) as Polygon });
      gone.add(c.id);
      break;
    }
  }
  return gone.size ? src.filter((r) => !gone.has(r.id)).map((r) => swap.get(r) ?? r) : src;
}

const PUBLIC = /parking|garage/;

export function siteDecks(plan: Plan, L: InteriorLayout, b: Building, ents: Entrance[], open: (x: number, z: number) => boolean) {
  try {
    const rooms = plan.rooms.filter(laysDeck);
    if (!rooms.length) return;
    const has = (i: number) => !!L.floors[i]?.rooms.some((r) => isDeck(r, L.kind) && polyArea(r.polygon) > 300);
    const host = `${L.kind ?? ''} ${b?.kind ?? ''}`.toLowerCase(), f = plan.floor;
    const ground = (L.floors.find((q) => q.level === 0 && !q.basement) ?? L.floors.find((q) => !q.basement) ?? L.floors[0]) === f;
    const site: Site = { id: L.buildingId ?? b?.id ?? '', name: (L.name || b?.name || '').toLowerCase(), host, above: has(plan.index + 1), below: has(plan.index - 1), ground, level: f.level, ents: b?.entrances?.length ? b.entrances : ents, open };
    sites.set(plan, site);
    if (f.basement || f.level < 0 || f.under?.length) return;
    for (const r of rooms) openSides(plan, r, site);
  } catch (err) { console.warn('[interiors] garage sides', err); }
}

export const sill = (H: number): [number, number] => [Math.min(1.05, H * 0.42), Math.min(H - clamp(H * 0.14, 0.35, 0.6), 3.4)];

function openSides(plan: Plan, r: PRoom, site: Site) {
  const whole = PUBLIC.test(site.host), enclosed = /enclosed|secure/.test(said(r.src)) || r.src.space?.place?.enclosed === 'walls';
  if (r.area < 150 || (!whole && (enclosed || !r.windows.length))) return;
  const [y0, y1] = sill(r.h);
  if (y1 - y0 < 0.8 || !whole) return;
  const out: Door[] = [];
  for (const w of r.walls) {
    if ((w.left >= 0 && w.right >= 0) || w.len < 4) continue;
    w.cuts = w.cuts.filter((c) => c.kind !== 'window');
    const sg = w.left >= 0 ? 1 : -1;
    const stops = [0, ...w.cuts.slice().sort((p, q) => p.t0 - q.t0).flatMap((c) => [c.t0 - 0.9, c.t1 + 0.9]), w.len];
    for (let s = 0; s < stops.length; s += 2) {
      const a = stops[s] + 0.5, len = stops[s + 1] - 0.5 - a;
      if (len < 2.5) continue;
      const n = Math.max(1, Math.round(len / 8.4)), step = len / n, width = step - (n > 1 ? 0.8 : 0.2);
      for (let i = 0; i < n; i++) {
        const t = a + (i + 0.5) * step;
        let clear = true;
        for (const o of [-0.45, 0, 0.45]) for (const d of [1.5, 4]) {
          const x = w.a[0] + w.dx * (t + o * width) + w.dz * sg * d, z = w.a[1] + w.dz * (t + o * width) - w.dx * sg * d;
          if (clear && (plan.roomAt(x, z) >= 0 || !site.open(...plan.frame.toWorld(x, z)))) clear = false;
        }
        if (!clear) continue;
        w.cuts.push({ t0: t - width / 2, t1: t + width / 2, y0, y1, kind: 'window' });
        out.push({ at: [w.a[0] + w.dx * t, w.a[1] + w.dz * t], n: [-w.dz * sg, w.dx * sg], w: width, h: y1 - y0, kind: 'window', a: r.i, b: -1, wall: w, gap: 0 });
      }
    }
  }
  const old = new Set(r.windows.filter((q) => q.wall.len >= 4));
  r.windows = [...r.windows.filter((q) => !old.has(q)), ...out];
  plan.windows = [...plan.windows.filter((q) => !old.has(q)), ...out];
}

 
class Mask {
  g: Grid; m: Uint8Array; sum: Int32Array;
  constructor(g: Grid, m?: Uint8Array) { this.g = g; this.m = m ?? new Uint8Array(g.n); this.sum = new Int32Array((g.w + 1) * (g.h + 1)); this.seal(); }
  seal() {
    const { w, h } = this.g, s = this.sum, W = w + 1;
    for (let j = 0; j < h; j++) for (let i = 0, run = 0; i < w; i++) { run += this.m[j * w + i]; s[(j + 1) * W + i + 1] = s[j * W + i + 1] + run; }
  }
  all = 0;
  count(r: Rect) {
    const g = this.g, c = g.cell;
    const i0 = Math.round((r.x0 - g.x0) / c), i1 = Math.round((r.x1 - g.x0) / c), j0 = Math.round((r.z0 - g.z0) / c), j1 = Math.round((r.z1 - g.z0) / c);
    this.all = Math.max(0, i1 - i0) * Math.max(0, j1 - j0);
    const a = clamp(i0, 0, g.w), b = clamp(i1, 0, g.w), p = clamp(j0, 0, g.h), q = clamp(j1, 0, g.h), W = g.w + 1, s = this.sum;
    return s[q * W + b] - s[p * W + b] - s[q * W + a] + s[p * W + a];
  }
  mark(r: Rect) { this.g.forRect(r, (k) => (this.m[k] = 1)); }
}

class Axes {
  swap: boolean; u0: number; u1: number; v0: number; v1: number;
  constructor(swap: boolean, b: Rect) { this.swap = swap; [this.u0, this.u1, this.v0, this.v1] = this.span(b); }
  span(b: Rect): [number, number, number, number] { return this.swap ? [b.z0, b.z1, b.x0, b.x1] : [b.x0, b.x1, b.z0, b.z1]; }
  rect(u0: number, u1: number, v0: number, v1: number): Rect {
    const a = Math.min(v0, v1), b = Math.max(v0, v1), c = Math.min(u0, u1), d = Math.max(u0, u1);
    return this.swap ? { x0: a, x1: b, z0: c, z1: d } : { x0: c, x1: d, z0: a, z1: b };
  }
  at(u: number, v: number): XZ { return this.swap ? [v, u] : [u, v]; }
  uv(p: XZ): XZ { return this.swap ? [p[1], p[0]] : [p[0], p[1]]; }
  dir(du: number, dv: number): XZ { return this.swap ? [dv, du] : [du, dv]; }
}

interface Row { head: number;   face: 1 | -1; d: number; a: number; aisle: number }
interface Slot { row: Row; u: number; w: number }

const W0 = 2.65, POST = 0.5, GROUP = 3, PITCH = GROUP * W0 + POST;

const around = (p: XZ, m: number): Rect => ({ x0: p[0] - m, z0: p[1] - m, x1: p[0] + m, z1: p[1] + m });
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function furnishDeck(plan: Plan, r: PRoom, o: FurnishOpts, avoid: Rect[] = []): Item[] | null {
  if (!laysDeck(r)) return null;
  try { return layout(plan, r, o, avoid); } catch (err) { console.warn('[interiors] garage deck', err); decks.get(plan)?.delete(r.i); return null; }
}

function layout(plan: Plan, r: PRoom, o: FurnishOpts, avoid: Rect[]): Item[] {
  const site = sites.get(plan), R = makeRng(17, `deck:${o.building ?? site?.id ?? ''}:${plan.floor.level}:${r.src.id}`);
  const cell = clamp(Math.sqrt(rArea(r.box) / 90000), 0.25, 0.5), g = new Grid(r.box, cell, 1);
  const floor = new Mask(g);
  g.fill(r.poly, (k) => { const q = plan.grid.idx(g.cx(k), g.cz(k)); if (q >= 0 && plan.cellRoom[q] === r.i) floor.m[k] = 1; });
  floor.seal();
  const inside = (q: Rect, slack = 0) => { const n = floor.count(q); return floor.all > 0 && n >= floor.all * (1 - slack); };

  const keep = new Mask(g);
  const links = plan.links.filter((l) => l.room === r.i);
  const rampLinks = links.filter((l) => l.kind === 'ramp');
  for (const d of r.doors) keep.mark(approach(d, r.i, d.gap + (d.kind === 'exit' ? 2.8 : 1.8), 0, 3));
  for (const e of plan.exits) {
    if (e.door.a === r.i) keep.mark(around(e.spot, 1.1));
    if (e.land && plan.roomAt(...e.land) === r.i) keep.mark(around(e.land, 1.8));
  }
  for (const l of links) if (l.kind !== 'ramp') { keep.mark(around(l.spot, 1.3)); keep.mark(around(l.at, 1.3)); }
  const kept = (o.keep ?? []).filter((p) => plan.roomAt(p[0], p[1]) === r.i);
  for (const p of kept) if (!rampLinks.some((l) => gap(l.at, p) < 0.5)) keep.mark(around(p, 1.3));
  for (const q of avoid) keep.mark(q);
  g.forRect(r.box, (k) => {
    const q = plan.grid.idx(g.cx(k), g.cz(k));
    if (floor.m[k] && q >= 0 && (plan.lanes.has(q) || (plan.block[q] === 1 && deep(plan, q)))) keep.m[k] = 1;
  });
  keep.seal();
  const free = (q: Rect) => keep.count(q) === 0;

  const pub = PUBLIC.test(site?.host ?? plan.host) || /parking/.test(site?.name ?? '');
  const deck: Deck = { room: r.i, along: rw(r.box) >= rd(r.box) ? [1, 0] : [0, 1], stalls: [], aisles: [], ramps: [], bents: [], lights: [], stacked: !!(site?.above || site?.below) || rampLinks.length > 0, public: pub };
  let mine = decks.get(plan);
  if (!mine) decks.set(plan, (mine = new Map()));
  mine.set(r.i, deck);
  const items: Item[] = [];
  const add = (kind: string, tag: DeckItem['deck'], x: number, z: number, yaw: number, w: number, h: number, d: number, solid: boolean, src?: string) => {
    const it: DeckItem = { kind, src, x, z, y: 0, yaw, w, h, d, solid, tint: items.length, room: r.i, ...(tag && { deck: tag }) };
    items.push(it);
    return it;
  };

  const drive = through(r.src);
  const hits = (m: Mask, q: Rect) => m.count(q) > 0;
  const rowSlots = (X: Axes, row: Row, phase: number, ua: number, ub: number, taken?: Mask, shared?: Mask): Slot[] => {
    const out: Slot[] = [], mouth = row.head + row.face * row.d, far = mouth + row.face * (Math.min(row.a, 4.8) - 0.2);
    for (let k = Math.floor((ua - phase) / PITCH); phase + k * PITCH < ub; k++) for (let i = 0; i < GROUP; i++) {
      const u = phase + k * PITCH + POST + (i + 0.5) * W0;
      if (u - W0 / 2 < ua - 0.01 || u + W0 / 2 > ub + 0.01) continue;
      const box = X.rect(u - W0 / 2 + 0.15, u + W0 / 2 - 0.15, row.head + row.face * 0.2, mouth);
      if (!inside(box, 0.01) || !free(box)) continue;
      const way = X.rect(u - 1, u + 1, mouth, far);
      if (!inside(way, 0.05)) continue;
      if (taken && hits(taken, box)) continue;
      if (shared && hits(shared, way)) continue;
      out.push({ row, u, w: W0 });
    }
    return out;
  };
  const tidy = (s: Slot[], least = 2) => {
    const by = new Map<Row, Slot[]>();
    for (const q of s) (by.get(q.row) ?? by.set(q.row, []).get(q.row)!).push(q);
    const out: Slot[] = [];
    for (const l of by.values()) {
      let run: Slot[] = [];
      const end = () => { if (run.length >= least) out.push(...run); run = []; };
      for (const q of l) { if (run.length && q.u - run[run.length - 1].u > W0 + POST + 0.1) end(); run.push(q); }
      end();
    }
    return out;
  };
  const choose = (whole: Rect, taken?: Mask, shared?: Mask, tight = false) => {
    let best: { X: Axes; rows: Row[]; phase: number; slots: Slot[]; score: number } | null = null;
    const least = r.area < 300 || tight ? 1 : 2, dv = rArea(whole) > 6000 ? 1 : 0.5;
    for (const swap of [false, true]) {
      const X = new Axes(swap, whole), L = X.u1 - X.u0, S = X.v1 - X.v0;
      if (S < 9.6 || L < W0 * 2) continue;
      for (const [d, a, bonus] of tight ? [[4.9, 4.6, 1]] : [[5.3, 6, 1.08], [5.1, 5.2, 1]]) {
        const n = Math.floor((S - a) / dv) + 1;
        if (n < 1) continue;
        for (const ph of tight ? [0.1, 1.4, 2.8] : taken || rArea(whole) > 6000 ? [0.1] : [0.1, PITCH / 2]) {
          const phase = X.u0 + ph - POST;
          const cands: { rows: Row[]; slots: Slot[]; gain: number }[] = [];
          for (let i = 0; i < n; i++) {
            const v = X.v0 + i * dv, up: Row = { head: v - d, face: 1, d, a, aisle: i }, dn: Row = { head: v + a + d, face: -1, d, a, aisle: i };
            const A = v - d >= X.v0 - 0.01 ? tidy(rowSlots(X, up, phase, X.u0, X.u1, taken, shared), least) : [];
            const B = v + a + d <= X.v1 + 0.01 ? tidy(rowSlots(X, dn, phase, X.u0, X.u1, taken, shared), least) : [];
            const backed = (l: Slot[], row: Row) => l.reduce((t, q) => t + (inside(X.rect(q.u - 0.5, q.u + 0.5, row.head - row.face * 0.2, row.head - row.face * 1.4), 0.5) ? 1 : 1.12), 0);
            cands.push({ rows: [up, dn], slots: [...A, ...B], gain: backed(A, up) + backed(B, dn) });
          }
          const reach = Math.ceil((2 * d + a) / dv - 0.01), top = new Float64Array(n + 1), from = new Int32Array(n + 1).fill(-1);
          for (let i = 0; i < n; i++) {
            const prev = Math.max(0, i - reach + 1), take = cands[i].gain >= 2 || (least === 1 && cands[i].gain) ? top[prev] + cands[i].gain - 0.5 : -1;
            if (take > top[i]) { top[i + 1] = take; from[i + 1] = i; } else top[i + 1] = top[i];
          }
          const rows: Row[] = [], slots: Slot[] = [];
          for (let i = n; i > 0;) {
            const c = from[i];
            if (c < 0) { i--; continue; }
            rows.unshift(...cands[c].rows); slots.push(...cands[c].slots);
            i = Math.max(0, c - reach + 1);
          }
          const score = slots.length * bonus * (L >= S ? 1.08 : 1) - rows.length * 0.3;
          if (slots.length && (!best || score > best.score)) best = { X, rows, phase, slots, score };
        }
        if (taken || (best && best.X.swap === swap && r.area / best.slots.length < 30)) break;
      }
    }
    return best;
  };

  const main = drive ? null : choose(r.box);
  const X = main?.X ?? new Axes(rd(r.inner) > rw(r.inner), r.box);
  deck.along = X.dir(1, 0);
  let slots = main?.slots ?? [];
  const taken = new Mask(g), solidMask = new Mask(g);
  const hold = (q: Rect) => { taken.mark(q); solidMask.mark(q); };
  const slotBox = (A: Axes, s: Slot) => A.rect(s.u - s.w / 2, s.u + s.w / 2, s.row.head, s.row.head + s.row.face * s.row.d);

  const wantRamp = r.area >= 700 && !drive && (rampLinks.length > 0 || (!!main && deck.stacked && r.area >= 1000 && r.area / main.slots.length < 34 && !plan.rooms.some((q) => q !== r && q.kind === 'garage' && q.area > r.area)));
  if (wantRamp && main) {
    const asks: (PLink | undefined)[] = rampLinks.length ? rampLinks.slice(0, 2) : [undefined];
    for (const l of asks) {
      const ways = [...r.doors.map((q): XZ => { const n = q.a === r.i ? q.n : [-q.n[0], -q.n[1]]; return [q.at[0] + n[0] * 0.8, q.at[1] + n[1] * 0.8]; }), ...links.filter((q) => q !== l).map((q) => q.spot), ...plan.starts().map((k) => plan.pt(Math.max(0, k)))]
        .map((p) => plan.nearest(p[0], p[1], 1.5, (k) => plan.cellRoom[k] === r.i && !!plan.reach[k])).filter((k) => k >= 0);
      const had = ways.length ? plan.flood([ways[0]]) : null, ends = ways.filter((k) => had![k]);
      let misses = 0;
      const joins = (box: Rect) => {
        if (misses > 24) return false;
        const was: number[] = [];
        plan.grid.forRect(inset(box, -0.6), (k) => { if (!plan.block[k]) { plan.block[k] = 1; was.push(k); } });
        let ok = !ends.some((k) => plan.block[k]);
        if (ok && ends.length > 1) { const got = plan.flood([ends[0]]); ok = ends.every((k) => got[k]); }
        for (const k of was) plan.block[k] = 0;
        if (!ok) misses++;
        return ok;
      };
      const ramp = placeRamp(X, main.rows, slots, l, r, deck.ramps, (q) => inside(q) && free(q), site, joins);
      if (!ramp) continue;
      deck.ramps.push(ramp);
      const [u0, u1, v0, v1] = X.span(ramp.box), s = X.uv(ramp.dir)[0];
      const zone = X.rect(s > 0 ? u0 - 4 : u0 - 0.3, s > 0 ? u1 + 0.3 : u1 + 4, v0 - 0.2, v1 + 0.2);
      slots = slots.filter((q) => !overlaps(slotBox(X, q), zone));
      hold(zone);
      if (l) {
        const foot: XZ = [ramp.o[0] - ramp.dir[0] * 1.2, ramp.o[1] - ramp.dir[1] * 1.2], k = plan.nearest(foot[0], foot[1], 2, (c) => plan.cellRoom[c] === r.i && !!plan.reach[c]);
        if (k >= 0) { l.spot = plan.pt(k); l.n = [-ramp.dir[0], -ramp.dir[1]]; }
      }
      add('custom', 'ramp', ...rCenter(ramp.box), yawFromDir(...ramp.dir), ramp.w, r.h, ramp.len, true, 'garage_ramp');
    }
  }
  for (const l of rampLinks) if (!deck.ramps.some((q) => q.link === l)) slots = slots.filter((q) => !overlaps(slotBox(X, q), around(l.spot, 1.6)));

  if (main) {
    const mid = (row: Row) => row.head + row.face * (row.d + row.a / 2);
    const lines = [...new Map(slots.map((s) => [s.row.aisle, mid(s.row)])).entries()].map(([id, v]) => {
      const us = slots.filter((s) => s.row.aisle === id).map((s) => s.u);
      return { id, v, u0: Math.min(...us) - W0 / 2, u1: Math.max(...us) + W0 / 2 };
    }).sort((p, q) => p.v - q.v);
    const cuts: Rect[] = [];
    const CW = 2 * W0;
    for (let i = 0; i + 1 < lines.length; i++) {
      const A = lines[i], B = lines[i + 1], a = Math.max(A.u0, B.u0), b = Math.min(A.u1, B.u1);
      if (b - a < 24 || B.v - A.v > 24) continue;
      const ok = (u: number) => inside(X.rect(u, u + CW, A.v, B.v), 0.02) && !deck.ramps.some((q) => overlaps(inset(q.box, -0.5), X.rect(u, u + CW, A.v, B.v)));
      const snap = (u: number) => main.phase + Math.round((u - main.phase) / PITCH) * PITCH + POST;
      const find = (from: number, dir: number) => {
        for (const c of cuts) { const [c0, , , cv] = X.span(c); if (Math.abs(cv - A.v) < 0.1 && Math.abs(c0 - from) < 2 * PITCH && ok(c0 - 0.05)) return c0 - 0.05; }
        for (let u = snap(from), n = 0; n < 4 && u > a - PITCH && u < b; u += dir * PITCH, n++) if (ok(u)) return u; return null; };
      const want: (number | null)[] = [find(a, 1)];
      if (b - a > 45) want.push(find(b - CW, -1));
      if (b - a > 85) want.push(find((a + b) / 2, 1));
      for (const u of want) {
        if (u === null) continue;
        const q = X.rect(u + 0.05, u + CW - 0.05, A.v, B.v);
        if (cuts.some((c) => overlaps(c, q))) continue;
        cuts.push(q);
      }
    }
    const left = (cs: Rect[]) => slots.filter((s) => !cs.some((c) => overlaps(c, slotBox(X, s))));
    while (cuts.length && r.area / Math.max(1, left(cuts).length) > 38) cuts.pop();
    slots = tidy(left(cuts));
    for (const c of cuts) { deck.aisles.push({ box: c, along: X.dir(0, 1), cross: true }); taken.mark(c); }
  }

  const emit = (A: Axes, list: Slot[], rows: Row[], phase: number, posts: boolean) => {
    const byAisle = new Map<number, Slot[]>();
    for (const s of list) (byAisle.get(s.row.aisle) ?? byAisle.set(s.row.aisle, []).get(s.row.aisle)!).push(s);
    for (const l of byAisle.values()) {
      const row = l[0].row, m = row.head + row.face * row.d, us = l.map((s) => s.u);
      const box = A.rect(Math.min(...us) - W0 / 2, Math.max(...us) + W0 / 2, m, m + row.face * row.a);
      deck.aisles.push({ box, along: A.dir(1, 0) });
      taken.mark(inset(box, 0.3));
    }
    for (const s of list) {
      const n = A.dir(0, s.row.face), [x, z] = A.at(s.u, s.row.head + (s.row.face * s.row.d) / 2);
      deck.stalls.push({ x, z, n, w: s.w, d: s.row.d });
      hold(inset(slotBox(A, s), 0.2));
    }
    if (!posts || r.area < 250) return;
    const seen = new Set<string>();
    for (const s of list) {
      const k = Math.floor((s.u - phase) / PITCH);
      for (const kk of [k, k + 1]) {
        const u = phase + kk * PITCH + POST / 2;
        if (Math.abs(u - s.u) > W0 / 2 + POST) continue;
        const twin = rows.find((q) => q !== s.row && q.face === -s.row.face && Math.abs(q.head - s.row.head) < 1.2);
        const v = twin ? (s.row.head + twin.head) / 2 : s.row.head + s.row.face * 1.6, key = `${kk}|${v.toFixed(1)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const [x, z] = A.at(u, v), box = around([x, z], 0.35);
        if (!inside(around([x, z], 1.2)) || !free(box) || deck.ramps.some((q) => overlaps(inset(q.box, -0.8), box))) continue;
        add('column', 'post', x, z, 0, 0.55, r.h, 0.55, true, 'column');
        if (A === X && !deck.bents.some((b) => Math.abs(b - u) < 1)) deck.bents.push(u);
      }
    }
  };
  if (main) emit(X, slots, main.rows, main.phase, true);

  if (!drive && r.area > 200) {
    for (let i = 0; i < 2; i++) {
      taken.seal(); solidMask.seal();
      if (r.area / Math.max(1, deck.stalls.length) < 27) break;
      const got = choose(r.box, taken, solidMask);
      if (!got || got.slots.length < 3) break;
      emit(got.X, got.slots, got.rows, got.phase, false);
    }
    if (r.area > 600 && r.area / Math.max(1, deck.stalls.length) > 40) {
      taken.seal(); solidMask.seal();
      const got = choose(r.box, taken, solidMask, true);
      if (got) emit(got.X, got.slots, got.rows, got.phase, false);
    }
  }

  if (!drive && deck.stalls.length < 2 && r.area < 400) {
    const Y = new Axes(rd(r.inner) > rw(r.inner), r.box), [ua, ub, va, vb] = Y.span(r.inner), S = vb - va;
    if (S >= 5.4 && ub - ua >= 6.5) {
      const v = va + 1.4, more: Stall[] = [];
      for (let u = ua + 3.4; u + 3.2 <= ub; u += 1) {
        const box = Y.rect(u - 3.1, u + 3.1, va + 0.2, va + 2.7);
        if (!inside(box, 0.02) || !free(box)) continue;
        const [x, z] = Y.at(u, v);
        more.push({ x, z, n: Y.dir(1, 0), w: 2.6, d: 6.2 });
        u += 5.6;
      }
      if (more.length > deck.stalls.length) { deck.stalls = more; deck.aisles = [{ box: Y.rect(ua, ub, va + 2.8, vb), along: Y.dir(1, 0) }]; }
    }
  }

  const entry = r.doors.find((d) => d.b >= 0 && ['elevator', 'lobby', 'corridor'].includes(plan.rooms[d.a === r.i ? d.b : d.a].kind)) ?? r.doors[0];
  if (entry && deck.stalls.length >= 12) for (const s of deck.stalls.slice().sort((p, q) => gap([p.x, p.z], entry.at) - gap([q.x, q.z], entry.at)).slice(0, deck.stalls.length > 80 ? 4 : 2)) s.access = true;

  if (pub && r.area >= 600 && (site?.ground ?? true) && entry) {
    const spot = wallSpot(plan, r, entry.at, (q) => inside(q) && free(q) && !deck.stalls.some((s) => gap([s.x, s.z], rCenter(q)) < 3.4) && !deck.ramps.some((m) => overlaps(inset(m.box, -1), q)));
    if (spot) { deck.pay = spot; add('custom', 'pay', spot.at[0], spot.at[1], yawFromDir(...spot.n), 0.7, 1.8, 0.5, true, 'pay_station'); }
  }

  const share = deck.stalls.length <= 4 ? 0.8 : clamp(28 / deck.stalls.length, 0.14, 0.5) * (0.5 + (o.density ?? 1) / 2);
  for (const s of deck.stalls) {
    const yaw = yawFromDir(s.n[0], s.n[1]);
    add('bay', 'stall', s.x, s.z, yaw, s.w, 0.01, s.d, false, 'parking_stall');
    if (R() < (s.access ? 0.15 : share)) add('parked_car', undefined, s.x + s.n[0] * 0.05, s.z + s.n[1] * 0.05, R() < 0.8 ? yaw + Math.PI : yaw, 1.85, 1.45, 4.5, true);
  }

  if (!deck.bents.length) for (let u = X.u0 + PITCH; u < X.u1 - 2; u += PITCH) deck.bents.push(u);
  deck.bents.sort((p, q) => p - q);
  const b0 = deck.bents[0] ?? X.u0;
  while (deck.bents.length && deck.bents[0] - PITCH > X.u0 + 2.5) deck.bents.unshift(deck.bents[0] - PITCH);
  while (deck.bents.length && deck.bents[deck.bents.length - 1] + PITCH < X.u1 - 2.5) deck.bents.push(deck.bents[deck.bents.length - 1] + PITCH);
  const lit = (p: XZ, apart: number) => inside(around(p, 0.9)) && !deck.ramps.some((q) => inRect(q.box, p[0], p[1], 1)) && !deck.lights.some((q) => gap(p, q) < apart);
  const step = r.area > 5000 ? PITCH : PITCH / 2;
  for (const a of deck.aisles) {
    if (a.cross) continue;
    const [ua, ub, va, vb] = X.span(a.box);
    if ((a.along[0] !== 0) !== (deck.along[0] !== 0)) { const c = rCenter(a.box); for (let v = va + 3; v < vb - 1; v += 7) { const p = X.at(X.uv(c)[0], v); if (lit(p, 4)) deck.lights.push(p); } continue; }
    for (let u = b0 + PITCH / 4 + Math.floor((ua - b0) / step) * step; u < ub + 2; u += step) { const p = X.at(u, (va + vb) / 2); if (u > ua - 2 && lit(p, 3.5)) deck.lights.push(p); }
  }
  const fill = r.area > 5000 ? 11 : 8.5;
  for (let u = b0 + PITCH * 0.75 - Math.ceil((b0 - X.u0) / PITCH) * PITCH; u < X.u1; u += PITCH) for (let v = X.v0 + 3; v < X.v1 - 1; v += 3) { const p = X.at(u, v); if (lit(p, fill)) deck.lights.push(p); }
  if (!deck.lights.length) deck.lights.push(rCenter(r.inner));
  return items;
}

function deep(plan: Plan, k: number) {
  const g = plan.grid, n = Math.ceil(0.8 / g.cell), i = plan.cellRoom[k];
  return [n, -n, n * g.w, -n * g.w].every((o) => plan.cellRoom[k + o] === i);
}

function placeRamp(X: Axes, rows: Row[], slots: Slot[], l: PLink | undefined, r: PRoom, others: Ramp[], ok: (q: Rect) => boolean, site: Site | undefined, joins: (q: Rect) => boolean): Ramp | null {
  const up = l ? l.up : !!site?.above, down = l ? l.down : !!site?.below;
  if (!up && !(down && site && site.level > 0)) return null;
  const goal = X.uv(l?.at ?? rCenter(r.inner));
  let best: Ramp | null = null, bs = Infinity;
  for (const len of [13, 10.5]) {
    const w = 4.2;
    for (const row of rows) {
      const v = row.head + row.face * (w / 2 + 0.2);
      for (let u = X.u0; u <= X.u1; u += 1.5) for (const s of [1, -1]) {
        const cost = Math.abs(u - goal[0]) + Math.abs(v - goal[1]) * 1.5;
        if (cost >= bs) continue;
        const body = X.rect(u, u + s * len, v - w / 2, v + w / 2), lead = X.rect(u - s * 4, u, v - w / 2, v + w / 2);
        const all = X.rect(u - s * 4, u + s * len, v - w / 2 - 0.2, v + w / 2 + 0.2);
        if (others.some((q) => overlaps(inset(q.box, -6), all))) continue;
        if (!ok(inset(body, -0.3)) || !ok(lead)) continue;
        const mouth = row.head + row.face * row.d;
        if (!ok(X.rect(u - s * 4, u, v, mouth + row.face * 3))) continue;
        if (!l && !slots.some((q) => q.row === row && Math.abs(q.u - (u + (s * len) / 2)) < 4)) continue;
        if (!joins(body)) continue;
        bs = cost;
        best = { o: X.at(u, v), dir: X.dir(s, 0), w, len, up, down, link: l, box: body };
      }
    }
    if (best) return best;
  }
  return null;
}

function wallSpot(plan: Plan, r: PRoom, near: XZ, ok: (q: Rect) => boolean) {
  let best: { at: XZ; n: XZ } | null = null, bd = 14;
  for (const w of r.walls as Wall[]) {
    if (w.len < 1.6 || Math.min(Math.abs(w.dx), Math.abs(w.dz)) > 0.05) continue;
    const sg = w.left === r.i ? 1 : -1, n: XZ = [-w.dz * sg, w.dx * sg], off = (w.left < 0 || w.right < 0 ? 0 : 0.08) + 0.3;
    const t0 = segDist(near[0], near[1], w.a, w.b).t * w.len;
    for (let dt = -8; dt <= 8; dt += 0.5) {
      const t = t0 + dt;
      if (t < 0.8 || t > w.len - 0.8 || w.cuts.some((c) => c.t0 < t + 1 && c.t1 > t - 1)) continue;
      const at: XZ = [w.a[0] + w.dx * t + n[0] * off, w.a[1] + w.dz * t + n[1] * off], d = gap(at, near);
      if (d >= bd || !ok(around([at[0] + n[0] * 0.6, at[1] + n[1] * 0.6], 0.7)) || plan.roomAt(at[0] + n[0], at[1] + n[1]) !== r.i) continue;
      bd = d; best = { at, n };
    }
  }
  return best;
}
