import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { Item, Npc } from '../furnish.ts';
import { approach } from '../gen/ease-clear.ts';
import { inwardOf } from '../gen/spacing.ts';
import { Ways } from '../gen/trades-ways.ts';
import { clamp, inPoly, inset, overlaps, rCenter, rd, rectOf, rw, type Rect } from '../geom.ts';
import { clearAt, sideOf, wayIn, type Side } from '../looks/site.ts';
import type { PRoom } from '../plan.ts';
import type { Floor } from './pass.ts';
import type { Picture } from './tpl-f-art.ts';
import { SHAPES, fills, shapeSrc, type Fill, type Shape, type Spread } from './tpl-f-shapes.ts';

const KIT = {
  pew: ['com_pew', 'pew'], altar: ['com_altar', 'altar'], lectern: ['acad_lectern', 'lectern'], grand: ['acad_grand_piano', 'custom'],
  upright: ['acad_piano_upright', 'piano'], chair: ['hd_venues_banquet_chair', 'chair'], woodChair: ['hd_var_acad_chair_library_a', 'chair'],
  plyChair: ['hd_var_acad_chair_student_a', 'chair'], taskChair: ['hd_var_acad_chair_task_a', 'office_chair'], stool: ['acad_stool_lab', 'stool'],
  wing: ['hd_var_acad_chair_lounge_a', 'armchair'], armchair: ['hd_var_home_armchair_a', 'armchair'], sofa: ['hd_var_acad_sofa_lounge_a', 'sofa'],
  softBench: ['hd_var_com_bench_dining_a', 'bench'], slatBench: ['acad_bench_corridor', 'bench'], rug: ['hd_var_home_rug_b', 'rug'],
  plant: ['home_plant', 'plant'], floorLamp: ['home_floor_lamp', 'lamp'], tableLamp: ['home_table_lamp', 'custom'],
  books: ['acad_bookshelf_office', 'bookshelf'], homeBooks: ['home_bookshelf', 'bookshelf'], stand: ['util_music_stand', 'custom'],
  mic: ['util_microphone', 'custom'], speaker: ['util_speaker', 'custom'], mixer: ['util_mixing_console', 'custom'],
  screen: ['acad_projection_screen', 'screen'], tv: ['acad_wall_display', 'wall_tv'], bust: ['util_statue', 'statue'],
  vitrine: ['acad_vitrine_museum', 'display_case'], panel: ['acad_exhibit_panel', 'custom'], trophies: ['acad_trophy_case', 'custom'],
  portrait: ['home_portrait', 'art'], fireplace: ['home_fireplace', 'fireplace'], easel: ['util_easel', 'easel'],
  drafting: ['util_drafting_table', 'custom'], camera: ['util_camera', 'custom'], flatFile: ['util_flat_file', 'custom', 0.97],
  workbench: ['util_workbench', 'workbench'], tools: ['util_tool_cabinet', 'custom'], cabinet: ['util_storage_cabinet', 'custom'],
  cubbies: ['util_cubbies', 'custom', 0.91], toys: ['util_toy_shelf', 'custom'], longTable: ['com_table_communal', 'table', 0.76],
  workTable: ['hd_var_acad_table_group_study_b', 'table', 0.75], bigTable: ['acad_table_conference', 'conference_table', 0.76],
  steelTable: ['com_prep_table', 'prep_table', 0.9], roundTable: ['hd_var_com_table_bistro_round_a', 'cafe_table', 0.75],
  smallTable: ['home_dining_table', 'table', 0.76], desk: ['hd_var_acad_desk_office_a', 'desk', 0.76],
  oldDesk: ['hd_var_acad_desk_office_b', 'desk', 0.76], computer: ['hd_var_acad_monitor_keyboard_a', 'custom'],
  printer3d: ['util_3d_printer', 'custom'], copier: ['acad_printer_mfp', 'printer'], sink: ['home_sink_kitchen', 'custom'],
  steelSink: ['com_kitchen_sink', 'custom'], form: ['com_mannequin', 'custom'], garments: ['com_clothing_rack', 'clothes_rack'],
  laptop: ['hd_clutter_study_laptop', 'custom'], stack: ['hd_clutter_study_book_stack', 'custom'], pad: ['hd_clutter_office_meeting', 'custom'],
  artBooks: ['hd_clutter_living_coffee_table', 'custom'], fruit: ['hd_clutter_kitchen_fruit', 'custom'], jars: ['acad_lab_glassware', 'custom'],
  ark: ['hd_apt_wardrobe', 'wardrobe'], rack: ['util_coat_rack', 'custom'], cloth: ['hd_clutter_shop_folded_shirts', 'custom'],
  bulletin: ['acad_bulletin_board', 'board'], hood: ['acad_fume_hood', 'custom'], seats: ['acad_lecture_seats_row', 'seat_row'],
  hallSeats: ['com_auditorium_seats', 'seat_row'], chalk: ['acad_chalkboard', 'chalkboard'], notes: ['hd_var_acad_whiteboard_a', 'whiteboard'],
  podium: ['acad_podium_instructor', 'instructor'], teacher: ['acad_instructor_desk', 'instructor'], labBench: ['acad_lab_bench', 'lab_bench'],
  projector: ['acad_projector_ceiling', 'projector'], lockers: ['acad_lockers', 'lockers'], pc: ['hd_var_acad_monitor_keyboard_b', 'custom'],
  phones: ['hd_clutter_dorm_headphones', 'custom'], dj: ['com_dj_booth', 'custom'], serverRack: ['acad_server_rack', 'server_rack'],
  lounge: ['hd_var_acad_chair_lounge_b', 'armchair'], couch: ['hd_var_acad_sofa_lounge_b', 'sofa'],
  coffee: ['acad_table_coffee', 'coffee_table', 0.49], homeDesk: ['home_desk', 'desk', 0.75], column: ['hd_arch_historic_column_short', 'custom'],
  doorLeaf: ['hd_arch_historic_door_leaf', 'custom'], railing: ['hd_arch_historic_balustrade', 'custom'],
  cornice: ['hd_arch_historic_cornice', 'custom'], oakPanel: ['hd_arch_historic_wainscot_short', 'custom'],
  microscope: ['acad_lab_microscope', 'custom'], centrifuge: ['acad_lab_centrifuge', 'custom'], scope: ['acad_lab_oscilloscope', 'custom'],
  growBench: ['util_grow_bench', 'custom'], stadiumSeats: ['com_stadium_seats', 'seat_row'], rocker: ['home_rocking_chair', 'custom'],
  chest: ['hd_var_home_dresser_b', 'dresser', 1.2], trestle: ['hd_var_com_table_high_a', 'high_table', 1.07],
  readingTable: ['hd_var_acad_reading_table_a', 'reading_table'], kitchenette: ['util_kitchenette', 'kitchen_counter'],
} satisfies Record<string, [string, string, number?]>;
export type Piece = keyof typeof KIT;

export const ART = {
  old: ['academic_river_valley', 'bar_tall_ships', 'cafe_still_life', 'home_cove', 'bar_farm_sunset'],
  modern: ['academic_ember_abstract', 'cafe_tulips', 'home_blush_abstract', 'home_cranes', 'academic_ink_mountains', 'home_bouquet', 'cafe_sidewalk', 'cafe_citrus', 'cafe_coffee_hills'],
  photo: ['home_lake_dusk', 'bar_night_street', 'bar_jazz_stage', 'academic_nebula', 'academic_colonnade', 'academic_ink_mountains'],
  studio: ['cafe_berries', 'home_canyon', 'home_cranes', 'cafe_tulips', 'home_monstera', 'academic_ember_abstract', 'home_bouquet'],
  calm: ['academic_ink_mountains', 'home_lake_dusk', 'academic_river_valley', 'academic_coneflowers'],
  music: ['bar_jazz_stage', 'bar_live_music', 'bar_psych_sun'],
  nature: ['academic_coneflowers', 'home_monstera', 'home_bouquet', 'home_lake_dusk'],
  more: ['hd_hall_framed_print', 'academic_coneflowers', 'academic_star_chart', 'bar_psych_sun', 'bar_tiger', 'academic_river_valley', 'cafe_still_life', 'home_cove', 'bar_farm_sunset', 'bar_tall_ships', 'home_lake_dusk'],
};

export type Made = Item & { top?: number };
const memo = new WeakMap<Floor, Map<string, Made | null>>();

function load(f: Floor, id: string, kind: string, top?: number): Made | null {
  let m = memo.get(f);
  if (!m) memo.set(f, (m = new Map()));
  let it = m.get(id);
  if (it === undefined) {
    const c = f.exact(`furn_${id}`, kind);
    it = null;
    if (c) {
      const [w, h, d] = c.def.size, y = c.def.y ?? 0;
      it = { kind, src: id, x: 0, z: 0, y, yaw: 0, w, h, d, solid: !c.def.ghost && h > 0.3 && y < 1, tint: 0, room: 0, seat: c.def.seat, model: c.key, top: top ?? h };
    }
    m.set(id, it);
  }
  return it;
}

export const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
export const foot = (i: { x: number; z: number; w: number; d: number; yaw: number }): Rect => {
  const c = Math.abs(Math.cos(i.yaw)), s = Math.abs(Math.sin(i.yaw)), hx = (c * i.w + s * i.d) / 2, hz = (s * i.w + c * i.d) / 2;
  return { x0: i.x - hx, z0: i.z - hz, x1: i.x + hx, z1: i.z + hz };
};
const around = (p: XZ, k: number): Rect => ({ x0: p[0] - k, x1: p[0] + k, z0: p[1] - k, z1: p[1] + k });

export type Deco =
  | { t: 'runner'; u0: number; v0: number; u1: number; v1: number; c: number; edge: number }
  | { t: 'dais'; u0: number; v0: number; u1: number; v1: number; h: number }
  | { t: 'backdrop'; u: number; w: number; h: number; d: number; c: number }
  | { t: 'cross'; p: XZ; n: XZ; y: number; h: number }
  | { t: 'banner'; p: XZ; n: XZ; y: number; h: number; i: number }
  | { t: 'lancet'; p: XZ; n: XZ; y: number; w: number; h: number; i: number }
  | { t: 'niche'; p: XZ; n: XZ; w: number; h: number }
  | { t: 'rows'; u0: number; v0: number; u1: number; v1: number }
  | { t: 'label'; p: XZ; n: XZ; y: number }
  | { t: 'title'; p: XZ; n: XZ; y: number; text: string; dark: boolean }
  | { t: 'riser'; host: Item; d: number; shift: number; c: number }
  | { t: 'acoustic'; p: XZ; n: XZ; y: number; w: number; h: number; c: number }
  | { t: 'pots'; host: Item; y: number; seed: number }
  | { t: 'spread'; host: Item; y: number; kind: Spread; i: number }
  | { t: 'pic'; p: XZ; n: XZ; y: number; w: number; h: number; pic: Picture; frame: number }
  | { t: 'cloth'; x: number; z: number; yaw: number; w: number; d: number }
  | { t: 'drape'; p: XZ; n: XZ; w: number; h: number };

export class Room {
  f: Floor; r: PRoom; seed: number;
  items: Item[] = []; npcs: Npc[] = []; deco: Deco[] = [];
  sides: Side[];
  o: XZ = [0, 0]; n: XZ = [0, 1]; W = 0; D = 0;
  front?: Side;
  entry: XZ;
  low = 0.95;
  private keep: Rect[] = [];
  private taken: { q: Rect; top: number }[] = [];
  private hung: Item[] = [];
  private rnd: number;
  private artN = 0;
  private shown = new Set<string>();
  private made: WeakMap<Made, Fill> = new WeakMap();
  private ways?: Ways;

  constructor(f: Floor, r: PRoom) {
    this.f = f; this.r = r; this.seed = hash(`${f.b.id}/${r.src.id}`); this.rnd = this.seed || 1;
    this.sides = r.walls.filter((w) => w.len > 0.8 && !w.gap).map((w) => sideOf(r, w));
    const p = f.plan, deep = r.area < 40 ? 1.0 : 1.3;
    for (const d of r.doors) if (d.kind !== 'window') this.keep.push(approach(d, r.i, d.gap + (d.kind === 'exit' ? 1.7 : deep), -0.1, 3.2));
    for (const e of p.exits) { if (e.door.a === r.i) this.keep.push(around(e.spot, 1)); if (e.land && p.roomAt(e.land[0], e.land[1]) === r.i) this.keep.push(around(e.land, 1.1)); }
    for (const l of p.links) if (l.room === r.i) { this.keep.push(around(l.spot, 1)); this.keep.push(around(l.at, 1.6)); }
    for (const k of f.keep) if (p.roomAt(k[0], k[1]) === r.i) this.keep.push(around(k, 0.45));
    this.entry = wayIn(p, r)?.at ?? rCenter(r.inner);
    this.face(this.bestFront());
  }

  rand() { this.rnd = (Math.imul(this.rnd, 1664525) + 1013904223) >>> 0; return this.rnd / 4294967296; }
  pick<T>(l: T[]) { return l[Math.floor(this.rand() * l.length) % l.length]; }

  get(k: Piece, s = 1): Made | null {
    const [id, kind, top] = KIT[k] as [string, string, number?], it = load(this.f, id, kind, top);
    return it && s !== 1 ? { ...it, w: it.w * s, h: it.h * s, d: it.d * s, top: it.top! * s } : it;
  }
  shape(s: Shape, fill: Fill = {}, size?: [number, number, number]): Made {
    const [w0, h0, d0, solid] = SHAPES[s], [w, h, d] = size ?? [w0, h0, d0];
    const it: Made = { kind: 'custom', src: shapeSrc(s), x: 0, z: 0, y: 0, yaw: 0, w, h, d, solid: !!solid, tint: this.items.length, room: 0, top: h };
    this.made.set(it, { seed: this.seed + this.items.length * 17 + this.artN, ...fill });
    return it;
  }
  fresh(set: string[], s = 1, more: string[] = []): Made | null {
    for (const l of [set, more]) for (let i = 0; i < l.length; i++) {
      const id = l[(this.seed + i) % l.length];
      if (this.shown.has(id)) continue;
      const it = this.picture(id, s);
      if (it) { this.shown.add(id); return it; }
    }
    return null;
  }
  unshow(it: Made) { this.shown.delete(it.src!.replace(/^hd_art_/, '')); }
  art(set: string[], s = 1): Made | null { return this.picture(set[(this.seed + this.artN++) % set.length], s); }
  private picture(id: string, s: number): Made | null {
    const it = load(this.f, id.startsWith('hd_') ? id : `hd_art_${id}`, 'art');
    if (!it) return null;
    s = Math.min(s, Math.max(0.6, (this.r.h - this.low - 0.45) / it.h));
    return { ...it, w: it.w * s, h: it.h * s, y: Math.max(this.low, 1.65 - (it.h * s) / 2) };
  }

  private edge(n: XZ) {
    const b = this.r.inner, [cx, cz] = rCenter(b);
    const W = n[0] ? rd(b) : rw(b), D = n[0] ? rw(b) : rd(b);
    return { o: [cx - (n[0] * D) / 2, cz - (n[1] * D) / 2] as XZ, W, D };
  }
  private wallAt(o: XZ, n: XZ): Side | undefined {
    let best: Side | undefined, bd = 0.9;
    for (const s of this.sides) {
      if (s.n[0] * n[0] + s.n[1] * n[1] < 0.97) continue;
      const t = (o[0] - s.w.a[0]) * s.w.dx + (o[1] - s.w.a[1]) * s.w.dz;
      if (t < -0.2 || t > s.len + 0.2) continue;
      const q = s.at(t), d = Math.hypot(q[0] - o[0], q[1] - o[1]);
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }
  bestFront(long = 1): XZ {
    let best: XZ = [0, 1], bs = -Infinity;
    const door = this.r.faces?.door;
    for (const n of [[1, 0], [-1, 0], [0, 1], [0, -1]] as XZ[]) {
      const { o, W, D } = this.edge(n), s = this.wallAt(o, n);
      let sc = Math.hypot(o[0] - this.entry[0], o[1] - this.entry[1]) / Math.max(W, D) * 4 + (D - W) / Math.max(W, D) * 5 * long;
      if (door) sc -= Math.hypot(o[0] - door.at[0], o[1] - door.at[1]) * 3;
      if (s) {
        const t = this.along(s, o);
        sc += 1.5;
        for (const c of s.w.cuts) if (Math.abs((c.t0 + c.t1) / 2 - t) < Math.min(W / 2, 3) + (c.t1 - c.t0) / 2) sc -= c.kind === 'window' ? 1 : 3;
      } else sc -= 2;
      if (sc > bs) { bs = sc; best = n; }
    }
    return best;
  }
  face(n: XZ) {
    const e = this.edge(n);
    this.n = n; this.W = e.W; this.D = e.D; this.o = e.o;
    this.front = this.wallAt(e.o, n);
    if (this.front) { const q = this.front.at(this.along(this.front, e.o)), d = (q[0] - e.o[0]) * n[0] + (q[1] - e.o[1]) * n[1]; this.o = q; this.D -= d; }
  }
  along(s: Side, p: XZ) { return (p[0] - s.w.a[0]) * s.w.dx + (p[1] - s.w.a[1]) * s.w.dz; }
  P(u: number, v: number): XZ { return [this.o[0] + this.n[1] * u + this.n[0] * v, this.o[1] - this.n[0] * u + this.n[1] * v]; }
  UV(p: XZ): XZ { const x = p[0] - this.o[0], z = p[1] - this.o[1]; return [x * this.n[1] - z * this.n[0], x * this.n[0] + z * this.n[1]]; }
  dir(u: number, v: number): XZ { return [this.n[1] * u + this.n[0] * v, -this.n[0] * u + this.n[1] * v]; }
  box(u0: number, v0: number, u1: number, v1: number) { return rectOf([this.P(u0, v0), this.P(u1, v1)]); }

  inside(q: Rect, e = 0.1) {
    const P = this.r.poly, x0 = q.x0 - e, x1 = q.x1 + e, z0 = q.z0 - e, z1 = q.z1 + e;
    return inPoly(P, x0, z0) && inPoly(P, x1, z0) && inPoly(P, x0, z1) && inPoly(P, x1, z1) && inPoly(P, (x0 + x1) / 2, z0) && inPoly(P, (x0 + x1) / 2, z1) && inPoly(P, x0, (z0 + z1) / 2) && inPoly(P, x1, (z0 + z1) / 2);
  }
  free(q: Rect, gap = 0.05, edge = 0.1, solid = true) {
    if (!this.inside(q, edge) || this.keep.some((k) => overlaps(k, q))) return false;
    const g = inset(q, -gap);
    return !this.taken.some((t) => overlaps(t.q, g)) && (!solid || !this.ways || this.ways.allows([q]));
  }
  keepWays() {
    const p = this.f.plan, r = this.r, ways: XZ[] = [];
    for (const d of r.doors) {
      if (d.kind === 'window') continue;
      const n = inwardOf(d, r.i), k = p.nearest(d.at[0] + n[0] * 0.45, d.at[1] + n[1] * 0.45, 1.2, (q) => p.cellRoom[q] === r.i && !!p.reach[q]);
      if (k >= 0) ways.push(p.pt(k));
    }
    for (const e of p.exits) if (e.door.a === r.i) ways.push(e.spot);
    for (const l of p.links) if (l.room === r.i) ways.push(l.spot);
    this.ways = new Ways(p, r, ways, 0.36);
    this.ways.stand(this.items.filter((i) => i.solid).map(foot));
  }
  hold(q: Rect) { this.keep.push(q); }
  clearOnly(list: Rect[]) { this.keep = list; }
  fix(m: Made, p: XZ, n: XZ, y = 0): Made { this.take(foot({ x: p[0], z: p[1], w: m.w, d: m.d, yaw: yawFromDir(n[0], n[1]) }), y + m.h); return this.add(m, p, yawFromDir(n[0], n[1]), y); }
  take(q: Rect, top = 1) { this.taken.push({ q, top }); }

  private add(it: Made, p: XZ, yaw: number, y = it.y): Made {
    const { top, ...rest } = it;
    const out: Made = { ...rest, x: p[0], z: p[1], y, yaw, room: this.r.i };
    Object.defineProperty(out, 'top', { value: top, enumerable: false });
    const fill = this.made.get(it);
    if (fill) fills.set(out, fill);
    if (this.ways && out.solid) this.ways.stand([foot(out)]);
    this.items.push(out);
    return out;
  }
  put(it: Made | Piece | null, p: XZ, n: XZ, o: { gap?: number; edge?: number } = {}): Made | null {
    const m = typeof it === 'string' ? this.get(it) : it;
    if (!m || m.h > this.r.h - 0.1) return null;
    const yaw = yawFromDir(n[0], n[1]), q = foot({ x: p[0], z: p[1], w: m.w, d: m.d, yaw });
    if (m.h < 0.1) return this.inside(q, 0.05) ? this.add(m, p, yaw) : null;
    if (!this.free(q, o.gap ?? 0.05, o.edge ?? 0.1, m.solid)) return null;
    if (m.h > 1.1 && this.hung.some((h) => h.y < m.h && overlaps(foot(h), inset(q, -0.1)))) return null;
    this.take(q, m.h);
    return this.add(m, p, yaw, 0);
  }
  at(it: Made | Piece | null, u: number, v: number, du = 0, dv = -1, o: { gap?: number; edge?: number } = {}) { return this.put(it, this.P(u, v), this.dir(du, dv), o); }
  near(it: Made | Piece | null, u: number, v: number, du = 0, dv = -1, reach = 1.5, gap = 0.1) {
    for (let k = 0; k <= reach; k += 0.5) for (const [a, b] of k ? [[k, 0], [-k, 0], [0, k], [0, -k], [k, k], [-k, k], [k, -k], [-k, -k]] : [[0, 0]]) {
      const got = this.at(it, u + a, v + b, du, dv, { gap });
      if (got) return got;
    }
    return null;
  }
  on(host: Made | null, it: Piece, a = 0, b = 0, turn = 0) {
    const m = this.get(it);
    if (!host || !m) return null;
    const fx = -Math.sin(host.yaw), fz = -Math.cos(host.yaw);
    const out = this.add(m, [host.x + fx * b + fz * a, host.z + fz * b - fx * a], host.yaw + turn, host.top ?? host.h);
    out.solid = false;
    return out;
  }
  onDeck(deck: Made | null, it: Made | Piece | null, a = 0, b = 0, turn = 0) {
    const m = typeof it === 'string' ? this.get(it) : it;
    if (!deck || !m) return null;
    const fx = -Math.sin(deck.yaw), fz = -Math.cos(deck.yaw), out = this.add(m, [deck.x + fx * b + fz * a, deck.z + fz * b - fx * a], deck.yaw + turn, deck.h);
    out.seat = false;
    return out;
  }
  spread(host: Made | null, kind: Spread) { if (host) this.deco.push({ t: 'spread', host, y: host.top ?? host.h, kind, i: (this.seed + this.deco.length * 3) % 60 }); }
  hangPic(s: Side, t: number, pic: Picture, w: number, h: number, y = Math.max(this.low, 1.6 - h / 2), frame = 0x303034) {
    this.mark(s, t, w / 2, y, y + h);
    this.deco.push({ t: 'pic', p: s.at(t), n: s.n, y, w, h, pic, frame });
  }
  picNear(pic: Picture, w: number, h: number, goal: XZ, y = Math.max(this.low, 1.6 - h / 2), frame = 0x303034) {
    let best: [Side, number] | null = null, bk = Infinity;
    for (const s of this.sides) for (let t = w / 2 + 0.3; t <= s.len - w / 2 - 0.3; t += 0.3) {
      const p = s.at(t), k = Math.hypot(p[0] - goal[0], p[1] - goal[1]);
      if (k < bk && this.bare(s, t, w / 2, y, y + h)) { bk = k; best = [s, t]; }
    }
    if (best) this.hangPic(best[0], best[1], pic, w, h, y, frame);
    return !!best;
  }
  spots(pitch: number, most: number, each: (i: number) => { w: number; h: number; y?: number; put: (s: Side, t: number) => void } | null, only?: (s: Side) => boolean) {
    let n = 0;
    for (const s of [...this.sides].sort((a, b) => b.len - a.len)) {
      if (only && !only(s)) continue;
      const k = Math.floor((s.len - 0.4) / pitch) || (s.len > 1.9 ? 1 : 0), step = s.len / Math.max(1, k);
      for (let i = 0; i < k && n < most; i++) {
        const m = each(n);
        if (!m) return n;
        const y = m.y ?? Math.max(this.low, 1.6 - m.h / 2);
        for (const d of [0, 0.4, -0.4, 0.8, -0.8]) {
          const t = (i + 0.5) * step + d;
          if (Math.abs(d) > step / 3 || !this.bare(s, t, m.w / 2, y, y + m.h, 0.2)) continue;
          m.put(s, t); n++;
          break;
        }
      }
    }
    return n;
  }
  pots(host: Made | null) { if (host) this.deco.push({ t: 'pots', host, y: host.top ?? host.h, seed: this.seed + this.items.length * 31 }); }
  by(host: Made, it: Made | Piece | null, a: number, b: number, turn = Math.PI) {
    const fx = -Math.sin(host.yaw), fz = -Math.cos(host.yaw), yaw = host.yaw + turn;
    return this.put(it, [host.x + fx * b + fz * a, host.z + fz * b - fx * a], [-Math.sin(yaw), -Math.cos(yaw)], { gap: -0.12, edge: 0.08 });
  }
  seatAround(t: Made | null, seat: Piece, n: number, sit = 0) {
    if (!t) return;
    const s = this.get(seat);
    if (!s) return;
    for (const side of [1, -1]) for (let i = 0; i < n; i++) {
      const c = this.by(t, s, ((i + 0.5) / n - 0.5) * (t.w - 0.2), side * (t.d / 2 + s.d / 2 - 0.05), side > 0 ? Math.PI : 0);
      if (c && this.rand() < sit) this.sit(c);
    }
  }
  sit(c: Item) { if (this.npcs.length < 6) this.npcs.push({ x: c.x, z: c.z, yaw: c.yaw, role: 'sit', room: this.r.i }); }
  stand(p: XZ, look: XZ, role: Npc['role'] = 'guest') {
    if (!this.free(around(p, 0.3), 0.05, 0.1, false)) return;
    this.npcs.push({ x: p[0], z: p[1], yaw: yawFromDir(look[0] - p[0], look[1] - p[1]), role, room: this.r.i });
  }

  wall(it: Made | Piece | null, o: { goal?: XZ; gap?: number; front?: number; off?: number } = {}): Made | null {
    const m = typeof it === 'string' ? this.get(it) : it;
    if (!m) return null;
    const c: { p: XZ; s: Side; k: number }[] = [], half = m.w / 2;
    for (const s of this.sides) {
      if (s.len < m.w + 0.3) continue;
      const yaw = yawFromDir(s.n[0], s.n[1]), lo = half + 0.15, hi = s.len - half - 0.15, steps = Math.max(0, Math.ceil((hi - lo) / 0.4));
      for (let i = 0; i <= steps; i++) {
        const t = steps ? lo + ((hi - lo) * i) / steps : s.len / 2;
        if (!clearAt(s.w, t, half + 0.05, 0, m.h > 1.2 ? m.h : 0.7)) continue;
        const p = s.at(t, m.d / 2 + 0.04 + (o.off ?? 0)), q = foot({ x: p[0], z: p[1], w: m.w, d: m.d, yaw });
        if (!this.free(q, o.gap ?? 0.15, 0, false)) continue;
        const fr = o.front ?? 0.7, a = s.at(t, m.d + 0.06 + (o.off ?? 0) + fr / 2), aq = foot({ x: a[0], z: a[1], w: Math.max(0.4, m.w - 0.2), d: fr, yaw });
        if (fr > 0 && (!this.inside(aq, 0) || this.taken.some((k) => overlaps(k.q, aq)))) continue;
        c.push({ p, s, k: (o.goal ? Math.hypot(p[0] - o.goal[0], p[1] - o.goal[1]) : 0) + Math.min(t - lo, hi - t) * 0.15 });
      }
    }
    c.sort((a, b) => a.k - b.k);
    for (const { p, s } of this.ways ? c.filter((_, i) => i % Math.max(1, Math.floor(c.length / 12)) === 0 || i < 4).slice(0, 16) : c.slice(0, 6)) {
      const got = this.put(m, p, s.n, { gap: o.gap ?? 0.15, edge: 0 });
      if (got) { const fr = o.front ?? 0.7; if (fr > 0) this.softAhead(got, fr); return got; }
    }
    return null;
  }
  private softAhead(m: Item, fr: number) {
    const fx = -Math.sin(m.yaw), fz = -Math.cos(m.yaw);
    this.take(foot({ x: m.x + fx * (m.d / 2 + fr / 2), z: m.z + fz * (m.d / 2 + fr / 2), w: Math.max(0.4, m.w - 0.3), d: fr, yaw: m.yaw }), 0);
  }

  bare(s: Side, t: number, half: number, y0: number, y1: number, space = 0.25) {
    if (t - half < 0.25 || t + half > s.len - 0.25 || y1 > this.r.h - 0.15 || !clearAt(s.w, t, half + 0.2, y0 - 0.1, y1 + 0.1)) return false;
    const p = s.at(t, 0.3), q = foot({ x: p[0], z: p[1], w: half * 2 + space * 2, d: 0.6, yaw: yawFromDir(s.n[0], s.n[1]) });
    return !this.hung.some((h) => h.y < y1 + 0.1 && h.y + h.h > y0 - 0.1 && overlaps(foot(h), q)) && !this.taken.some((k) => k.top > y0 - 0.05 && overlaps(k.q, q));
  }
  mark(s: Side, t: number, half: number, y0: number, y1: number) {
    const p = s.at(t, 0.05);
    this.hung.push({ kind: 'mark', x: p[0], z: p[1], y: y0, yaw: yawFromDir(s.n[0], s.n[1]), w: half * 2, h: y1 - y0, d: 0.1, solid: false, tint: 0, room: this.r.i });
  }
  hangOn(s: Side, t: number, m: Made | null, y?: number) {
    if (!m) return null;
    const it = this.add(m, s.at(t, m.d / 2 + 0.012), yawFromDir(s.n[0], s.n[1]), y ?? m.y);
    it.solid = false;
    this.hung.push(it);
    return it;
  }
  hang(it: Made | Piece | null, goal?: XZ, y?: number, only?: (s: Side) => boolean) {
    const m = typeof it === 'string' ? this.get(it) : it;
    if (!m) return null;
    const y0 = y ?? m.y, g = goal ?? rCenter(this.r.inner);
    let best: [Side, number] | null = null, bk = Infinity;
    for (const s of this.sides) {
      if (only && !only(s)) continue;
      for (let t = m.w / 2 + 0.3; t <= s.len - m.w / 2 - 0.3; t += 0.3) {
        const p = s.at(t), k = Math.hypot(p[0] - g[0], p[1] - g[1]);
        if (k < bk && this.bare(s, t, m.w / 2, y0, y0 + m.h)) { bk = k; best = [s, t]; }
      }
    }
    return best && this.hangOn(best[0], best[1], m, y0);
  }
  line(make: (i: number) => Made | null, pitch: number, most: number, each?: (s: Side, t: number, it: Item) => void, only?: (s: Side) => boolean) {
    let n = 0;
    for (const s of [...this.sides].sort((a, b) => b.len - a.len)) {
      if (only && !only(s)) continue;
      const k = Math.floor((s.len - 0.4) / pitch) || (s.len > 1.9 ? 1 : 0), step = s.len / Math.max(1, k);
      for (let i = 0; i < k && n < most; i++) {
        const m = make(n);
        if (!m) return n;
        for (const d of [0, 0.4, -0.4, 0.8, -0.8]) {
          const t = (i + 0.5) * step + d;
          if (Math.abs(d) > step / 3 || !this.bare(s, t, m.w / 2, m.y, m.y + m.h, 0.3)) continue;
          const it = this.hangOn(s, t, m)!;
          each?.(s, t, it); n++;
          break;
        }
      }
    }
    return n;
  }
  grid(su: number, sv: number, v0: number, v1: number, margin = 1): XZ[] {
    const W = this.W - margin * 2, D = v1 - v0;
    if (D < 0.5) return [];
    const nu = Math.max(1, Math.floor(W / su + 0.25)), nv = Math.max(1, Math.floor(D / sv + 0.25)), out: XZ[] = [];
    const pu = Math.min(W / nu, su * 1.4), pv = Math.min(D / nv, sv * 1.4);
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) out.push([(i - (nu - 1) / 2) * pu, (v0 + v1) / 2 + (j - (nv - 1) / 2) * pv]);
    return out;
  }
  anywhere(it: Piece | Made | null, n: XZ = this.n, gap = 1, edge = 1) {
    const m = typeof it === 'string' ? this.get(it) : it;
    if (!m) return null;
    const b = this.r.box, step = clamp(Math.sqrt(this.r.area) / 16, 0.4, 1.2), yaw = yawFromDir(n[0], n[1]);
    const [cx, cz] = rCenter(this.r.inner), spots: XZ[] = [];
    const e0 = Math.min(1, edge);
    for (let z = b.z0 + e0; z < b.z1 - e0; z += step) for (let x = b.x0 + e0; x < b.x1 - e0; x += step) spots.push([x, z]);
    spots.sort((p, q) => Math.hypot(p[0] - cx, p[1] - cz) - Math.hypot(q[0] - cx, q[1] - cz));
    let tries = 0;
    for (const [x, z] of spots) {
      if (!this.free(foot({ x, z, w: m.w, d: m.d, yaw }), gap, edge, false)) continue;
      const got = this.put(m, [x, z], n, { gap });
      if (got || ++tries > 12) return got;
    }
    return null;
  }
}
