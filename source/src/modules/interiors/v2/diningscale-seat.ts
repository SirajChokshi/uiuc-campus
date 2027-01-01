import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import type { Item, Npc } from '../furnish.ts';
import type { Fixture } from '../gen/brands-fixtures.ts';
import type { Dressed } from '../gen/brands-layout.ts';
import { foot } from '../gen/spacing.ts';
import { clamp, inRect, inset, overlaps, rd, rectOf, rw, type Rect } from '../geom.ts';
import type { PRoom } from '../plan.ts';
import { beside, model, whatOf } from './diningscale-counter.ts';
import { alongOf, divide, type Division, type Joinery } from './diningscale-divide.ts';
import { hold } from './kits-held.ts';
import type { Floor } from './pass.ts';
import { chairFor } from './swap-table.ts';
import type { Cook } from './tpl-fixtures-cuisine.ts';
import type { Laid as Setting } from './tpl-fixtures-draw.ts';
import { add, flip, Room, side, type Run } from './tpl-fixtures-room.ts';

const dist = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const at = (i: { x: number; z: number }): XZ => [i.x, i.z];
const TABLE = /^(cafe_table|table|high_table)$/;
const SERVICE = /^(counter|serving_counter|display_case|bar_counter)$/;
const stands = (i: Item) => (i.solid || !!i.seat) && i.y < 0.5;

export class Walks {
  private W: number; private H: number; private i0: number; private j0: number; private base: Uint8Array; private ends: number[]; private f: Floor;
  constructor(f: Floor, r: PRoom, ways: XZ[], fixed: Item[]) {
    this.f = f;
    const plan = f.plan, g = plan.grid, b = inset(r.box, -1);
    this.i0 = Math.max(0, g.ci(b.x0)); this.j0 = Math.max(0, g.cj(b.z0));
    this.W = Math.min(g.w - 1, g.ci(b.x1)) - this.i0 + 1; this.H = Math.min(g.h - 1, g.cj(b.z1)) - this.j0 + 1;
    this.base = new Uint8Array(this.W * this.H);
    for (let j = 0; j < this.H; j++) for (let i = 0; i < this.W; i++) { const k = (j + this.j0) * g.w + i + this.i0; if (plan.cellRoom[k] === r.i && plan.reach[k] && !plan.block[k]) this.base[j * this.W + i] = 1; }
    this.mark(this.base, fixed);
    const ends = ways.map((p) => (g.cj(p[1]) - this.j0) * this.W + g.ci(p[0]) - this.i0).filter((k) => this.base[k]);
    const m = this.base.slice();
    if (ends.length) this.fill(m, ends[0]);
    this.ends = ends.filter((k) => m[k] === 2);
    if (ends.length) for (let k = 0; k < m.length; k++) if (m[k] !== 2) this.base[k] = 0;
  }
  private mark(m: Uint8Array, items: Item[]) {
    for (const it of items) if (it.solid) this.f.plan.grid.forRect(inset(foot(it), -0.3), (_, i, j) => { i -= this.i0; j -= this.j0; if (i >= 0 && j >= 0 && i < this.W && j < this.H) m[j * this.W + i] = 0; });
  }
  private fill(m: Uint8Array, k0: number) {
    const q = [k0], W = this.W; m[k0] = 2;
    for (let h = 0; h < q.length; h++) { const k = q[h], i = k % W; for (const o of [i < W - 1 ? k + 1 : -1, i > 0 ? k - 1 : -1, k + W, k - W]) if (m[o] === 1) { m[o] = 2; q.push(o); } }
    return q.length;
  }
  ok(items: Item[]) {
    if (!this.ends.length) return true;
    const m = this.base.slice();
    this.mark(m, items);
    if (!this.ends.every((k) => m[k])) return false;
    const got = this.fill(m, this.ends[0]);
    if (!this.ends.every((k) => m[k] === 2)) return false;
    let lost = 0;
    for (let k = 0; k < m.length; k++) if (m[k] === 1) lost = Math.max(lost, this.fill(m, k));
    const A = this.f.plan.grid.cell ** 2;
    return lost * A < 3 || lost < (got + lost) * 0.15;
  }

  unblock(fixed: Item[], groups: Item[][]): Set<Item[]> {
    const gone = new Set<Item[]>();
    if (!this.ends.length) return gone;
    const g = this.f.plan.grid, W = this.W, m = this.base.slice(), N = m.length, owner = new Int32Array(N).fill(-1);
    this.mark(m, fixed);
    groups.forEach((l, n) => { for (const it of l) if (it.solid) g.forRect(inset(foot(it), -0.3), (_, i, j) => { i -= this.i0; j -= this.j0; if (i >= 0 && j >= 0 && i < W && j < this.H) owner[j * W + i] = n; }); });
    const cost = new Float64Array(N).fill(Infinity), prev = new Int32Array(N).fill(-1), levels: number[][] = [[this.ends[0]]];
    cost[this.ends[0]] = 0;
    for (let c = 0; c < levels.length; c++) for (const k of levels[c] ?? []) {
      if (cost[k] !== c) continue;
      const i = k % W;
      for (const o of [i < W - 1 ? k + 1 : -1, i > 0 ? k - 1 : -1, k + W, k - W]) {
        if (o < 0 || o >= N || !m[o]) continue;
        const s = c + (owner[o] < 0 ? 1 : owner[o] === owner[k] ? 2 : 30);
        if (s < cost[o]) { cost[o] = s; prev[o] = k; (levels[s] ??= []).push(o); }
      }
    }
    for (const e of this.ends) for (let k = e; k >= 0; k = prev[k]) if (owner[k] >= 0) gone.add(groups[owner[k]]);
    return gone;
  }
}

function around(i: { x: number; z: number; w: number; d: number; yaw: number }, front: number, back: number, ends: number): Rect {
  const x = i.w / 2 + ends, a = -i.d / 2 - front, b = i.d / 2 + back, h = i as Item;
  return rectOf([beside(h, -x, a), beside(h, x, a), beside(h, -x, b), beside(h, x, b)]);
}

export interface Seated { items: Fixture[]; npcs: Npc[]; divisions: Division[]; settings: Setting[] }

function settingOf(list: Item[], v: number, meal: boolean): Setting | undefined {
  const t = list[0];
  if (t.kind !== 'table' && t.kind !== 'cafe_table') return undefined;
  const c = Math.cos(t.yaw), s = Math.sin(t.yaw), plates: [number, number][] = [], hx = t.w / 2 - 0.14, hz = t.d / 2 - 0.14;
  for (const q of list) {
    if (!q.seat) continue;
    const dx = q.x - t.x, dz = q.z - t.z, x = dx * c - dz * s, z = dx * s + dz * c;
    const px = Math.abs(x) > t.w / 2 ? Math.sign(x) * hx : clamp(x, -hx, hx), pz = Math.abs(z) > t.d / 2 ? Math.sign(z) * hz : clamp(z, -hz, hz);
    for (const o of q.kind === 'bench' ? [-0.28, 0.28] : [0]) plates.push([px + o, pz]);
  }
  return { x: t.x, z: t.z, yaw: t.yaw, w: t.w, d: t.d, top: t.h, plates, candle: !list.some((q) => q.y > 0.5), v, meal };
}

export function reseat(f: Floor, r: PRoom, q: Dressed, items: Fixture[], npcs: Npc[], look: Joinery, seed: number, long: boolean, cook?: Cook): Seated | null {
  const b = q.brand, cafe = /^(coffee|tea|scoop)$/.test(b.p), sit = b.p === 'sit' || b.p === 'hotpot', pot = b.p === 'hotpot';
  const R = new Room(f, r, seed);
  if (q.door && r.doors.includes(q.door)) R.door = q.door;

  const service = items.filter((i) => stands(i) && SERVICE.test(i.kind));
  const byService = (i: Item) => service.some((s) => inRect(foot(s), i.x, i.z, 0.8));
  const loose = new Set<Item>();
  for (const i of items) {
    if (!stands(i)) continue;
    const what = whatOf(i);
    if (what === 'ledge') continue;
    if (TABLE.test(i.kind) || i.kind === 'chair' || i.kind === 'sofa' || i.kind === 'armchair' || i.kind === 'coffee_table' || (i.kind === 'stool' && !byService(i) && !items.some((o) => whatOf(o) === 'ledge' && inRect(foot(o), i.x, i.z, 0.7)))) loose.add(i);
    else if (i.kind === 'booth') loose.add(i);
  }
  const lifted = [...loose].map(foot);
  for (const i of items) if (!stands(i) && ((i.y > 0.3 && i.y < 1.3 && lifted.some((l) => inRect(l, i.x, i.z, 0.05))) || i.kind === 'rug')) loose.add(i);
  const fixed = items.filter((i) => !loose.has(i));
  const had = [...loose].filter((i) => TABLE.test(i.kind) || i.kind === 'booth').length;

  const like = (test: (i: Fixture) => boolean): Fixture | null => {
    const n = new Map<string, { i: Fixture; n: number }>();
    for (const i of loose as Set<Fixture>) if (test(i) && i.model && !i.parts) { const e = n.get(i.model) ?? { i, n: 0 }; e.n++; n.set(i.model, e); }
    const top = [...n.values()].sort((p, o) => o.n - p.n)[0]?.i;
    return top ? { ...top, tint: 0, y: 0 } : null;
  };
  const M = (id: string, kind = 'custom') => model(f, r, id, kind);
  const local = (src: string, kind: string): Fixture | null => {
    if (!f.opts.local?.(r)?.includes(src)) return null;
    const m = f.opts.modelOf?.(kind, src, r, 0);
    return m?.local ? { kind, src, x: 0, z: 0, y: 0, yaw: 0, w: m.def.size[0], h: m.def.size[1], d: m.def.size[2], solid: !m.def.ghost, seat: m.def.seat, tint: 0, room: r.i, model: m.key } : null;
  };
  const kit = (n: number, kind: string) => { const id = b.kit?.[n]; return id ? M(id.startsWith('furn_') ? id.slice(5) : `com_${id}`, kind) : null; };
  const chair = like((i) => i.kind === 'chair') ?? local('chair', 'chair') ?? (b.seat?.[2] ? null : kit(0, 'chair')) ?? M(chairFor(b.seat?.[2] ?? 'wood', b.chair, cafe), 'chair') ?? M('com_chair_bistro', 'chair');
  const burner = pot ? M('local_hotpot_table', 'table') : null;
  let two = burner ?? like((i) => i.kind === 'cafe_table' && i.w < 1.3) ?? local('cafe_table', 'cafe_table') ?? kit(1, 'cafe_table') ?? (cafe ? M('com_table_bistro_round', 'cafe_table') : M('uiuc_intermezzo_table', 'cafe_table') ?? M('com_table_two_top', 'cafe_table'));
  if (!chair || !two) return null;
  const special = /chain|local/.test(two.model ?? '');
  const meals = !!cook && cook.id !== 'boba' && !special;
  if (!special && (meals || (two.w <= 0.88 && /intermezzo/.test(two.model ?? '')))) two = M('com_table_two_top', 'cafe_table') ?? two;
  let four: Fixture = burner ?? (two.w > 0.88 && two.d > 0.88 ? two : special ? { ...two, w: Math.max(two.w, 0.9), d: Math.max(two.d, 0.9) } : M('com_table_four_top', 'cafe_table') ?? two);
  if (meals) {
    two = { ...two, w: Math.max(two.w, 0.8), d: Math.max(two.d, 0.75) };
    four = { ...four, w: Math.max(four.w, 1.05), d: Math.max(four.d, 1.05) };
  }
  const woody = cafe || /bistro|wood/.test(chair.model ?? '');
  const own = local('booth_seating', 'booth');
  const benchOnly = meals && !!cook!.bench;
  const booth = pot || benchOnly || (special && !own) ? null : like((i) => i.kind === 'booth') ?? own ?? M(woody ? 'hd_var_com_booth_double_a' : 'com_booth_double', 'booth');
  const bench = benchOnly ? M(cook!.bench!, 'bench') : pot || special || !booth ? null : M((booth.model ?? '').split('|')[0].replace(/^furn_/, '').replace('booth_double', 'booth_bench'), 'bench') ?? M('com_booth_bench', 'bench');
  const communal = pot ? null : like((i) => i.kind === 'table' && i.w > 1.8) ?? M('com_table_communal', 'table');
  const biz = f.tenant(q.owner) ?? f.opts.tenant?.(q.owner), trade = `${biz?.name ?? ''} ${biz?.subcategory ?? ''} ${b.id}`.toLowerCase(), food = b.menu?.[1] ?? '';
  const things = pot || cafe && b.p !== 'coffee' ? []
    : cook ? (sit ? (cook.top ?? []).map((id) => id.slice(11)) : [])
    : b.p === 'coffee' ? ['cafe_latte', 'cafe_takeaway', 'cafe_pastry_board']
    : /donut|cookie/.test(food) ? ['cafe_pastry_board', 'cafe_takeaway']
    : food === 'cup' || food === 'cone' ? ['cafe_takeaway']
    : sit && !/diner|burger|breakfast|pancake|family/.test(trade) ? (/steak|bistro|french|wine|seafood|chop/.test(trade) ? ['bar_wine'] : [])
    : ['cafe_condiments'];
  const tops = things.map((id) => M(`hd_clutter_${id}`)).filter((p): p is Fixture => !!p);

  R.items = fixed.slice();
  for (const i of fixed) {
    if (!stands(i)) continue;
    R.taken.push(foot(i));
    if (SERVICE.test(i.kind)) R.held.push(around(i, b.has.has('rail') ? 2.2 : 1.6, 1.2, 0.9));
    else if (i.kind === 'lectern') R.held.push(around(i, 0.8, 0.8, 0.5));
    else if (i.kind === 'atm' || /kiosk/.test(i.src ?? i.model ?? '')) R.held.push(around(i, 1.1, 0.3, 0.3));
    else if (!i.seat && i.h > 0.9 && !/plant|pillar/.test(i.kind)) R.held.push(around(i, 0.9, 0, 0.1));
  }
  const c = q.counter;
  if (c && c.gap > 0.3 && service.some((s) => dist(at(s), at(c)) < c.w)) R.held.push(around(c, 1.5, c.gap, c.free ? 30 : 0.9));
  for (const n of npcs) if (n.role === 'staff') R.held.push({ x0: n.x - 0.6, x1: n.x + 0.6, z0: n.z - 0.6, z1: n.z + 0.6 });

  const walks = new Walks(f, r, R.ways, fixed);
  const divisions = long ? divide(R, look, (l) => walks.ok(l)) : [];
  const blocks = divisions.flatMap((d) => d.blocks);

  const place = (p: Fixture, c0: XZ, face: XZ, y = 0): Fixture => ({ ...p, x: c0[0], z: c0[1], y, yaw: yawFromDir(face[0], face[1]), solid: p.solid && y < 0.3, seat: y < 0.3 ? p.seat : undefined });
  const tuck = 0.06;
  const seat = (c0: XZ, d: XZ, reach: number) => place(chair, add(c0, d, reach + chair.d / 2 - tuck), flip(d));
  let laid = 0;
  const dress = (t: Fixture, top = t.h, u = 0): Fixture[] => {
    if (!tops.length || laid++ % (cook ? 3 : 2) !== 0) return [];
    const p = tops[laid % tops.length], o = place(p, add(at(t), side(yawForward(t.yaw)), u), yawForward(t.yaw), top);
    return [o];
  };
  const set = (p: Fixture, c0: XZ, d: XZ, ends = false): Fixture[] => {
    const t = place(p, c0, d), e = side(d), per = p.w > 2 ? 3 : p.w > 1.15 ? 2 : 1, out = [t];
    for (const k of [d, flip(d)]) for (let i = 0; i < per; i++) out.push(seat(add(c0, e, ((i + 0.5) / per - 0.5) * p.w), k, p.d / 2));
    if (ends && per === 1) for (const k of [e, flip(e)]) out.push(seat(c0, k, p.w / 2));
    for (let i = 0; i < per; i++) out.push(...dress(t, t.h, ((i + 0.5) / per - 0.5) * p.w));
    return out;
  };

  const alongX = rw(r.inner) >= rd(r.inner), U = (p: XZ) => alongOf({ alongX }, p), V = (p: XZ) => (alongX ? p[1] : p[0]);
  const P = (u: number, v: number): XZ => (alongX ? [u, v] : [v, u]);
  const A: XZ = alongX ? [1, 0] : [0, 1], X: XZ = alongX ? [0, 1] : [1, 0];
  const u0 = U([r.box.x0, r.box.z0]), u1 = U([r.box.x1, r.box.z1]), v0 = V([r.box.x0, r.box.z0]), v1 = V([r.box.x1, r.box.z1]);
  const cuts = [u0, ...divisions.map((d) => d.at), u1];
  const bays = cuts.slice(1).map((e, i) => ({ a: cuts[i], b: e }));
  if (R.door && U(R.door.at) > (u0 + u1) / 2) bays.reverse();
  const bayOf = (p: XZ) => Math.max(0, bays.findIndex((y) => U(p) >= y.a && U(p) <= y.b));
  const area = r.area, W = Math.min(rw(r.inner), rd(r.inner)), low = (f.opts.density ?? 1) < 1;
  const gap = (low ? 0.9 : 0.6) + (sit ? 0.1 : 0) + (b.p === 'carry' ? 0.15 : 0);
  const most = Math.round(clamp(area / (low ? 7 : 5), 3, 56));
  let made = 0;
  const group = (l: Fixture[], g: number) => {
    if (made >= most || !l.length || !R.group(l, g)) return false;
    made++;
    return true;
  };
  const straight = R.runs.filter((w) => Math.min(Math.abs(w.n[0]), Math.abs(w.n[1])) < 0.05);
  const lengthwise = (w: Run) => Math.abs(w.n[0] * A[0] + w.n[1] * A[1]) < 0.1;

  for (const d of divisions) for (const [s0, s1] of d.screens) {
    const len = s1 - s0;
    for (const k of [-1, 1]) {
      const n: XZ = [A[0] * k, A[1] * k];
      if (bench && len >= bench.w + 0.1 && !cafe) {
        const m = Math.min(2, Math.floor(len / bench.w));
        for (let i = 0; i < m; i++) {
          const v = (s0 + s1) / 2 + (i - (m - 1) / 2) * bench.w, c0 = P(d.at + k * (0.14 + bench.d + four.d / 2), v), t = place(four, c0, n);
          group([t, place(bench, P(d.at + k * (0.14 + bench.d / 2), v), n), seat(add(c0, X, 0.27), n, four.d / 2), seat(add(c0, X, -0.27), n, four.d / 2), ...dress(t)], 0.02);
        }
      } else if (len >= 1.7) {
        const t = place(two, P(d.at + k * (0.2 + two.d / 2), (s0 + s1) / 2), n);
        group([t, seat(at(t), X, two.w / 2), seat(at(t), flip(X), two.w / 2), ...dress(t)], 0.05);
      }
    }
  }

  const sweep = (bay: { a: number; b: number }, du: number, dv: number, make: (c0: XZ) => Fixture[], limit: number, g = gap) => {
    const mu = (bay.a + bay.b) / 2, mv = (v0 + v1) / 2, cells: XZ[] = [];
    const nu = Math.ceil((bay.b - bay.a) / 2 / du), nv = Math.ceil((v1 - v0) / 2 / dv);
    for (let i = -nu; i <= nu; i++) for (let j = -nv; j <= nv; j++) { const u = mu + i * du, v = mv + j * dv; if (u > bay.a && u < bay.b && v > v0 && v < v1) cells.push(P(u, v)); }
    const mid = P(mu, mv);
    cells.sort((p, o) => dist(p, mid) - dist(o, mid));
    let n = 0;
    for (const c0 of cells) { if (n >= limit || made >= most) break; if (R.open(c0) && group(make(c0), g)) n++; }
    return n;
  };

  const booths = (limit: number, only?: number) => {
    if (benchOnly && bench && W >= 4.6) {
      let left = limit;
      for (const w0 of straight) for (let t = bench.w / 2 + 0.2; t <= w0.len - bench.w / 2 && left > 0; t += 0.4) {
        const c0 = w0.at(t, 0.05 + bench.d + four.d / 2), e = side(w0.n);
        if (only !== undefined && bayOf(c0) !== only) continue;
        const tb = place(four, c0, w0.n);
        if (group([tb, place(bench, w0.at(t, 0.05 + bench.d / 2), w0.n), seat(add(c0, e, 0.27), w0.n, four.d / 2), seat(add(c0, e, -0.27), w0.n, four.d / 2), ...dress(tb)], 0.3)) { left--; t += bench.w + 0.3; }
      }
      return;
    }
    if (!booth || W < 4.6) return;
    const turned = booth.d > booth.w, w = Math.max(booth.w, booth.d), d = Math.min(booth.w, booth.d);
    let left = limit;
    const order = straight.slice().sort((p, o) => +lengthwise(o) - +lengthwise(p) || +p.glazed - +o.glazed || o.len - p.len);
    for (const w0 of order) {
      for (let t = w / 2 + 0.1; t <= w0.len - w / 2 && left > 0; t += 0.3) {
        const c0 = w0.at(t, d / 2 + 0.05);
        if (only !== undefined && bayOf(c0) !== only) continue;
        const apron = R.span(w0, t - w / 2, t + w / 2, d + 0.1, d + 1.1);
        if (!R.inside(apron) || R.taken.some((h) => overlaps(h, apron))) continue;
        const it = place(booth, c0, turned ? side(w0.n) : w0.n);
        if (group([it, ...(special || /chain|local/.test(it.model ?? '') ? [] : dress(it, 0.76))], 0)) { left--; t += w - 0.28; }
      }
    }
  };

  const lounge = (only?: number) => {
    const sofa = like((i) => i.kind === 'sofa') ?? M('hd_var_acad_sofa_lounge_a', 'sofa'), arm = like((i) => i.kind === 'armchair') ?? M('hd_var_acad_chair_lounge_b', 'armchair'), tab = M('acad_table_coffee', 'coffee_table'), rug = M('hd_var_home_rug_b', 'rug');
    if (!sofa || !arm || !tab) return;
    for (const w0 of straight) for (let t = 1.9; t < w0.len - 1.9; t += 0.6) {
      const c0 = w0.at(t, sofa.d + 0.45 + tab.d / 2), e = side(w0.n);
      if (only !== undefined && bayOf(c0) !== only) continue;
      const tb = place(tab, c0, w0.n);
      if (group([tb, place(sofa, w0.at(t, sofa.d / 2 + 0.06), w0.n), place(arm, add(c0, e, tab.w / 2 + 0.8), flip(e))], 0.4)) {
        if (rug) R.items.push(place(rug, c0, w0.n));
        return;
      }
    }
  };

  const soft = b.p === 'coffee' || b.p === 'tea' || b.has.has('lounge');
  const depth = (p: Fixture) => p.d + 2 * (chair.d - tuck);
  const wide = four.w > 1.15, span = four.w + (wide ? 0 : 2 * (chair.d - tuck));
  const rows = (bay: { a: number; b: number }, limit = 999) => sweep(bay, span + gap + 0.05, depth(four) + gap + 0.05, (c0) => set(four, c0, X, !wide), limit) + sweep(bay, 0.7, 0.7, (c0) => set(four, c0, X, !wide), limit);
  const open = (c0: XZ) => service.every((s) => dist(at(s), c0) > 4.2);
  const longTable = (bay: { a: number; b: number }, limit = 1) => (communal ? sweep(bay, 0.6, 0.6, (c0) => (open(c0) ? set(communal, c0, X) : []), limit, gap + 0.3) : 0);
  const nb = Math.round(clamp(area / 24, 1, 10));

  if (bays.length > 1) {
    bays.forEach((bay, i) => {
      const kind = i === 0 ? 'front' : i === bays.length - 1 ? 'back' : 'mid';
      if (kind === 'front') { if (soft) lounge(i); else booths(3, i); }
      else if (kind === 'mid') { booths(4, i); }
      else { if (!cafe) booths(3, i); if (area > 90 || b.has.has('long')) longTable(bay, area > 250 ? 2 : 1); }
    });
  } else {
    if (soft && area > 50) lounge();
    if (!cafe || b.has.has('booths')) booths(b.has.has('booths') || sit ? nb : Math.ceil(nb / 2));
    if (communal && (area > 110 || b.has.has('long'))) longTable(bays[0], area > 260 ? 2 : 1);
  }

  if (W > 8) for (const bay of bays) sweep(bay, span + gap + 0.05, depth(four) + gap + 0.05, (c0) => set(four, c0, X, !wide), 999);
  for (const w0 of R.runs) {
    const pitch = two.w + 2 * chair.d + 0.6, n = Math.floor((w0.len + 0.4) / pitch), t0 = (w0.len - n * pitch) / 2, e = side(w0.n);
    for (let i = 0; i < n; i++) {
      const c0 = w0.at(t0 + (i + 0.5) * pitch, two.d / 2 + 0.08), t = place(two, c0, w0.n);
      group([t, seat(c0, e, two.w / 2), seat(c0, flip(e), two.w / 2), ...dress(t)], 0.3);
    }
  }
  for (const bay of bays) rows(bay);
  const whole = { a: u0, b: u1 };
  const company = (c0: XZ) => W <= 8 || R.groups.some((g) => dist(at(g[0]), c0) < 3.6);
  for (const d of [X, A]) sweep(whole, 0.5, 0.5, (c0) => (company(c0) ? set(two, c0, d) : []), 999);

  let groups = R.groups as Fixture[][];
  const all = () => [...blocks, ...groups.flat()];
  if (!walks.ok(all())) {
    const gone = walks.unblock(blocks, groups);
    groups = groups.filter((g) => !gone.has(g));
    if (!walks.ok(all())) {
      const kept: Fixture[][] = [];
      for (const g of groups) { kept.push(g); if (!walks.ok([...blocks, ...kept.flat()])) kept.pop(); }
      groups = kept;
    }
  }
  if (groups.length < 2 || (divisions.length ? groups.length < had * 0.8 : groups.length <= had)) return null;

  const added = groups.flat();
  const rugs = R.items.filter((i) => i.kind === 'rug' && added.some((t) => t.kind === 'coffee_table' && dist(at(t), at(i)) < 0.01));
  const plant = M('home_plant', 'plant'), plants: Fixture[] = [];
  if (plant && !pot) {
    const taken = [...fixed.filter(stands), ...blocks, ...added.filter(stands)].map(foot);
    const spots: XZ[] = [];
    for (const d of divisions) for (const [s0, s1] of d.screens) for (const v of [s0 - 0.4, s1 + 0.4]) if (v > d.from + 0.3 && v < d.to - 0.3 && (v < d.way[0] || v > d.way[1])) spots.push(P(d.at, v));
    for (const w0 of R.runs) spots.push(w0.at(0.4, 0.4), w0.at(w0.len - 0.4, 0.4));
    for (const s of spots) {
      if (plants.length >= clamp(Math.round(area / 40), 1, 5)) break;
      const it = place(plant, s, X), bx = foot(it);
      if (!R.inside(bx) || R.held.some((h) => overlaps(h, bx)) || taken.some((h) => overlaps(h, inset(bx, -0.1))) || plants.some((p) => dist(at(p), s) < 4)) continue;
      if (walks.ok([...all(), ...plants, it])) plants.push(it);
    }
  }
  const out = [...fixed, ...blocks, ...added, ...rugs, ...plants];
  for (const i of [...added, ...rugs, ...plants]) if (i.model) hold(f.plan, r.i, i.model);

  const people = npcs.filter((n) => n.role === 'staff');
  const seats = added.filter((i) => i.kind === 'chair' && i.seat), want = clamp(Math.round(seats.length * 0.15), 1, 8);
  let sat = 0;
  for (let i = 0; i < groups.length && sat < want; i++) {
    const g = groups[(i * 7 + seed) % groups.length];
    for (const s of g.filter((o) => o.kind === 'chair' && o.seat).slice(0, 2)) if (sat < want && !people.some((n) => n.x === s.x && n.z === s.z)) { people.push({ x: s.x, z: s.z, yaw: s.yaw, role: 'sit', room: r.i }); sat++; }
  }
  const settings: Setting[] = [];
  if (cook) groups.forEach((g, i) => {
    const sat = people.some((n) => n.role === 'sit' && g.some((o) => o.x === n.x && o.z === n.z));
    const s = settingOf(g, seed + i, sat || (seed + i) % 5 !== 4);
    if (s) settings.push(s);
  });
  return { items: out, npcs: people, divisions, settings };
}

export const coverOf = (r: PRoom, items: Item[]) => items.filter((i) => i.y < 0.3 && i.h > 0.3).reduce((s, i) => s + i.w * i.d, 0) / r.area;
