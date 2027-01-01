import type { BalconySpec, Road, XZ } from '../../../core/data.ts';
import { isDrivable, yawForward } from '../../../core/geo.ts';
import { outside, union } from '../carve.ts';
import { absent, type Columns } from '../fields.ts';
import type { Shop } from '../fittings.ts';
import { SHUT, doorsForWindows, drawPaving, emptyCells, pave, shapes, sharePosts, stairCost, walkUps } from '../lead-facades/gallery-stairs.ts';
import { at, pt2, shade, SURF, type MeshBuf, type P3, type Surf } from '../mesh.ts';
import { compass, forced, inMass, layout, type City, type Colonnade, type Door, type Mass, type Model, type Run, type Wall } from '../model.ts';
import { openWalkways, walkway } from '../ncol3/walkways.ts';
import type { Balcony, Fit, Rail } from '../place.ts';
import { segDist, type Edge } from '../poly.ts';
import { MODE, TRIM, material, num, parseColor, type Win, type Zone } from '../style.ts';

type Span = [number, number];

interface Deck {
  kind: 'gallery';
  gaps: Span[];
  ends: [boolean, boolean];
  doors: number[]; leaf: Surf;
  roof?: { s0: number; s1: number; y: number; drop: number; out: number; top: Surf; trim: Surf };
}
interface Stair {
  kind: 'stair';
  foot: number; dir: 1 | -1; run: number; tail: number; head: number;
  o0: number; o1: number;
  inline?: boolean;
  levels: number[]; ground: number;
  frame: Surf; deck: Surf;
  gable?: { s0: number; s1: number; y: number; rise: number; out: number; back: number; face: Surf; top: Surf };
}
export type Access = Deck | Stair;

interface Hosted { mi: number; q: Mass; w: Wall; r: Run; s0: number; s1: number;   mid: number; lines: Span[] }
export interface Reach {
  on(src: BalconySpec): Hosted[];
  fit(w: Wall): Fit;
  locate(g: { side?: string; yaw?: number; along?: number; at?: XZ; part?: number }, y?: number): { wall: Wall; s: number } | undefined;
  margin(w: Wall, z: Zone): number;
}
type Railing = (k: Shop, e: Edge, b: Balcony, s0: number, o0: number, s1: number, o1: number, y: number) => void;
type DeckB = Balcony & { access: Deck };
interface Stack { mi: number; q: Mass; w: Wall; r: Run; s0: number; s1: number;   cut?: Span; depth: number; decks: DeckB[]; stairs: Stair[]; ground: number; covered: boolean; cells?: { s0: number; s1: number; y0: number; y1: number; coat: Surf }[] }
interface Block { s0: number; s1: number; y0: number; y1: number }

const UP = 0.06, DOWN = 0.14, LANE = 1.1, HEAD = 1.2, TAIL = 1.1;
const RAILS: Rail[] = ['bars', 'light', 'solid', 'glass', 'none'];
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const meets = (a0: number, a1: number, b0: number, b1: number) => a1 > b0 && a0 < b1;
const ordered = (a: number, b: number): Span => (a < b ? [a, b] : [b, a]);
const alongE = (e: Edge, p: XZ) => (p[0] - e.a[0]) * e.tx + (p[1] - e.a[1]) * e.tz;
const outE = (e: Edge, p: XZ) => (p[0] - e.a[0]) * e.nx + (p[1] - e.a[1]) * e.nz;
const toward = (e: Edge, d: XZ) => d[0] * e.nx + d[1] * e.nz;
const dirOf = (m: Model, p: { side?: string; yaw?: number }): XZ => (typeof p.side === 'string' && compass(p.side)) || (Number.isFinite(p.yaw) ? yawForward(p.yaw!) : m.front ?? [0, 1]);
const holds = (kind: string) => kind === 'porch_posts' || kind === 'colonnade';
const frameOf = (b: Balcony): Surf => (b.surf.s === SURF.wood ? b.surf : b.rail === 'solid' || b.rail === 'glass' ? { s: SURF.metal, c: 0x3a3c3f } : b.railSurf);

export const isAccess = (src: BalconySpec | undefined) => src?.kind === 'gallery' || src?.kind === 'stair';

export function carriesGallery(m: Model, kind: string, nx: number, nz: number) {
  return holds(kind) && Array.isArray(m.b.balconies) && [...m.b.balconies, ...walkUps(m)].some((p) => {
    if (p?.kind !== 'gallery') return false;
    const d = dirOf(m, p);
    return p.side === 'all' || d[0] * nx + d[1] * nz > 0.7;
  });
}

export const underDeck = (o: Door, top: number) => !!o.wall.fit?.balconies.some((b) => b.access?.kind === 'gallery' && meets(b.s0, b.s1, o.s - 1.5, o.s + 1.5) && top > b.y - DOWN);


interface Around { city: City; m: Model; reach: Reach; solids: Mass[]; drives: Road[] }

function around(city: City, m: Model, reach: Reach): Around {
  const R = Math.hypot(m.box.maxX - m.box.minX, m.box.maxZ - m.box.minZ) / 2;
  const solids = [m, ...city.near(m.c[0], m.c[1], R + 8).filter((o) => o !== m)].flatMap((o) => o.masses).filter((q) => q.y1 > m.base + 1.2);
  const drives = city.geo.roadsNear(m.c[0], m.c[1], R + 12, (r) => isDrivable(r) && !r.bridge && !r.tunnel && r.points.length > 1).map((h) => h.road);
  return { city, m, reach, solids, drives };
}
const solid = (A: Around, p: XZ) => A.solids.some((q) => inMass(q, p[0], p[1]));
function roomAhead(A: Around, e: Edge, s: number, limit = 5) {
  for (let d = 0.15; d < limit; d += 0.15) if (solid(A, pt2(e, s, d))) return d - 0.15;
  return limit;
}
function inDrive(A: Around, [x, z]: XZ) {
  for (const r of A.drives) {
    const keep = r.kind === 'service' ? 1.4 : Math.max(2, (r.width || 6) / 2);
    for (let i = 1; i < r.points.length; i++) if (segDist(x, z, r.points[i - 1], r.points[i]).d < keep) return true;
  }
  return false;
}

function blocksOn({ m, reach }: Around, w: Wall): Block[] {
  const fit = reach.fit(w), e = w.e, out: Block[] = [];
  for (const b of fit.bows) out.push({ s0: b.s0 - 0.1, s1: b.s1 + 0.1, y0: b.y0, y1: b.y1 });
  for (const p of fit.panels) if (Math.abs(p.depth) > 0.05) out.push({ s0: p.s0 - 0.1, s1: p.s1 + 0.1, y0: p.y0, y1: p.y1 });
  for (const b of fit.balconies) if (!b.access) out.push({ s0: b.s0, s1: b.s1, y0: b.y, y1: b.y + b.h });
  for (const k of [...fit.shades, ...m.doors!.flatMap((o) => (o.wall === w && o.shade ? [o.shade] : []))]) out.push({ s0: k.s0, s1: k.s1, y0: k.y - 0.2, y1: k.y + k.fascia });
  for (const c of m.cover ?? []) if (toward(e, yawForward(c.yaw)) > 0.7 && Math.abs(outE(e, c.center)) < 2.5) {
    const s = alongE(e, c.center);
    out.push({ s0: s - c.width / 2, s1: s + c.width / 2, y0: c.bottom, y1: c.top });
  }
  for (const g of Array.isArray(m.b.signs) ? m.b.signs : []) {
    if (!g || /monument|campus_post|pole|roof/.test(g.style ?? '') || !Number.isFinite(g.mountHeight)) continue;
    const y = m.base + g.mountHeight!, h = num(g.height, 0.2, 20) ?? 0.8, hw = (num(g.width, 0.3, 60) ?? 3) / 2 + 0.2;
    const placed = typeof g.side === 'string' || Number.isFinite(g.along) || Number.isFinite(g.part) || Array.isArray(g.at);
    const door = m.doors!.find((o) => o.main);
    const spot = placed ? reach.locate(g, y) : door && (!Number.isFinite(g.yaw) || toward(door.wall.e, yawForward(g.yaw!)) > 0.6) ? door : undefined;
    if (spot?.wall === w) out.push({ s0: spot.s - hw, s1: spot.s + hw, y0: y - h / 2, y1: y + h });
  }
  return out;
}

function unitDoors(A: Around, k: Stack, d: Balcony): number[] {
  const { q, w, r } = k, st = w.style, g = st.ground, u0 = q.y0 + (g?.h ?? 0), uy = u0 + st.floors * st.floorH;
  const zone = g && d.y < u0 - 0.1 ? g : st.top && d.y >= uy - 0.1 ? st.top : undefined;
  const win: Win = zone ? zone.win : st.win;
  if (!st.exact || w.taken.length) return [];
  if (w.fit!.cuts.some((c) => (!c.coat || c.blank) && meets(c.s0, c.s1, d.s0, d.s1) && meets(c.y0, c.y1, d.y + 0.3, d.y + 2))) return [];
  if (win.mode !== MODE.none && (win.mode !== MODE.punched || st.spans || win.sill < 0.45)) return [];
  const [n, bw, a] = win.mode === MODE.none ? [0, 0, 0] : layout(r.s0, r.s1, zone ? zone.bay : st.bay, zone ? A.reach.margin(w, zone) : st.margin, win, forced(w, r, zone));
  const out: number[] = [];
  if (!n) {
    const c = Math.max(1, Math.floor((d.s1 - d.s0) / 6));
    for (let i = 0; i < c; i++) out.push(d.s0 + ((d.s1 - d.s0) * (i + 0.5)) / c);
    return out;
  }
  const gap = bw - Math.min(win.w, bw) - (win.trimBits & TRIM.shutters ? 1.2 : win.group > 1 ? 0.4 : 0);
  if (gap < 1.5) {
    const cells: Span[] = [], doors = doorsForWindows(d, n, bw, a, cells, win.w > 1.5 || win.group > 1), coat = zone?.wall ?? st.wall;
    (k.cells ??= []).push(...cells.map(([s0, s1]) => ({ s0, s1, y0: d.y, y1: d.y + d.h, coat })));
    return doors;
  }
  const every = Math.max(1, Math.ceil(6 / bw));
  for (let i = 1; i < n; i += every) {
    const s = a + i * bw + Math.max(0, gap / 2 - 0.9);
    if (s > d.s0 + 0.8 && s < d.s1 - 0.8) out.push(s);
  }
  return out;
}

function layDecks(A: Around, src: BalconySpec, stacks: Stack[]) {
  const { city, m, reach } = A, want = num(src.depth, 0.9, 4) ?? 1.5;
  const surf = material(src.material, src.color, { s: SURF.concrete, c: 0xb3afa5 });
  const rail: Rail = src.rail && RAILS.includes(src.rail) ? src.rail : 'light', rc = parseColor(src.railColor);
  const railSurf: Surf = rail === 'glass' ? { s: SURF.glass, c: rc ?? 0x55666e } : rail === 'solid' ? { s: SURF.plain, c: rc ?? surf.c } : { s: src.material === 'wood' ? SURF.plain : SURF.metal, c: rc ?? 0x34363a };
  const door = m.doors!.find((o) => o.main && o.kind !== 'garage') ?? m.doors![0];
  const own = door && (door.leaf === 'wood' || door.leaf === 'glazed_wood' || (door.leaf === 'metal' && door.src.doorColor));
  const leaf: Surf = { s: SURF.door, c: own ? door.color : 0x4a4440 };
  for (const { mi, q, w, r, s0, s1, lines } of reach.on(src)) {
    const e = w.e;
    if (!q.grounded || w.arc || w.ring || s1 - s0 < 4) continue;
    const fit = reach.fit(w);
    for (const [lo, hi] of lines) {
      if (lo < q.y0 + 2 || hi - lo < 2.1 || hi > q.y1 + 0.3) continue;
      const cuts = blocksOn(A, w).filter((b) => meets(b.y0, b.y1, lo - 0.3, lo + 1.4)).map((b): Span => [b.s0, b.s1]);
      let room = 5;
      for (let s = s0; s < s1; s += 1) {
        const d = roomAhead(A, e, clamp(s + 0.5, s0 + 0.4, s1 - 0.4));
        if (d < 1.6) cuts.push([s - 0.25, s + 1.25]); else room = Math.min(room, d);
      }
      for (const [a, b] of outside(s0, s1, union(cuts))) {
        if (b - a < 4) continue;
        let k = stacks.find((o) => o.w === w && o.r === r && Math.abs(o.s0 - a) < 0.1 && Math.abs(o.s1 - b) < 0.1);
        const abut = (s: number, dir: number) => solid(A, pt2(e, s + dir * 0.3, 0.6));
        if (!k) stacks.push((k = { mi, q, w, r, s0: a, s1: b, depth: Math.min(want, Math.max(1, room - 0.6)), decks: [], stairs: [], ground: city.groundY(...pt2(e, (a + b) / 2, 1)), covered: false }));
        if (k.decks.some((o) => Math.abs(o.y - lo) < 1)) continue;
        const deck: DeckB = { kind: 'balcony', s0: a, s1: b, y: lo, h: Math.min(hi, q.y1) - lo, depth: k.depth, rail, surf, railSurf, arch: false, thick: 0.3, access: { kind: 'gallery', gaps: [], ends: [!abut(a, -1), !abut(b, 1)], doors: [], leaf } };
        deck.access.doors = unitDoors(A, k, deck);
        k.decks.push(deck);
        k.decks.sort((x, y) => x.y - y.y);
        if (src.cover === 'shed') k.covered = true;
        fit.balconies.push(deck);
      }
    }
  }
}

function joinDecks(stacks: Stack[]) {
  for (const k of stacks) for (const o of stacks) {
    const e = k.w.e, f = o.w.e;
    if (o.w === k.w || f.tx * e.tx + f.tz * e.tz < 0.99) continue;
    const p = pt2(f, o.s0);
    if (Math.abs(alongE(e, p) - k.s1) > 0.3 || Math.abs(outE(e, p)) > 0.1) continue;
    for (const a of k.decks) for (const b of o.decks) if (Math.abs(a.y - b.y) < 0.05 && Math.abs(a.depth - b.depth) < 0.05) { a.access.ends[1] = false; b.access.ends[0] = false; }
  }
}

const ways = (m: Model, k: Stack, pad: number): Span[] => m.doors!.filter((o) => o.wall === k.w).map((o) => [o.s - o.w / 2 - pad, o.s + o.w / 2 + pad]);
const openingsIn = (k: Stack): Span[] => k.w.fit!.portals.map((p) => [p.s0 - 0.3, p.s1 + 0.3]);
const extent = (t: Stair) => ordered(t.foot - t.dir * t.tail, t.foot + t.dir * (t.run + t.head));

function layInline(A: Around, src: BalconySpec, stacks: Stack[]) {
  let best: { k: Stack; t: Stair; cut: Span } | undefined, cost = Infinity;
  for (const h of A.reach.on({ ...src, span: [0, 1] })) for (const k of stacks) {
    if (k.w !== h.w || k.r !== h.r || k.decks.length !== 1 || k.stairs.length) continue;
    const e = k.w.e, d = k.decks[0], first = d.y - k.ground, run = clamp(first * 1.25, 3, 4.2);
    if (k.s1 - k.s0 < run + 6 || first < 2 || first > 5) continue;
    const doors = [...ways(A.m, k, 0.5), ...openingsIn(k)];
    for (const dir of [-1, 1] as const) {
      const end = dir > 0 ? k.s0 : k.s1, cut = ordered(end, end + dir * run), sc = Math.abs(h.mid - end);
      if (sc >= cost || sc > 10 || doors.some(([x, y]) => meets(cut[0], cut[1], x, y))) continue;
      const y0 = A.city.groundY(...pt2(e, end + dir * 0.2, k.depth / 2));
      cost = sc;
      best = { k, cut, t: { kind: 'stair', inline: true, foot: end, dir, run, tail: 0, head: 0, o0: Math.max(0.15, k.depth - 1.3), o1: k.depth, levels: [y0, d.y], ground: y0, frame: frameOf(d), deck: d.surf } };
    }
  }
  if (!best) return;
  const { k, t, cut } = best, d = k.decks[0];
  if (t.dir > 0) d.s0 = cut[1]; else d.s1 = cut[0];
  d.access.ends[t.dir > 0 ? 0 : 1] = false;
  d.access.doors = d.access.doors.filter((s) => s > d.s0 + 0.6 && s < d.s1 - 0.6);
  k.cut = cut;
  k.stairs.push(t);
  A.reach.fit(k.w).balconies.push({ ...d, s0: cut[0], s1: cut[1], y: t.ground, h: d.y + d.h - t.ground, access: t, rail: 'light', railSurf: t.frame });
}

function layStair(A: Around, src: BalconySpec, stacks: Stack[], count = 1, anywhere = false) {
  const { city, m, reach } = A;
  let best: { k: Stack; t: Stair } | undefined, cost = Infinity;
  for (const h of reach.on({ ...src, span: [0, 1] })) for (const k of stacks) {
    if (k.w !== h.w || k.r !== h.r || k.cut) continue;
    const e = k.w.e, top = h.lines.length ? h.lines[h.lines.length - 1][1] : -Infinity;
    const decks = k.decks.filter((d) => d.y < top);
    if (!decks.length) continue;
    const tail = decks.length > 1 ? TAIL : 0, asked = num(src.width, 3, 14);
    const run = clamp(asked ? asked - tail - HEAD : decks[0].h * 1.25, 2.8, 4.4), L = tail + run + HEAD, first = decks[0].y - k.ground;
    if (L > k.s1 - k.s0 - 0.5 || first < 2 || first > 5) continue;
    const want = clamp(h.mid, k.s0 + L / 2, k.s1 - L / 2), off = Math.abs(h.mid - want);
    const blocks = blocksOn(A, k.w), openings = openingsIn(k), taken = k.stairs.map(extent);
    const outward: 1 | -1 = want < (k.s0 + k.s1) / 2 ? -1 : 1, o0 = k.depth, o1 = k.depth + LANE, rc = parseColor(src.railColor);
    const here = m.doors!.filter((o) => o.wall === k.w), far = anywhere ? k.s1 - k.s0 : here.length ? 12 : 8;
    const shared = count > 1 && k.s1 - k.s0 < count * (L + 4);
    for (const S of shapes(here, run)) for (let shift = -far; shift <= far; shift += 0.5) for (const dir of [outward, -outward as 1 | -1]) {
      const len = tail + S.run + S.head;
      if (len > k.s1 - k.s0 - 0.5) continue;
      const c = clamp(want + shift, k.s0 + len / 2, k.s1 - len / 2), a = c - len / 2, b = c + len / 2, foot = dir > 0 ? a + tail : b - tail;
      const way = stairCost(here, foot, dir, S.run, S.head, tail);
      if ((anywhere || Math.abs(shift) > 8 || S.cost) && way >= SHUT) continue;
      if (shared && Math.abs(c - want) > 4) continue;
      const sc = off * 4 + Math.abs(c - want) * (anywhere ? 0.2 : 1) + (dir === outward ? 0 : 3) + S.cost + way;
      if (sc >= cost || taken.some(([x, y]) => meets(a - 1, b + 1, x, y))) continue;
      if (openings.some(([x, y]) => meets(a, b, x, y)) || blocks.some((o) => meets(a, b, o.s0, o.s1) && meets(o.y0, o.y1, k.ground, top))) continue;
      if ([-0.6, 0, run / 2, run + HEAD / 2].some((u) => inDrive(A, pt2(e, foot + dir * u, o1 - 0.2)))) continue;
      let fits = true;
      for (let i = 0; i <= 6 && fits; i++) fits = roomAhead(A, e, a + 0.1 + ((len - 0.2) * i) / 6) >= o1 + 0.8;
      if (!fits) continue;
      cost = sc;
      best = { k, t: { kind: 'stair', foot, dir, run: S.run, tail, head: S.head, o0, o1, levels: [city.groundY(...pt2(e, foot, o0 + LANE / 2)), ...decks.map((d) => d.y)], ground: 0, frame: rc !== undefined ? { s: SURF.metal, c: rc } : frameOf(decks[0]), deck: decks[0].surf } };
    }
  }
  if (!best) { layInline(A, src, stacks); return; }
  const { k, t } = best, e = k.w.e, S = (u: number) => t.foot + t.dir * u;
  t.ground = Math.min(t.levels[0], city.groundY(...pt2(e, S(t.run + t.head), t.o1)));
  k.stairs.push(t);
  for (let i = 1; i < t.levels.length; i++) {
    k.decks[i - 1].access.gaps.push(ordered(S(t.run + 0.1), S(t.run + t.head - 0.1)));
    if (i < t.levels.length - 1) k.decks[i - 1].access.gaps.push(ordered(S(0.1 - t.tail), S(-0.1)));
  }
  const last = k.decks[t.levels.length - 2], [s0, s1] = extent(t), y = last.y + last.h;
  if (src.cover === 'gable') {
    const { roof: R, style: st } = m.detail![k.mi], eave = y >= k.q.y1 - 0.4;
    const rise = clamp((s1 - s0) * 0.24, 0.9, 1.6), base = eave ? R.eave - 0.05 : y;
    let back = 0;
    if (eave && R.shape !== 'flat') for (back = 0.5; back < 8; back += 0.25) if (R.heightAt(...pt2(e, (s0 + s1) / 2, -back)) >= base + rise) break;
    t.gable = { s0, s1, y: base, rise, out: t.o1 + 0.15, back, face: material(src.material, src.color, st.trim.s === SURF.metal ? st.wall : st.trim), top: st.roof };
  }
  reach.fit(k.w).balconies.push({ ...last, s0, s1, y: t.levels[0], h: y - t.levels[0], depth: t.o1, access: t, rail: src.rail && RAILS.includes(src.rail) ? src.rail : 'light', railSurf: t.frame });
}

function shelter(m: Model, k: Stack) {
  if (!k.covered) return;
  const deck = k.decks[k.decks.length - 1], { roof: R, style: st } = m.detail![k.mi], e = k.w.e;
  const eave = deck.y + deck.h >= k.q.y1 - 0.4, out = (k.stairs.some((t) => !t.inline) ? deck.depth + LANE : deck.depth) + 0.2;
  const y = eave ? Math.min(k.q.y1, R.eave) - 0.2 : deck.y + deck.h - 0.2;
  const mid = (k.s0 + k.s1) / 2, slope = eave && R.shape !== 'flat' ? (R.heightAt(...pt2(e, mid, -2)) - R.heightAt(...pt2(e, mid, -0.5))) / 1.5 : 0;
  const drop = clamp(Math.min(slope, 0.15) * out, 0, Math.max(0, y - (deck.y + 2.15)));
  deck.access.roof = { s0: k.s0, s1: k.s1, y, drop, out, top: st.roof, trim: { s: SURF.plain, c: st.trim.c } };
}

function postsOn(m: Model, k: Stack, n: number, r: number): number[] {
  const doors = m.doors!.filter((o) => o.wall === k.w), cut = k.decks[0].access.roof ? undefined : k.cut;
  const spots = Array.from({ length: n }, (_, i) => k.s0 + 0.12 + ((k.s1 - k.s0 - 0.24) * i) / (n - 1)).filter((s) => !cut || s < cut[0] || s > cut[1]).map((s) => {
    const o = doors.find((o) => Math.abs(o.s - s) < o.w / 2 + r + 0.15);
    if (!o) return s;
    const d = (o.w / 2 + r + 0.2) * (s < o.s ? -1 : 1);
    return o.s + d < k.s0 + r || o.s + d > k.s1 - r ? o.s - d : o.s + d;
  }).sort((x, y) => x - y);
  return sharePosts(spots, k.stairs, doors, r);
}

function rowUnder(k: Stack, src: Columns, spots: number[], r: number, like?: Colonnade): Colonnade {
  const d = k.decks[k.decks.length - 1], roof = d.access.roof, top = roof ? roof.y + 0.1 - roof.drop * (k.depth / roof.out) : d.y;
  return { src, kind: like?.kind ?? 'porch_posts', mass: k.mi, wall: k.w, at: spots, y0: k.ground, h: top - k.ground, r, out: k.depth - r - 0.01, order: like?.order === 'plain_round' ? 'plain_round' : 'square', surf: like && (src.color || src.material) ? like.surf : frameOf(k.decks[0]), pediment: false, under: true };
}

function carry(m: Model, stacks: Stack[]) {
  const len = (k: Stack) => k.s1 - k.s0, held = new Set<Stack>();
  for (const c of m.columns!.filter((c) => holds(c.kind) && !c.door && !c.under && !c.arc && !c.path)) {
    const mine = stacks.filter((k) => !held.has(k) && toward(k.w.e, [c.wall.e.nx, c.wall.e.nz]) > 0.9).sort((x, y) => len(y) - len(x));
    const sum = mine.reduce((n, k) => n + len(k), 0), like = { ...c }, r = clamp(c.r, 0.05, 0.2);
    mine.forEach((k, i) => {
      const n = clamp(Math.round((like.at.length * len(k)) / sum), Math.ceil(len(k) / 8) + 1, mine.length > 1 ? Math.ceil(len(k) / 2) + 1 : 80);
      const row = rowUnder(k, c.src, postsOn(m, k, n, r), r, like);
      if (i) m.columns!.push(row); else Object.assign(c, row);
      held.add(k);
    });
  }
  if (absent(m.b, 'columns')) return;
  for (const k of stacks) {
    const open = openingsIn(k);
    if (held.has(k) || open.some(([a, b]) => Math.min(b, k.s1) - Math.max(a, k.s0) > len(k) / 2)) continue;
    const spots = postsOn(m, k, Math.ceil(len(k) / 3.8) + 1, 0.06).filter((s) => !open.some(([a, b]) => s > a && s < b));
    if (spots.length) m.columns!.push(rowUnder(k, { kind: 'porch_posts', count: spots.length }, spots, 0.06));
  }
}

export function layAccess(city: City, m: Model, reach: Reach) {
  const guessed = walkUps(m), specs = guessed.length ? guessed : (Array.isArray(m.b.balconies) ? m.b.balconies : []).filter(isAccess).slice(0, 60);
  if (!specs.length) return;
  const A = around(city, m, reach), stacks: Stack[] = [];
  for (const src of specs) if (src.kind === 'gallery') layDecks(A, src, stacks);
  joinDecks(stacks);
  for (const k of stacks) if (k.cells) emptyCells(k.w, k.cells);
  for (const k of stacks) for (const o of m.doors!) {
    if (o.wall !== k.w || o.s < k.s0 || o.s > k.s1 || o.kind === 'garage') continue;
    if (!o.shade && !o.cols && ['porch', 'portico', 'canopy', 'stoop', 'awning', 'surround'].includes(o.kind)) { o.kind = 'flush'; o.span = o.w + 1; o.depth = Math.min(o.depth, 1.3); }
    o.h = Math.min(o.h, Math.max(1.8, k.decks[0].y - DOWN - 0.13 - (o.ground + o.rise)));
  }
  const stairs = specs.filter((src) => src.kind === 'stair');
  for (const src of stairs) layStair(A, src, stacks, stairs.filter((o) => o.side === src.side && o.yaw === src.yaw).length, guessed.length > 0);
  for (const k of stacks) pave(m, k.decks[0].access, k.w.e, k.s0, k.s1, k.depth, k.stairs, (x, z) => city.groundY(x, z));
  for (const k of stacks) shelter(m, k);
  carry(m, stacks);
  openWalkways(m, stacks);
}


const FRAME: Surf = { c: 0xd9d5cc, s: SURF.plain };
const dim = (s: Surf, k: number): Surf => ({ c: shade(s.c, k), s: s.s });
const both = (b: MeshBuf, p: P3[], x: number, z: number) => { b.faceTo(p, x, 0, z); b.faceTo(p, -x, 0, -z); };
const band = (b: MeshBuf, e: Edge, sa: number, ya: number, sb: number, yb: number, h: number, o: number) => both(b, [at(e, sa, ya, o), at(e, sb, yb, o), at(e, sb, yb + h, o), at(e, sa, ya + h, o)], e.nx, e.nz);
const level = (b: MeshBuf, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up: number) => b.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0);

export function drawAccess(k: Shop, w: Wall, b: Balcony, railing: Railing) {
  const a = b.access!;
  if (k.col) walkway(k.col, w.e, b);
  switch (a.kind) {
    case 'gallery': if (!k.col) { drawDeck(k, w.e, b, a, railing); drawPaving(k.m, b, k.lod); } return;
    case 'stair': if (k.col) blockStair(k.col, w.e, a); else drawStair(k, w.e, b, a, railing); return;
    default: { const never: never = a; return never; }
  }
}

function drawRoof(m: MeshBuf, e: Edge, { s0, s1, y, drop, out, top, trim }: NonNullable<Deck['roof']>) {
  const yo = y - drop, th = 0.18, i0 = at(e, s0, y + th, 0), i1 = at(e, s1, y + th, 0), o0 = at(e, s0, yo + th, out), o1 = at(e, s1, yo + th, out);
  m.paint(top).faceTo([i0, i1, o1, o0], 0, 1, 0);
  m.paint(trim).faceTo([at(e, s0, y, 0), at(e, s1, y, 0), at(e, s1, yo, out), at(e, s0, yo, out)], 0, -1, 0);
  m.wall(e, s0, s1, yo, yo + th, s0, 0, out);
  m.faceTo([at(e, s0, y, 0), at(e, s0, yo, out), o0, i0], -e.tx, 0, -e.tz);
  m.faceTo([at(e, s1, y, 0), at(e, s1, yo, out), o1, i1], e.tx, 0, e.tz);
}

function drawDeck(k: Shop, e: Edge, b: Balcony, a: Deck, railing: Railing) {
  const { m, lod } = k, { s0, s1, y, depth: d } = b, deck = y + UP, o = d - 0.06;
  m.paint(b.surf).ebox(e, s0, s1, y - DOWN, deck, 0, d);
  if (a.roof) drawRoof(m, e, a.roof);
  if (lod > 1) return;
  const dh = Math.min(2.05, (a.roof ? a.roof.y - deck : b.h) - 0.4);
  for (const s of a.doors) {
    m.paint(FRAME).wall(e, s - 0.53, s + 0.53, deck, deck + dh + 0.08, 0, 0, 0.02);
    m.paint(a.leaf);
    const v = (x: number, h: number) => m.v(...at(e, s + (x - 0.5) * 0.9, deck + h * dh, 0.04), e.nx, 0, e.nz, x, h);
    m.q(v(0, 0), v(1, 0), v(1, 1), v(0, 1));
  }
  for (const [p, q] of outside(s0, s1, union(a.gaps))) if (q - p > 0.3) railing(k, e, b, p, o, q, o, deck);
  if (a.ends[0]) railing(k, e, b, s0 + 0.06, 0, s0 + 0.06, o, deck);
  if (a.ends[1]) railing(k, e, b, s1 - 0.06, 0, s1 - 0.06, o, deck);
}

function legs(t: Stair): [number, number][] {
  const n = t.levels.length;
  if (t.inline) return [[t.run + 0.07, t.levels[1]]];
  const out: [number, number][] = [[t.run + t.head - 0.07, t.gable ? t.gable.y : t.levels[n - 1]]];
  if (t.tail) out.push([0.07 - t.tail, t.gable ? t.gable.y : t.levels[n - 2]]);
  else if (t.gable) out.push([0.3, t.gable.y]);
  return out;
}

function drawStair(k: Shop, e: Edge, b: Balcony, t: Stair, railing: Railing) {
  const { m, lod } = k, { o0, o1, run, dir } = t, S = (u: number) => t.foot + dir * u, p0 = o0 + 0.08, p1 = o1 - 0.08;
  const box = (u0: number, u1: number, y0: number, y1: number, p: number, q: number, open = 0) => { const [x, z] = ordered(S(u0), S(u1)); m.ebox(e, x, z, y0, y1, p, q, open); };
  const landing = (u0: number, u1: number, end: number, y: number) => {
    railing(k, e, b, S(u0), o1 - 0.06, S(u1), o1 - 0.06, y);
    railing(k, e, b, S(end), o0, S(end), o1 - 0.06, y);
  };
  for (let i = 0; i < t.levels.length - 1; i++) {
    const y0 = t.levels[i] + (i ? UP : 0), y1 = t.levels[i + 1] + UP, rise = y1 - y0, Y = (u: number) => y0 + (rise * u) / run;
    m.paint(t.deck);
    if (t.head) box(run, run + t.head, y1 - UP - DOWN, y1, o0, o1);
    if (i) box(-t.tail, 0, y0 - UP - DOWN, y0, o0, o1);
    m.paint(t.frame);
    if (lod > 1) { band(m, e, S(0), y0, S(run), y1 - 0.3, 0.35, o1 - 0.05); continue; }
    for (const o of [p0, p1]) {
      band(m, e, S(0), y0 - 0.05, S(run), y1 - 0.25, 0.3, o);
      if (lod === 0) m.beam(at(e, S(0), y0 + 0.24, o), at(e, S(run), y1 + 0.04, o), 0.06);
    }
    m.paint(dim(t.frame, 0.85));
    if (lod) m.faceTo([at(e, S(0), y0 + 0.1, p0), at(e, S(run), y1, p0), at(e, S(run), y1, p1), at(e, S(0), y0 + 0.1, p1)], -e.tx * dir, 1, -e.tz * dir);
    else for (let steps = Math.max(8, Math.round(rise / (k.fine ? 0.2 : 0.3))), j = 0; j < steps; j++) {
      const u = (run * j) / steps, v = (run * (j + 1)) / steps, y = Y(v), [x, z] = ordered(S(u), S(v + 0.02));
      level(m, e, x, z, y, p0, p1, 1);
      if (k.fine) level(m, e, x, z, y - 0.01, p0, p1, -1);
      m.faceTo([at(e, S(u), y - 0.07, p0), at(e, S(u), y - 0.07, p1), at(e, S(u), y, p1), at(e, S(u), y, p0)], -e.tx * dir, 0, -e.tz * dir);
    }
    m.paint(t.frame);
    for (const o of [o0 + 0.06, o1 - 0.06]) {
      if (lod === 0) m.beam(at(e, S(0), y0 + 1.1, o), at(e, S(run), y1 + 1.02, o), 0.05);
      else { band(m, e, S(0), y0 + 1.02, S(run), y1 + 0.94, 0.1, o); band(m, e, S(0), y0 + 0.55, S(run), y1 + 0.5, 0.05, o); }
      const c = lod ? 3 : Math.round(run / (k.fine ? 0.3 : 0.5));
      for (let j = 0; j <= c; j++) { const u = (run * j) / c, w = lod || j % 4 === 0 ? 0.03 : 0.014; band(m, e, S(u) - w, Y(u) + 0.1, S(u) + w, Y(u) + 0.1, 0.94, o); }
    }
    if (t.head) landing(run, run + t.head, run + t.head - 0.05, y1);
    if (i) landing(-t.tail, 0, 0.05 - t.tail, y0);
    else drawPaving(m, b, lod);
  }
  m.paint(t.frame);
  for (const [u, top] of legs(t)) box(u - 0.06, u + 0.06, t.ground - 0.6, top, o1 - 0.13, o1 - 0.01, 3);
  if (t.gable) gableRoof(k, e, t.gable, o1, t.frame);
}

function gableRoof({ m, lod }: Shop, e: Edge, g: NonNullable<Stair['gable']>, o1: number, frame: Surf) {
  const { s0, s1, y, rise, out, back } = g, c = (s0 + s1) / 2, lip = 0.25, th = 0.14, edge = y - (lip * rise) / (c - s0);
  const P = (s: number, h: number, o: number) => at(e, s, h, o);
  for (const [s, sg] of [[s0 - lip, -1], [s1 + lip, 1]] as const) {
    const top = [P(s, edge + th, -back), P(s, edge + th, out), P(c, y + rise + th, out), P(c, y + rise + th, -back)];
    m.paint(g.top).faceTo(top, e.tx * sg * 0.3, 1, e.tz * sg * 0.3);
    m.paint(dim(g.face, 0.8)).faceTo(top.map((p): P3 => [p[0], p[1] - th, p[2]]), 0, -1, 0);
    m.paint(g.face).faceTo([top[1], top[2], P(c, y + rise, out), P(s, edge, out)], e.nx, 0, e.nz);
    m.faceTo([top[0], top[1], P(s, edge, out), P(s, edge, -back)], e.tx * sg, 0, e.tz * sg);
  }
  both(m.paint(g.face), [P(s0, y, o1), P(s1, y, o1), P(c, y + rise, o1)], e.nx, e.nz);
  if (lod > 1) return;
  m.paint(g.face).ebox(e, s0, s1, y - 0.18, y + 0.02, o1 - 0.16, o1 + 0.01);
  m.paint(frame);
  for (const s of [s0 + 0.07, s1 - 0.07]) m.ebox(e, s - 0.05, s + 0.05, y - 0.16, y, 0, o1 - 0.16, 3);
}

function blockStair(c: MeshBuf, e: Edge, t: Stair) {
  const S = (u: number) => t.foot + t.dir * u, y0 = t.levels[0], y1 = t.levels[1] + UP, lo = t.ground - 0.5;
  const A = S(0), B = S(t.run), { o0, o1 } = t;
  c.faceTo([at(e, A, y0, o0), at(e, B, y1, o0), at(e, B, y1, o1), at(e, A, y0, o1)], 0, 1, 0);
  for (const [o, sg] of [[o0, -1], [o1, 1]] as const) c.faceTo([at(e, A, lo, o), at(e, B, lo, o), at(e, B, y1, o), at(e, A, y0, o)], e.nx * sg, 0, e.nz * sg);
  c.faceTo([at(e, B, lo, o0), at(e, B, lo, o1), at(e, B, y1, o1), at(e, B, y1, o0)], e.tx * t.dir, 0, e.tz * t.dir);
  if (t.head) { const [a, b] = ordered(B, S(t.run + t.head)); c.ebox(e, a, b, y1 - UP - DOWN, y1, o0, o1); }
  for (const [u, top] of legs(t)) c.ebox(e, S(u) - 0.06, S(u) + 0.06, lo, Math.min(top, y1), o1 - 0.13, o1 - 0.01, 3);
}
