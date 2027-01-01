
import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import { CATALOG, knownKind, vocab, type ItemDef } from '../catalog.ts';
import { anchors, resolve, stamp, type FurnishOpts, type Item, type Npc } from '../furnish.ts';
import { branded } from '../gen/brands.ts';
import { curated } from '../gen/dining.ts';
import { opensUp } from '../gen/dining-reach.ts';
import { approach } from '../gen/ease-clear.ts';
import { foot, inwardOf, zoneOf } from '../gen/spacing.ts';
import { leavesOf } from '../gen/wayfinding.ts';
import { inPoly, inRect, inset, overlaps, rCenter, rd, rectOf, rw, segDist, type Rect } from '../geom.ts';
import { clearAt, sideOf, type Side } from '../looks/site.ts';
import { HALF, type Plan, type PRoom } from '../plan.ts';
import { sportOf } from '../sport.ts';
import { furnished } from './essentials-seen.ts';

export { foot };

export interface Repair { kinds: string[]; sets?: string[]; wants(plan: Plan, r: PRoom, items: Item[], o: FurnishOpts): boolean; mend(F: Fit): boolean }

const HOMES = new Set(['osm:way/245487839', 'osm:relation/1860883', 'osm:relation/12324536']);
const FIELDS = /^(court|pool_basin|ice_surface|track_surface|net_court|wall_court|pitch|ring_floor|bowling_pair|engine_truck|range_bay|wrestling_mat|prayer_rows|bay|backdrop|stage|parked_car)$/;

export const rawOf = (r: PRoom) => String(r.src.furnishingSet || r.src.kind || '').toLowerCase();
export const aboutOf = (r: PRoom) => `${r.src.name ?? ''} ${r.src.use ?? ''}`.toLowerCase();
export const listedIn = (r: PRoom) => (Array.isArray(r.src.furnishings) ? r.src.furnishings.map((f) => vocab(String(f?.item ?? ''))) : []);
export const lists = (r: PRoom, re: RegExp) => listedIn(r).some((w) => re.test(knownKind(w) ?? w));
export const namesOf = (i: Item) => `${i.src ?? ''} ${i.model ?? ''}`.toLowerCase();

function mendable(plan: Plan, r: PRoom, items: Item[], sets: string[] = []) {
  const s = r.src;
  if (s.home || Array.isArray(s.furniture) || (r.look?.set && !sets.includes(r.look.set)) || r.faces || branded(r) || curated(plan, r) || zoneOf(r) || sportOf(s, r.kind)) return false;
  if (s.space?.ceilingShape === 'open_air' || (s.space?.layout === 'open' && !s.space.derived)) return false;
  return !items.some((i) => FIELDS.test(i.kind) || !!(i as { fix?: unknown }).fix);
}

export function mendEssentials(q: Repair, plan: Plan, keep: XZ[]) {
  const s = furnished.get(plan);
  if (!s) return;
  const o = s.o, id = o.building ?? '';
  if (HOMES.has(id) || (id === 'osm:way/138519998' && plan.floor.level === 0) || plan.rooms.some((r) => r.src.home || r.kind === 'reserved')) return;
  const by = new Map<number, Item[]>();
  for (const r of plan.rooms) if (r.reached && q.kinds.includes(r.kind)) by.set(r.i, []);
  if (!by.size) return;
  for (const i of plan.items) by.get(i.room)?.push(i);
  const changed = new Map<number, { gone: Set<Item>; added: Item[] }>();
  let people: Npc[] | undefined;
  for (const [i, items] of by) {
    const r = plan.rooms[i];
    try {
      if (!q.wants(plan, r, items, o) || !mendable(plan, r, items, q.sets)) continue;
      people ??= s.npcs.flat();
      const F = new Fit(plan, r, items, keep, o, people.filter((n) => n.room === i));
      if (!q.mend(F)) F.reset();
      const c = F.result();
      if (c) changed.set(i, c);
    } catch (err) { console.warn(`[interiors] essentials of ${r.src.id}`, err); }
  }
  if (changed.size) apply(plan, changed, keep, people ?? []);
}

function apply(plan: Plan, changed: Map<number, { gone: Set<Item>; added: Item[] }>, keep: XZ[], people: Npc[]) {
  const was = plan.items, before = plan.reach, g = plan.grid;
  const relay = () => {
    const gone = new Set<Item>(), added: Item[] = [];
    for (const c of changed.values()) { for (const i of c.gone) gone.add(i); added.push(...c.added); }
    plan.items = [...was.filter((i) => !gone.has(i)), ...added];
    for (let k = 0; k < plan.block.length; k++) if (plan.block[k] === 2) plan.block[k] = 0;
    stamp(plan);
    return plan.flood(plan.starts());
  };
  const ways: number[] = [];
  const bare = new Uint8Array(g.n);
  for (let k = 0; k < g.n; k++) if (plan.cellRoom[k] >= 0 && plan.block[k] !== 1) bare[k] = 1;
  plan.reach = bare;
  try { for (const r of plan.rooms) if (r.reached) for (const p of anchors(plan, r, keep)) { const k = g.idx(p[0], p[1]); if (before[k]) ways.push(k); } } finally { plan.reach = before; }
  const count = (a: Uint8Array) => { const n = new Uint8Array(plan.rooms.length); for (let k = 0; k < a.length; k++) if (a[k]) n[plan.cellRoom[k]] = 1; return n; };
  const had = count(before);
  const cut = (a: Uint8Array) => ways.some((k) => !a[k]) || count(a).some((v, i) => had[i] && !v);
  let got = relay();
  if (cut(got)) {
    const all = [...changed];
    changed.clear();
    for (const [i, c] of all.slice(0, 8)) { changed.set(i, c); if (cut(relay())) changed.delete(i); }
    got = relay();
  }
  plan.reach = got;
  for (const [i, c] of changed) {
    const r = plan.rooms[i], m = rCenter(r.inner);
    r.spot = plan.spotNear(m[0], m[1], r.i, Math.max(rw(r.box), rd(r.box))) ?? r.spot;
    const taken = c.added.filter(occupies).map(foot), left = [...c.gone].filter((q) => q.seat);
    const free = c.added.filter((q) => q.seat);
    for (const n of people) {
      if (n.room !== i) continue;
      if (n.role === 'sit') {
        if (!left.some((q) => q.x === n.x && q.z === n.z)) continue;
        const q = free.pop();
        if (q) { n.x = q.x; n.z = q.z; n.yaw = q.yaw; }
      } else if (taken.some((q) => inRect(q, n.x, n.z, 0.25))) {
        const k = plan.nearest(n.x, n.z, 6, (k) => plan.cellRoom[k] === i && plan.free(k) && !!got[k] && plan.roomy(k, 0.3));
        if (k >= 0) [n.x, n.z] = plan.pt(k);
      }
    }
  }
}


const PAD = 0.3;
export const Q = Math.PI / 2;
export const dist = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const around = (p: XZ, m: number): Rect => ({ x0: p[0] - m, x1: p[0] + m, z0: p[1] - m, z1: p[1] + m });
export const occupies = (i: Item) => i.y < 0.5 && (i.solid || !!i.seat || (i.h > 0.3 && i.kind !== 'curtain'));
export const place = (i: Item, p: XZ, yaw: number): Item => ({ ...i, x: p[0], z: p[1], yaw });
export const ahead = (i: Item, a: number, s = 0): XZ => { const f = yawForward(i.yaw); return [i.x + f[0] * a - f[1] * s, i.z + f[1] * a + f[0] * s]; };
export const beside = (of: Item, i: Item, a: number, s: number, turn = 0) => place(i, ahead(of, a, s), of.yaw + turn);
export const frame = (i: Item, p: XZ): XZ => { const f = yawForward(i.yaw), x = p[0] - i.x, z = p[1] - i.z; return [x * f[0] + z * f[1], -x * f[1] + z * f[0]]; };
export const carried = (i: Item, was: Item, now: Item) => { const [a, s] = frame(was, [i.x, i.z]); return beside(now, i, a, s, i.yaw - was.yaw); };
export const gapTo = (i: Item, x: number, z: number) => { const [a, s] = frame(i, [x, z]); return Math.hypot(Math.max(0, Math.abs(a) - i.d / 2), Math.max(0, Math.abs(s) - i.w / 2)); };
const skew = (yaw: number) => { const f = yawForward(yaw); return Math.min(Math.abs(f[0]), Math.abs(f[1])) > 0.05; };
export function clash(a: Item, b: Item, give = 0.02) {
  if (Math.abs(a.x - b.x) > (a.w + a.d + b.w + b.d) / 2 || Math.abs(a.z - b.z) > (a.w + a.d + b.w + b.d) / 2) return false;
  if (!overlaps(inset(foot(a), give), foot(b))) return false;
  if (!skew(a.yaw) && !skew(b.yaw)) return true;
  for (const [p, q] of [[a, b], [b, a]]) {
    const [ca, cs] = frame(p, [q.x, q.z]), c = Math.abs(Math.cos(q.yaw - p.yaw)), s = Math.abs(Math.sin(q.yaw - p.yaw));
    if (Math.abs(ca) > p.d / 2 + (c * q.d + s * q.w) / 2 - give || Math.abs(cs) > p.w / 2 + (s * q.d + c * q.w) / 2 - give) return false;
  }
  return true;
}
function hits(i: Item, z: Rect) {
  if (!overlaps(z, foot(i))) return false;
  if (!skew(i.yaw)) return true;
  for (const a of [-0.95, -0.5, 0, 0.5, 0.95]) for (const s of [-0.95, -0.5, 0, 0.5, 0.95]) if (inRect(z, ...ahead(i, (a * i.d) / 2, (s * i.w) / 2))) return true;
  return false;
}


export function fromDef(r: PRoom, kind: string, src: string, def: ItemDef, model: string | undefined, tint: number): Item {
  const [w, h0, d] = def.size, h = Math.min(h0, r.h - 0.02), y = def.y ?? 0;
  return { kind, src, x: 0, z: 0, y, yaw: 0, w, h, d, solid: !def.ghost && h > 0.3 && y < 1 && !def.hang, tint, room: r.i, seat: def.seat, model, parts: def.parts };
}

export function stock(F: Fit, kind: string, smaller: string[] = []): Item[] {
  const { r, o } = F, out: Item[] = [];
  const via = listedIn(r).find((w) => w !== kind && knownKind(w) === kind && o.knows?.(w, r));
  const g = resolve(via ?? kind, o, r, kind);
  const usable = (d: ItemDef) => d.y === undefined && !d.hang && !d.parts && (!d.ghost || !!d.seat);
  if (usable(g.def)) out.push(fromDef(r, g.kind, g.src, g.def, g.model, F.tint));
  else out.push(fromDef(r, kind, kind, CATALOG[kind], undefined, F.tint));
  if (out[0].model) for (const id of smaller) {
    const m = o.modelOf?.(kind, id, r, 0);
    if (m?.key.startsWith(id + '|') && usable(m.def) && out.every((q) => m.def.size[0] * m.def.size[2] < q.w * q.d * 0.92)) out.push(fromDef(r, kind, kind, m.def, m.key, F.tint));
  }
  return out;
}

export function chairsAt(t: Item, c: Item, ends = false): Item[] {
  const out: Item[] = [], tuck = Math.min(0.12, c.d * 0.2), off = t.d / 2 + c.d / 2 - tuck;
  if (t.kind === 'round_table' || (Math.abs(t.w - t.d) < 0.12 && t.w > 1.2)) {
    const n = t.w > 1.5 ? 6 : 4;
    for (let k = 0; k < n; k++) out.push(beside(beside(t, t, 0, 0, (k * 2 * Math.PI) / n), c, off, 0, Math.PI));
    return out;
  }
  const n = Math.max(1, Math.min(6, Math.floor((t.w + 0.15) / Math.max(0.75, c.w + 0.08))));
  for (let k = 0; k < n; k++) for (const s of [1, -1]) out.push(beside(t, c, s * off, ((k + 0.5) / n - 0.5) * t.w, s > 0 ? Math.PI : 0));
  if (ends || t.w < 1.15) for (const s of [1, -1]) out.push(beside(t, c, 0, s * (t.w / 2 + c.d / 2 - tuck), s * Q));
  return out;
}


export interface Group { lead: Item; items: Item[]; cells: number[]; cost: number; fixed: boolean; gone?: boolean; fresh?: boolean }
export type Use = 'front' | 'any' | 'none';
export interface Spot { it: Item; cost: number; side?: Side }
export interface Hold { door: number; squeeze: number; front: number; pocket: number; inner: boolean; evict: boolean }
export interface With { need?: (i: Item) => Item[]; some?: (i: Item) => Item[]; least?: number;   each?: number; tries?: number;   air?: number }

export const LOOSE: Hold = { door: 1.3, squeeze: -0.1, front: 0.8, pocket: 2.2, inner: true, evict: false };
export const MID: Hold = { door: 1.15, squeeze: 0.05, front: 0.6, pocket: 2.4, inner: true, evict: true };
export const SPARE: Hold = { ...MID, evict: false, front: 0.5 };
export const TIGHT: Hold = { door: 1.0, squeeze: 0.15, front: 0.45, pocket: 6, inner: false, evict: true };

const FIXED = /^(pillar|column|fireplace|piano|reception|counter|kitchen_counter|stove|partition|bed|twin_bed|toilet|stall|stacks|instructor|lectern|cubicle)$/;
function price(i: Item, copies: number): number {
  const k = i.kind;
  if (/^(plant|trash|lamp|crates|nightstand|coffee_table)$/.test(k)) return 0.8;
  if (i.parts || k === 'custom' || i.w * i.d > 6 || FIXED.test(k)) return Infinity;
  if (i.seat) return 1.5;
  if (/^(desk|table|conference_table|reading_table)$/.test(k)) return copies > 1 ? 2.5 : 4;
  if (/^(bathtub|shower|sink|vanity|tv)$/.test(k)) return 5;
  return copies > 1 ? 1.5 : 2.5;
}
const PICTURE = /^(poster|art)$/;

export class Fit {
  plan: Plan; r: PRoom; o: FurnishOpts; tint: number; items: Item[];
  groups: Group[] = [];
  hung: Item[] = [];
  rugs: Item[] = [];
  lost: Item[] = []; added: Item[] = []; owed: Group[] = [];
  sides: Side[];
  doors: XZ[];
  hold: Hold = LOOSE;
  private hard: Rect[] = [];
  private zones: Rect[] = [];
  private inner: Rect; private boxy: boolean;
  private i0: number; private j0: number; private W: number; private H: number;
  private open: Uint8Array; private lane: Uint8Array; private cov: Int16Array; private mark: Int32Array; private queue: Int32Array;
  private tick = 0;
  private goals: number[] = []; private steps: number[][] = [];
  private was = 0; private area: number;
  private kept: number[][] = [];
  private shade = new Set<Item>();
  private watched: boolean;

  constructor(plan: Plan, r: PRoom, items: Item[], keep: XZ[], o: FurnishOpts, npcs: Npc[]) {
    this.plan = plan; this.r = r; this.o = o; this.items = items;
    this.watched = opensUp(plan, r);
    this.tint = items.find((i) => i.kind !== 'mat')?.tint ?? r.i;
    this.inner = inset(r.inner, 0.04);
    this.boxy = r.poly.length === 1 && r.poly[0].length === 4 && rw(r.inner) * rd(r.inner) > r.area * 0.97;
    this.sides = [...new Set(r.walls)].filter((w) => w.len >= 0.8).map((w) => sideOf(r, w));
    this.doors = r.doors.filter((d) => d.kind !== 'window').map((d) => d.at);

    const g = plan.grid;
    this.area = g.cell * g.cell;
    this.i0 = Math.max(0, g.ci(r.box.x0) - 2); this.j0 = Math.max(0, g.cj(r.box.z0) - 2);
    this.W = Math.min(g.w - 1, g.ci(r.box.x1) + 2) - this.i0 + 1; this.H = Math.min(g.h - 1, g.cj(r.box.z1) + 2) - this.j0 + 1;
    const n = this.W * this.H;
    this.open = new Uint8Array(n); this.lane = new Uint8Array(n); this.cov = new Int16Array(n); this.mark = new Int32Array(n); this.queue = new Int32Array(n);
    const bare = new Uint8Array(g.n), crossings: XZ[] = [];
    for (let m = 0; m < n; m++) {
      const k = this.glob(m);
      if (plan.cellRoom[k] !== r.i || plan.block[k] === 1) continue;
      this.open[m] = 1; bare[k] = 1;
      if (plan.lanes.has(k) && r.doors.some((d) => Math.hypot(d.at[0] - g.cx(k), d.at[1] - g.cz(k)) < d.gap + 1)) this.lane[m] = 1;
      if (plan.reach[k] && [k + 1, k - 1, k + g.w, k - g.w].some((q) => plan.reach[q] && plan.cellRoom[q] !== r.i)) {
        const p = plan.pt(k);
        if (!r.doors.some((d) => dist(d.at, p) < Math.min(d.w, 3) / 2 + d.gap + 0.8) && !crossings.some((c) => dist(c, p) < 2.5)) crossings.push(p);
      }
    }
    const edge = inset(r.box, -1);
    for (const i of plan.items) if (i.solid && i.room !== r.i && inRect(edge, i.x, i.z, Math.max(i.w, i.d) / 2)) this.cover(this.cells(i), 1);

    const reach = plan.reach;
    let ways: XZ[];
    plan.reach = bare;
    try { ways = anchors(plan, r, keep); } finally { plan.reach = reach; }
    const goal = (p: XZ) => { const m = this.loc(...p); if (m >= 0 && this.open[m] && !this.goals.includes(m)) this.goals.push(m); };
    ways.forEach(goal);
    for (const k of plan.starts()) if (k >= 0 && plan.cellRoom[k] === r.i) { goal(plan.pt(k)); this.hard.push(around(plan.pt(k), 0.4)); }
    for (const p of crossings.slice(0, 12)) { goal(p); this.hard.push(around(p, 0.5)); }
    for (const d of r.doors) {
      if (d.a === r.i) for (const l of leavesOf(plan, d)) this.hard.push(inset(rectOf([l.a, l.b]), -0.1));
      if (d.kind === 'window' || (d.kind === 'open' && d.w > 4)) continue;
      const c: number[] = [], nn = inwardOf(d, r.i);
      g.forRect(approach(d, r.i, d.gap + 1.8, 0.1, 2.4), (k) => {
        const m = this.loc(g.cx(k), g.cz(k));
        if (m >= 0 && this.open[m] && (g.cx(k) - d.at[0]) * nn[0] + (g.cz(k) - d.at[1]) * nn[1] > d.gap * 0.5 + 0.8) c.push(m);
      });
      if (c.length * this.area >= 0.6) this.steps.push(c);
    }
    for (const p of ways) this.hard.push(around(p, 0.2));
    for (const p of keep) if (plan.roomAt(p[0], p[1]) === r.i) this.hard.push(around(p, 0.7));
    for (const e of plan.exits) {
      if (e.door.a === r.i) this.hard.push(around(e.spot, r.area < 20 ? 0.5 : 0.8));
      if (e.land && plan.roomAt(e.land[0], e.land[1]) === r.i) this.hard.push(around(e.land, 1.1));
    }
    for (const l of plan.links) if (l.room === r.i) this.hard.push(around(l.spot, 0.7), around(l.at, 0.8));
    for (const d of plan.doors) if (d.kind !== 'open' && d.w <= 4 && !r.doors.includes(d) && inRect(r.box, d.at[0], d.at[1], 0.8)) this.hard.push(foot({ x: d.at[0], z: d.at[1], yaw: yawFromDir(...d.n), w: d.w, d: 1.5 }));
    for (const q of npcs) if (q.role === 'staff') this.hard.push(around([q.x, q.z], 0.4));
    this.gather(items);
    this.refresh();
    this.holds(LOOSE);
  }

  private glob(m: number) { return (this.j0 + Math.floor(m / this.W)) * this.plan.grid.w + this.i0 + (m % this.W); }
  private loc(x: number, z: number) {
    const i = this.plan.grid.ci(x) - this.i0, j = this.plan.grid.cj(z) - this.j0;
    return i < 0 || j < 0 || i >= this.W || j >= this.H ? -1 : j * this.W + i;
  }
  private cells(i: Item) {
    const out: number[] = [];
    if (!i.solid) return out;
    const g = this.plan.grid, q = inset(foot(i), -PAD);
    const a0 = Math.max(0, g.ci(q.x0) - this.i0), a1 = Math.min(this.W - 1, g.ci(q.x1) - this.i0), b0 = Math.max(0, g.cj(q.z0) - this.j0), b1 = Math.min(this.H - 1, g.cj(q.z1) - this.j0);
    for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) { const m = b * this.W + a; if (this.open[m] && !this.lane[m]) out.push(m); }
    return out;
  }
  private cover(c: number[], d: number) { for (const m of c) this.cov[m] += d; }

  private gather(items: Item[]) {
    const copies = new Map<string, number>(), floor = items.filter(occupies);
    for (const i of floor) copies.set(i.kind, (copies.get(i.kind) ?? 0) + 1);
    const make = (i: Item): Group => {
      const cost = price(i, copies.get(i.kind) ?? 1), g: Group = { lead: i, items: [i], cells: this.cells(i), cost, fixed: cost === Infinity };
      this.groups.push(g); this.cover(g.cells, 1);
      return g;
    };
    const chair = (i: Item) => /^(chair|office_chair|stool)$/.test(i.kind);
    for (const i of floor) if (!chair(i)) make(i);
    for (const c of floor.filter(chair)) {
      const [x, z] = ahead(c, c.d / 2 + 0.25), host = this.groups.find((g) => /desk|table|bench/.test(g.lead.kind) && gapTo(g.lead, x, z) < 0.3);
      if (host) { host.items.push(c); const more = this.cells(c); host.cells.push(...more); this.cover(more, 1); } else make(c);
    }
    for (const i of items) {
      if (occupies(i)) continue;
      if (i.kind === 'rug') { this.rugs.push(i); continue; }
      if (i.y < 0.2 || i.y > 2.2 || CATALOG[i.kind]?.hang || i.ownLamp) continue;
      const top = i.y > 0.3 && (i.kind === 'computer' || (i.d > 0.12 && i.h < 0.9 && !/mirror|tv|shelf|bookcase|cabinet|board/.test(namesOf(i) + i.kind)));
      const host = top ? this.groups.find((g) => i.y <= g.lead.h + 0.15 && gapTo(g.lead, i.x, i.z) < 0.05) : undefined;
      if (host) host.items.push(i); else this.hung.push(i);
    }
  }

  private walk() {
    const t = ++this.tick, { mark, queue, W, open, cov } = this, n = open.length;
    if (!this.goals.length) return 0;
    let h = 0, len = 0;
    const s = this.goals[0];
    if (cov[s] > 0) return 0;
    mark[s] = t; queue[len++] = s;
    const go = (m: number) => { if (open[m] && cov[m] <= 0 && mark[m] !== t) { mark[m] = t; queue[len++] = m; } };
    while (h < len) {
      const m = queue[h++], x = m % W;
      if (x > 0) go(m - 1);
      if (x < W - 1) go(m + 1);
      if (m >= W) go(m - W);
      if (m + W < n) go(m + W);
    }
    return len;
  }
  private reached(m: number) { return m >= 0 && this.mark[m] === this.tick; }
  refresh() {
    if (!this.goals.length) {
      const m = this.loc(...this.r.spot);
      const k = this.open.findIndex((v, q) => !!v && this.cov[q] <= 0 && !!this.plan.reach[this.glob(q)]);
      if (m >= 0 && this.open[m] && this.cov[m] <= 0) this.goals.push(m); else if (k >= 0) this.goals.push(k); else return;
    }
    if (this.cov[this.goals[0]] > 0) this.goals = this.goals.filter((m) => this.cov[m] <= 0);
    this.was = this.walk();
    this.goals = this.goals.filter((m) => this.reached(m));
    this.kept = this.steps.filter((c) => c.some((m) => this.reached(m)));
  }
  holds(h: Hold) {
    this.hold = this.watched ? h : { ...h, inner: false };
    this.zones = [...this.hard, ...this.r.doors.filter((d) => d.kind !== 'window').map((d) => approach(d, this.r.i, d.gap + (d.kind === 'open' ? h.door * 0.6 : h.door), d.kind === 'open' ? 0.25 : h.squeeze, 3))];
  }

  inside(i: Item, give = 0.05) {
    const hw = i.w / 2 - give, hd = i.d / 2 - give;
    for (const a of [-1, 0, 1]) for (const s of [-1, 0, 1]) {
      if (!a && !s) continue;
      const [x, z] = ahead(i, a * hd, s * hw);
      if (!inRect(this.inner, x, z) && (this.boxy ? !inRect(this.r.inner, x, z, 0.02) : !inPoly(this.r.poly, x, z))) return false;
    }
    if (this.boxy) return true;
    for (const ring of this.r.poly) for (const p of ring) { const [a, s] = frame(i, p); if (Math.abs(a) < i.d / 2 - 0.12 && Math.abs(s) < i.w / 2 - 0.12) return false; }
    return true;
  }

  clear(i: Item) {
    if (this.zones.some((z) => hits(i, z))) return false;
    if (i.h > 1.25 && this.hung.some((h) => h.y < i.h - 0.15 && !PICTURE.test(h.kind) && clash(h, i, -0.05))) return false;
    return this.inside(i);
  }

  private inWay(its: Item[], zone?: Item): Group[] | null {
    const out: Group[] = [];
    for (const g of this.groups) {
      if (g.gone) continue;
      if (!g.items.some((o) => occupies(o) && (its.some((i) => occupies(i) && clash(i, o, 0)) || (zone && clash(zone, o, 0.05))))) continue;
      if (!this.hold.evict || g.fixed || g.fresh) return null;
      out.push(g);
    }
    return out;
  }

  walls(t: Item, how: 'back' | 'side', rate: (s: Spot, at: number, run: [number, number]) => number, off = 0.04): Spot[] {
    const out: Spot[] = [], along = how === 'back' ? t.w : t.d, deep = how === 'back' ? t.d : t.w;
    const step = along > 1.5 ? 0.25 : 0.2;
    for (const s of this.sides) {
      const runs = s.w.cuts.length ? this.plan.solids(s.w) : [[0, s.len] as [number, number]];
      const yaw = yawFromDir(s.n[0], s.n[1]), f = yawForward(yaw + Q), onward = f[0] * s.w.dx + f[1] * s.w.dz > 0 ? Q : -Q;
      for (const run of runs) {
        const lo = run[0] + along / 2 + (run[0] > 0 ? 0.05 : HALF + 0.02), hi = run[1] - along / 2 - (run[1] < s.len ? 0.05 : HALF + 0.02);
        if (hi < lo) continue;
        const n = Math.min(40, Math.max(1, Math.ceil((hi - lo) / step)));
        for (let k = 0; k <= (hi - lo < 0.02 ? 0 : n); k++) {
          const at = lo + ((hi - lo) * k) / n, c = s.at(at, deep / 2 + off), first = at - run[0] < run[1] - at ? onward : -onward;
          for (const turn of how === 'back' ? [0] : [first, -first]) {
            const spot: Spot = { it: place(t, c, yaw + turn), cost: 0, side: s };
            spot.cost = rate(spot, at, run) + (how === 'side' && turn !== first ? 0.6 : 0);
            out.push(spot);
          }
        }
      }
    }
    return out;
  }

  floor(t: Item, near: XZ = rCenter(this.r.inner), margin = 0.6): Spot[] {
    const b = this.r.inner, out: Spot[] = [], W = rw(b) - 2 * margin, D = rd(b) - 2 * margin;
    if (W < 0.5 || D < 0.5) return out;
    const step = Math.max(0.35, Math.sqrt((W * D) / 160)), nx = Math.max(1, Math.floor(W / step)), nz = Math.max(1, Math.floor(D / step));
    const alongX = rw(b) >= rd(b);
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
      const p: XZ = [b.x0 + margin + (W * i) / nx, b.z0 + margin + (D * j) / nz];
      for (const yaw of [0, Q]) out.push({ it: place(t, p, yaw), cost: dist(p, near) * 0.4 + ((yaw === 0) === alongX ? 0 : 0.8) });
    }
    return out;
  }

  facing(i: Item, most = 4) {
    let d = 0.2;
    while (d < most) { const [x, z] = ahead(i, i.d / 2 + d); if (!inPoly(this.r.poly, x, z)) return d - 0.2; d += 0.2; }
    return d;
  }
  nearDoor(i: Item) { return this.doors.reduce((m, d) => Math.min(m, Math.hypot(d[0] - i.x, d[1] - i.z)), 8); }
  private along(s: Spot) { const w = s.side!.w, f = yawForward(s.it.yaw); return Math.abs(f[0] * w.dx + f[1] * w.dz) > 0.7 ? s.it.d : s.it.w; }
  lit(s: Spot) {
    if (!s.side?.w.cuts.length) return false;
    const w = s.side.w, t = segDist(s.it.x, s.it.z, w.a, w.b).t * w.len;
    return !clearAt(w, t, Math.max(0.1, this.along(s) / 2 - 0.05), 0, Math.max(s.it.h, 1.2));
  }
  fromEnd(s: Spot, t: number, run: [number, number]) { const half = this.along(s) / 2; return Math.min(t - half - run[0], run[1] - t - half); }

  take(spots: Spot[], use: Use, w: With = {}): Group | null {
    const H = this.hold, ranked: { s: Spot; give: Group[]; its: Item[]; c: number }[] = [];
    const order = spots.filter((s) => Number.isFinite(s.cost)).sort((a, b) => a.cost - b.cost);
    for (const s of order) {
      if (ranked.length >= 60 && s.cost > ranked[59].c + 2) break;
      if (!this.clear(s.it)) continue;
      const its = [s.it, ...(w.need?.(s.it) ?? [])];
      if (!its.every((i, n) => !n || !occupies(i) || this.clear(i))) continue;
      let zone: Item | undefined;
      if (use === 'front') {
        zone = { ...beside(s.it, s.it, s.it.d / 2 + H.front / 2, 0), w: Math.max(0.3, s.it.w * 0.6), d: H.front };
        if (!this.inside(zone, 0.02)) continue;
      }
      const give = this.inWay(its, zone);
      if (!give) continue;
      if (w.air && !this.free({ ...s.it, w: s.it.w + 2 * w.air, d: s.it.d + 2 * w.air }, give)) continue;
      let bonus = 0;
      if (w.some) {
        const all = w.some(s.it), got = all.filter((i) => this.clear(i) && this.free(i, give));
        if (got.length < (w.least ?? 1)) continue;
        if (w.each && [1, -1].some((k) => got.filter((i) => frame(s.it, [i.x, i.z])[0] * k > s.it.d / 2).length < w.each!)) continue;
        its.push(...got);
        bonus = (got.length / Math.max(1, all.length)) * 1.5;
      }
      ranked.push({ s, give, its, c: s.cost + give.reduce((n, g) => n + g.cost, 0) - bonus });
    }
    ranked.sort((a, b) => a.c - b.c);
    for (const { s, give, its } of ranked.slice(0, w.tries ?? 120)) {
      const cells = its.flatMap((i) => this.cells(i));
      if (!this.passable(cells, give, its, use)) continue;
      for (const g of give) { this.drop(g); this.owed.push(g); }
      const g: Group = { lead: s.it, items: its, cells, cost: Infinity, fixed: true, fresh: true };
      this.groups.push(g); this.cover(cells, 1); this.added.push(...its);
      for (const i of its) if (i.y < 0.2) this.unhang(i);
      this.refresh();
      return g;
    }
    return null;
  }

  private passable(cells: number[], give: Group[], its: Item[], use: Use) {
    if (!this.goals.length) return true;
    const H = this.hold;
    for (const g of give) this.cover(g.cells, -1);
    const before = give.length ? this.walk() : this.was;
    this.cover(cells, 1);
    const now = this.walk();
    let ok = now > 0 && this.goals.every((m) => this.reached(m));
    if (ok && H.inner) ok = this.kept.every((c) => c.some((m) => this.reached(m)));
    if (ok) {
      let took = 0;
      for (const m of cells) if (this.cov[m] === 1) took++;
      ok = (before - now - took) * this.area < H.pocket;
    }
    if (ok && H.pocket < 5 && use !== 'none') {
      const i = its[0], e = 0.75;
      const pts = use === 'front' ? [ahead(i, i.d / 2 + e), ahead(i, i.d / 2 + e, i.w / 3), ahead(i, i.d / 2 + e, -i.w / 3)]
        : [ahead(i, i.d / 2 + e), ahead(i, -i.d / 2 - e), ahead(i, 0.3, i.w / 2 + e), ahead(i, 0.3, -i.w / 2 - e), ahead(i, -0.4, i.w / 2 + e), ahead(i, -0.4, -i.w / 2 - e)];
      ok = pts.some(([x, z]) => this.reached(this.loc(x, z)));
    }
    this.cover(cells, -1);
    for (const g of give) this.cover(g.cells, 1);
    return ok;
  }

  private unhang(i: Item) {
    if (i.h < 1.3) return;
    const off = this.hung.filter((h) => h.y < i.h - 0.1 && PICTURE.test(h.kind) && clash(h, i, -0.08));
    if (off.length) { for (const h of off) this.shade.add(h); this.lost.push(...off); this.hung = this.hung.filter((h) => !off.includes(h)); }
  }
  lay(i: Item) {
    if (!this.inside(i, 0.1)) return false;
    this.added.push(i);
    if (occupies(i)) this.groups.push({ lead: i, items: [i], cells: [], cost: Infinity, fixed: true, fresh: true });
    return true;
  }

  drop(g: Group) { if (g.gone) return; g.gone = true; this.cover(g.cells, -1); this.lost.push(...g.items); }
  restore(g: Group) { if (!g.gone) return; g.gone = false; this.cover(g.cells, 1); this.lost = this.lost.filter((i) => !g.items.includes(i)); }
  has(re: RegExp) { return this.groups.find((g) => !g.gone && re.test(g.lead.kind)); }
  free(i: Item, but: Group[] = []) { return this.groups.every((g) => g.gone || but.includes(g) || g.items.every((o) => !occupies(o) || !clash(i, o, 0.02))); }

  rehouse() {
    const was = this.hold;
    this.holds(SPARE);
    for (const [lead, ...rest] of this.owed.splice(0).sort((a, b) => b.cost - a.cost).map((g) => g.items)) {
      if (lead.kind === 'coffee_table' || lead.kind === 'nightstand' || lead.seat) continue;
      const spots = this.walls(lead, 'back', (s) => (lead.h > 1.25 && !/^(plant|lamp)$/.test(lead.kind) && this.lit(s) ? Infinity : Math.hypot(s.it.x - lead.x, s.it.z - lead.z) * 0.3));
      this.take(spots.filter((q) => Number.isFinite(q.cost) && this.free(q.it)), rest.some(occupies) ? 'any' : 'front', { need: (at) => rest.map((i) => carried(i, lead, at)), tries: 30 });
    }
    this.holds(was);
  }
  reset() {
    this.groups = this.groups.filter((g) => !g.fresh);
    this.added = []; this.owed = [];
    this.hung.push(...this.lost.filter((i) => this.shade.has(i)));
    this.lost = [];
    for (const g of this.groups) { if (g.gone) g.gone = false; else this.cover(g.cells, -1); this.cover(g.cells, 1); }
    this.refresh();
  }
  result() {
    const fresh = new Set(this.added), gone = new Set(this.lost);
    const added = this.added.filter((i) => !gone.has(i));
    for (const i of fresh) gone.delete(i);
    return gone.size || added.length ? { gone, added } : null;
  }
}

export function attempt(F: Fit, order: [Hold, Item[]][], spots: (t: Item) => Spot[], use: Use, w: With = {}) {
  const memo = new Map<Item, Spot[]>();
  for (const [h, kinds] of order) {
    if (!kinds.length) continue;
    F.holds(h);
    const all = kinds.flatMap((t, k) => {
      let s = memo.get(t);
      if (!s) memo.set(t, (s = spots(t).filter((q) => Number.isFinite(q.cost) && F.inside(q.it))));
      return k ? s.map((q) => ({ ...q, cost: q.cost + k * 1.5 })) : s;
    });
    const g = F.take(all, use, w);
    if (g) return g;
  }
  return null;
}
