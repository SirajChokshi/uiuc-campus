import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import { makeRng } from '../../../core/load.ts';
import { CATALOG } from '../catalog.ts';
import { itemRect, type Item, type Npc } from '../furnish.ts';
import { approach } from '../gen/ease-clear.ts';
import { clamp, inPoly, inset, overlaps, rd, rw } from '../geom.ts';
import { clearAt, sideOf, type Side } from '../looks/site.ts';
import type { PRoom } from '../plan.ts';
import { Fit, SIDES, extent, part, turn, type Bit, type Dir, type Set as Group } from './academic-fit.ts';
import { hold } from './kits-held.ts';
import type { Floor } from './pass.ts';
import { ART, type Art } from './wide-teach-art.ts';
import { srcOf, type Drawn, type Spread } from './wide-teach-draw.ts';

const STOCK = {
  padded: ['chair', 'hd_venues_banquet_chair acad_chair_student'],
  wooden: ['chair', 'hd_var_acad_chair_library_a acad_chair_library'],
  stack: ['chair', 'sc_dorm_stack_chair hd_var_acad_chair_student_a acad_chair_student'],
  refectory: ['table', 'sc_era1920_dining_table_long com_table_communal'],
  communal: ['table', 'com_table_communal acad_table_group_study'],
  oak: ['table', 'uiuc_ike_dining_table home_dining_table'],
  small: ['table', 'home_dining_table'],
  round: ['cafe_table', 'sc_dorm_round_table home_dining_table_round'],
  pedestal: ['cafe_table', 'sc_era1920_pedestal_table home_dining_table_round'],
  trainer: ['table', 'sc_dorm_training_table util_folding_table'],
  study: ['table', 'hd_var_acad_table_group_study_b acad_table_group_study'],
  lectern: ['lectern', 'acad_lectern'],
  piano: ['piano', 'acad_piano_upright'],
  books: ['bookshelf', 'home_bookshelf acad_bookshelf_office'],
  chest: ['dresser', 'sc_era1920_chest_drawers home_dresser'],
  easy: ['armchair', 'sc_dorm_lounge_armchair hd_soft_framed_armchair'],
  morris: ['armchair', 'sc_era1920_morris_chair hd_soft_framed_armchair'],
  sofa: ['sofa', 'sc_dorm_lounge_sofa hd_soft_pillow_sofa'],
  low: ['coffee_table', 'sc_dorm_coffee_table acad_table_coffee'],
  rug: ['rug', 'hd_var_home_rug_b home_rug'],
  plant: ['plant', 'sc_clutter_plant_floor home_plant'],
  toys: ['cabinet', 'util_toy_shelf'],
  cubbies: ['cabinet', 'util_cubbies'],
  steel: ['cabinet', 'acad_storage_cabinet'],
  board: ['whiteboard', 'acad_whiteboard'],
  tv: ['wall_tv', 'hd_var_acad_wall_display_b acad_wall_display'],
  notes: ['custom', 'hd_clutter_office_meeting'],
  laptop: ['custom', 'hd_clutter_study_laptop'],
  cups: ['custom', 'hd_clutter_cafe_counter_cups'],
} satisfies Record<string, [string, string]>;
export type Slot = keyof typeof STOCK;

const memo = new WeakMap<Floor, Map<Slot, Bit | null>>();
const seeds = new WeakMap<Floor, number>();

export function seedOf(f: Floor) {
  let s = seeds.get(f);
  if (s === undefined) seeds.set(f, (s = Math.floor(makeRng(29, `teach:${f.b.id}`)() * 1000)));
  return s;
}

export function stock(f: Floor, slot: Slot): Bit | null {
  let m = memo.get(f);
  if (!m) memo.set(f, (m = new Map()));
  let b = m.get(slot);
  if (b !== undefined) return b;
  b = null;
  const [kind, ids] = STOCK[slot], base = CATALOG[kind];
  for (const id of ids.split(' ')) {
    const got = f.exact(`furn_${id}`, kind);
    if (!got || got.def.parts || got.def.hang) continue;
    const [w, h, d] = got.def.size, y = kind === 'custom' ? 0 : got.def.y ?? base?.y ?? 0, seat = base?.seat;
    b = { kind, src: `furn_${id}`, w, h, d, y, seat, solid: !got.def.ghost && !base?.ghost && h > 0.3 && y < 1, model: got.key, top: h };
    break;
  }
  m.set(slot, b);
  return b;
}

export const drawn = (d: Drawn, w: number, h: number, depth: number, y = 0): Bit => ({ kind: 'custom', src: srcOf(d), w, h, d: depth, y, solid: false, top: h });
export const spreadOn = (host: Bit, what: Spread, v: number, w = host.w * 0.85, d = host.d * 0.85): Group => [part(drawn({ is: 'spread', what, v: v % 4 }, w, 0.1, d), 0, 0, 0, { y: host.top })];
export const on = (b: Bit | null, host: Bit, x = 0, z = 0, f: Dir = 0): Group => (b ? [part(b, x, z, f, { y: host.top })] : []);
export const firm = (g: Group): Group => g.map((p) => ({ ...p, opt: false }));

export const dot = (a: XZ, b: XZ) => a[0] * b[0] + a[1] * b[1];
export const fwd = (i: { yaw: number }): XZ => yawForward(i.yaw);
export const idOf = (i: Item) => i.model?.split('|')[0] ?? i.src ?? '';

export class Room {
  a: Fit; f: Floor; r: PRoom; seed: number; sides: Side[];
  constructor(f: Floor, r: PRoom) {
    this.f = f; this.r = r; this.a = new Fit(f, r); this.seed = seedOf(f);
    this.a.budget = 400;
    this.sides = r.walls.filter((w) => w.len > 0.9).map((w) => sideOf(r, w));
    for (const d of r.doors) if (d.kind !== 'window' && d.kind !== 'open') this.a.keep.push(approach(d, r.i, d.gap + 1.1, -0.15, 2.6));
  }
  m(s: Slot): Bit { return stock(this.f, s) ?? this.a.bit(CATALOG[STOCK[s][0]] ? STOCK[s][0] : 'crates'); }
  opt(s: Slot) { return stock(this.f, s); }
  get n() { return this.a.tint; }

  fronts(): Dir[] {
    const a = this.a, home = a.doorRot(), out: [Dir, number][] = [];
    for (const k of SIDES) {
      a.face(k);
      const ratio = a.W / a.D;
      let s = a.blank(0) * 3 + (k === home ? 0.6 : 0) - (k === turn(home + 2) ? 1.2 : 0);
      if (ratio > 1.5) s -= (ratio - 1.2) * 2;
      if (ratio < 0.4) s -= 1.5;
      for (const d of this.r.doors) { const [u, v] = a.back(d.at); if (v < 1.2 && u > -0.5 && u < a.W + 0.5) s -= 2; }
      out.push([k, s]);
    }
    return out.sort((p, q) => q[1] - p[1]).map(([k]) => k);
  }

  board(most = 3.7): Item | undefined {
    const a = this.a, b = this.m('board');
    for (const want of [most, 2.6, 2.0]) {
      const w = Math.min(b.w, want, a.W - 0.6);
      if (w < 1.6) continue;
      const h = clamp((b.h * w) / b.w / 0.85, 0.95, b.h), y = Math.min(0.95, this.r.h - h - 0.2);
      if (a.hang({ ...b, w, h, y }, [0], 0.5)) return a.items[a.items.length - 1];
    }
    return undefined;
  }

  rows(unit: Group, per: number, v0: number, most: number, block: number, pitch: number, aisle = 1.0, back = 0.3) {
    const a = this.a, e = extent(unit), w = rw(e) + 0.02, step = Math.max(pitch, rd(e) + 0.15);
    const lay = (edge: number, dv: number, align: number) => () => {
      const span = a.W - 2 * edge;
      let nb = 1, n = 0;
      for (let q = 1; q <= 6; q++) { const k = Math.min(block, Math.floor((span - (q - 1) * aisle) / q / w)); if (k < 1) break; if (q * k > nb * n) { nb = q; n = k; } }
      const all = nb * n * w + (nb - 1) * aisle, u0 = edge + (span - all) * align;
      let got = 0;
      for (let v = v0 + dv - e.z0; v + e.z1 < a.D - back && got < most; v += step)
        for (let q = 0; q < nb; q++) for (let i = 0; i < n && got < most; i++) if (a.put(unit, u0 + q * (n * w + aisle) + (i + 0.5) * w, v, 0, 0)) got += per;
    };
    a.best([lay(0.4, 0, 0.5), lay(0.4, 0.4, 0.5), lay(0.3, 0, 0), lay(0.3, 0, 1)], () => a.seats);
  }

  dress(what: Spread) {
    const tables = this.a.items.filter((i) => i.kind === 'table');
    tables.forEach((t, i) => {
      const b = spreadOn({ ...t, src: '', top: t.h }, what, i + this.n)[0].b;
      this.a.items.push({ ...t, kind: 'custom', src: b.src, y: t.h, w: b.w, h: b.h, d: b.d, solid: false, model: undefined, seat: undefined });
    });
  }

  groups(make: (i: number) => Group, most: number, v0: number, v1 = this.a.D - 0.4, gap = 1.0, edge = 0.5) {
    const a = this.a;
    const at = (f: Dir, g: number, e: number) => () => { a.grid(e, v0, a.W - e, v1, g, g, (i, j) => make(i + j * 3), { f, most, gap: g * 0.7 }); };
    a.best([at(0, gap, edge), at(1, gap, edge), at(0, gap * 0.75, 0.3), at(1, gap * 0.75, 0.3)], () => a.seats);
  }

  lean(g: Group | Bit | null, sides: Dir[], frac = 0.5, gap = 0.15): Item[] | null {
    if (!g) return null;
    const a = this.a, S = Array.isArray(g) ? g : [part(g)], e = extent(S), w = rw(e), h = Math.max(...S.map((p) => (p.y ?? 0) + p.b.h));
    for (const s of sides) {
      const L = a.len(s);
      if (L < w + 0.1) continue;
      const c = clamp(L * frac, w / 2 + 0.05, L - w / 2 - 0.05);
      for (let k = 0; k * 0.4 <= L; k++) for (const sg of k ? [1, -1] : [1]) {
        const t = c + sg * k * 0.4;
        if (t - w / 2 < 0 || t + w / 2 > L || !a.walled(s, t, w, 0.3, Math.min(2.2, Math.max(0.6, h)))) continue;
        const p = a.at(...a.wallUV(s, t, -0.3)), q = a.at(...a.wallUV(s, t + w / 2, 0.3)), o = a.at(...a.wallUV(s, t - w / 2, -0.3));
        const box = { x0: Math.min(o[0], q[0], p[0]), x1: Math.max(o[0], q[0]), z0: Math.min(o[1], q[1]), z1: Math.max(o[1], q[1]) };
        if (a.hung.some((x) => x.y0 < h + 0.05 && overlaps(x.box, box))) continue;
        const got = a.onWall(S, s, t, 0.02, gap);
        if (got) return got;
      }
    }
    return null;
  }

  art(art: Art, w: number, v = 0, tag = '', mid = 1.75): Bit {
    const [pw, ph] = ART[art];
    let h = (w * ph) / pw;
    const room = this.r.h - 1.45;
    if (h > room) { w *= room / h; h = room; }
    return drawn({ is: 'art', art, v, tag }, w, h, 0.04, clamp(mid - h / 2, 1.25, Math.max(1.25, this.r.h - h - 0.2)));
  }

  hang(b: Bit, o: { toward?: XZ; near?: XZ; apart?: number } = {}): Item | null {
    const a = this.a, r = this.r, half = b.w / 2, apart = o.apart ?? 1.2;
    if (b.y + b.h > r.h - 0.1) return null;
    const up = a.items.filter((i) => i.y > 0.6 && i.d < 0.3 && i.kind !== 'clock');
    const tall = a.items.filter((i) => i.y < 0.5 && i.h > b.y - 0.05 && !i.seat);
    let best: Item | null = null, bs = Infinity;
    for (const s of this.sides) {
      if (o.toward && dot(s.n, o.toward) < 0.9) continue;
      const yaw = yawFromDir(s.n[0], s.n[1]);
      for (let t = half + 0.3; t <= s.len - half - 0.3; t += 0.25) {
        if (!clearAt(s.w, t, half + 0.2)) continue;
        if (s.w.cuts.some((c) => c.kind !== 'window' && c.t0 < t + half + 0.7 && c.t1 > t - half - 0.7)) continue;
        const p = s.at(t, b.d / 2 + 0.012), q = s.at(t, 1.2);
        if (!inPoly(r.poly, q[0], q[1])) continue;
        let gap = 6;
        for (const i of up) gap = Math.min(gap, Math.hypot(i.x - p[0], i.z - p[1]) - i.w / 2 - half);
        if (gap < apart) continue;
        const it: Item = { kind: b.kind, src: b.src, x: p[0], z: p[1], y: b.y, yaw, w: b.w, h: b.h, d: b.d, solid: false, tint: 0, room: r.i, model: b.model };
        const front = inset(itemRect(it), -0.35);
        if (tall.some((i) => overlaps(front, itemRect(i)))) continue;
        const cost = (o.near ? Math.hypot(o.near[0] - p[0], o.near[1] - p[1]) * 2 : -gap) + Math.abs(t - s.len / 2) * 0.15;
        if (cost < bs) { bs = cost; best = it; }
      }
    }
    if (best) { a.items.push(best); a.hung.push({ box: inset(itemRect(best), -0.1), y0: best.y, y1: best.y + best.h }); }
    return best;
  }

  people(was: Npc[]) {
    const a = this.a, seats = a.items.filter((i) => i.seat && !i.solid && i.kind === 'chair');
    const mid = seats.length ? seats.reduce((s, i) => [s[0] + i.x / seats.length, s[1] + i.z / seats.length], [0, 0]) : [0, 0];
    for (const n of was) {
      if (!seats.length) break;
      const last = a.npcs[0];
      seats.sort((p, q) => (last ? Math.hypot(p.x - last.x, p.z - last.z) - Math.hypot(q.x - last.x, q.z - last.z) : Math.hypot(p.x - mid[0], p.z - mid[1]) - Math.hypot(q.x - mid[0], q.z - mid[1])));
      const s = seats.splice(last && seats.length > 1 ? 1 : 0, 1)[0];
      a.npcs.push({ x: s.x, z: s.z, yaw: s.yaw, role: 'sit', room: this.r.i });
    }
  }

  done() {
    for (const i of this.a.items) if (i.model && i.src?.startsWith('furn_')) hold(this.f.plan, this.r.i, i.model);
    return this.a.laid();
  }
}
