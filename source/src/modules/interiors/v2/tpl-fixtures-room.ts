import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import { anchors, stairRect, type Item, type Npc } from '../furnish.ts';
import { approach } from '../gen/ease-clear.ts';
import { foot, inwardOf, union } from '../gen/spacing.ts';
import { Grid, inPoly, inset, overlaps, rArea, rectOf, type Rect } from '../geom.ts';
import { isCirculation } from '../kinds.ts';
import { HALF, type Door, type PRoom } from '../plan.ts';
import type { Laid as Setting } from './tpl-fixtures-draw.ts';
import type { Division } from './diningscale-divide.ts';
import type { Floor } from './pass.ts';

export interface Piece { id: string; kind: string; key: string; w: number; h: number; d: number; top: number; solid: boolean; seat?: boolean; y?: number }
export interface Run { len: number; n: XZ; outer: boolean; sill: (t0: number, t1: number) => number; at: (t: number, off: number) => XZ; used: [number, number][]; hung: [number, number][];   glazed: boolean }

export interface Board { kind: 'piece' | 'sign' | 'menu' | 'lamp' | 'noren' | 'slats'; x: number; y: number; z: number; n: XZ; w: number; h: number; k: number }

const KINDS: [RegExp, string][] = [[/pool_table/, 'pool_table'], [/dj_booth/, 'custom'], [/loveseat/, 'sofa'], [/arcade/, 'arcade'], [/booth_bench|bench/, 'bench'], [/booth/, 'booth'], [/stool/, 'stool'], [/armchair|chair_lounge/, 'armchair'], [/chair/, 'chair'], [/sofa/, 'sofa'],
  [/table_high/, 'high_table'], [/two_top|bistro_round|dining_table_round/, 'cafe_table'], [/banquet/, 'round_table'], [/coffee_table/, 'coffee_table'], [/table/, 'table'],
  [/counter_service|coffee_bar/, 'counter'], [/serving_line/, 'serving_counter'], [/back_bar/, 'back_bar'], [/bar_counter/, 'bar_counter'], [/pastry_case/, 'display_case'],
  [/menu_board/, 'menu'], [/fridge_display/, 'cooler'], [/bookshelf/, 'bookshelf'], [/piano/, 'piano'], [/plant$/, 'plant'], [/_art_/, 'art'], [/mirror/, 'mirror'],
  [/rug/, 'rug'], [/floor_lamp/, 'lamp'], [/trash/, 'trash'], [/lectern|host_stand/, 'lectern'], [/fireplace/, 'fireplace'], [/chandelier/, 'chandelier']];

export const add = (p: XZ, d: XZ, k: number): XZ => [p[0] + d[0] * k, p[1] + d[1] * k];
export const side = (d: XZ): XZ => [-d[1], d[0]];
export const flip = (d: XZ): XZ => [-d[0], -d[1]];
const around = (p: XZ, r: number): Rect => ({ x0: p[0] - r, z0: p[1] - r, x1: p[0] + r, z1: p[1] + r });

export class Room {
  f: Floor; r: PRoom; items: Item[] = []; npcs: Npc[] = [];
  tables: XZ[] = [];
  laid: Setting[] = [];
  boards: Board[] = [];
  groups: Item[][] = [];
  divisions: Division[] = [];
  private pocket = 0;
  steps: Rect[] = []; held: Rect[]; taken: Rect[] = []; ways: XZ[]; runs: Run[]; door?: Door; seed: number;
  private g: Grid; private out: Uint8Array; private n = 0;

  constructor(f: Floor, r: PRoom, seed: number, snug = false) {
    this.f = f; this.r = r; this.seed = seed;
    const plan = f.plan, small = snug || r.area < 30;
    this.ways = anchors(plan, r, f.keep);
    this.held = this.ways.map((p) => around(p, small ? 0.5 : 0.65));
    for (const d of r.doors) if (d.kind !== 'window') {
      this.held.push(approach(d, r.i, d.gap + (d.kind === 'exit' ? 1.5 : small ? 1.05 : 1.4), small ? 0.1 : 0, 2.6));
      if (!(d.kind === 'open' && d.w > 4)) this.steps.push(inset(approach(d, r.i, d.gap + 1.5, 0.1, 0.6), -0.3));
    }
    for (const e of plan.exits) {
      if (e.door.a === r.i) this.held.push(around(e.spot, 1.0));
      if (e.land && plan.roomAt(e.land[0], e.land[1]) === r.i) this.held.push(around(e.land, 1.2));
    }
    for (const s of f.stairs) { const q = stairRect(s, 0.8); if (overlaps(q, r.box)) this.held.push(q); }
    for (const l of plan.links) if (l.room === r.i) { this.held.push(around(l.spot, 1)); if (!f.stairs.some((s) => s.link.room === r.i)) this.held.push(around(l.at, 1.6)); }
    const score = (d: Door) => {
      const o = plan.rooms[d.a === r.i ? d.b : d.a];
      return (plan.exits.some((e) => e.door === d && e.out.main) ? 200 : d.kind === 'exit' ? 120 : o && isCirculation(o.kind) ? 100 : o && !/kitchen|stairs|restroom|storage|mechanical/.test(o.kind) ? 50 : 0) + Math.min(d.w, 10);
    };
    this.door = r.doors.filter((d) => d.kind !== 'window').sort((a, b) => score(b) - score(a))[0];
    const g = (this.g = new Grid(r.box, Math.max(0.15, Math.sqrt(rArea(r.box) / 30000)), 1));
    this.out = new Uint8Array(g.n).fill(1);
    g.fill(r.poly, (k) => { this.out[k] = 0; });
    this.runs = this.findRuns();
  }

  rand() { return ((Math.imul(this.seed ^ Math.imul(++this.n, 40503), 2654435761) >>> 8) % 10000) / 10000; }
  get inward(): XZ { return this.door ? inwardOf(this.door, this.r.i) : [0, 1]; }

  get(id: string | undefined): Piece | null {
    if (!id) return null;
    const kind = KINDS.find(([re]) => re.test(id))?.[1] ?? 'custom', m = this.f.exact(`furn_${id}`, kind);
    if (!m) return null;
    const [w, h, d] = m.def.size, top = kind === 'booth' || kind === 'round_table' ? 0.76 : h;
    if (h > this.r.h - 0.1) return null;
    return { id, kind, key: m.key, w, h, d, top: Math.min(top, h), solid: !m.def.ghost && h > 0.3, seat: m.def.seat, y: m.def.y };
  }
  item(p: Piece, c: XZ, face: XZ, y = 0): Item {
    return { kind: p.kind, src: p.id, x: c[0], z: c[1], y, yaw: yawFromDir(face[0], face[1]), w: p.w, h: p.h, d: p.d, solid: p.solid && y < 0.3, seat: p.seat, tint: 0, room: this.r.i, model: p.key };
  }

  inside(q: Rect) {
    const g = this.g, e = Math.min(g.cell * 0.6, (q.x1 - q.x0) / 2, (q.z1 - q.z0) / 2);
    const i0 = g.ci(q.x0 + e), i1 = g.ci(q.x1 - e), j0 = g.cj(q.z0 + e), j1 = g.cj(q.z1 - e);
    if (i0 < 0 || j0 < 0 || i1 >= g.w || j1 >= g.h) return false;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (this.out[j * g.w + i]) return false;
    return true;
  }
  free(q: Rect, gap = 0) {
    const o = inset(q, -gap);
    return this.inside(q) && !this.held.some((h) => overlaps(h, q)) && !this.taken.some((h) => overlaps(h, o));
  }
  group(list: Item[], gap = 0.7): boolean {
    if (!list.length) return false;
    const q = list.filter((i) => i.kind !== 'rug').map(foot).reduce(union);
    if (!this.free(q, gap) || list.some((i) => i.solid && this.steps.some((s) => overlaps(s, foot(i))))) return false;
    this.items.push(...list); this.taken.push(q); this.groups.push(list);
    return true;
  }
  on(host: Item, p: Piece | null, top: number, u = 0, v = 0, turn = 0): Item[] {
    if (!p) return [];
    const n = yawForward(host.yaw) as XZ, c = add(add([host.x, host.z], side(n), u), n, v), it = this.item(p, c, n, host.y + top);
    it.yaw += turn; it.solid = false; it.seat = undefined;
    return [it];
  }

  private findRuns(): Run[] {
    const out: Run[] = [], r = this.r;
    for (const w of new Set(r.walls)) {
      if (w.gap || w.len < 1) continue;
      const s = w.left === r.i ? 1 : -1, outer = w.left < 0 || w.right < 0, face = outer ? 0.02 : HALF + 0.02, n: XZ = [-w.dz * s, w.dx * s];
      const cuts = w.cuts.filter((c) => c.kind !== 'window').sort((a, b) => a.t0 - b.t0);
      let t = 0.12;
      for (const c of [...cuts, { t0: w.len + 0.18, t1: w.len }]) {
        const t0 = t, t1 = c.t0 - 0.3;
        t = Math.max(t, c.t1 + 0.3);
        if (t1 - t0 < 0.8) continue;
        const wins = w.cuts.filter((q) => q.kind === 'window' && q.t1 > t0 && q.t0 < t1);
        out.push({ len: t1 - t0, n, outer, used: [], hung: [], glazed: w.cuts.some((q) => q.kind === 'window'),
          sill: (a, b) => Math.min(r.h, ...wins.filter((q) => q.t0 < t0 + b + 0.1 && q.t1 > t0 + a - 0.1).map((q) => q.y0)),
          at: (u, off) => [w.a[0] + w.dx * (t0 + u) + n[0] * (face + off), w.a[1] + w.dz * (t0 + u) + n[1] * (face + off)] });
      }
    }
    return out.sort((a, b) => b.len - a.len);
  }
  span(run: Run, t0: number, t1: number, o0: number, o1: number) { return rectOf([run.at(t0, o0), run.at(t1, o0), run.at(t0, o1), run.at(t1, o1)]); }

  lean(run: Run, p: Piece | null, t: number, front = 1, gap = 0.05): Item | null {
    if (!p || t < p.w / 2 - 0.01 || t > run.len - p.w / 2 + 0.01) return null;
    if (p.h > 1.15 && run.sill(t - p.w / 2, t + p.w / 2) < p.h) return null;
    const it = this.item(p, run.at(t, p.d / 2 + 0.04), run.n), apron = this.span(run, t - p.w / 2, t + p.w / 2, p.d + 0.1, p.d + front);
    if (!this.inside(apron) || this.taken.some((q) => overlaps(q, apron)) || !this.group([it], gap)) return null;
    this.taken.push(inset(apron, 0.3));
    run.used.push([t - p.w / 2, t + p.w / 2]);
    if (p.h > 1.2) run.hung.push([t - p.w / 2, t + p.w / 2]);
    return it;
  }
  anywhere(p: Piece | null, runs = this.runs, front = 1, centred = true): Item | null {
    if (!p) return null;
    for (const run of runs) {
      if (centred) { const it = this.lean(run, p, run.len / 2, front, 0.15); if (it) return it; }
      for (let t = p.w / 2 + 0.1; t <= run.len - p.w / 2; t += 0.4) { const it = this.lean(run, p, t, front, 0.15); if (it) return it; }
    }
    return null;
  }
  hang(run: Run, p: Piece | null, t: number, y?: number): Item | null {
    if (!p) return null;
    const a = t - p.w / 2, b = t + p.w / 2, at = Math.min(y ?? p.y ?? 1.2, this.r.h - p.h - 0.15);
    if (a < 0.05 || b > run.len - 0.05 || at < 0.8 || run.sill(a, b) < this.r.h || run.hung.some(([u, v]) => u < b + 0.3 && v > a - 0.3)) return null;
    const near = this.span(run, a, b, 0, 0.7);
    if (this.items.some((i) => i.y + i.h > at - 0.05 && i.y < 0.5 && overlaps(foot(i), near))) return null;
    const it = this.item(p, run.at(t, p.d / 2 + 0.03), run.n, at);
    it.solid = false;
    this.items.push(it); run.hung.push([a, b]);
    return it;
  }
  blank(run: Run, t: number, w: number, y: number, h: number, gap = 0.3) {
    const a = t - w / 2, b = t + w / 2;
    if (a < 0.05 || b > run.len - 0.05 || y + h > this.r.h - 0.1 || run.sill(a, b) < this.r.h || run.hung.some(([u, v]) => u < b + gap && v > a - gap)) return false;
    const near = this.span(run, a, b, 0, 0.7);
    return !this.items.some((i) => i.y + i.h > y - 0.05 && i.y < 0.5 && overlaps(foot(i), near));
  }
  board(run: Run, kind: Board['kind'], t: number, y: number, w: number, h: number, k = 0, off = 0.01) {
    const c = run.at(t, off);
    this.boards.push({ kind, x: c[0], y, z: c[1], n: run.n, w, h, k });
    if (off < 0.1) run.hung.push([t - w / 2, t + w / 2]);
  }

  clear(): boolean {
    if (this.joined()) return true;
    const all = this.items, drop = new Set<Item>();
    this.items = []; this.pocket = 0;
    const bare = this.joined();
    this.items = all;
    if (!bare) return false;
    if (this.joined()) return true;
    const without = (g: Item[]) => { const s = new Set(g); return this.items.filter((i) => !s.has(i)); };
    const solid = this.groups.filter((g) => g.some((i) => i.solid)).reverse();
    const one = solid.find((g) => { this.items = without(g); const ok = this.joined(); this.items = all; return ok; });
    if (one) for (const i of one) drop.add(i);
    else {
      const gone: Item[][] = [];
      for (const g of solid) {
        if (gone.length >= solid.length * 0.8) { this.items = all; return false; }
        this.items = without(g); gone.push(g);
        if (this.joined()) break;
      }
      if (!this.joined()) { this.items = all; return false; }
      for (const g of gone.slice().reverse()) {
        const was = this.items;
        this.items = [...was, ...g];
        if (!this.joined()) { this.items = was; for (const i of g) drop.add(i); }
      }
    }
    const near = (p: { x: number; z: number }, q: { x: number; z: number }) => Math.hypot(p.x - q.x, p.z - q.z) < 0.01;
    const heads = [...drop].filter((i) => i.y < 0.3);
    this.items = all.filter((i) => !drop.has(i) && !(i.y > 0.3 && i.y < 1.1 && heads.some((h) => Math.hypot(h.x - i.x, h.z - i.z) < 0.8 && /table/.test(h.kind))));
    this.tables = this.tables.filter(([x, z]) => !heads.some((h) => near(h, { x, z })));
    this.laid = this.laid.filter((t) => !heads.some((h) => near(h, t)));
    this.npcs = this.npcs.filter((n) => n.role !== 'sit' || !heads.some((h) => near(h, n)));
    return this.tables.length > 0;
  }

  joined() {
    const plan = this.f.plan, g = plan.grid, box = inset(this.r.box, -1), i0 = Math.max(0, g.ci(box.x0)), j0 = Math.max(0, g.cj(box.z0));
    const W = Math.min(g.w - 1, g.ci(box.x1)) - i0 + 1, H = Math.min(g.h - 1, g.cj(box.z1)) - j0 + 1, m = new Uint8Array(W * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = (j + j0) * g.w + i + i0; if (plan.cellRoom[k] === this.r.i && plan.reach[k] && !plan.block[k]) m[j * W + i] = 1; }
    const fill = (k0: number, to: number) => {
      const q = [k0]; m[k0] = to;
      for (let h = 0; h < q.length; h++) { const k = q[h], i = k % W; for (const o of [i < W - 1 ? k + 1 : -1, i > 0 ? k - 1 : -1, k + W, k - W]) if (m[o] === 1) { m[o] = to; q.push(o); } }
      return q.length;
    };
    const ends = this.ways.map((p) => (g.cj(p[1]) - j0) * W + g.ci(p[0]) - i0).filter((k) => m[k]);
    if (!ends.length) return true;
    fill(ends[0], 3);
    const want = ends.filter((k) => m[k] === 3);
    for (let k = 0; k < m.length; k++) if (m[k]) m[k] = 1;
    for (const it of this.divisions.length ? [...this.items, ...this.divisions.flatMap((d) => d.blocks)] : this.items) if (it.solid) g.forRect(inset(foot(it), -0.3), (_, i, j) => { if (i >= i0 && j >= j0 && i < i0 + W && j < j0 + H) m[(j - j0) * W + i - i0] = 0; });
    if (!m[want[0]]) return false;
    fill(want[0], 2);
    if (!want.every((k) => m[k] === 2)) return false;
    let open = 0, lost = 0;
    for (let k = 0; k < m.length; k++) if (m[k]) open++;
    for (let k = 0; k < m.length; k++) if (m[k] === 1) lost = Math.max(lost, fill(k, 3));
    const A = g.cell * g.cell;
    if (this.pocket === 0 && !this.items.length) { this.pocket = lost; return true; }
    return !(lost > this.pocket && lost * A >= 2.5 && lost >= open * 0.18);
  }
  open(p: XZ) { return inPoly(this.r.poly, p[0], p[1]); }
}
