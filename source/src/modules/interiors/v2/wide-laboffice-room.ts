import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import { makeRng } from '../../../core/load.ts';
import type { Item, Npc } from '../furnish.ts';
import { partOf } from '../gen/apartments.ts';
import { branded } from '../gen/brands.ts';
import { curated } from '../gen/dining.ts';
import { approach, clearApproaches } from '../gen/ease-clear.ts';
import { inwardOf, zoneOf } from '../gen/spacing.ts';
import { clamp, inPoly, overlaps, rCenter, rd, rw } from '../geom.ts';
import { wayIn } from '../looks/site.ts';
import type { Choice } from '../match.ts';
import type { Cut, Plan, PRoom } from '../plan.ts';
import { claimedBy } from './claimed.ts';
import { leavesAt } from './doors-leaves.ts';
import { B, Ground, PI, Q, Stock, covered, dist, doomed, foot, group, stands, type Bit, type Group, type Put, type Where } from './fill-floor.ts';
import type { Floor, Laid } from './pass.ts';
import { beside, clash, gapTo, within } from './props-fit.ts';
import { about } from './sense-rooms.ts';
import { FIELDS, fieldOf, type Field, type FieldId, type Gear } from './wide-laboffice-fields.ts';
import { SIZE, type Sheet } from './wide-laboffice-paint.ts';

export const TAG = 'laboffice:';
const OLD = 'ruleoffice:';
const OTHER = /copy|mail room|workroom|work room|print room|storage|closet|vacant|for lease|unoccupied|unfurnished|empty|control room|recording|broadcast|booth|phone room|interview|interrogat|reception|lobby|waiting|corridor|hallway|vestibule|kitchen|break|lounge|lactation|server|equipment|undocumented|unknown use|exhibit|gallery|exam|treatment|prayer|observation|prep room|shipping|former east transit room/;
const KINDS = /^(desk|computer|office_chair|chair|bookshelf|cabinet|art|plant|whiteboard|chalkboard|board|printer|mat|rug|sofa|armchair|table|cafe_table|coffee_table|shelf|piano|easel|display_case|lamp|trash|custom)$/;
const HUNG = /^(art|whiteboard|chalkboard|board|poster)$/;
const TOPS = /^(desk|table|cafe_table)$/;

export const idOf = (i: Item) => (i.model ? i.model.split('|')[0].replace(/^furn_/, '') : '');
const isHung = (i: Item) => HUNG.test(i.kind) || (i.kind === 'custom' && !i.model && i.y > 0.6 && i.d < 0.15);
const isCue = (i: Item) => !i.model && !!i.src?.startsWith(TAG) && !i.src.startsWith(`${TAG}degree`);
const body = (i: Item) => i.y < 0.3 && i.h > 0.2 && (i.solid || !!i.seat);
const at = (i: { x: number; z: number }): XZ => [i.x, i.z];
const dot = (a: XZ, b: XZ) => a[0] * b[0] + a[1] * b[1];
const rests = (host: Item, i: Item) => i !== host && !i.solid && i.y > 0.3 && i.y < host.h + 0.12 && !isHung(i) && gapTo(host, i.x, i.z) === 0;
const slab = (i: Item, fwd: number, w: number, d: number) => { const [x, z] = beside(i, 0, fwd); return { x, z, yaw: i.yaw, w, d }; };

export class Shelf {
  f: Floor; S: Stock; seed: number;
  private memo = new Map<string, Item | null>();
  private cost = new Map<string, number>();
  constructor(f: Floor) { this.f = f; this.S = new Stock(f, [], 1e9); this.seed = Math.floor(makeRng(31, `laboffice:${f.b.id}`)() * 1000); }
  get(kind: string, name: string): Item | null {
    const id = `furn_${name}`, key = `${kind}|${id}`;
    let it = this.memo.get(key);
    if (it !== undefined) return it;
    const m = this.f.exact(id, kind) as (NonNullable<ReturnType<Floor['exact']>> & Partial<Choice>) | null;
    it = null;
    if (m && !m.def.parts && !m.def.hang) {
      const [w, h, d] = m.def.size, y = m.def.y ?? 0;
      it = { kind, src: id, x: 0, z: 0, y, yaw: 0, w, h, d, solid: !m.def.ghost && h > 0.3 && y < 1, tint: 0, room: 0, seat: m.def.seat, model: m.key };
      this.cost.set(m.key, m.e?.lods?.[0]?.triangles ?? 5000);
    }
    this.memo.set(key, it);
    return it;
  }
  like(i: Item | undefined, kind: string, fallback: string): Item | null {
    return (i?.model && i.kind === kind ? this.get(kind, idOf(i)) : null) ?? this.get(kind, fallback);
  }
  price(i: Item) {
    if (!i.model) return 0;
    if (!this.cost.has(i.model)) { const m = this.f.exact(i.model.split('|')[0], i.kind) as Partial<Choice> | null; this.cost.set(i.model, m?.e?.lods?.[0]?.triangles ?? 5000); }
    return this.cost.get(i.model)!;
  }
}
const shelves = new WeakMap<Plan, Shelf>();
const shelfOf = (f: Floor) => { let s = shelves.get(f.plan); if (!s) shelves.set(f.plan, (s = new Shelf(f))); return s; };

interface Run { o: XZ; u: XZ; n: XZ; len: number; cuts: Cut[] }
function runsOf(r: PRoom): Run[] {
  const runs: Run[] = [];
  for (const w of r.walls) {
    const sg = w.left === r.i ? 1 : -1, off = w.left < 0 || w.right < 0 ? 0 : 0.08;
    const n: XZ = [-w.dz * sg, w.dx * sg], u: XZ = [w.dx * sg, w.dz * sg], s = sg > 0 ? w.a : w.b;
    let cur: Run = { o: [s[0] + n[0] * off, s[1] + n[1] * off], u, n, len: w.len, cuts: w.cuts.map((c) => (sg > 0 ? c : { ...c, t0: w.len - c.t1, t1: w.len - c.t0 })) };
    for (let i = runs.length - 1; i >= 0; i--) {
      const q = runs[i];
      if (dot(q.n, cur.n) < 0.9999 || Math.abs(ahead(q, cur.o)) > 0.01) continue;
      const t = along(q, cur.o);
      if (t > q.len + 0.02 || t + cur.len < -0.02) continue;
      const [a, b, k] = t >= 0 ? [q, cur, t] : [cur, q, -t];
      cur = { ...a, len: Math.max(a.len, k + b.len), cuts: [...a.cuts, ...b.cuts.map((c) => ({ ...c, t0: c.t0 + k, t1: c.t1 + k }))] };
      runs.splice(i, 1);
    }
    runs.push(cur);
  }
  return runs;
}
const along = (q: Run, p: XZ) => (p[0] - q.o[0]) * q.u[0] + (p[1] - q.o[1]) * q.u[1];
const ahead = (q: Run, p: XZ) => (p[0] - q.o[0]) * q.n[0] + (p[1] - q.o[1]) * q.n[1];
const onRun = (q: Run, t: number, o: number): XZ => [q.o[0] + q.u[0] * t + q.n[0] * o, q.o[1] + q.u[1] * t + q.n[1] * o];
const runOf = (runs: Run[], i: Item) => { const f = yawForward(i.yaw); return runs.find((q) => { const t = along(q, at(i)), o = ahead(q, at(i)); return dot(q.n, f) > 0.98 && o > -0.1 && o < 0.4 && t > 0 && t < q.len; }); };

function leavesIn(plan: Plan, r: PRoom, items: Item[]) {
  const was = plan.items;
  plan.items = items;
  try {
    return r.doors.flatMap((d) => (d.a === r.i ? leavesAt(plan, d) ?? [] : [])).map((l) => ({
      x: (l.a[0] + l.b[0]) / 2, z: (l.a[1] + l.b[1]) / 2, yaw: yawFromDir(l.b[0] - l.a[0], l.b[1] - l.a[1]), w: 0.3, d: l.len + 0.3,
    }));
  } finally { plan.items = was; }
}

interface Station { d: Item; s: number; pc?: Item; own?: Item; guests: Item[] }
function stations(items: Item[]): Station[] {
  return items.filter((i) => i.kind === 'desk' && i.y < 0.3).map((d) => {
    const pc = items.find((i) => i.kind === 'computer' && rests(d, i));
    const s = pc && Math.cos(pc.yaw - d.yaw) < 0 ? -1 : 1;
    const near = items.filter((c) => c.seat && c.y < 0.3 && c.w < 1 && gapTo(d, c.x, c.z) < 0.6 && Math.cos(c.yaw - d.yaw) * s < -0.7);
    const own = near.filter((c) => { const [u, v] = within(d, c.x, c.z); return v * s > 0 && Math.abs(u) < d.w / 2; }).sort((a, b) => gapTo(d, a.x, a.z) - gapTo(d, b.x, b.z))[0];
    const guests = items.filter((c) => c !== own && c.kind === 'chair' && gapTo(d, c.x, c.z) < 0.65 && faces(c, d));
    return { d, s, pc, own, guests };
  });
}
const faces = (c: Item, t: Item) => gapTo(t, ...beside(c, 0, 0.6)) < 0.3;
const hostOf = (c: Item, items: Item[]) => items.find((t) => TOPS.test(t.kind) && t.y < 0.3 && gapTo(t, c.x, c.z) < 0.7 && faces(c, t));

function jammed(i: Item, items: Item[], depth = 0.4) {
  const q = slab(i, i.d / 2 + depth / 2, i.w * 0.8, depth);
  return items.some((o) => o !== i && body(o) && (o.kind === 'desk' || (o.seat && !!hostOf(o, items)) || (o.kind === 'cabinet' || o.kind === 'table')) && clash(q, o, 0.03));
}
const storage = (i: Item) => (i.kind === 'cabinet' || i.kind === 'bookshelf') && i.y < 0.3 && i.solid;
function hidden(a: Item, items: Item[], pad = 0) {
  const q = slab(a, 0.3, a.w + pad, 0.65);
  return items.some((o) => o !== a && !o.seat && o.h > 0.1 && o.y + o.h > a.y + 0.06 && o.y < a.y + a.h && clash(q, o, 0.04));
}

function crowded(a: Item, items: Item[]) {
  const q = slab(a, 0.3, a.w + 0.1, 0.65);
  return items.some((o) => o !== a && !o.seat && o.h > 0.1 && o.y < a.y + a.h && o.y + o.h + (o.kind === 'cabinet' ? 0.32 : 0) > a.y - 0.06 && clash(q, o, 0.04));
}

export type Lack = 'desk' | 'chair' | 'computer' | 'jammed' | 'hidden' | 'cue' | 'sparse';
export function lacks(r: PRoom, items: Item[]): Lack[] {
  const out = new Set<Lack>(), st = stations(items);
  if (!st.length) out.add('desk');
  for (const q of st) { if (!q.own) out.add('chair'); if (!q.pc && !/workstation/.test(idOf(q.d))) out.add('computer'); }
  if (items.some((i) => i.kind === 'cabinet' && storage(i) && jammed(i, items, 0.3))) out.add('jammed');
  if (items.some((i) => isHung(i) && hidden(i, items))) out.add('hidden');
  if (!items.some(isCue)) out.add('cue');
  if (r.area >= 24 && covered(items) / r.area < 0.1) out.add('sparse');
  return [...out];
}

export function eligible(f: Floor, r: PRoom, items: Item[]) {
  const s = r.src;
  if (f.use === 'academic' || r.kind !== 'office' || r.area < 6 || r.area > 100 || r.h < 2.4) return false;
  if (f.L.provenance?.status === 'verified' || String(s.kind).toLowerCase() !== 'office' || s.furnishingSet || s.home || s.unit || s.space || Array.isArray(s.furniture)) return false;
  const wide = Math.min(rw(r.inner), rd(r.inner)), long = Math.max(rw(r.inner), rd(r.inner));
  if (r.look || r.faces || wide < 1.8 || long > wide * 3.5 || OTHER.test(about(s).replace(/office (or|and) (work ?room|storage)|unlabeled room off the lobby corridor/, 'office'))) return false;
  if (claimedBy(f.plan, r.i) === 'shops') return false;
  if (branded(r) || zoneOf(r) || partOf(r) || curated(f.plan, r) || f.opts.local?.(r).length) return false;
  if (f.plan.links.some((l) => l.room === r.i)) return false;
  return items.every((i) => KINDS.test(i.kind) && !(i as { fix?: unknown }).fix && !i.parts && !i.ownLamp && (!!i.model || i.kind === 'mat' || !!i.src?.startsWith(OLD)));
}

const GEAR: Record<Exclude<Gear, 'scope' | 'oscillo' | 'spin'>, [string, string]> = {
  cart: ['custom', 'util_book_cart'], flat: ['cabinet', 'util_flat_file'], draft: ['custom', 'util_drafting_table'], piano: ['piano', 'acad_piano_upright'],
  stand: ['custom', 'acad_music_stand'], easel: ['easel', 'util_easel'], trophy: ['display_case', 'acad_trophy_case'], cubbies: ['custom', 'util_cubbies'], vitrine: ['display_case', 'acad_vitrine_museum'], toys: ['custom', 'util_toy_shelf'],
};
const BENCH = { scope: 'acad_lab_microscope', oscillo: 'acad_lab_oscilloscope', spin: 'acad_lab_centrifuge' };
const BUDGET = 12000;

class Office {
  f: Floor; r: PRoom; K: Shelf; id: FieldId; F: Field; items: Item[]; npcs: Npc[];
  runs: Run[]; entry: XZ; into: XZ; R: () => number; v: number; left = BUDGET;
  private G?: Ground;
  leaves: ReturnType<typeof leavesIn>;
  constructor(f: Floor, r: PRoom, laid: Laid) {
    this.f = f; this.r = r; this.K = shelfOf(f); this.id = fieldOf(f, r); this.F = FIELDS[this.id];
    this.items = laid.items.slice(); this.npcs = laid.npcs;
    this.runs = runsOf(r); this.leaves = leavesIn(f.plan, r, laid.items);
    const d = wayIn(f.plan, r);
    this.entry = d?.at ?? r.spot; this.into = d ? inwardOf(d, r.i) : [0, 1];
    this.R = makeRng(37, `laboffice:${f.b.id}:${r.src.id}`); this.v = Math.floor(this.R() * 6);
  }
  private memo?: { of: Item[]; n: number; st: Station[] };
  get st() {
    if (this.memo?.of !== this.items || this.memo.n !== this.items.length) this.memo = { of: this.items, n: this.items.length, st: stations(this.items) };
    return this.memo.st;
  }
  get share() { return covered(this.items) / this.r.area; }
  find(kind: string) { return this.items.find((i) => i.kind === kind); }
  count(kind: string) { return this.items.filter((i) => i.kind === kind).length; }
  g(...bits: (Bit | null | false | undefined)[]) { return group(this.K.S, bits); }
  task() { return this.K.like(this.find('office_chair'), 'office_chair', 'hd_var_acad_chair_task_a'); }
  guest() { return this.K.like(this.find('chair'), 'chair', 'uiuc_grainger_chair') ?? this.K.get('chair', 'hd_var_acad_chair_library_a'); }
  screen() { return this.K.like(this.find('computer'), 'computer', 'hd_var_acad_monitor_keyboard_a'); }
  clutter(n: string) { return this.K.get('custom', `hd_clutter_${n}`); }

  drop(...gone: Item[]) {
    const out = new Set(gone);
    for (const h of gone) if (h.y < 0.3) for (const i of this.items) if (rests(h, i)) out.add(i);
    this.items = this.items.filter((i) => !out.has(i));
    for (const i of out) this.left += this.K.price(i) * 0.6;
    this.G = undefined;
  }
  add(...more: Item[]) { this.items.push(...more); for (const i of more) this.left -= this.K.price(i); }
  put(i: Item, p: XZ, yaw: number, y = 0, solid = i.solid): Item { return { ...i, x: p[0], z: p[1], y, yaw, room: this.r.i, solid }; }

  ground(tight = 1) {
    const G = new Ground(this.f, this.r, this.K.S, this.items, [], tight);
    G.must = true;
    for (const d of this.r.doors) if (d.kind !== 'window') G.hold(approach(d, this.r.i, d.gap + 1.3, -0.2, 3));
    for (const l of this.leaves) G.hold(foot(l));
    for (const i of this.items) {
      if (i.seat && i.y < 0.3 && i.w < 1) G.hold(foot(slab(i, -i.d / 2 - 0.25, i.w, 0.5)));
      else if (storage(i)) G.hold(foot(slab(i, i.d / 2 + 0.25, i.w * 0.8, 0.5)));
    }
    return G;
  }
  afford(g: Group) { return g.bits.reduce((s, b) => s + this.K.price(b.it), 0) <= this.left; }
  take(p: Put | null) { if (p) this.add(...p.items); return p; }
  wall(g: Group, w: Where, must = false, G?: Ground) {
    if (!must && !this.afford(g)) return null;
    const on = G ?? (this.G ??= this.ground());
    return this.take(on.wall(g, { gap: 0.15, front: 0.6, ...w }));
  }
  inside(i: { x: number; z: number; yaw: number; w: number; d: number }, e = 0.1) {
    return [[-1, -1], [1, -1], [-1, 1], [1, 1]].every(([a, b]) => { const p = beside(i, a * (i.w / 2 + e), b * (i.d / 2 + e)); return inPoly(this.r.poly, p[0], p[1]); });
  }
  fits(c: Item, host: Item, back = 0.2) {
    if (!this.inside(c, 0.08) || !clearApproaches(this.f.plan, [c]).length) return false;
    if (this.r.doors.some((d) => d.kind !== 'window' && overlaps(approach(d, this.r.i, d.gap + 0.9, 0.1), foot(c)))) return false;
    const q = slab(c, -back / 2, c.w, c.d + back);
    if (this.leaves.some((l) => clash(l, c, 0))) return false;
    return !this.items.some((o) => o !== host && o !== c && body(o) && clash(q, o, 0.06));
  }
  reach(d: Item, s: number) { let t = 0; while (t < 6 && inPoly(this.r.poly, ...beside(d, 0, s * (d.d / 2 + t + 0.1)))) t += 0.1; return t; }
  private depths = new Map<Run, number>();
  top(d: Item) { return /desk_office/.test(idOf(d)) ? 0.745 : d.h; }


  newDesk() {
    const c = this.task(), pc = this.screen();
    if (!c || !pc) return false;
    for (const tight of [1, 2]) for (const name of ['acad_desk_office', 'home_desk']) {
      const d = this.K.get('desk', name);
      if (d && this.wall(this.g(B(d), B(c, 0, d.d / 2 + c.d / 2 - 0.08, PI), B(pc, 0, -0.03, 0, { y: this.top(d) })), { far: this.entry, front: 0.3 }, true, this.ground(tight))) return true;
    }
    return false;
  }

  turn(q: Station) {
    const { d, s } = q;
    if (q.own || this.reach(d, s) >= 0.8 || this.reach(d, -s) < 1.3) return;
    const load = this.items.filter((i) => rests(d, i));
    this.items = this.items.filter((i) => !q.guests.includes(i)).map((i) => (i === d || load.includes(i) ? { ...i, x: 2 * d.x - i.x, z: 2 * d.z - i.z, yaw: i.yaw + PI } : i));
    this.G = undefined;
  }
  seat(q: Station) {
    const { d, s } = q;
    if (!q.pc && !/workstation/.test(idOf(d))) {
      const pc = this.screen();
      if (pc && d.w > pc.w + 0.1) {
        this.items = this.items.filter((i) => !rests(d, i));
        this.add(this.put(pc, at(d), d.yaw + (s > 0 ? 0 : PI), this.top(d), false));
      }
    }
    if (q.own) return;
    for (const c of [this.task(), this.guest()]) if (c) for (const tuck of [0.08, 0.2]) for (const u of [0, 0.3, -0.3]) {
      const it = this.put(c, beside(d, u, s * (d.d / 2 + c.d / 2 - tuck)), d.yaw + (s > 0 ? PI : 0), 0, false);
      if (this.fits(it, d, 0.05)) { this.add(it); this.G = undefined; return; }
    }
  }

  unjam() {
    for (const i of this.items.filter((o) => o.kind === 'cabinet' && storage(o))) {
      if (!jammed(i, this.items, 0.4)) continue;
      const was = this.items, left = this.left, m = this.K.get(i.kind, idOf(i));
      this.drop(i);
      const load = was.filter((o) => rests(i, o));
      const moved = m && this.wall(this.g(B(m), ...load.map((o) => B({ ...o, y: 0 }, within(i, o.x, o.z)[0], 0, 0, { y: o.y }))), { near: at(i), front: 0.6, gap: 0.2 }, true);
      if (moved) this.left = left;
    }
    for (const p of this.items.filter((i) => i.kind === 'plant')) {
      if (this.items.some((i) => (storage(i) || i.kind === 'desk') && clash(slab(i, i.d / 2 + 0.2, i.w * 0.7, 0.4), p, 0.05))) this.drop(p);
    }
  }

  strip(): Item[] {
    const spare: Item[] = [];
    this.items = this.items.filter((i) => i.model || !i.src?.startsWith(OLD));
    for (const a of this.items.filter(isHung)) {
      const id = idOf(a), odd = /star_chart|nebula/.test(id) && !this.F.art.some((n) => id.endsWith(n));
      if (hidden(a, this.items) || odd || !runOf(this.runs, a)) {
        this.items = this.items.filter((o) => o !== a);
        const b = odd ? this.K.get('art', `hd_art_${this.F.art[this.K.seed % this.F.art.length]}`) : a;
        if (b?.kind === 'art') spare.push(b);
      }
    }
    this.G = undefined;
    return spare;
  }


  visitors() {
    const st = this.st;
    if (st.length !== 1 || this.r.area < 10) return;
    const { d, s, guests, own } = st[0];
    if (guests.length || !own || this.items.some((i) => /^(chair|armchair|sofa)$/.test(i.kind))) return;
    const c = this.guest();
    if (!c || this.K.price(c) > this.left + 3000) return;
    const tries: Item[] = [];
    if (this.reach(d, -s) > 1.4) for (const u of [0, 0.35, -0.35]) tries.push(this.put(c, beside(d, u, -s * (d.d / 2 + c.d / 2 + 0.1)), d.yaw + (s > 0 ? 0 : PI), 0, false));
    for (const e of [1, -1]) tries.push(this.put(c, beside(d, e * (d.w / 2 + c.d / 2 + 0.15), s * 0.25), d.yaw - e * Q, 0, false));
    const it = tries.find((t) => this.fits(t, d, 0.3) && this.inside(slab(t, -0.2, t.w, t.d), 0.05));
    if (it) { this.add(it); this.G = undefined; }
  }

  gear() {
    const st = this.st[0];
    if (!st || this.r.area < 13) return;
    for (const k of this.F.gear) {
      if (k === 'scope' || k === 'oscillo' || k === 'spin') {
        const name = BENCH[k];
        if (this.items.some((i) => idOf(i) === name)) return;
        const m = this.K.get('custom', name);
        if (!m || this.K.price(m) > this.left) continue;
        const host = this.items.find((i) => /lateral/.test(idOf(i)) && i.d >= m.d - 0.05);
        if (host) {
          this.items = this.items.filter((i) => !rests(host, i));
          this.add(this.put(m, at(host), host.yaw, host.h, false));
          return;
        }
        continue;
      }
      const [kind, name] = GEAR[k];
      if (this.items.some((i) => idOf(i) === name || (k === 'stand' && /music_stand/.test(idOf(i))))) return;
      if (this.share > 0.2 || (k !== 'cart' && k !== 'stand' && this.r.area < 16)) continue;
      const m = this.K.get(kind, name);
      if (!m) continue;
      const c = k === 'draft' ? this.guest() : null;
      const g = this.g(B(m), c && B(c, 0, m.d / 2 + c.d / 2, PI));
      if (this.wall(g, { near: at(st.d), gap: 0.25, front: 0.7 })) return;
    }
  }

  books() {
    const want = this.F.books ? (this.r.area >= 16 ? 2 : 1) : this.r.area >= 14 ? 1 : 0, have = this.count('bookshelf');
    if (have >= want || this.share > 0.22) return;
    const m = this.K.like(this.find('bookshelf'), 'bookshelf', 'acad_bookshelf_office');
    if (!m) return;
    const by = this.find('bookshelf') ?? this.st[0]?.d;
    if (want - have >= 2 && this.wall(this.g(B(m, -m.w / 2 - 0.01), B(m, m.w / 2 + 0.01)), { near: by && at(by), gap: 0.1 })) return;
    this.wall(this.g(B(m)), { near: by && at(by), gap: 0.1 });
  }

  gather() {
    const A = this.r.area, st = this.st[0];
    if (!st) return;
    const sofa = this.find('sofa');
    if (A < 22 || this.items.some((i) => /^(table|cafe_table)$/.test(i.kind)) || (this.share > 0.15 && !sofa) || this.share > 0.17) return;
    if (sofa && this.share > 0.12) return;
    const c = this.guest(), t = this.K.get('cafe_table', 'home_dining_table_round'), top = this.clutter(this.F.sort === 'study' ? 'study_textbook' : 'office_meeting');
    if (!c || !t) return;
    const k = t.d / 2 + c.d / 2 - 0.05, lay = top && B(top, 0, 0, 0.3, { y: 0.76 });
    const score = (p: XZ) => Math.abs(dist(p, at(st.d)) - 3) + Math.max(0, 2.6 - dist(p, this.entry)) * 2;
    const must = this.share < 0.11;
    for (const n of [3, 2]) {
      const g = this.g(B(t), B(c, k, 0, -Q), B(c, -k, 0, Q), n > 2 && B(c, 0, -k), lay);
      if (!must && !this.afford(g)) continue;
      if (this.take((this.G ??= this.ground()).floor(g, { gap: 0.6, wall: 0.4, score }))) return;
    }
  }

  rug() {
    const st = this.st;
    if (st.length !== 1 || this.r.area < 12 || this.items.some((i) => i.kind === 'rug' || i.kind === 'mat') || this.v % 3 === 2) return;
    const m = this.K.get('rug', this.K.seed % 2 ? 'hd_var_home_rug_b' : 'hd_var_home_rug_a');
    if (!m) return;
    const { d, s } = st[0], free = this.reach(d, -s) > 1.4;
    for (const k of [1, 0.85]) for (const o of free ? [-0.9, -0.6, -0.3] : [0.9, 0.7]) {
      const it = { ...this.put(m, beside(d, 0, s * o), d.yaw, 0, false), w: m.w * k, d: m.d * k };
      if (!this.inside(it, 0.25) || this.items.some((i) => storage(i) && clash(it, i, 0.05))) continue;
      if (this.r.doors.some((q) => gapTo(it, q.at[0], q.at[1]) < 0.8)) continue;
      this.add(it);
      return;
    }
  }


  sheet(what: Sheet, w: number): Item {
    const [pw, ph] = SIZE[what], h = (w * ph) / pw;
    return { kind: 'custom', src: `${TAG}${what}:${this.id}:${this.v % 2}`, x: 0, z: 0, y: Math.max(1.22, 1.68 - h / 2), yaw: 0, w, h, d: 0.035, solid: false, tint: 0, room: this.r.i };
  }

  hang(it: Item, o: { near?: XZ; snug?: boolean; only?: Run; goal?: XZ; first?: boolean } = {}): Item | null {
    const r = this.r, half = it.w / 2, edge = o.snug ? 0.15 : 0.28, hung = this.items.filter(isHung);
    if (it.y + it.h > r.h - 0.25) return null;
    const used = new Map<Run, number>();
    for (const h of hung) { const q = runOf(this.runs, h); if (q) used.set(q, (used.get(q) ?? 0) + 1); }
    const mid = rCenter(r.inner), main = this.st[0], look = main && yawForward(main.d.yaw + (main.s > 0 ? 0 : PI));
    const near0 = main && at(main.d), free = !!main && this.reach(main.d, -main.s) > 1.2;
    let best: { p: XZ; q: Run; cost: number } | undefined;
    const tall = this.items.filter((i) => !i.seat && i.h > 0.1 && i.y < it.y + it.h && i.y + i.h + (i.kind === 'cabinet' ? 0.32 : 0) > it.y - 0.06);
    const below = this.items.filter((i) => i.kind === 'desk' || i.kind === 'sofa'), doors = r.doors.filter((d) => d.kind !== 'window');
    const taken = hung.map((h) => slab(h, 0.2, h.w, 0.5));
    for (const q of o.only ? [o.only] : this.runs) {
      if (q.len < it.w + edge * 2) continue;
      const yaw = yawFromDir(q.n[0], q.n[1]);
      let deep = this.depths.get(q);
      if (deep === undefined) { const m = onRun(q, q.len / 2, 0.1); deep = 0; while (deep < 7 && inPoly(r.poly, m[0] + q.n[0] * (deep + 0.25), m[1] + q.n[1] * (deep + 0.25))) deep += 0.25; this.depths.set(q, deep); }
      const against = below.filter((i) => ahead(q, at(i)) < i.d / 2 + 0.3);
      const facing = -dot(q.n, this.into);
      for (let t = half + edge; t <= q.len - half - edge + 1e-6; t += 0.15) {
        if (q.cuts.some((c) => { const pad = c.kind === 'window' ? 0.22 : o.snug ? 0.6 : 1.15; return c.t0 < t + half + pad && c.t1 > t - half - pad; })) continue;
        const p = onRun(q, t, it.d / 2 + 0.01);
        const under = against.find((i) => Math.abs(along(q, at(i)) - t) < i.w / 2);
        let cost = (used.get(q) ?? 0) * 4 - Math.min(deep, 7) * 0.35 - facing * 0.8 + Math.abs(t - q.len / 2) * 0.15;
        if (under) cost += Math.abs(along(q, at(under)) - t) * 1.5 - 0.6;
        if (main && look && free && dot(q.n, look) < -0.9) cost -= (o.first ? 2.5 : 0.8) - Math.min(1.5, Math.abs(along(q, at(main.d)) - t) * 0.6);
        if (o.near) cost += Math.min(6, dist(p, o.near)) * 0.4;
        if (o.goal) cost = dist(p, o.goal);
        else cost += Math.max(0, dist(p, near0 ?? mid) - 4) * 0.8;
        if (best && cost >= best.cost) continue;
        if (doors.some((d) => dist(d.at, p) < d.w / 2 + half + 0.5)) continue;
        const one = { ...it, x: p[0], z: p[1], yaw }, room = slab(one, 0.2, it.w + (o.snug ? 0.3 : 0.6), 0.5);
        if (taken.some((h) => clash(room, h, 0)) || this.leaves.some((l) => clash(l, one, 0)) || crowded(one, tall)) continue;
        if (!inPoly(r.poly, ...onRun(q, t, 1.2)) || !inPoly(r.poly, ...onRun(q, t - half, 0.3)) || !inPoly(r.poly, ...onRun(q, t + half, 0.3))) continue;
        best = { p, q, cost };
      }
    }
    if (!best) return null;
    const one = this.put(it, best.p, yawFromDir(best.q.n[0], best.q.n[1]), it.y, false);
    this.items.push(one);
    return one;
  }
  hangAny(what: Sheet, sizes: number[], near?: XZ, first = false) {
    for (const w of sizes) { const a = this.hang(this.sheet(what, w), { near, first }); if (a) return a; }
    return this.hang(this.sheet(what, sizes[sizes.length - 1]), { near, snug: true });
  }

  walls(spare: Item[]) {
    const A = this.r.area, d = this.st[0]?.d, near = d && at(d), big = A >= 22 ? 1.4 : A >= 12 ? 1.25 : 1.1;
    const order: Sheet[] = this.F.sort === 'serve' ? ['poster', 'cork', 'board'] : this.F.sort === 'arts' ? ['poster', 'board', 'cork'] : this.v % 2 ? ['board', 'poster', 'cork'] : ['poster', 'board', 'cork'];
    const done = new Set<Sheet>();
    for (const b of this.items.filter((i) => i.kind === 'whiteboard')) {
      const q = runOf(this.runs, b);
      if (!q || done.has('board')) continue;
      this.items = this.items.filter((o) => o !== b);
      const got = this.hang(this.sheet('board', clamp(b.w, 1.2, 1.6)), { only: q, goal: at(b), snug: true });
      if (got) done.add('board'); else this.items.push(b);
    }
    const want = A >= 24 ? 3 : A >= 10 ? 2 : 1;
    let n = done.size;
    const q0 = this.st[0];
    if (q0 && this.reach(q0.d, -q0.s) > 1.2) {
      const look = yawForward(q0.d.yaw + (q0.s > 0 ? 0 : PI)), a = this.items.find((i) => i.kind === 'art' && dot(yawForward(i.yaw), look) < -0.9 && dist(at(i), at(q0.d)) < 4);
      if (a) { this.items = this.items.filter((o) => o !== a); spare.unshift(a); }
    }
    const todo = order.filter((s) => !done.has(s) && !(s === 'cork' && this.find('board')));
    const pics = () => this.items.filter((i) => i.kind === 'art');
    for (const s of todo) {
      if (n >= want) break;
      let got = n ? this.hangAny(s, [big, 1.1, 0.95]) : this.hang(this.sheet(s, big), { near, first: true }) ?? this.hang(this.sheet(s, 1.1), { near, first: true });
      if (!got && !n) {
        const a = pics()[0];
        if (a) {
          this.items = this.items.filter((o) => o !== a);
          got = this.hangAny(s, [1.2, 1.0, 0.9], at(a));
          if (!got) this.items.push(a);
        }
      }
      if (!got && !n) got = this.hangAny(s, [0.95], near, true) ?? this.hang(this.sheet(s, 0.85), { snug: true });
      if (got) n++;
    }
    for (const a of spare) if (!pics().length) this.hang({ ...a, y: Math.max(1.22, Math.min(a.y, 1.3)) }) ?? this.hang({ ...a, y: 1.25 }, { snug: true });
    if (this.F.sort === 'study' && A >= 10) this.hang(this.sheet('degree', 0.52), { near }) ?? this.hang(this.sheet('degree', 0.46), { near, snug: true });
  }
}

export function mendOffice(f: Floor, r: PRoom, laid: Laid): Laid | undefined {
  if (!eligible(f, r, laid.items)) return undefined;
  const O = new Office(f, r, laid);
  if (!O.st.length && !O.newDesk()) return undefined;
  if (O.st.length > 6) return undefined;
  for (const q of O.st) O.turn(q);
  for (const q of O.st) O.seat(q);
  O.unjam();
  const spare = O.strip();
  O.visitors();
  O.gather();
  O.gear();
  O.books();
  O.rug();
  O.walls(spare);
  if (lacks(r, O.items).length) return undefined;
  const before = new Set(laid.items);
  if (O.items.some((i) => i.solid && !before.has(i)) && doomed(f, r, O.items) && !doomed(f, r, laid.items)) return undefined;
  const npcs = laid.npcs.map((n) => {
    if (n.role !== 'sit' || O.items.some((i) => i.seat && gapTo(i, n.x, n.z) < 0.2)) return n;
    const c = O.st[0].own!;
    return { ...n, x: c.x, z: c.z, yaw: c.yaw };
  });
  return { items: O.items, npcs };
}
