
import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import type { Item, Npc } from '../furnish.ts';
import { approach, clearApproaches } from '../gen/ease-clear.ts';
import { leavesOf } from '../gen/wayfinding.ts';
import { clamp, inPoly, inset, overlaps, rArea, rCenter, rd, rectOf, rw, type Rect } from '../geom.ts';
import { clearAt, sideOf, wayIn, type Side } from '../looks/site.ts';
import type { Choice } from '../match.ts';
import type { Cut, PRoom } from '../plan.ts';
import { B, Ground, PI, Q, Stock, dist, foot, group, stands, type Bit, type Group, type Put, type Where } from './fill-floor.ts';
import type { Floor, Laid } from './pass.ts';
import { beside, clash, gapTo, within } from './props-fit.ts';
import { showsOn } from './swap-boards.ts';
import { SIZE, type Fitting } from './tpl-shared-fittings.ts';
import { drawn, isDrawn } from './wide-meet-draw.ts';
import type { Style } from './wide-meet-style.ts';

export const idOf = (i: Item) => (i.model ? i.model.split('|')[0].replace(/^furn_/, '') : '');
const TABLE = /^(conference_table|table|cafe_table|reading_table)$/;
const CHAIR = /^(chair|office_chair)$/;
const HUNG = /^(art|whiteboard|chalkboard|board|poster|wall_tv|screen|clock)$/;
const KNOWN = /^(conference_table|table|cafe_table|chair|office_chair|plant|whiteboard|wall_tv|art|mat)$/;
export const isTable = (i: Item) => TABLE.test(i.kind) && i.y < 0.3 && i.solid;
export const isChair = (i: Item) => CHAIR.test(i.kind) && !!i.seat && i.y < 0.3;
const isTop = (i: Item) => i.kind === 'custom' && !!i.model && i.y > 0.3 && i.y < 1.3 && !i.solid;
export const isHung = (i: Item) => HUNG.test(i.kind) || isDrawn(i, 'board') || isDrawn(i, 'screen') || isDrawn(i, 'chart') || isDrawn(i, 'fit');
const isFace = (i: Item) => /^(whiteboard|wall_tv|screen|chalkboard)$/.test(i.kind) || isDrawn(i, 'board') || isDrawn(i, 'screen');

export const ordinary = (items: Item[]) => items.every((i) => !!i.model && !i.parts && !(i as { fix?: unknown }).fix && (KNOWN.test(i.kind) || (isTop(i) && /clutter/.test(idOf(i)))));

export class Shelf {
  f: Floor; S: Stock; seed: number; left: number;
  private memo = new Map<string, Item | null>();
  private cost = new Map<string, number>();
  constructor(f: Floor, seed: number) {
    this.f = f; this.seed = seed; this.left = 260000 * clamp(f.opts.density ?? 1, 0.6, 1);
    this.S = new Stock(f, [], Infinity);
  }
  get(kind: string, name: string): Item | null {
    const key = `${kind}|${name}`;
    let it = this.memo.get(key);
    if (it !== undefined) return it;
    const id = `furn_${name}`, m = this.f.exact(id, kind) as (ReturnType<Floor['exact']> & Partial<Choice>) | null;
    it = null;
    if (m && !m.def.parts && !m.def.hang && m.key.endsWith('|0.00|1')) {
      const [w, h, d] = m.def.size, y = m.def.y ?? 0;
      it = { kind, src: id, x: 0, z: 0, y, yaw: 0, w, h, d, solid: !m.def.ghost && h > 0.3 && y < 1, tint: 0, room: 0, seat: m.def.seat, model: m.key };
      this.cost.set(m.key, m.e?.lods?.[0]?.triangles ?? 5000);
    }
    this.memo.set(key, it);
    return it;
  }
  price(i: Item) {
    if (!i.model) return 300;
    let c = this.cost.get(i.model);
    if (c === undefined) { c = (this.f.exact(i.model.split('|')[0], i.kind) as Partial<Choice> | null)?.e?.lods?.[0]?.triangles ?? 5000; this.cost.set(i.model, c); }
    return c;
  }
  like(i: Item): Item { return { ...i, src: i.model?.split('|')[0] ?? i.src, x: 0, z: 0, y: 0, yaw: 0 }; }
}

const ALSO = /^(round_table|screen|lectern|kitchen_counter|counter|tv|bookshelf|cabinet|printer|student_desk|board|clock|trash)$/;
export const usual = (items: Item[]) => items.every((i) => ordinary([i]) || (!!i.model && !i.parts && !(i as { fix?: unknown }).fix && ALSO.test(i.kind)));

export type Fault = 'table' | 'seats' | 'stray' | 'empty' | 'bare' | 'shape';

 
export function faultsOf(r: PRoom, items: Item[], more = false): Fault[] {
  const out: Fault[] = [], tables = items.filter((i) => isTable(i) || (more && i.kind === 'round_table')), chairs = items.filter(isChair);
  const short = Math.min(rw(r.inner), rd(r.inner)), long = Math.max(rw(r.inner), rd(r.inner));
  if (more ? short < 2.6 || long / short > 4.5 : short < 2.6 || long / short > 3.2) out.push('shape');
  if (!tables.length) out.push('table');
  const seated = chairs.filter((c) => tables.some((t) => gapTo(t, c.x, c.z) < 0.75));
  const need = r.area < 12 ? 2 : r.area < 24 ? (more ? 2 : 3) : r.area < 45 ? 4 : more && r.area > 90 ? Math.min(24, Math.round(r.area / 14)) : 6;
  if (seated.length < need || tables.some((t) => !chairs.some((c) => gapTo(t, c.x, c.z) < 0.75))) out.push('seats');
  if (chairs.length - seated.length > 1) out.push('stray');
  const used = items.reduce((s, i) => s + (stands(i) && i.kind !== 'plant' ? i.w * i.d : 0), 0) / r.area;
  if (r.area >= 30 && used < (more && r.area > 140 ? 0.07 : r.area > 70 ? 0.09 : 0.11)) out.push('empty');
  if (!items.some(isHung) && r.walls.some((w) => w.len > 2.5 && !w.cuts.length)) out.push('bare');
  return out;
}

function runsOf(r: PRoom): Side[] {
  const runs: Side[] = [];
  for (const w of r.walls) {
    const s = sideOf(r, w), ux = w.dx, uz = w.dz, n = s.n;
    let a = s.at(0), len = s.len, cuts = w.cuts.map((c) => ({ ...c }));
    for (let k = runs.length - 1; k >= 0; k--) {
      const q = runs[k], b = q.at(0);
      if (q.n[0] * n[0] + q.n[1] * n[1] < 0.999 || q.w.dx * ux + q.w.dz * uz < 0.999 || Math.abs((b[0] - a[0]) * n[0] + (b[1] - a[1]) * n[1]) > 0.01) continue;
      const t = (b[0] - a[0]) * ux + (b[1] - a[1]) * uz;
      if (t > len + 0.02 || t + q.len < -0.02) continue;
      const lo = Math.min(0, t), hi = Math.max(len, t + q.len), shift = (c: Cut, o: number) => ({ ...c, t0: c.t0 + o - lo, t1: c.t1 + o - lo });
      cuts = [...cuts.map((c) => shift(c, 0)), ...q.w.cuts.map((c) => shift(c, t))];
      a = [a[0] + ux * lo, a[1] + uz * lo]; len = hi - lo;
      runs.splice(k, 1);
    }
    const o = a;
    runs.push({ w: { ...w, a: [o[0] - n[0] * s.off, o[1] - n[1] * s.off], len, cuts }, n, off: s.off, len, at: (t, e = 0) => [o[0] + ux * t + n[0] * e, o[1] + uz * t + n[1] * e] });
  }
  return runs.filter((s) => s.len > 1.1);
}

class Room {
  f: Floor; r: PRoom; K: Shelf; st: Style; items: Item[]; npcs: Npc[];
  sides: Side[]; entry: XZ; leaves: Rect[]; spent = 0; cap: number; G?: Ground; pics = 0; more = false;

  constructor(f: Floor, r: PRoom, K: Shelf, st: Style, laid: Laid, more = false) {
    this.more = more; this.f = f; this.r = r; this.K = K; this.st = st; this.items = laid.items.slice(); this.npcs = laid.npcs.slice();
    this.sides = runsOf(r);
    this.entry = wayIn(f.plan, r)?.at ?? r.spot;
    this.leaves = r.doors.flatMap((d) => leavesOf(f.plan, d)).map((l) => inset(rectOf([l.a, l.b]), -0.12));
    this.cap = Math.min(K.left, more ? clamp(r.area * 900, 24000, 120000) : clamp(r.area * 450, 10000, 40000));
  }
  get tables() { return this.items.filter(isTable); }
  get main() { return this.tables.sort((a, b) => b.w * b.d - a.w * a.d)[0] as Item | undefined; }
  get chairs() { return this.items.filter(isChair); }
  get screen() { return this.items.find((i) => i.kind === 'wall_tv' || isDrawn(i, 'screen')); }
  afford(c: number) { return this.spent + c <= this.cap; }
  add(i: Item) { this.items.push(i); this.spent += this.K.price(i); return i; }
  drop(gone: (i: Item) => boolean) { this.items = this.items.filter((i) => { if (!gone(i)) return true; this.spent -= this.K.price(i); return false; }); }
  g(...bits: (Bit | null | false | undefined)[]) { return group(this.K.S, bits); }
  cost(g: Group) { return g.bits.reduce((s, b) => s + this.K.price(b.it), 0); }
  top(n: string) { return this.K.get('custom', n.startsWith('home_') ? n : `hd_clutter_${n}`); }
  on(host: Item, t: Item | null, x: number, z = 0, a = 0) { return t && B(t, x, z, a, { y: host.h > 0.78 && host.h < 0.8 && /conference/.test(idOf(host)) ? 0.745 : host.h }); }

  ground(tight = 0) {
    const G = new Ground(this.f, this.r, this.K.S, this.items, this.npcs, tight);
    G.must = true;
    for (const q of this.leaves) G.hold(q);
    for (const d of this.r.doors) if (d.kind !== 'window') G.hold(this.more && tight > 1 ? approach(d, this.r.i, d.gap + 0.95, 0.1, 2.4) : approach(d, this.r.i, d.gap + 1.2, -0.15, 3));
    for (const n of this.npcs) if (n.role !== 'sit') G.hold({ x0: n.x - 0.45, x1: n.x + 0.45, z0: n.z - 0.45, z1: n.z + 0.45 });
    return (this.G = G);
  }
  take(p: Put | null) { if (p) for (const i of p.items) this.add(i); return p; }
  inside(q: Rect, e = 0.1) { const P = this.r.poly; return inPoly(P, q.x0 + e, q.z0 + e) && inPoly(P, q.x1 - e, q.z0 + e) && inPoly(P, q.x0 + e, q.z1 - e) && inPoly(P, q.x1 - e, q.z1 - e); }

  chair(): Item | null {
    const had = this.chairs[0];
    if (had && !(this.st.manner === 'parlor' && had.kind === 'office_chair')) return this.K.like(had);
    return this.K.get(...this.st.chair);
  }

  set(t: Item, c: Item, ends: boolean, dress = true): Group {
    const per = t.w > 2.4 ? 3 : t.w > 1.4 ? 2 : 1, pitch = Math.min(0.92, (t.w - 0.2) / per), z = t.d / 2 + c.d / 2 - 0.04, x = t.w / 2 + c.d / 2 - 0.04;
    const bits: (Bit | null)[] = [B(t)];
    for (let i = 0; i < per; i++) { const u = (i - (per - 1) / 2) * pitch; bits.push(B(c, u, z, PI), B(c, u, -z)); }
    if (ends) bits.push(B(c, x, 0, -Q), B(c, -x, 0, Q));
    if (dress && !/conference/.test(idOf(t))) {
      const [a, b] = this.st.tops;
      bits.push(this.on(t, this.top(a), per > 1 ? -t.w * 0.22 : 0, per > 1 ? t.d * 0.2 : 0, 0.1));
      if (per > 1 && b) bits.push(this.on(t, this.top(b), t.w * 0.24, -t.d * 0.2, PI - 0.15));
    }
    return this.g(...bits);
  }


  reseat() {
    if (this.st.manner !== 'parlor') return;
    const c = this.K.get(...this.st.chair);
    if (!c) return;
    this.items = this.items.map((i) => {
      if (!isChair(i) || i.kind !== 'office_chair') return i;
      const [x, z] = beside(i, 0, Math.max(0, (i.d - c.d) / 2));
      this.spent += this.K.price(c) - this.K.price(i);
      return { ...c, x, z, yaw: i.yaw, room: i.room };
    });
  }

  relay() {
    const r = this.r, tables = this.tables, t0 = this.main, A = r.area, chairs = this.chairs;
    const short = Math.min(rw(r.inner), rd(r.inner)), long = Math.max(rw(r.inner), rd(r.inner));
    const big = this.K.get(...this.st.table) ?? this.K.get('conference_table', 'acad_table_conference');
    const small = this.K.get('table', this.st.manner === 'parlor' || this.st.old ? 'hd_var_acad_table_group_study_a' : 'hd_var_acad_table_group_study_b');
    const c = this.chair();
    if (!c || !big || !small || tables.length > 2) return;
    const roomy = A >= 30 && short >= 3.7 && long >= 5.6;
    const seated = chairs.filter((q) => tables.some((t) => gapTo(t, q.x, q.z) < 0.75)).length;
    const grow = roomy && (!t0 || t0.w < 2.4) && !(this.more && tables.length > 1);
    const refit = !!t0 && this.st.manner === 'parlor' && t0.kind === 'conference_table' && big.kind === 'table';
    const lacking = !t0 || seated < (A < 12 ? 2 : 3) || tables.some((t) => !chairs.some((q) => gapTo(t, q.x, q.z) < 0.75));
    if (!grow && !refit && !lacking) return;
    const sets: Group[] = [];
    if (grow || refit || (t0 && t0.w >= 2.4)) sets.push(this.set(big, c, true), this.set(big, c, false));
    if (!refit && !(t0 && t0.w >= 2.4)) sets.push(this.set(small, c, true), this.set(small, c, false));
    if (!sets.length) return;
    const was = this.items, paid = this.spent;
    this.drop((i) => isTable(i) || isChair(i) || (isTop(i) && tables.some((t) => gapTo(t, i.x, i.z) === 0)));
    const at: XZ = t0 ? [t0.x, t0.z] : rCenter(r.inner), mid = rCenter(r.inner);
    const goal: XZ = grow ? [(at[0] + mid[0]) / 2, (at[1] + mid[1]) / 2] : at;
    const tv = this.screen, along = tv && yawForward(tv.yaw);
    const score = (p: XZ, f: XZ) => dist(p, goal) + (along && Math.abs(f[0] * along[0] + f[1] * along[1]) > 0.7 ? 1.5 : 0);
    for (const [tight, gap, wall] of [[0, 0.5, 0.55], [1, 0.4, 0.4], ...(lacking ? [[2, 0.3, 0.15]] : [])]) {
      const G = this.ground(tight);
      for (const s of sets) {
        if (!lacking && !refit && !this.afford(this.cost(s) - 20000)) continue;
        const p = this.take(G.floor(s, { gap, wall, score }));
        if (!p) continue;
        const free = p.items.filter(isChair);
        this.npcs = this.npcs.map((n, i) => {
          if (n.role !== 'sit' || !free.length) return n;
          const q = free.splice((i * 3 + 1) % free.length, 1)[0];
          return { ...n, x: q.x, z: q.z, yaw: q.yaw };
        });
        this.G = undefined;
        return;
      }
    }
    this.items = was; this.spent = paid; this.G = undefined;
  }

  fillSeats() {
    const t = this.main, c = this.chair();
    if (!t || !c || t.w < 1.6) return;
    const per = t.w > 2.4 ? 3 : 2, pitch = Math.min(0.92, (t.w - 0.2) / per);
    for (const s of [1, -1]) for (let i = 0; i < per; i++) {
      const [x, z] = beside(t, (i - (per - 1) / 2) * pitch, s * (t.d / 2 + c.d / 2 - 0.04));
      if (this.chairs.some((q) => Math.hypot(q.x - x, q.z - z) < pitch * 0.8)) continue;
      const it: Item = { ...c, x, z, yaw: t.yaw + (s > 0 ? PI : 0), room: this.r.i, solid: false }, q = foot(it);
      if (!this.inside(inset(q, -0.25), 0) || !this.afford(this.K.price(it))) continue;
      if (this.items.some((o) => o !== t && stands(o) && clash(o, it, 0.02)) || this.leaves.some((l) => overlaps(l, q))) continue;
      if (this.r.doors.some((d) => overlaps(approach(d, this.r.i, d.gap + 1.0, 0, 3), q)) || !clearApproaches(this.f.plan, [it]).length) continue;
      this.add(it);
    }
  }


  sideAt(i: Item): { s: Side; t: number } | undefined {
    const [fx, fz] = yawForward(i.yaw);
    for (const s of this.sides) {
      if (s.n[0] * fx + s.n[1] * fz < 0.98) continue;
      const dx = i.x - s.w.a[0], dz = i.z - s.w.a[1], t = dx * s.w.dx + dz * s.w.dz, o = dx * s.n[0] + dz * s.n[1] - s.off;
      if (t > 0 && t < s.len && Math.abs(o) < 0.7) return { s, t };
    }
  }
  mount(it: Item, s: Side, t: number, out = isDrawn(it) ? 0.02 : 0.01): Item {
    const [x, z] = s.at(t, it.d / 2 + out);
    return { ...it, x, z, yaw: yawFromDir(s.n[0], s.n[1]), room: this.r.i, solid: false };
  }
  clear(it: Item, s: Side, t: number, pad: number, skip?: Item) {
    const half = it.w / 2;
    if (it.y + it.h > this.r.h - 0.2 || t - half < 0.3 || t + half > s.len - 0.3) return false;
    if (!clearAt(s.w, t, half + 0.3, it.y - 0.15, it.y + it.h + 0.1)) return false;
    if (s.w.cuts.some((c) => c.kind !== 'window' && c.t0 < t + half + 0.6 && c.t1 > t - half - 0.6)) return false;
    const one = this.mount(it, s, t), [x, z] = s.at(t, 1.4);
    if (!inPoly(this.r.poly, x, z) || this.f.plan.links.some((l) => dist(l.at, [one.x, one.z]) < 2.2)) return false;
    const q = foot(one);
    if (this.leaves.some((l) => overlaps(inset(l, -0.15), q))) return false;
    const [bx, bz] = beside(one, 0, 0.25), before = { x: bx, z: bz, yaw: one.yaw, w: it.w + pad * 2, d: 0.6 };
    return !this.items.some((o) => o !== skip && !o.seat && o.kind !== 'rug' && o.y + o.h > it.y - 0.06 && o.y < it.y + it.h + 0.05 && clash(before, o, 0));
  }
  hang(it: Item, o: { near?: XZ; pad?: number; head?: boolean; over?: Item; fresh?: boolean } = {}): Item | null {
    const t0 = this.main, focus: XZ = t0 ? [t0.x, t0.z] : rCenter(this.r.inner), pad = o.pad ?? 0.35;
    if (o.over) {
      const at = this.sideAt(o.over);
      return at && this.clear(it, at.s, at.t, 0.15) ? this.add(this.mount(it, at.s, at.t)) : null;
    }
    const hung = this.items.filter(isHung), half = it.w / 2;
    let best: { s: Side; t: number; c: number } | undefined;
    for (const s of this.sides) {
      const same = hung.filter((h) => { const [fx, fz] = yawForward(h.yaw); return fx * s.n[0] + fz * s.n[1] > 0.9; }).length;
      if (o.fresh && same) continue;
      const cost = (t: number) => {
        const p = s.at(t), L = dist(p, this.entry) || 1, seen = ((this.entry[0] - p[0]) * s.n[0] + (this.entry[1] - p[1]) * s.n[1]) / L;
        let c = -seen * 1.5 + same * 3 + dist(p, o.near ?? focus) * (o.near ? 1 : 0.4);
        if (o.head && t0) {
          const [u, v] = within(t0, p[0], p[1]), [fx, fz] = yawForward(t0.yaw), end = Math.abs(fx * s.n[0] + fz * s.n[1]) < 0.3;
          c += end ? Math.abs(v) * 2 - 3 : 2 + Math.abs(u);
        }
        return c;
      };
      const offer = (a: number, b: number) => {
        const t = o.head || o.near ? [0, 0.25, 0.5, 0.75, 1].map((k) => a + (b - a) * k).reduce((m, q) => (cost(q) < cost(m) ? q : m)) : (a + b) / 2;
        const c = cost(t) - Math.min(b - a, 3) * 0.4;
        if (!best || c < best.c) best = { s, t, c };
      };
      let from = -1, last = -1;
      for (let t = half + 0.3; t <= s.len - half - 0.3; t += 0.2) {
        if (this.clear(it, s, t, pad)) { if (from < 0) from = t; last = t; } else if (from >= 0) { offer(from, last); from = -1; }
      }
      if (from >= 0) offer(from, last);
    }
    return best ? this.add(this.mount(it, best.s, best.t)) : null;
  }

  board(w: number): Item {
    const long = w > 2.6, h = long ? w / 3 : w / 2;
    return drawn('board', `${this.st.topic}:${(this.K.seed + this.r.i) % 2}`, w, h, 0.03, Math.max(1.08, 1.62 - h / 2));
  }
  picture(k = 1.15): Item | null {
    const used = new Set(this.items.map(idOf));
    for (let i = 0; i < this.st.art.length; i++) {
      const id = this.st.art[(this.pics + this.r.i + i) % this.st.art.length];
      if (used.has(id)) continue;
      const m = this.K.get('art', id);
      if (!m) continue;
      this.pics++;
      return { ...m, w: m.w * k, h: m.h * k, y: Math.max(1.15, 1.65 - (m.h * k) / 2) };
    }
    return null;
  }
  chart(w = 1.35): Item | null {
    if (!this.st.chart || this.items.some((i) => isDrawn(i, 'chart'))) return null;
    const h = (w * 2) / 3;
    return drawn('chart', this.st.chart, w, h, 0.035, Math.max(1.15, 1.65 - h / 2), this.st.old || this.st.manner === 'parlor' ? this.st.wood : 0);
  }
  fitting(what: Fitting, v = 0): Item { const [w, h, d, y] = SIZE[what]; return drawn('fit', `${what}:${v}`, w, h, d, Math.min(y, this.r.h - h - 0.25)); }
  emblem(): Item | null {
    const T = this.st.topic;
    if (this.st.hushed) return null;
    if (T === 'church' || T === 'parish') return this.fitting('cross');
    if (T === 'chapter') return this.fitting('composite', this.r.i % 3);
    if (T === 'sport' || T === 'hoops') return this.fitting('jersey', this.r.i % 3);
    return this.chart();
  }

  unboard(): { s: Side; t: number } | undefined {
    const old = this.items.find((i) => i.kind === 'whiteboard' && /acad_whiteboard/.test(idOf(i)));
    if (!old) return;
    const at = this.sideAt(old);
    if (!at) return;
    this.drop((i) => i === old);
    if (!this.st.board) return at;
    const w = this.st.manner === 'seminar' ? Math.min(old.w, 3.0) : this.r.area >= 45 ? 2.2 : 1.9;
    const b = this.board(Math.min(w, old.w));
    if (clearAt(at.s.w, at.t, b.w / 2, b.y, b.y + b.h)) this.add(this.mount(b, at.s, at.t));
    else this.hang(b);
    return undefined;
  }

  screens() {
    const T = this.st.topic, tv = this.more ? this.items.find((i) => i.kind === 'wall_tv') ?? this.screen : this.screen;
    if (this.st.hushed) return;
    const w = Math.min(this.more && this.r.area < 24 ? 1.3 : this.r.area >= 45 ? 1.8 : 1.6, tv?.w ?? 9), mine = drawn('screen', T, w, (w * 9) / 16, 0.05, 1.15);
    if (!tv) {
      if (this.st.manner !== 'parlor' && this.r.area >= 16 && this.main && !(this.more && this.items.some((i) => i.kind === 'screen' || i.kind === 'tv'))) this.hang(mine, { head: true, pad: 0.25 });
      return;
    }
    if (!/acad_wall_display/.test(idOf(tv))) return;
    if (idOf(tv).endsWith('_b') && (T === 'office' || (/^(campus|study|research)$/.test(T) && showsOn(this.f, this.r, tv)?.show !== 'slide'))) return;
    const at = this.sideAt(tv);
    if (!at) return;
    this.drop((i) => i === tv);
    this.add(this.mount(mine, at.s, at.t));
  }


  cabinet(w: number, under: boolean): Group {
    const modern = !this.st.old && (this.st.manner === 'board' || this.st.manner === 'shared');
    const c = drawn('credenza', modern ? 'modern' : 'classic', w, 0.76, 0.46, 0, this.st.wood), e = w / 2 - 0.3, m = this.st.manner;
    const [a, b] = this.st.hushed ? ['home_table_lamp', 'office_plant']
      : m === 'parlor' ? ['home_table_lamp', under ? 'office_plant' : 'living_coffee_table']
      : m === 'client' ? [under ? 'cafe_counter_cups' : 'home_table_lamp', 'office_plant']
      : m === 'works' || m === 'seminar' ? ['office_binders', 'office_paperwork']
      : m === 'shared' ? ['office_plant', 'living_coffee_table']
      : (this.K.seed + this.r.i) % 2 ? ['cafe_counter_cups', 'office_plant'] : ['office_plant', 'office_binders'];
    if (under) return this.g(B(c), this.on(c, this.top('office_plant'), -e), w >= 1.5 && this.on(c, this.top(m === 'works' || m === 'seminar' ? 'office_paperwork' : m === 'campus' ? 'office_paperwork' : 'cafe_counter_cups'), e));
    return this.g(B(c), this.on(c, this.top(a), -e), w >= 1.5 && this.on(c, this.top(b), e));
  }

  against(g: Group, s: Side, t: number, gap: number): Put | null {
    if (Math.max(Math.abs(s.n[0]), Math.abs(s.n[1])) < 0.995) return null;
    const half = (g.x1 - g.x0) / 2;
    if (t - half < 0.12 || t + half > s.len - 0.12 || !clearAt(s.w, t, half + 0.05, 0, Math.max(0.8, g.top))) return null;
    if (s.w.cuts.some((c) => c.kind !== 'window' && c.t0 < t + half + 0.25 && c.t1 > t - half - 0.25)) return null;
    const G = this.G ?? this.ground(1);
    return this.take(G.at(g, s.at(t, 0.03 - g.z0), [Math.round(s.n[0]), Math.round(s.n[1])], { gap, free: true }));
  }
  lean(g: Group | null, w: Where): Put | null {
    if (!g || !this.afford(this.cost(g))) return null;
    const G = this.G ?? this.ground(1);
    return this.take(G.wall(g, { gap: 0.5, front: 0.5, ...w }));
  }

  furnish(spot: { s: Side; t: number } | undefined) {
    const r = this.r, A = r.area, t0 = this.main!, tv = this.screen, m = this.st.manner;
    this.ground(1);
    const score = (p: XZ, f: XZ) => { const L = dist(p, this.entry) || 1; return dist(p, [t0.x, t0.z]) * 0.6 - (((this.entry[0] - p[0]) * f[0] + (this.entry[1] - p[1]) * f[1]) / L) * 2; };
    let cab: Put | null = null;
    const head = tv && this.sideAt(tv);
    if (spot && A >= 14) for (const w of [1.8, 1.4]) if ((cab = this.against(this.cabinet(w, false), spot.s, spot.t, 0.45))) break;
    if (!cab && head && A >= 14) for (const w of [1.8, 1.4]) if ((cab = this.against(this.cabinet(w, true), head.s, head.t, this.more ? 0.6 : 0.4))) break;
    if (!cab && A >= 20 && m !== 'seminar') cab = this.lean(this.cabinet(1.8, false), { score }) ?? this.lean(this.cabinet(1.4, false), { score, gap: 0.4 });

    const used = this.items.reduce((s, i) => s + (stands(i) ? i.w * i.d : 0), 0) / A;
    if (this.more) this.spread(t0);
    else if (A >= 45 && used < 0.17 && rArea(r.inner) > A * 0.6) this.annex(t0);

    if (A >= 20) {
      const F = this.st.feature && this.K.get(...this.st.feature);
      if (F) this.lean(this.g(B({ ...F, solid: true })), { score, gap: 0.45 });
      else if (m !== 'works' && m !== 'seminar' && (A >= 28 || m === 'parlor')) {
        const b = this.K.get('bookshelf', this.st.shelf);
        if (b) {
          const two = A >= 45 && this.g(B(b, -b.w / 2 - 0.01), B(b, b.w / 2 + 0.01));
          (two && this.lean(two, { score, gap: 0.45 })) || this.lean(this.g(B(b)), { score, gap: 0.45 });
        }
      }
    }
    return cab;
  }

  annex(t0: Item) {
    const m = this.st.manner, G = this.G!, away: XZ = [t0.x, t0.z];
    const score = (p: XZ) => -Math.min(dist(p, away), 7) + Math.max(0, 3 - dist(p, this.entry)) * 2;
    if (m === 'seminar' || m === 'works') {
      const t = this.K.get('table', this.st.old ? 'hd_var_acad_table_group_study_a' : 'hd_var_acad_table_group_study_b');
      const c = this.K.get('chair', this.st.old ? 'hd_var_acad_chair_library_a' : 'hd_var_acad_chair_student_a');
      if (!t || !c) return;
      const g = this.set(t, c, false);
      if (this.afford(this.cost(g) - 10000)) this.take(G.floor(g, { gap: 1.0, wall: 0.6, score }));
      return;
    }
    const a = this.K.get('armchair', this.st.old || m === 'parlor' ? 'sc_era1920_morris_chair' : 'sc_luxury_lounge_chair_leather');
    const low = this.K.get('coffee_table', 'acad_table_coffee'), rug = this.K.get('rug', this.st.old || m === 'parlor' ? 'hd_var_home_rug_b' : 'hd_var_home_rug_a');
    if (!a || !low) return;
    const x = low.w / 2 + 0.3 + a.d / 2, g = this.g(B(low), B(a, x, 0, -Q), B(a, -x, 0, Q), rug && B({ ...rug, w: 2.9, d: 2.0 }), this.on(low, this.top('living_coffee_table'), 0));
    if (this.afford(this.cost(g) - 8000)) this.take(G.floor(g, { gap: 0.9, wall: 0.5, score }));
  }


  dress(spot: { s: Side; t: number } | undefined, cab: Put | null) {
    const A = this.r.area, tv = this.screen;
    if (this.st.board && !this.items.some((i) => isDrawn(i, 'board') || i.kind === 'whiteboard') && (this.st.manner === 'seminar' || !tv || A >= 30)) this.hang(this.board(A >= 45 ? 2.2 : 1.8)) ?? this.hang(this.board(1.5), { pad: 0.2 });

    const first = this.emblem();
    let placed: Item | null = null;
    const host = cab && !(tv && Math.hypot(tv.x - cab.items[0].x, tv.z - cab.items[0].z) < 0.6) ? cab.items[0] : undefined;
    const lift = (i: Item) => ({ ...i, y: Math.max(i.y, 1.3) });
    if (first) placed = (host && first.w > 1 ? this.hang(lift(first), { over: host }) : null) ?? this.hang(first, { near: spot?.s.at(spot.t) });
    if (placed && isDrawn(placed, 'fit') && this.st.chart && A >= 24) { const c = this.chart(1.2); if (c) this.hang(c); }
    if (host && !(placed && Math.hypot(placed.x - host.x, placed.z - host.z) < 0.6)) { const p = this.picture(1.1); if (p) this.hang(lift(p), { over: host }); }
    for (let n = 0; n < (A < 16 ? 1 : 3); n++) {
      const p = this.picture(A >= 30 ? 1.2 : 1.05);
      if (!p) break;
      if (this.hang(p, { pad: 0.5, fresh: true })) continue;
      if (!this.items.some(isHung)) this.hang({ ...p, w: p.w * 0.75, h: p.h * 0.75 }, { pad: 0.15 });
      break;
    }
    if (this.st.manner === 'parlor') {
      const t = this.main, rug = this.K.get('rug', 'hd_var_home_rug_b');
      if (t && rug && t.w > 2) {
        for (const [w, d] of [[3.8, 2.6], [3.3, 2.25]]) {
          const it: Item = { ...rug, x: t.x, z: t.z, yaw: t.yaw, w, d, room: this.r.i };
          if (this.inside(foot(it), -0.2) && !this.r.doors.some((q) => overlaps(approach(q, this.r.i, 0.6), foot(it)))) { this.add(it); break; }
        }
      }
    }
  }


  tidy() {
    const tv = !!this.screen;
    this.drop((i) => (i.kind === 'tv' && tv) || i.kind === 'student_desk');
    const bar = this.K.get('counter', 'com_coffee_bar');
    this.items = this.items.map((i) => (bar && i.kind === 'counter' && i.src === 'coffee_bar' && /counter_retail/.test(idOf(i)) ? { ...bar, x: i.x, z: i.z, yaw: i.yaw, room: i.room } : i));
    for (const t of this.items.filter((i) => i.kind === 'round_table')) {
      this.drop((i) => isTop(i) && gapTo(t, i.x, i.z) === 0);
      const c = this.K.get('chair', 'hd_venues_banquet_chair');
      if (!c) continue;
      for (let k = 0; k < 6; k++) {
        const a = (k * PI) / 3, [x, z] = beside(t, Math.sin(a) * 1.2, Math.cos(a) * 1.2);
        this.sit(c, t, x, z, t.yaw - a + PI, 0.15);
      }
      if (this.chairs.filter((q) => gapTo(t, q.x, q.z) < 0.75).length < 3) this.drop((i) => i === t || (isChair(i) && gapTo(t, i.x, i.z) < 0.75 && !this.tables.some((o) => gapTo(o, i.x, i.z) < 0.75)));
    }
    const tables = this.tables;
    if (tables.length > 1) {
      const main = this.main!;
      for (const t of tables) if (t !== main && !this.chairs.some((q) => gapTo(t, q.x, q.z) < 0.75)) this.drop((i) => i === t || (isTop(i) && gapTo(t, i.x, i.z) === 0));
    }
  }
  sit(c: Item, t: Item, x: number, z: number, yaw: number, room: number) {
    if (this.chairs.some((q) => Math.hypot(q.x - x, q.z - z) < 0.6)) return false;
    const it: Item = { ...c, x, z, yaw, room: this.r.i, solid: false }, q = foot(it);
    if (!this.inside(inset(q, -room), 0) || this.leaves.some((l) => overlaps(l, q))) return false;
    if (this.items.some((o) => o !== t && stands(o) && clash(o, it, 0.02))) return false;
    if (this.r.doors.some((d) => overlaps(approach(d, this.r.i, d.gap + 0.9, 0.05, 3), q)) || !clearApproaches(this.f.plan, [it]).length) return false;
    this.add(it);
    return true;
  }

  snug(c: Item): { free: Group[]; wall: Group[] } {
    const t = this.K.get('table', 'uiuc_ike_dining_table') ?? this.K.get('table', 'home_dining_table'), o = this.K.get('cafe_table', 'sc_dorm_round_table');
    const free: Group[] = [], wall: Group[] = [], k = c.d / 2 - 0.06, top = this.top(this.st.tops[0]);
    if (t) {
      const x = t.w / 2 + k, z = t.d / 2 + k, u = t.w / 4;
      free.push(this.g(B(t), B(c, -u, z, PI), B(c, u, z, PI), B(c, -u, -z), B(c, u, -z), this.on(t, top, 0)));
      wall.push(this.g(B(t), B(c, -u, z, PI), B(c, u, z, PI), B(c, x, 0.05, -Q), B(c, -x, 0.05, Q), this.on(t, top, 0)));
      wall.push(this.g(B(t), B(c, -u, z, PI), B(c, u, z, PI), B(c, x, 0.05, -Q), this.on(t, top, 0)));
      wall.push(this.g(B(t), B(c, -u, z, PI), B(c, u, z, PI), this.on(t, top, 0)));
      free.push(this.g(B(t), B(c, x, 0, -Q), B(c, -x, 0, Q), this.on(t, top, 0)));
    }
    if (o) {
      const x = o.w / 2 + k;
      free.splice(1, 0, this.g(B(o), B(c, 0, x, PI), B(c, 0, -x), B(c, x, 0, -Q), B(c, -x, 0, Q), this.on(o, top, 0)));
      free.splice(2, 0, this.g(B(o), B(c, x, 0, -Q), B(c, -x, 0, Q), B(c, 0, x, PI), this.on(o, top, 0)));
    }
    return { free, wall };
  }
  slim(): Item | null {
    const c = this.chair();
    if (c && c.kind === 'chair') return c;
    return this.K.get('chair', this.st.old ? 'hd_var_acad_chair_library_a' : 'hd_var_acad_chair_student_b') ?? c;
  }
  settle(p: Put) {
    const free = p.items.filter(isChair);
    this.npcs = this.npcs.map((n, i) => {
      if (n.role !== 'sit' || !free.length) return n;
      const q = free.splice((i * 3 + 1) % free.length, 1)[0];
      return { ...n, x: q.x, z: q.z, yaw: q.yaw };
    });
  }
  refit() {
    if (!faultsOf(this.r, this.items, true).some((q) => q === 'seats' || q === 'table')) return;
    const t0 = this.main, c = this.slim();
    if (!c) return;
    const tables = this.tables;
    if (t0 && t0.w >= 1.1 && tables.length === 1) {
      const same = this.chair() ?? c, per = t0.w > 2.4 ? 3 : t0.w > 1.4 ? 2 : 1;
      for (const s of [1, -1]) for (let i = 0; i < per; i++) { const [x, z] = beside(t0, (i - (per - 1) / 2) * 0.85, s * (t0.d / 2 + same.d / 2 - 0.06)); this.sit(same, t0, x, z, t0.yaw + (s > 0 ? PI : 0), 0.1); }
      for (const s of [1, -1]) { const [x, z] = beside(t0, s * (t0.w / 2 + same.d / 2 - 0.06), 0); this.sit(same, t0, x, z, t0.yaw + s * Q, 0.1); }
      if (!faultsOf(this.r, this.items).includes('seats')) return;
    }
    const some = this.items, somePaid = this.spent;
    this.drop((i) => isTable(i) || isChair(i) || i.kind === 'plant' || (isTop(i) && tables.some((t) => gapTo(t, i.x, i.z) === 0)));
    const { free, wall } = this.snug(c), goal: XZ = t0 ? [t0.x, t0.z] : rCenter(this.r.inner);
    const G = this.ground(2);
    let p: Put | null = null;
    for (const g of free.slice(0, 3)) if ((p = this.take(G.floor(g, { gap: 0.3, wall: 0.15, near: goal })))) break;
    if (!p) for (const g of wall) if ((p = this.take(G.wall(g, { gap: 0.1, front: 0.4, far: this.entry, free: true })))) break;
    if (!p) for (const g of free.slice(3)) if ((p = this.take(G.floor(g, { gap: 0.3, wall: 0.15, near: goal })))) break;
    this.G = undefined;
    if (p && p.items.filter(isChair).length >= some.filter(isChair).length) this.settle(p);
    else { this.items = some; this.spent = somePaid; }
  }

  spread(t0: Item) {
    const A = this.r.area, m = this.st.manner, c = this.slim();
    const used = () => this.items.reduce((s, i) => s + (stands(i) ? i.w * i.d : 0), 0) / A;
    if (!c || A < 30) return;
    const long = Math.max(rw(this.r.inner), rd(this.r.inner)) / Math.min(rw(this.r.inner), rd(this.r.inner)) > 3;
    if (!long && A >= 45 && A < 90 && m !== 'seminar' && m !== 'works' && used() < 0.17) { this.annex(t0); if (used() >= 0.12) return; }
    const t = this.K.get('table', this.st.old || m === 'parlor' ? 'hd_var_acad_table_group_study_a' : 'hd_var_acad_table_group_study_b');
    if (!t) return;
    const sets = [this.set(t, c, false), ...this.snug(c).free.slice(0, 2)];
    const big = A > 90 && this.K.get('conference_table', 'acad_table_conference');
    if (big) sets.unshift(this.set(big, c, false));
    for (let n = 0; n < 5 && used() < (A > 140 ? 0.09 : 0.14); n++) {
      const score = (p: XZ) => -Math.min(8, ...this.tables.map((q) => dist(p, [q.x, q.z]))) + Math.max(0, 3 - dist(p, this.entry)) * 2;
      const G = n || long ? this.ground(1) : this.G!;
      if (!sets.some((g) => this.afford(this.cost(g) - 15000) && this.take(G.floor(g, { gap: 0.8, wall: 0.5, score })))) break;
    }
    this.ground(1);
  }
}

export function mendMore(f: Floor, r: PRoom, K: Shelf, st: Style, laid: Laid): Laid | undefined {
  const R = new Room(f, r, K, st, laid, true);
  R.tidy();
  R.reseat();
  R.relay();
  R.fillSeats();
  R.refit();
  if (!R.main) return undefined;
  const spot = R.unboard();
  for (let n = 0; n < 3; n++) {
    const left = R.items.filter((i) => i.kind === 'whiteboard' && /acad_whiteboard/.test(idOf(i)));
    if (!left.length) break;
    R.unboard();
    if (R.items.includes(left[0])) R.drop((i) => i === left[0]);
  }
  for (let n = 0; n < 2; n++) {
    const tv = R.items.find((i) => i.kind === 'wall_tv');
    if (n && !tv) break;
    R.screens();
    if (!tv || R.items.includes(tv)) break;
  }
  const cab = R.furnish(spot);
  R.dress(spot, cab);
  if (faultsOf(r, R.items, true).length) return undefined;
  K.left -= Math.max(0, R.spent);
  return { items: R.items, npcs: R.npcs };
}

export function mendMeeting(f: Floor, r: PRoom, K: Shelf, st: Style, laid: Laid): Laid | undefined {
  const R = new Room(f, r, K, st, laid);
  R.reseat();
  R.relay();
  R.fillSeats();
  if (!R.main) return undefined;
  const spot = R.unboard();
  R.screens();
  const cab = R.furnish(spot);
  R.dress(spot, cab);
  if (faultsOf(r, R.items).length) return undefined;
  K.left -= Math.max(0, R.spent);
  return { items: R.items, npcs: R.npcs };
}
