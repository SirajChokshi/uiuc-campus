import { courtHall, layCourts } from './fix/gyms-courts.ts';
import { v2Floor, v2Furnishing, v2Room, v2Rooms } from './v2/run.ts';
import { clearWindowsSteps } from './v2/windows-clear.ts';
import { senseLayout } from './v2/sense-layouts.ts';
import type { Business, XZ } from '../../core/data.ts';
import { yawForward, yawFromDir } from '../../core/geo.ts';
import { makeRng } from '../../core/load.ts';
import { furnishAmenity } from './fix/rooms-amenities.ts';
import { CATALOG, itemKind, knownKind, vocab, type ItemDef } from './catalog.ts';
import { parkVehicles } from './indoor-cars.ts';
import { furnishDeck } from './fix/garages-deck.ts';
import type { Setting } from './character.ts';
import { refit } from './gen/right-fit.ts';
import { mendSettled, rememberFurnishing } from './fix/essentials-seen.ts';
import { placeFeatures } from './looks/features.ts';
import { furnishSpace } from './looks/furnish.ts';
import { furnishApartment } from './gen/apartments-furnish.ts';
import { mendHomes } from './v2/homes-mend.ts';
import { isLane, laneBank } from './gen/lanes.ts';
import './fix/essentials-beds.ts';
import { clearApproaches, keepOut } from './gen/ease-clear.ts';
import { isGrand, spareFlight } from './gen/stairs.ts';
import { hangDryer, keepsHeight, mensRoom } from './fixtures.ts';
import { furnishBrand, openFloor } from './gen/brands-layout.ts';
import { branded } from './gen/brands.ts';
import { furnishEatery } from './gen/dining-layout.ts';
import { missedEatery, seatDiners } from './fix/entries-seats.ts';
import { dressEateriesSteps, noteEateries } from './fix/eateries-decor.ts';
import { openRooms } from './gen/dining-reach.ts';
import { cover, offSeg, roomsIn, trails } from './climb/prep-furnish.ts';
import { Grid, clamp, inRect, inset, maxRect, overlaps, rArea, rCenter, rd, rw, segDist, type Rect } from './geom.ts';
import { cardioRows, fitnessFloor, strengthFloor, type Gear } from './gym.ts';
import type { Kind } from './kinds.ts';
import { isNarrow, researchKinds } from './match.ts';
import { sportOf, type Sport } from './sport.ts';
import { goalInset, lanesIn, rinkCorner } from './sportmodels.ts';
import { HALF, type Door, type PLink, type Plan, type PRoom } from './plan.ts';
import { filledWhole, furnishBar } from './gen/barkit.ts';
import { furnishTrade } from './gen/trades.ts';
import { furnishPavilion, pavilionStairs } from './fix/onward-pavilions.ts';

export interface Item { kind: string; src?: string; x: number; z: number; y: number; yaw: number; w: number; h: number; d: number; solid: boolean; tint: number; room: number; seat?: boolean;   model?: string;   ownLamp?: boolean; parts?: ItemDef['parts'] }
export interface Npc { x: number; z: number; yaw: number; role: 'staff' | 'guest' | 'sit'; room: number }
export interface FurnishOpts {
  density?: number;
  modelOf?: (kind: string, src: string, room: PRoom, vary: number) => { key: string; def: ItemDef; local?: boolean } | null | undefined;
  knows?: (src: string, room: PRoom) => boolean;
  lineup?: (kind: string, src: string, room: PRoom) => string[];
  local?: (room: PRoom) => string[];
  tenant?: (id: string) => Business | undefined;
  exact?: (id: string, kind: string) => NonNullable<ReturnType<NonNullable<FurnishOpts['modelOf']>>> | null;
  keep?: XZ[];
  building?: string;
}
type Given = { kind: string; at: XZ; yaw?: number; size?: [number, number, number] };

export const CUSTOM = 'custom';
const VARIED = new Set(['art', 'poster']);
const BUILT = new Set(['pillar', 'curtain', 'aquarium', 'signboard', 'alumni_photo', 'serve_station',
  'pool_basin', 'crash_pad', 'ice_surface', 'dasher_boards', 'track_surface', 'wrestling_mat', 'lounger']);
export function resolve(src: string, o: FurnishOpts, r: PRoom, kind = itemKind(src), vary = 0): { kind: string; src: string; def: ItemDef; model?: string; ownLamp?: boolean } {
  const m = kind && BUILT.has(kind) ? null : o.modelOf?.(kind ?? CUSTOM, src, r, VARIED.has(kind ?? '') ? vary % 4 : 0);
  if (m) return { kind: kind ?? CUSTOM, src, def: m.def, model: m.key, ownLamp: (m.local && m.def.hang && /light|lamp|pendant|chandelier/.test(`${kind} ${src}`)) || undefined };
  const k = kind ?? 'crates';
  return { kind: k, src, def: CATALOG[k] };
}

export function itemRect(i: { x: number; z: number; w: number; d: number; yaw: number }): Rect {
  const c = Math.abs(Math.cos(i.yaw)), s = Math.abs(Math.sin(i.yaw)), hx = (c * i.w + s * i.d) / 2, hz = (s * i.w + c * i.d) / 2;
  return { x0: i.x - hx, z0: i.z - hz, x1: i.x + hx, z1: i.z + hz };
}
const hanging = (i: Item) => !!CATALOG[i.kind]?.hang || (i.kind === CUSTOM && i.y > 1.8 && /light|lamp|pendant|chandelier/.test(i.src ?? ''));
const headroom = (own: boolean | undefined, h: number, top: number) => (own ? clamp((top - 2) / h, 0.35, 1) : 1);
const KIT = ['net_court', 'sport_net', 'wall_court', 'wall_court_front', 'pitch', 'goalposts', 'play_goal', 'infield', 'cage_tunnel', 'backstop', 'putting_green', 'golf_flag', 'range_bay', 'ring_floor', 'ring_fence', 'parallel_bars', 'beam', 'vault', 'bowling_pair', 'engine_truck', 'hay_stack', 'backdrop', 'prayer_rows', 'minbar_steps', 'torah_cabinet'];
for (const k of KIT) BUILT.add(k);
const isSolid = (def: ItemDef, h: number, y: number) => !def.ghost && h > 0.3 && y < 1 && !def.hang;

const PLACED: Record<string, [string | null, string?]> = {
  study_chair: ['chair'], desk_chair: ['office_chair'], dorm_desk: ['desk'], dorm_closet: ['wardrobe'], closet_rod: [null, 'dorm_closet_shelf'], fancoil: [null, 'dorm_heater'], pendant: [null, 'pendant_light'], exit_sign: [null], low_chest: ['dresser'],
  loft_bed: ['twin_bed', 'dorm_bed_lofted'], minifridge: ['fridge', 'microfridge'], tv_stand: ['tv', 'tv'], washer_dryer: ['washer'], dishwasher: ['kitchen_counter', 'dishwasher'],
  kitchen_sink: ['kitchen_counter', 'sink_kitchen'], counter_module: ['kitchen_counter', 'cabinet_base'], sink_row: ['vanity'], shower_stall: ['shower'],
  mail_bank: ['mailboxes'], corkboard: ['board'], extinguisher: [null, 'fire_extinguisher_cabinet'], towel_bar: [null, 'towel_rack'],
};
const slight = (given: number, real: number) => Math.abs(Math.log(given / real)) < Math.log(1.35);

export function givenItems(plan: Plan, r: PRoom, list: Given[], o: FurnishOpts = {}): Item[] {
  const out: Item[] = [];
  for (const f of list) {
    if (!f?.at || !Number.isFinite(f.at[0] + f.at[1])) continue;
    const given = Array.isArray(f.size) && f.size.length >= 3 && f.size[0] > 0 && f.size.slice(0, 3).every((q) => Number.isFinite(q) && q >= 0) ? f.size : null;
    let v = vocab(String(f.kind ?? ''));
    const short = given?.[0] ?? 9;
    if (v === 'counter' && list.some((q) => q?.kind === 'kitchen_sink')) v = short < 1.2 ? 'counter_module' : 'kitchen_counter';
    else if (v === 'vanity' && short < 1.4) v = 'sink';
    else if (v === 'round_table' && short < 1.3) v = 'cafe_table';
    const [k, look] = Object.hasOwn(PLACED, v) ? PLACED[v] : [knownKind(v)];
    const name = look ?? (k ? v : String(f.kind));
    if (Object.hasOwn(PLACED, v) && !k && !look) continue;
    let got = resolve(name, o, r, k, out.length);
    if (!k && got.def.hang && /light/.test(v) && v !== 'pendant') continue;
    if (!k && !got.model) {
      const guess = look ? null : itemKind(v);
      if (!guess) continue;
      got = resolve(name, o, r, guess, out.length);
    }
    if (got.model && given && k && CATALOG[got.kind] && Math.abs(Math.log(given[0] / got.def.size[0])) > Math.log(1.7)) got = resolve(name, {}, r, got.kind);
    const { kind, def, model, ownLamp } = got, [x, z] = plan.frame.toLocal(f.at[0], f.at[1]);
    const dim = (i: number) => {
      const real = def.size[i], q = given?.[i];
      if (!q || (model && i === 1 && keepsHeight(kind, v, q, real))) return real;
      if (!model || !i || slight(q, real)) return q;
      return i === 2 || q < real * 0.4 ? real : clamp(q, real * 0.65, real * 1.4);
    };
    const fit = headroom(ownLamp, dim(1), r.h), w = dim(0) * fit, h = dim(1) * fit, d = dim(2) * fit;
    const y = def.hang ? r.h - h : def.y ?? 0, yaw = (f.yaw ?? 0) - plan.frame.angle;
    const n = v === 'closet_rod' && given ? clamp(Math.round(given[0] / def.size[0]), 1, 4) : 1, span = n > 1 ? given![0] / n : w;
    for (let i = 0; i < n; i++) {
      const s = (i - (n - 1) / 2) * span;
      out.push({ kind, src: f.kind, x: x + Math.cos(yaw) * s, z: z - Math.sin(yaw) * s, y, yaw, w: span, h, d, solid: isSolid(def, h, y), tint: out.length, room: r.i, seat: def.seat, model, ownLamp, parts: w === def.size[0] ? def.parts : undefined });
    }
  }
  return out;
}

type Dir = 0 | 1 | 2 | 3;
interface Part { k: string; u: number; v: number; f: Dir; w?: number; h?: number; d?: number; y?: number; t?: number }
const P = (k: string, u: number, v: number, f: Dir = 0, o: Partial<Part> = {}): Part => ({ k, u, v, f, ...o });
const DV: XZ[] = [[0, 1], [1, 0], [0, -1], [-1, 0]];
const opp = (f: Dir) => ((f + 2) % 4) as Dir;

const SEATED = new Set<Kind>(['lecture', 'theater', 'worship']);
const SELF_CONTAINED = new Set<Setting>(['salon', 'court', 'court_stage', 'art_gallery', 'mixer', 'help_desk', 'froyo', 'exhibit_hall']);
const isOpen = (r: PRoom) => r.kind === 'corridor' || r.kind === 'concourse' || r.kind === 'hall';

class Arranger {
  plan: Plan; room: PRoom; o: FurnishOpts; R: () => number;
  box: Rect; rot: Dir; W: number; D: number;
  items: Item[] = []; npcs: Npc[] = []; taken: Rect[] = []; keep: Rect[]; hung: Rect[] = []; budget: number;
  door: Door | undefined; tint: number; about: string;
  trade: string;
  featured: string[] = [];
  attraction = false;
  wants: string[]; local: string[]; via = new Map<string, string>(); bare: boolean;
  annex: boolean;

  constructor(plan: Plan, room: PRoom, o: FurnishOpts, keep: Rect[], budget: number, shape?: 'deep' | 'wide', part = room.inner) {
    this.plan = plan; this.room = room; this.o = o; this.keep = keep; this.budget = budget;
    this.R = makeRng(3, `furnish:${o.building ?? ''}:${plan.floor.level}:${room.src.id}`);
    this.tint = Math.floor(this.R() * 97);
    const biz = room.src.tenant ? o.tenant?.(room.src.tenant) : undefined;
    this.about = `${room.src.name ?? ''} ${room.src.use ?? ''} ${biz?.name ?? room.src.tenant ?? ''} ${biz?.category ?? ''}`.toLowerCase();
    this.trade = biz ? `${biz.category ?? ''} ${biz.subcategory ?? ''} ${biz.layout ?? ''}`.toLowerCase() : '';
    const listed = Array.isArray(room.src.furnishings) ? room.src.furnishings.map((f) => String(f?.item ?? '')) : researchKinds(String(room.src.kind).toLowerCase());
    this.local = o.local?.(room) ?? [];
    this.wants = room.look?.items || this.local.length ? [...new Set([...this.local, ...(room.look?.items ?? []), ...listed])] : listed;
    for (const w of this.wants) { const k = knownKind(w); if (k && k !== w && !this.via.has(k) && o.knows?.(w, room)) this.via.set(k, w); }
    this.box = inset(part, HALF + 0.06);
    this.annex = part !== room.inner;
    this.bare = !!room.look?.lamp || room.h > plan.height || /exposed|concrete|metal|sky|dome|coffer|ornate/.test(plan.ceilOf(room));
    this.door = room.faces?.door ?? branded(room)?.door ?? room.doors.find((d) => d.kind === 'exit') ?? room.doors.find((d) => d.a === room.i) ?? room.doors.slice().sort((p, q) => q.w - p.w)[0];
    let rot: Dir = rw(this.box) > rd(this.box) ? 1 : 0;
    if (this.door) {
      const n = inward(this.door, room.i);
      rot = Math.abs(n[0]) > Math.abs(n[1]) ? (n[0] < 0 ? 1 : 3) : n[1] < 0 ? 0 : 2;
    }
    const w = rot % 2 ? rd(this.box) : rw(this.box), d = rot % 2 ? rw(this.box) : rd(this.box);
    if (room.faces) { if (room.src.kind !== 'stage') rot = opp(rot); }
    else if ((shape === 'deep' && w > d * 1.15) || (shape === 'wide' && d > w * 1.15)) {
      const c = rCenter(this.box), q = this.back2(rot, this.door?.at ?? c);
      rot = ((rot + (q < 0.5 ? 3 : 1)) % 4) as Dir;
    }
    if (SEATED.has(room.kind) && room.doors.length > 1 && !room.faces) {
      this.rot = rot;
      const cost = (k: Dir) => {
        this.rot = k;
        const W = k % 2 ? rd(this.box) : rw(this.box);
        return (k === rot ? 0 : 0.5) + (k === opp(rot) ? 2 : 0) + room.doors.reduce((s, q) => { const [u, v] = this.back(q.at); return s + (v < 4 ? (u > W * 0.15 && u < W * 0.85 ? 3 : 1) : 0); }, 0);
      };
      const was = rot, square = Math.abs(Math.log(w / d)) < 0.2;
      rot = ([0, 1, 2, 3] as Dir[]).filter((k) => k % 2 === was % 2 || square).sort((p, q) => cost(p) - cost(q))[0];
    }
    this.rot = rot;
    this.W = rot % 2 ? rd(this.box) : rw(this.box); this.D = rot % 2 ? rw(this.box) : rd(this.box);
  }
  private back2(rot: Dir, p: XZ) {
    const b = this.box, fx = (p[0] - b.x0) / rw(b), fz = (p[1] - b.z0) / rd(b);
    return [fx, 1 - fz, 1 - fx, fz][rot];
  }
  at(u: number, v: number): XZ {
    const b = this.box;
    switch (this.rot) {
      case 0: return [b.x0 + u, b.z0 + v];
      case 1: return [b.x0 + v, b.z1 - u];
      case 2: return [b.x1 - u, b.z1 - v];
      default: return [b.x1 - v, b.z0 + u];
    }
  }
  back(p: XZ): XZ {
    const b = this.box;
    switch (this.rot) {
      case 0: return [p[0] - b.x0, p[1] - b.z0];
      case 1: return [b.z1 - p[1], p[0] - b.x0];
      case 2: return [b.x1 - p[0], b.z1 - p[1]];
      default: return [p[1] - b.z0, b.x1 - p[0]];
    }
  }
  yaw(f: number) { const a = this.at(0, 0), b = this.at(DV[f][0], DV[f][1]); return yawFromDir(b[0] - a[0], b[1] - a[1]); }
  private memo = new Map<string, ReturnType<typeof resolve>>();
  private resolve(k: string, vary = 0) {
    const via = this.via.get(k), key = VARIED.has(k) ? `${k}#${vary % 4}` : k;
    let hit = this.memo.get(key);
    if (!hit) this.memo.set(key, (hit = resolve(via ?? k, this.o, this.room, via ? k : itemKind(k), vary)));
    return hit;
  }
  spec(w: string, when: boolean) {
    if (!when || !this.knows(w)) return undefined;
    const m = this.o.modelOf?.(CUSTOM, w, this.room, 0);
    if (!m) return undefined;
    const kind = knownKind(w) ?? itemKind(w) ?? CUSTOM;
    this.memo.set(w, { kind, src: w, def: m.def, model: m.key });
    return w;
  }
  adopt(kind: string, src: string, as = src): Gear | null {
    const m = this.o.modelOf?.(kind, src, this.room, 0);
    if (!m) return null;
    const k = `${kind}@${src}`;
    this.memo.set(k, { kind, src: as, def: m.def, model: m.key });
    return { k, id: m.key, local: !!m.local };
  }
  lineup(kind: string, src: string) { return this.o.lineup?.(kind, src, this.room) ?? []; }
  built(k: string) { this.memo.set(k, resolve(k, {}, this.room, k)); }
  goal() {
    for (const w of ['hockey_goal', 'goal']) {
      const m = this.o.knows?.(w, this.room) ? this.o.modelOf?.('hockey_goal', w, this.room, 0) : null;
      if (m && m.def.size[0] < 3.2 && m.def.size[1] < 2) { this.memo.set(w, { kind: 'hockey_goal', src: w, def: m.def, model: m.key }); return w; }
    }
    this.built('hockey_goal');
    return 'hockey_goal';
  }
  owns(kind: string) { return this.local.some((w) => knownKind(w) === kind); }
  knows(w: string) { return !!this.o.knows?.(w, this.room); }
  def(k: string) { return this.resolve(k).def; }
  size(k: string) { return this.def(k).size; }
  pick<T>(a: T[]) { return a[Math.floor(this.R() * a.length)]; }

  make(p: Part): Item {
    const tint = p.t ?? this.tint;
    let got = this.resolve(p.k, Math.abs(tint));
    if (got.model) {
      const off = [p.w, p.h, p.d].map((w, i) => (w === undefined ? 1 : w / got.def.size[i]));
      if (off.some((q) => q > 1.6 || q < 0.6) && CATALOG[got.kind]) got = resolve(p.k, {}, this.room);
    }
    const { kind, src, def, model, ownLamp } = got;
    const dim = (want: number | undefined, i: number) => want ?? def.size[i];
    const [x, z] = this.at(p.u, p.v);
    const top = this.room.h, fit = headroom(ownLamp, dim(p.h, 1), top), w = dim(p.w, 0) * fit, h = kind === 'pillar' ? top : Math.min(dim(p.h, 1) * fit, top - 0.02), d = dim(p.d, 2) * fit;
    const y = p.y ?? (def.hang ? top - h : Math.min(def.y ?? 0, Math.max(0, top - h - 0.05)));
    return { kind, src, x, z, y, yaw: this.yaw(p.f), w, h, d, solid: isSolid(def, h, y), tint, room: this.room.i, seat: def.seat, model, ownLamp, parts: w === def.size[0] ? def.parts : undefined };
  }

  fits(it: Item) {
    const r = itemRect(it);
    if (!it.solid && !it.seat) return it.y > 0.2 || this.plan.roomAt(it.x, it.z) === this.room.i;
    if (r.x0 < this.box.x0 - 0.03 || r.x1 > this.box.x1 + 0.03 || r.z0 < this.box.z0 - 0.03 || r.z1 > this.box.z1 + 0.03) return false;
    const soft = inset(r, it.solid ? 0 : 0.15);
    return !this.taken.some((t) => overlaps(t, r)) && !this.keep.some((t) => overlaps(t, soft)) && !this.npcs.some((n) => overlaps(r, { x0: n.x - 0.4, x1: n.x + 0.4, z0: n.z - 0.4, z1: n.z + 0.4 }));
  }
  put(parts: Part | Part[], all = false): boolean {
    if (this.taken.length >= this.budget) return false;
    let its = ([] as Part[]).concat(parts).map((p) => this.make(p));
    const spare = (i: Item) => hanging(i) && !i.ownLamp;
    if (this.bare && its.some(spare)) { its = its.filter((i) => !spare(i)); if (!its.length) return false; }
    if (its[0].model && its[0].src === 'computer_workstation') its = its.filter((i) => i.kind !== 'computer');
    if (!this.fits(its[0]) || (all && !its.every((i, n) => !n || this.fits(i)))) return false;
    const ok = all ? its : its.filter((i, n) => !n || this.fits(i));
    for (const i of ok) { this.items.push(i); if (i.solid || i.seat) this.taken.push(itemRect(i)); }
    return true;
  }
  try(make: (u: number, v: number) => Part | Part[], spots: XZ[], all = false): XZ | null {
    for (const s of spots) if (this.put(make(s[0], s[1]), all)) return s;
    return null;
  }

  hasWindow(side: Dir, t: number, w: number) {
    const p = this.wallPt(side, t, -0.15);
    return this.room.windows.some((q) => Math.hypot(q.at[0] - p[0], q.at[1] - p[1]) < (q.w + w) / 2 + 0.1);
  }
  len(side: Dir) { return side % 2 ? this.D : this.W; }
  wallPt(side: Dir, t: number, depth: number): XZ { return this.at(...this.wallUV(side, t, depth)); }
  wallUV(side: Dir, t: number, depth: number): XZ {
    return side === 0 ? [t, depth] : side === 2 ? [t, this.D - depth] : side === 1 ? [depth, t] : [this.W - depth, t];
  }
  onWall(side: Dir, t: number, k: string, o: Partial<Part> = {}, off = 0): Part {
    const d = o.d ?? this.size(k)[2], [u, v] = this.wallUV(side, t, d / 2 + off + 0.01);
    return P(k, u, v, side, o);
  }
  solidWall(side: Dir, t: number, w: number) {
    const L = this.len(side);
    if (t - w / 2 < 0 || t + w / 2 > L) return false;
    if (this.hasWindow(side, t, w)) return false;
    for (const s of [-0.45, 0, 0.45]) {
      const p = this.wallPt(side, t + s * w, 0);
      if (!this.room.walls.some((wl) => { if (offSeg(p, wl.a, wl.b, 0.6)) return false; const q = segDist(p[0], p[1], wl.a, wl.b); if (q.d > 0.6) return false; const m = q.t * wl.len; return !wl.cuts.some((c) => m > c.t0 - 0.2 && m < c.t1 + 0.2); })) return false;
    }
    return true;
  }
  hang(k: string, sides: Dir[] = [0, 1, 3, 2], frac = 0.5, o: Partial<Part> = {}) {
    const w = o.w ?? this.size(k)[0];
    for (const s of sides) for (const df of [0, 0.12, -0.12, 0.25, -0.25, 0.35, -0.35]) {
      const t = clamp(this.len(s) * (frac + df), w / 2 + 0.1, Math.max(w / 2 + 0.1, this.len(s) - w / 2 - 0.1));
      if (!this.solidWall(s, t, w)) continue;
      const p = this.onWall(s, t, k, o, -0.07), it = this.make(p), r = inset(itemRect(it), -0.1);
      if (this.hung.some((h) => overlaps(h, r)) || this.items.some((i) => i.y < 0.1 && i.h > it.y + 0.2 && overlaps(itemRect(i), inset(r, -0.05)))) continue;
      this.items.push(it); this.hung.push(r);
      return true;
    }
    return false;
  }
  against(k: string, sides: Dir[] = [1, 3, 0, 2], frac = 0.5, o: Partial<Part> = {}, more?: (p: Part) => Part[], any = false) {
    const [w0, h0] = this.size(k), w = o.w ?? w0, tall = !any && (o.h ?? h0) > 1.25;
    for (const s of sides) for (const df of [0, 0.15, -0.15, 0.3, -0.3, 0.45, -0.45]) {
      const L = this.len(s);
      if (L < w + 0.1) break;
      const t = clamp(L * (frac + df), w / 2 + 0.05, L - w / 2 - 0.05);
      if ((tall || k === 'fireplace') && !this.solidWall(s, t, w)) continue;
      const p = this.onWall(s, t, k, o);
      if (this.put(more ? [p, ...more(p)] : p)) return p;
    }
    return null;
  }
  row(k: string, side: Dir, gap = 0.1, max = 99, from = 0.3, to = this.len(side) - 0.3, any = false) {
    const [w, h] = this.size(k);
    let n = 0;
    for (let t = from + w / 2; t + w / 2 <= to && n < max; t += w / 2) {
      if ((any || h < 1.25 || this.solidWall(side, t, w)) && this.put(this.onWall(side, t, k, { t: this.tint + n }))) { n++; t += w / 2 + gap; }
    }
    return n;
  }
  grid(u0: number, v0: number, u1: number, v1: number, du: number, dv: number, make: (u: number, v: number, i: number, j: number) => Part | Part[] | null, max = 200): number {
    const nu = Math.max(0, Math.floor((u1 - u0) / du + 0.01)), nv = Math.max(0, Math.floor((v1 - v0) / dv + 0.01));
    let n = 0;
    if (!nu || !nv) {
      const g = make((u0 + u1) / 2, (v0 + v1) / 2, 0, 0);
      return g && u1 - u0 > du * 0.6 && v1 - v0 > dv * 0.6 && this.put(g) ? 1 : 0;
    }
    const thin = this.o.density ?? 1;
    if (nu * nv > max * 1.25 && max >= 8 && Math.min(du, dv) >= 2) {
      const k = Math.sqrt((nu * nv) / (max * 1.15));
      return this.grid(u0, v0, u1, v1, Math.min(du * k, Math.max(du, u1 - u0)), Math.min(dv * k, Math.max(dv, v1 - v0)), make, Math.ceil(max * 1.3));
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu && n < max; i++) {
      if (nu * nv * 2 > max && this.R() > Math.max(0.5, (2 * max) / (nu * nv)) * thin) continue;
      const u = (u0 + u1) / 2 + (i - (nu - 1) / 2) * du, v = (v0 + v1) / 2 + (j - (nv - 1) / 2) * dv;
      for (const [a, c] of NUDGE) {
        const g = make(u + (a * du) / 4, v + (c * dv) / 4, i, j);
        if (!g) break;
        if (this.put(g)) { n++; break; }
      }
    }
    return n;
  }
  npc(u: number, v: number, f: number, role: Npc['role'] = 'guest') {
    const [x, z] = this.at(u, v), k = this.plan.grid.idx(x, z);
    if (k < 0 || this.plan.cellRoom[k] !== this.room.i || !this.plan.free(k)) return false;
    const r = { x0: x - 0.3, x1: x + 0.3, z0: z - 0.3, z1: z + 0.3 };
    if (this.taken.some((t) => overlaps(t, r))) return false;
    this.npcs.push({ x, z, yaw: this.yaw(f), role, room: this.room.i });
    return true;
  }
}

export const inward = (d: Door, room: number): XZ => (d.a === room ? d.n : [-d.n[0], -d.n[1]]);

const rel = (p: Part, k: string, fwd: number, side: number, turn: number, o: Partial<Part> = {}): Part => {
  const [fu, fv] = DV[p.f];
  return P(k, p.u + fu * fwd + fv * side, p.v + fv * fwd - fu * side, ((p.f + turn) % 4) as Dir, o);
};

function tableSet(a: Arranger, k: string, seat: string, u: number, v: number, f: Dir = 0, ends = false): Part[] {
  const [w, , d] = a.size(k), t = P(k, u, v, f), out = [t], off = d / 2 + 0.22;
  if (k === 'round_table') return [t, ...[0, 1, 2, 3].flatMap((q) => [-0.35, 0.35].map((s) => rel(rel(t, k, 0, 0, q), seat, d / 2 + 0.2, s, 2)))];
  const n = Math.max(1, Math.round(w / (seat === 'office_chair' ? 0.85 : 0.75)));
  for (let i = 0; i < n; i++) for (const s of [1, -1]) out.push(rel(t, seat, s * off, ((i + 0.5) / n - 0.5) * w, s > 0 ? 2 : 0));
  if (ends) out.push(rel(t, seat, 0, w / 2 + 0.3, 3), rel(t, seat, 0, -w / 2 - 0.3, 1));
  return out;
}
const deskSet = (k: string, u: number, v: number, f: Dir, pc = true, seat = 'office_chair') => {
  const p = P(k, u, v, f);
  return [p, ...(pc ? [rel(p, 'computer', 0, 0, 0)] : []), rel(p, seat, 0.65, 0, 2)];
};
const loungeSet = (u: number, v: number, f: Dir, t = 0) => {
  const p = P('coffee_table', u, v, f, { t });
  return [p, P('rug', u, v, f, { t }), rel(p, 'sofa', -1.05, 0, 0, { t }), rel(p, 'armchair', 1.05, -0.6, 2, { t: t + 1 }), rel(p, 'armchair', 1.05, 0.6, 2, { t: t + 1 })];
};
const NUDGE: XZ[] = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]];
const spotsIn = (a: Arranger, v: number, ...vs: number[]): XZ[] => [v, ...vs, a.D * 0.3, a.D * 0.65, a.D * 0.22].flatMap((q) => [0.5, 0.35, 0.65, 0.22, 0.78].map((s): XZ => [a.W * s, q]));

function desk(a: Arranger, k: string, sides: Dir[] = [0, 1, 3], back?: string, frac = 0.5) {
  const [, , d] = a.size(k), gap = back ? (a.def(back).flush ? a.size(back)[2] + 1.0 : 1.55) : 1.1;
  const tries: [number, string | undefined][] = a.def(k).flush ? [[0.05, undefined]] : [[gap, back], [1.05, undefined], [0.9, undefined], [0.05, undefined]];
  for (const [g, useBack] of tries) for (const s of sides) for (const df of [0, 0.2, -0.2, 0.35, -0.35]) {
    const L = a.len(s), depth = s % 2 ? a.W : a.D, w = a.size(k)[0];
    if (depth < g + d + 1.2) break;
    const ww = Math.min(w, L - 1.6);
    if (ww < 1.5) break;
    const t = clamp(L * (frac + df), ww / 2 + 0.3, L - ww / 2 - 0.3);
    const c = a.onWall(s, t, k, ww < w ? { w: ww } : {}, g);
    if (!a.fits(a.make(c))) continue;
    if (useBack && !a.solidWall(s, t, Math.min(ww, 1))) continue;
    a.put(c);
    const st = rel(c, k, -d / 2 - 0.5, 0, 0);
    if (g > 0.5) a.npc(st.u, st.v, s, 'staff');
    if (useBack) a.put(a.onWall(s, t, useBack, { w: Math.min(Math.max(ww, 1.6), a.size(useBack)[0] + 1) }));
    return c;
  }
  return null;
}

function seats(a: Arranger) {
  const v0 = clamp(a.D * 0.32, 2.6, 3.6), dw = a.size('student_desk')[0] + 0.12;
  const pair = a.W > 6 ? 2 : 1, cw = dw * pair + 0.75;
  return a.grid(0.7, v0, a.W - 0.7, a.D - 1.1, cw, 1.2, (u, v) => {
    const ps: Part[] = [];
    for (let i = 0; i < pair; i++) { const q = u + (i - (pair - 1) / 2) * dw; ps.push(P('student_desk', q, v - 0.2, 0), P('chair', q, v + 0.25, 2)); }
    return ps;
  }, a.room.src.capacity ? Math.ceil(a.room.src.capacity / pair) + 2 : 40);
}

function tabletRows(a: Arranger, k: string) {
  const [w, , d] = a.size(k), du = w + 0.25, dv = d + 0.3, v0 = clamp(a.D * 0.3, 2.4, 3.4), aisle = 1.1, span = Math.max(du, a.W - 1.2);
  const blocks = Math.max(1, Math.ceil((span + aisle) / (4 * du + aisle))), per = Math.max(1, Math.floor((span - (blocks - 1) * aisle) / blocks / du));
  const most = Math.min(a.room.src.capacity || 60, 100);
  let n = 0;
  a.budget = Math.max(a.budget, 160);
  for (let v = v0 + dv / 2; v < a.D - 0.5 - d / 2 && n < most; v += dv) for (let b = 0; b < blocks; b++) for (let i = 0; i < per && n < most; i++) {
    const u = a.W / 2 + (b - (blocks - 1) / 2) * (per * du + aisle) + (i - (per - 1) / 2) * du;
    if (a.put(P(k, u, v, 2))) n++;
  }
}

function tiers(a: Arranger, k: string, front: number, pitch: number) {
  const rows = Math.max(1, Math.floor((a.D - 1.6 - front) / pitch) + 1), base = Math.min(a.size(k)[0], a.W - 1.6);
  if (base < 1.2) return;
  a.budget = Math.max(a.budget, 260);
  const stretch = (rows * a.W * 0.75) / 240 / base, real = a.def(k) !== CATALOG[k];
  let w = stretch > 1.5 ? Math.min(base * stretch, a.W - 1.6) : base;
  if (real && stretch > 1.5 && stretch < 3) { w = base; pitch *= Math.sqrt(stretch / 1.5); }
  const aisle = 1.6, edge = a.W > 12 ? 3.2 : 2.4, groups = a.W > 20 ? 3 : a.W > base * 2 + aisle + edge ? 2 : 1, gw = (a.W - edge - (groups - 1) * aisle) / groups;
  const per = Math.max(1, Math.floor(gw / (w + 0.04)));
  for (let v = front; v < a.D - 1.8; v += pitch) for (let g = 0; g < groups; g++) {
    const c = a.W / 2 + (g - (groups - 1) / 2) * (per * (w + 0.04) + aisle);
    for (let i = 0; i < per; i++) a.put(P(k, c + (i - (per - 1) / 2) * (w + 0.04), v, 2, w !== a.size(k)[0] ? { w: Math.round(w * 4) / 4 } : {}));
  }
}

function people(a: Arranger, n: number) {
  for (let i = 0, got = 0; i < n * 6 && got < n; i++) if (a.npc(a.W * (0.2 + a.R() * 0.6), a.D * (0.2 + a.R() * 0.6), Math.floor(a.R() * 4))) got++;
}

function decor(a: Arranger, arts = 2, plants = 1) {
  for (let i = 0; i < arts; i++) a.hang('art', [[1, 3, 0], [3, 0, 2], [0, 1, 3]][i % 3] as Dir[], 0.3 + a.R() * 0.4, { t: a.tint + i * 7 });
  for (let i = 0; i < plants; i++) a.try((u, v) => P('plant', u, v), i % 2 ? [[0.4, a.D - 0.4], [a.W - 0.4, a.D - 0.4]] : [[a.W - 0.4, 0.4], [0.4, 0.4]]);
}

function living(a: Arranger) {
  const t = a.tint;
  const tv = a.against('tv', [1, 3, 0], 0.5);
  if (tv) {
    const back = Math.min(2.8, (tv.f % 2 ? a.W : a.D) - 0.8);
    a.put([rel(tv, 'sofa', back, 0, 2, { t })]);
    a.put(rel(tv, 'rug', back * 0.52, 0, 0, { t }));
    a.put(rel(tv, 'coffee_table', back * 0.52, 0, 0));
    a.put(rel(tv, 'armchair', back * 0.55, 1.75, 3, { t: t + 1 }));
    a.put(rel(tv, 'lamp', back, 1.4, 0));
  } else a.try((u, v) => loungeSet(u, v, 0, t), [[a.W / 2, a.D / 2]]);
  a.against('bookshelf', [0, 3, 1], 0.1);
}
function kitchenRun(a: Arranger, sides: Dir[]) {
  const c = a.against('kitchen_counter', sides, 0.5) ?? a.against('kitchen_counter', sides, 0.5, { w: 1.4 });
  const s = c ? ([c.f, ...sides] as Dir[]) : sides;
  if (!c || !a.put(rel(c, 'stove', 0.01, (c.w ?? a.size('kitchen_counter')[0]) / 2 + 0.4, 0))) a.against('stove', s, 0.8);
  a.against('fridge', s, 0.1);
}
function bedSet(a: Arranger, k = 'bed', sides: Dir[] = [0, 1, 3]) {
  const w = a.size(k)[0];
  return a.against(k, sides, 0.5, {}, (p) => (k === 'bed' ? [rel(p, 'nightstand', -0.83, w / 2 + 0.3, 0), rel(p, 'nightstand', -0.83, -w / 2 - 0.3, 0)] : []));
}

const SHAPE: Partial<Record<Kind, 'deep' | 'wide'>> = { lecture: 'deep', theater: 'deep', worship: 'deep', classroom: 'deep', gym: 'wide', stands: 'wide', meeting: 'deep', garage: 'wide' };

const cap = (area: number, each: number, lo: number, hi: number) => clamp(Math.round(area / each), lo, hi);

function club(a: Arranger, u: number, v: number, f: Dir, grand: boolean): Part[] {
  const p = P('coffee_table', u, v, f, { t: a.tint }), t = { t: a.tint };
  const ends = [rel(p, 'armchair', 1.05, -0.6, 2, t), rel(p, 'armchair', 1.05, 0.6, 2, t)];
  return [p, rel(p, 'sofa', -1.05, 0, 0, t), ...(grand ? [rel(p, 'sofa', 1.05, 0, 2, t), rel(p, 'armchair', 0, 1.65, 3, t), rel(p, 'armchair', 0, -1.65, 1, t)] : ends), rel(p, 'lamp', -1.15, 1.45, 0)];
}

function colonnade(a: Arranger, t: number) {
  const along = a.D >= a.W, len = along ? a.D : a.W, wid = along ? a.W : a.D;
  if (wid < 6.5) return;
  if (wid < 12) {
    const lit = (side: Dir) => { let n = 0; for (let q = 1; q < a.len(side); q += 1) if (a.hasWindow(side, q, 1)) n++; return n; };
    const lo = along ? (lit(1) > lit(3) ? wid - 0.8 : 0.8) : lit(0) > lit(2) ? wid - 0.8 : 0.8;
    for (let l = 3; l < len - 2; l += 5.5) a.put(P('pillar', along ? lo : l, along ? l : lo, 0, { t }));
    return;
  }
  const n = Math.max(1, Math.round(len / 8)), lines = wid > 20 ? [0.25, 0.75] : [0.18, 0.82];
  for (let i = 1; i < n; i++) for (const q of lines) {
    const l = (i * len) / n, c = q * wid;
    a.put(P('pillar', along ? c : l, along ? l : c, 0, { t }));
  }
}

function sideSeats(a: Arranger, v0: number, v1: number, k = 'cafe_table') {
  const [w, , d] = a.size(k);
  let n = 0;
  const along = a.D >= a.W, len0 = along ? Math.min(v0, 3.4) : 0.6, len1 = along ? Math.max(v1, a.D - 0.6) : a.W - 0.6, wid = along ? a.W : a.D;
  if (wid < 2.4) return 0;
  const edge = w / 2 + 0.15;
  for (const s of [edge, wid - edge]) for (let q = len0 + d / 2 + 0.6; q < len1 - d / 2 - 0.4; q += 0.25) {
    const set = along ? tableSet(a, k, 'chair', s, q, 0) : tableSet(a, k, 'chair', q, s, 1);
    if (set.every((p) => a.fits(a.make(p))) && a.put(set)) { n++; q += d + 1.5; }
  }
  return n;
}

function drape(a: Arranger, w: number, front: number, h: number, c = a.W / 2) {
  const leg = clamp(w * 0.14, 0.8, 3);
  const its = [P('curtain', c, 0.25, 0, { w: Math.min(w + 1, a.W - 0.2), h, d: 0.3 })];
  if (front > 3) for (const s of [-1, 1]) its.push(P('curtain', c + (s * (w - leg)) / 2, front - 0.3, 0, { w: leg, h, d: 0.4 }));
  for (const p of its) a.items.push(a.make(p));
}

function rows(a: Arranger, k: string, u0: number, v0: number, u1: number, v1: number, du: number, dv: number, ends: boolean) {
  const nu = Math.max(1, Math.round((u1 - u0) / du)), nv = Math.max(1, Math.round((v1 - v0) / dv));
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const u = u0 + ((i + 0.5) / nu) * (u1 - u0), v = v0 + ((j + 0.5) / nv) * (v1 - v0);
    a.try((x, y) => tableSet(a, k, 'chair', x, y, 0, ends), NUDGE.map(([m, n]): XZ => [u + (m * du) / 4, v + (n * dv) / 5]));
  }
}

function froyo(a: Arranger) {
  const { W, D } = a, sides: Dir[] = W >= D ? [0, 2] : [1, 3];
  for (const s of sides) if (a.row('serve_station', s, 0.05, 3, 0.6)) break;
  if (!a.items.length) a.against('serve_station', [0, 1, 2, 3]);
  desk(a, 'counter', [sides[1], sides[0], 0], undefined, 0.3) ?? desk(a, 'counter', [2]);
  a.try((u, v) => P('serving_counter', u, v, W >= D ? 0 : 1), spotsIn(a, D * 0.45, D * 0.3, D * 0.6));
  sideSeats(a, 0.5, D - 0.5);
  a.against('cooler', [0, 1, 3, 2], 0.85);
  a.hang('menu', [sides[1], 1, 3, 0], 0.3);
  decor(a, 0, 1); people(a, 2);
  return true;
}

function signature(a: Arranger, set: Setting): boolean {
  const { W, D, tint: t } = a, area = W * D;
  const sides: Dir[] = W > D ? [0, 2, 1, 3] : [1, 3, 0, 2];
  const long: Dir = W > D ? 0 : 1;
  const art = (n: number, o: Partial<Part> = {}) => {
    for (let i = 0; i < n; i++) { const s = ([0, 1, 3, 2] as Dir[])[i % 4], k = Math.ceil(n / 4); a.hang('art', [s], (Math.floor(i / 4) + 0.5) / k, { t: t + i * 5, ...o }); }
  };
  a.budget = Math.max(a.budget, Math.min(900, area * 0.9));
  switch (set) {
    case 'salon': {
      if (area < 30) return false;
      const turn: Dir = long ? 1 : 0;
      if (!a.annex) {
        if (a.wants.includes('fireplace')) {
          const fp = a.against('fireplace', sides, 0.5);
          if (fp) { a.put([rel(fp, 'coffee_table', 2, 0, 0), rel(fp, 'armchair', 2, 1.5, 3), rel(fp, 'armchair', 2, -1.5, 1)]); a.items.push(a.make(rel(fp, 'art', -0.15, 0, 0, { y: a.size('fireplace')[1] + 0.35 }))); }
        }
        if (a.wants.includes('grand_piano')) {
          if (a.size('piano')[2] < 1.2) a.against('piano', sides, 0.15);
          else a.try((u, v) => P('piano', u, v, long ? 0 : 1), [[W * 0.16, D * 0.45], [W * 0.84, D * 0.45], [W * 0.5, D * 0.18], [W * 0.25, D * 0.5]]);
        }
        if (a.wants.includes('aquarium')) a.against('aquarium', sides, 0.85) ?? a.try((u, v) => P('aquarium', u, v, long), [[W * 0.8, 1], [W * 0.8, D - 1], [W / 2, 1]]);
      }
      const study = a.wants.includes('study_table');
      const [du, dv] = turn ? [4.2, 5] : [5, 4.2];
      a.grid(0.8, 0.8, W - 0.8, D - 0.8, du, dv, (u, v, i, j) => (study && (i + j) % 3 === 1 ? tableSet(a, 'table', 'chair', u, v, long) : club(a, u, v, (i + j) % 2 ? opp(turn) : turn, (i + j) % 2 === 0)), 14);
      if (a.wants.includes('bookshelf')) a.row('bookshelf', sides[2], 0.05, 2);
      art(6); people(a, 2);
      return true;
    }
    case 'court': {
      const front = a.annex ? 0.4 : 0.8;
      const [tw, , td] = a.size('table');
      const halves: [number, number][] = a.annex || !a.room.faces ? [[front, D - front]] : [[front, D / 2 - 0.8], [D / 2 + 0.8, D - front]];
      const edge = a.annex ? 0.4 : 0.5, bands = Math.max(1, Math.floor((W - 2 * edge) / 11)), bw = (W - 2 * edge) / bands;
      for (const [v0, v1] of halves) for (let b = 0; b < bands; b++) {
        const u0 = edge + b * bw + (b ? 0.6 : 0), u1 = edge + (b + 1) * bw - (b < bands - 1 ? 0.6 : 0);
        if (b % 2 === 1 && tw > 1.5) rows(a, 'table', u0, v0, u1, v1, tw + 1.2, td + 1.5, false);
        else if (a.annex) rows(a, 'cafe_table', u0, v0, u1, v1, 1.8, 2.3, false);
        else rows(a, 'cafe_table', u0, v0, u1, v1, 2.5, 2.5, true);
      }
      people(a, 4);
      return true;
    }
    case 'court_stage': {
      drape(a, W - 0.6, D, Math.min(4, a.room.h - 1));
      a.put(P('lectern', W * 0.3, D * 0.6, 0)); a.put(P('piano', W * 0.72, D * 0.4, 0)); a.npc(W / 2, D * 0.55, 0, 'staff');
      return true;
    }
    case 'foyer': {
      if (!a.annex && a.wants.some((w) => /desk|counter/.test(w))) desk(a, 'reception', [1, 3, 0]);
      if (!a.annex && a.wants.includes('display_case')) a.grid(2, 2, W - 2, D - 2, 8, 8, (u, v) => P('display_case', u, v, long), 2);
      if (area > 20) for (const s of [sides[0], sides[1], sides[2]]) a.row('bench', s, 4, 3, 2);
      decor(a, 2, 2); people(a, area > 60 ? 3 : 1);
      return true;
    }
    case 'exhibit_hall': {
      for (const [u, v, i] of [[0.25, 0.25, 0], [0.75, 0.25, 1], [0.25, 0.75, 1], [0.75, 0.75, 0]]) {
        const cu = W * u, cv = D * v, make = (x: number, y: number) => { const p = P('display_case', x, y, long); return [p, rel(p, 'display_case', 0, 3.2, 0), rel(p, 'bench', i ? 2 : -2, 0, i ? 2 : 0)]; };
        a.try(make, [[cu, cv], [cu - 1.2, cv], [cu + 1.2, cv], [cu, cv - 1.2], [cu, cv + 1.2]]);
      }
      art(10);
      people(a, 3);
      return true;
    }
    case 'art_gallery': {
      art(cap(area, 16, 4, 16));
      if (area > 80) {
        a.try((u, v) => [P('bench', u, v, long)], [[W / 2, D / 2], [W / 2, D * 0.4]]);
        a.try((u, v) => P('statue', u, v, 0, { t: 1 }), [[W * 0.28, D * 0.4], [W * 0.3, D * 0.6]]);
        a.try((u, v) => P('display_case', u, v, long), [[W * 0.72, D * 0.6], [W * 0.7, D * 0.4]]);
      }
      people(a, 2);
      return true;
    }
    case 'mixer': {
      if (a.annex) { a.grid(1.5, 1.5, W - 1.5, D - 1.5, 3.2, 3.2, (u, v) => tableSet(a, 'high_table', 'stool', u, v), 4); return true; }
      const pick = [...(a.room.src.name ?? '')].pop() ?? '';
      if (pick === 'C') {
        const sw = Math.min(8, W * 0.6), on = a.put(P('stage', W / 2, 1.6, 0, { w: sw, d: 3, h: 0.4 }));
        if (on) a.items.push({ ...a.make(P('lectern', W / 2 + 1.5, 2.2, 0, { y: 0.4 })), solid: false }); else a.put(P('lectern', W / 2 + 1.5, 2.2, 0));
        a.grid(1.5, 5, W - 1.5, D - 2.5, 0.62, 1.15, (u, v) => (Math.abs(u - W / 2) < 0.9 ? null : P('chair', u, v, 2)), 240);
      } else if (pick === 'B') {
        a.grid(1.5, 1.5, W - 1.5, D - 1.5, 3, 3, (u, v) => tableSet(a, 'high_table', 'stool', u, v), 24);
        a.row('table', sides[0], 0.2, 3, 3);
        for (let i = 0; i < 4; i++) a.put(P('signboard', W * (0.15 + i * 0.23), D - 0.8, 2, { t: i }));
      } else return false;
      people(a, 3);
      return true;
    }
    case 'help_desk': {
      if (!a.annex) { desk(a, 'reception', [1, 3, 0], undefined, 0.7); desk(a, 'reception', [0, 3, 1], undefined, 0.3); }
      a.grid(1.5, 3, W - 1.5, D - 2.5, 2 * a.size('desk')[0] + 2.4, 4.4, (u, v) => [-0.8, 0.8].flatMap((o) => [...deskSet('desk', u + o, v + 0.4, 0), ...deskSet('desk', u + o, v - 0.4, 2)]), 8);
      a.hang('wall_tv', sides, 0.5); decor(a, 0, 2); people(a, 2);
      return true;
    }
    case 'reading': {
      if (a.room.look?.columns && !a.annex) colonnade(a, 1);
      if (a.wants.includes('study_carrel') && !a.annex) a.row('desk', sides[2], 0.15, 10, 1.5);
      for (const s of [0, 1, 2, 3] as Dir[]) a.row('bookshelf', s, 0.02, 60);
      const [tw, , td] = a.size('reading_table'), along = D >= W, len = along ? D : W, wid = along ? W : D;
      const per = Math.max(1, Math.floor((wid / 2 - 1.2) / (tw + 1.2)));
      a.budget = Math.max(a.budget, 1400);
      for (let l = 3; l < len - 2.5; l += td + 2.4) for (const sg of [-1, 1]) for (let i = 0; i < per; i++) {
        const c = wid / 2 + sg * (1.1 + tw / 2 + i * (tw + 1.2));
        a.put(along ? tableSet(a, 'reading_table', 'chair', c, l, 0) : tableSet(a, 'reading_table', 'chair', l, c, 1));
      }
      return true;
    }
    case 'commons': {
      if (a.room.look?.columns && !a.annex) colonnade(a, 0);
      a.grid(1.2, 1.2, W - 1.2, D - 1.2, 5.2, 5, (u, v, i, j) => {
        const k = (i * 2 + j) % 4;
        if (k === 3) return club(a, u, v, 0, false);
        if (k === 1) return [P('partition', u, v - 1.7, 0, { w: 2.4 }), ...tableSet(a, 'table', 'chair', u, v)];
        return tableSet(a, 'table', 'office_chair', u, v, k ? 1 : 0);
      }, 40);
      for (let i = 0; i < 6; i++) a.hang('whiteboard', sides, 0.15 + (i % 3) * 0.35);
      people(a, 3);
      return true;
    }
    case 'promenade': {
      const p = (f: number) => P('bench', W > D ? W * f : W / 2, W > D ? D / 2 : D * f, long);
      for (const f of [0.25, 0.5, 0.75]) a.try((u, v) => { const q = { ...p(f), u, v }; return [rel(q, 'bench', 0.3, 0, 0), rel(q, 'bench', -0.3, 0, 2), rel(q, 'plant', 0, 1.7, 0)]; }, [0, 0.06, -0.06].map((o) => [p(f + o).u, p(f + o).v]));
      people(a, 4);
      return true;
    }
    case 'froyo': return froyo(a);
    case 'merch': case 'alumni': return false;
    default: { const never: never = set; return never; }
  }
}

function special(kind: Kind, w: string, k: string) {
  const food = kind === 'cafe' || kind === 'restaurant' || kind === 'bar';
  return !/counter|back_bar|table/.test(k) && (food || isNarrow(w));
}

const isAttraction = (a: Arranger, def: ItemDef) => a.room.kind === 'game_room' && def.size[0] * def.size[2] >= 8;

function feature(a: Arranger) {
  if (!a.featured.length) return;
  const sides: Dir[] = [0, 1, 3, 2];
  const list = a.featured.splice(0).map((w) => ({ w, def: a.def(w) })).sort((p, q) => q.def.size[0] * q.def.size[2] - p.def.size[0] * p.def.size[2]);
  for (const { w, def } of list) {
    const [len, , depth] = def.size, big = isAttraction(a, def);
    if (len * depth > (a.W * a.D) / (big ? 1.5 : 4)) continue;
    const many = def.run ? clamp(Math.floor((a.W * a.D) / (len * depth * 20)), 1, 3) : 1;
    let n = 0;
    if (big) {
      const space = (s: Dir) => {
        let c = 0;
        for (let t = len / 2 + 0.05; t + len / 2 <= a.len(s) - 0.05; t += len / 2) if (a.fits(a.make(a.onWall(s, t, w)))) { c++; t += len / 2; }
        return c;
      };
            const bank = isLane(len, depth) ? laneBank(len, depth, 12, (s) => a.len(s), (s) => (s % 2 ? a.W : a.D), (s, t) => a.fits(a.make(a.onWall(s, t, w)))) : null;
      if (bank) {
        bank.at.forEach((t, i) => { if (a.put(a.onWall(bank.side, t, w, { t: a.tint + i }))) n++; });
        const p = a.wallPt(bank.side, 0, depth), q = a.wallPt(bank.side, a.len(bank.side), depth + 2.4);
        a.taken.push({ x0: Math.min(p[0], q[0]), x1: Math.max(p[0], q[0]), z0: Math.min(p[1], q[1]), z1: Math.max(p[1], q[1]) });
      } else for (const s of sides.map((q) => [q, space(q)] as const).sort((p, q) => q[1] - p[1])) if (n < 8) n += a.row(w, s[0], 0.05, 8 - n, 0.05, a.len(s[0]) - 0.05, !!def.parts);
    } else if (many > 1) for (const s of sides) if ((n = a.row(w, s, 0.05, many, 0.05, a.len(s) - 0.05))) break;
    if (!n) {
      const p = a.against(w, [1, 3, 0, 2], 0.25) ?? a.against(w, [0, 1, 3], 0.25, {}, undefined, true);
      const at = p ? null : a.try((u, v) => P(w, u, v, 0), spotsIn(a, a.D * 0.4));
      if (p || at) n = 1;
    }
    if (n && big) a.attraction = true;
  }
}

const SPORT_KIT = new Set(['goal', 'water_slide', 'wall_mirror', 'scoreboard', 'banner', 'lounge_chair', 'speaker', 'projection_screen', 'cubbies', 'floor_mat', 'dumbbell_rack', 'weight_machine', 'rowing_machine', 'piano', 'grill', 'tv',
  'net', 'turf_field', 'batting_cage', 'golf_simulator', 'test_rig', 'display_screen', 'camera', 'gymnastics_apparatus']);

function lengthwise(a: Arranger) {
  const along = a.D >= a.W;
  const at = (l: number, c: number): XZ => (along ? [c, l] : [l, c]);
  const down = (along ? 3 : 2) as Dir;
  return {
    L: along ? a.D : a.W, A: along ? a.W : a.D, at, down,
    fwd: (along ? 0 : 1) as Dir, back: (along ? 2 : 3) as Dir, up: opp(down),
    part: (k: string, l: number, c: number, f: Dir, o: Partial<Part> = {}) => P(k, ...at(l, c), f, o),
  };
}

function occupy(a: Arranger, it: Item) {
  const { plan } = a, g = plan.grid, r = inset(itemRect(it), -0.3);
  if (!a.fits(it) || (!plan.exits.length && !plan.links.length && inRect(inset(r, -0.3), ...plan.pt(plan.root)))) return false;
  const ways = anchors(plan, a.room, a.o.keep).map((p) => g.idx(p[0], p[1])).filter((k) => plan.reach[k]);
  if (ways.length > 1) {
    const was = plan.block.slice();
    for (const q of [...a.items.filter((i) => i.solid).map((i) => inset(itemRect(i), -0.3)), r]) g.forRect(q, (k) => { if (!plan.block[k] && plan.cellRoom[k] >= 0 && !plan.lanes.has(k)) plan.block[k] = 2; });
    const got = plan.flood([ways[0]]);
    plan.block.set(was);
    if (ways.some((k) => !got[k])) return false;
  }
  a.items.push(it); a.taken.push(inset(r, -0.1));
  return true;
}

function loungers(a: Arranger, side: Dir, max = 8) {
  for (let t = Math.max(1.2, (a.len(side) - max * 1.4) / 2), n = 0; t < a.len(side) - 1 && n < max; t += 0.7) if (a.put(a.onWall(side, t, 'lounger', { t: a.tint % 3 }, 0.1))) { n++; t += 0.7; }
}

function swim(a: Arranger, purpose: Sport) {
  const q = lengthwise(a), { L, A } = q, want = (w: string) => a.wants.includes(w), src = a.room.src;
  a.budget = Math.max(a.budget, 120);
  if (purpose === 'empty') return;
  if (A >= 3 && A < 6 && /therapy/.test(a.about)) {
    a.row('hot_tub', q.up, 2.5, 3) || a.row('hot_tub', q.down, 2.5, 3);
    return;
  }
  if (A < 3.4 || L < 5.5) { if (A >= 2) a.against('bench', [q.up, q.down]); return; }
  const named = (r: PRoom['src']) => !!(r.name || r.furnishings?.length);
  if (purpose === 'deck' || a.annex || (!named(src) && a.plan.rooms.some((r) => named(r.src) && sportOf(r.src, r.kind) === 'pool'))) {
    loungers(a, q.up, 6); if (A > 7) loungers(a, q.down, 5);
    people(a, 1);
    return;
  }
  let l0 = 0, l1 = L;
  const slide = want('water_slide') ? a.spec('water_slide', true) : undefined;
  if (slide) {
    const [sw, sh, sd] = a.size(slide), tries: { p: Part; end: boolean; len: number }[] = [];
    for (const k of [1, 0.9, 0.8]) for (const side of [false, true]) for (const end of [true, false]) {
      const len = (side ? sw : sd) * k, wide = (side ? sd : sw) * k;
      if (wide > A - 2.2 || len > L * 0.4) continue;
      for (const c of [A / 2, wide / 2 + 1.3, A - wide / 2 - 1.3]) tries.push({ end, len, p: q.part(slide, end ? L - len / 2 - 1.2 : len / 2 + 1.2, c, side ? q.up : end ? q.back : q.fwd, k < 1 ? { w: sw * k, h: sh * k, d: sd * k } : {}) });
    }
    const rank = (t: (typeof tries)[0]) => (want('starting_block') && L - t.len < 22 ? 1 : 0);
    const hit = tries.sort((m, n) => rank(m) - rank(n)).find((t) => occupy(a, a.make(t.p)));
    if (hit?.end) l1 = L - hit.len - 0.6; else if (hit) l0 = hit.len + 0.6;
  }
  const bd = want('bleachers') && A > 24 ? a.size('bleachers')[2] : 0;
  const race = want('starting_block') || /varsity|competition|lap swimming/.test(a.about);
  const tubs = want('hot_tub') ? 1 : 0;
  const edge = clamp(A * 0.15, 1.6, 3), end = clamp((l1 - l0) * 0.11, 1.6, 4), shared = l0 > 0 || l1 < L;
  const lo = bd ? bd + 2.6 : edge, hi = race || A < 9 ? (race ? edge + 0.6 : edge) : Math.min(edge + 1.8, A * 0.35);
  const from = l0 + (race ? Math.max(end, 2.8) : end), to = l1 - (tubs && !shared && l1 - l0 > 11 ? Math.max(end, 4.8) : end);
  let bl = 0, bc = 0, len = 0, wide = 0, lanes = 0;
  fit: for (const [kl, ka] of [[1, 1], [0.9, 1], [1, 0.85], [0.85, 0.85], [0.7, 0.8], [0.55, 0.65]]) {
    wide = Math.min((A - lo - hi) * ka, race ? 20 : 12); len = Math.min((to - from) * kl, race ? 50.7 : 22);
    lanes = race && len >= 10 ? lanesIn(wide) : 0;
    if (lanes && wide > lanes * 2.5 + 0.7) wide = lanes * 2.5 + 0.7;
    if (wide < 1.8 || len < 3) continue;
    for (const s of kl < 1 || ka < 1 ? [0.5, 0, 1] : [0.5]) {
      bl = from + (to - from - len) * s; bc = lo + (A - lo - hi - wide) * s;
      const basin = a.make(q.part('pool_basin', bl + len / 2, bc + wide / 2, q.up, { w: len, d: wide, h: 0.06, t: lanes ? 1 : 0 }));
      if (occupy(a, { ...basin, solid: true })) break fit;
    }
  }
  if (!a.items.some((i) => i.kind === 'pool_basin')) { loungers(a, q.up); return; }
  const water = a.taken.pop()!;
  if (lanes) {
    const depth = a.size('starting_block')[2], step = (wide - 0.7) / lanes;
    for (let i = 0; i < lanes; i++) a.put(q.part('starting_block', bl - depth / 2, bc + 0.35 + (i + 0.5) * step, q.fwd));
  }
  if (want('lifeguard_chair')) {
    const o = a.room.h < 3.4 ? { h: 2.1 } : {}, spots = (c: number): XZ[] => [0.5, 0.35, 0.65, 0.2, 0.8].map((s) => q.at(bl + len * s, c));
    a.try((u, v) => P('lifeguard_chair', u, v, q.down, o), spots(Math.min(A - 0.7, bc + wide + 0.75)));
    if (len > 30) a.try((u, v) => P('lifeguard_chair', u, v, q.up, o), spots(bc - 0.75));
  }
  a.taken.push(water);
  if (bd) a.row('bleachers', q.up, 3, 4, bl, bl + len, true);
  const small = A < 6.5, tub = (A < 6.5 ? [0.5] : [0.3, 0.7, 0.5, 0.15, 0.85]).flatMap((f) => [q.at(l1 - (small ? 1.8 : 2.4), A * f), q.at(l0 + (small ? 1.8 : 2.4), A * f), q.at(L - 2.4, A * f), q.at(2.4, A * f)]);
  if (tubs) a.try((u, v) => P('hot_tub', u, v, q.back, small ? { w: 2, d: 2 } : {}), tub);
  if (!race) {
    if (A - bc - wide > 3) loungers(a, q.down);
    if (!tubs) loungers(a, q.back, 5);
    if (want('bench')) a.against('bench', [q.up, q.fwd]);
    const grill = a.spec('grill', want('grill'));
    if (grill) a.against(grill, [q.fwd, q.up], 0.8);
  }
  people(a, clamp(Math.round((L * A) / 250), 1, 5));
}

function bare(a: Arranger, side: Dir, t: number, w: number, glazed = false) {
  if (t - w / 2 < 0 || t + w / 2 > a.len(side)) return false;
  return [-0.45, 0, 0.45].every((s) => {
    const p = a.wallPt(side, t + s * w, 0);
    return a.room.walls.some((wl) => {
      const m = segDist(p[0], p[1], wl.a, wl.b), at = m.t * wl.len;
      return m.d <= 0.6 && !wl.cuts.some((c) => !(glazed && c.kind === 'window') && c.y0 < 2.2 && at > c.t0 - 0.3 && at < c.t1 + 0.3);
    });
  });
}

function climb(a: Arranger) {
  const q = lengthwise(a), H = a.room.h, boulder = /boulder/.test(a.about) || a.room.src.furnishingSet === 'bouldering' || H < 4.5;
  a.budget = Math.max(a.budget, 80);
  const k = 'climbing_wall';
  let o: Partial<Part> = { h: Math.min(H - 0.15, boulder ? 4.4 : 8) }, limit = 14;
  if (a.def(k) !== CATALOG[k] && a.size(k)[1] * 0.8 <= H) { o = {}; limit = 6; }
  else a.built(k);
  const [w, , d] = a.size(k), pad = clamp(q.A - d - 1.8, 1, 2.8);
  let n = 0;
  const fits = (s: Dir) => { let c = 0; for (let t = w / 2; t + w / 2 <= a.len(s); t += w) if (bare(a, s, t, w, true)) c++; return c; };
  const sides = ([q.up, q.down, q.fwd, q.back] as Dir[]).map((s) => [s, fits(s)] as const).sort((m, p) => p[1] - m[1]).map(([s]) => s);
  sides.forEach((s, i) => {
    if (i && q.A < 2 * (d + pad) + 2 && s % 2 === sides[0] % 2) return;
    for (let t = w / 2 + 0.05; t + w / 2 <= a.len(s) - 0.05 && n < limit; t += 0.5) {
      if (!bare(a, s, t, w, true)) continue;
      const p = a.onWall(s, t, k, { ...o, t: (a.tint + n) % 3 });
      if (!a.put(p)) continue;
      const front = rel(p, 'crash_pad', (d + pad) / 2, 0, 0, { w: w - 0.02, d: pad, t: a.tint % 3 });
      a.items.push(a.make(front)); a.taken.push(inset(itemRect(a.items[a.items.length - 1]), 0.2));
      t += w - 0.5; n++;
    }
  });
  if (boulder && !a.annex && Math.min(a.W, a.D) > 17) for (const s of [-0.18, 0.18]) {
    const l = q.L / 2 + s * q.L, put = a.put([q.part(k, l, q.A / 2 + d / 2, q.up, { ...o, t: 1 }), q.part(k, l, q.A / 2 - d / 2, q.down, { ...o, t: 2 })], true);
    if (put) a.items.push(a.make(q.part('crash_pad', l, q.A / 2, q.up, { w: w + 3, d: 2 * d + 4, h: 0.08, t: a.tint % 3 })));
  }
  if (a.wants.includes('bench')) a.against('bench', sides.slice().reverse());
  people(a, 3);
}

function rink(a: Arranger) {
  const q = lengthwise(a), { L, A } = q;
  if (a.annex || A < 12 || L < 20) { a.against('bench', [q.up, q.down, q.fwd, q.back]); return; }
  a.budget = Math.max(a.budget, 150);
  const edge = A > 18 && L > 30 ? 1.9 : 1.6, len = Math.min(L - 2 * edge, 61), wide = Math.min(A - 2 * edge, 26), R = rinkCorner(len, wide);
  const l0 = (L - len) / 2, c0 = (A - wide) / 2;
  a.items.push(a.make(q.part('ice_surface', L / 2, A / 2, q.up, { w: len, d: wide })));
  const goal = a.goal(), g = l0 + goalInset(len) - a.size(goal)[2] / 2;
  for (const p of [q.part(goal, g, A / 2, q.fwd), q.part(goal, L - g, A / 2, q.back)]) a.put(p);
  const board = (p: Part, i: number) => a.items.push(a.make({ ...p, t: i }));
  const straight = (run: number, mid: number, place: (t: number, w: number) => Part) => {
    for (const [s0, s1] of [[mid - run / 2, mid - 1.3], [mid + 1.3, mid + run / 2]]) {
      const n = Math.max(1, Math.round((s1 - s0) / 5)), w = (s1 - s0) / n;
      for (let i = 0; i < n; i++) board(place(s0 + (i + 0.5) * w, w), i);
    }
  };
  straight(len - 2 * R, L / 2, (t, w) => q.part('dasher_boards', t, c0, q.up, { w }));
  straight(len - 2 * R, L / 2, (t, w) => q.part('dasher_boards', t, A - c0, q.down, { w }));
  straight(wide - 2 * R, A / 2, (t, w) => q.part('dasher_boards', l0, t, q.fwd, { w }));
  straight(wide - 2 * R, A / 2, (t, w) => q.part('dasher_boards', L - l0, t, q.back, { w }));
  const seg = 6, chord = 2 * R * Math.sin(Math.PI / 4 / seg) + 0.04, mid = R * Math.cos(Math.PI / 4 / seg);
  for (const sl of [-1, 1]) for (const sc of [-1, 1]) for (let i = 0; i < seg; i++) {
    const ang = ((i + 0.5) / seg) * (Math.PI / 2), cl = L / 2 + sl * (len / 2 - R), cc = A / 2 + sc * (wide / 2 - R);
    const c = a.at(...q.at(cl, cc)), it = a.make(q.part('dasher_boards', cl + sl * Math.cos(ang) * mid, cc + sc * Math.sin(ang) * mid, 0, { w: chord, t: 0 }));
    a.items.push({ ...it, yaw: yawFromDir(c[0] - it.x, c[1] - it.z) });
  }
  if (len > 30) for (const s of [-1, 1]) for (const i of [0, 1]) a.items.push({ ...a.make(q.part('bench', L / 2 + s * (3.5 + i * 1.9), c0 + 0.4, q.up)), solid: false });
  for (let i = 0; i < 4; i++) {
    const [x, z] = a.at(...q.at(L * (0.3 + 0.13 * i), A * (i % 2 ? 0.35 : 0.62)));
    a.npcs.push({ x, z, yaw: a.R() * 6, role: 'guest', room: a.room.i });
  }
}

function boards(a: Arranger) {
  if (a.annex || !a.wants.includes('scoreboard')) return;
  const q = lengthwise(a);
  a.hang('wall_tv', [q.fwd, q.back, q.up, q.down], 0.5, { y: Math.max(0.5, Math.min(clamp(a.room.h * 0.3, 2.2, 4.5), a.room.h - a.size('wall_tv')[1] - 0.3)) });
}

function track(a: Arranger) {
  const q = lengthwise(a), { L, A } = q;
  if (a.annex) return;
  a.budget = Math.max(a.budget, 60);
  const bd = a.wants.includes('bleachers') && A > 30 ? a.size('bleachers')[2] + 1 : 0;
  if (bd) { a.row('bleachers', q.up, 4, 6, L * 0.25, L * 0.75); a.row('bleachers', q.down, 4, 6, L * 0.25, L * 0.75); }
  const straight = A < 13 || L < 22 || /sprint/.test(a.about), len = L - 1.5, wide = straight ? Math.max(1.22, Math.floor(Math.min(A - 1, 5) / 1.22) * 1.22) : A - 2 * bd - 1.5;
  a.items.push(a.make(q.part('track_surface', L / 2, A / 2, q.up, { w: len, d: wide, t: straight ? 1 : 0 })));
  people(a, straight ? 1 : 4);
}

function mats(a: Arranger) {
  const q = lengthwise(a), rings = /wrestl|combat/.test(a.about) || a.wants.includes('wrestling_mat');
  if (a.annex) return;
  if (/gymnastics/.test(words(a)) || a.wants.includes('gymnastics_apparatus')) {
    const fl = Math.min(12, q.A - 1.6, q.L * 0.45);
    if (fl > 3) lay(a, q.part('wrestling_mat', 0.8 + fl / 2, q.A / 2, q.up, { w: fl, d: fl, t: 0 }));
    const gear = ['beam', 'vault', 'parallel_bars', 'beam'], n = clamp(Math.floor((q.A - 1) / 3.4), 1, 4);
    if (q.L - fl > 7) for (let i = 0; i < Math.max(n, 2); i++) for (const [dl, dc] of [[0, 0], [-4, 0], [0, 1.8], [0, -1.8], [-7, 1.5]]) {
      const p = q.part(gear[i], q.L - 4.5 + dl, (q.A / n) * ((i % n) + 0.5) + dc, q.back);
      if (a.put(p)) { lay(a, { ...p, k: 'crash_pad', w: 2, d: 6, h: 0.05, t: 0 }); a.taken.push(itemRect(a.items[a.items.length - 1])); break; }
    }
    people(a, 3);
    return;
  }
  const size = Math.min(q.A - 2.4, rings ? 11 : 12), n = Math.max(1, Math.floor((q.L - 1) / (size + 1.5)));
  if (size > 2) for (let i = 0; i < n; i++) a.put(q.part('wrestling_mat', (q.L * (i + 0.5)) / n, q.A / 2, q.up, { w: rings ? size : (q.L - 2) / n - 0.6, d: rings ? size : q.A > 16 ? Math.min(13, q.A - 4) : size, t: rings ? 1 : 0 }));
  a.row('bench', q.fwd, 0.4, 2);
  people(a, 3);
}

function mirrors(a: Arranger, sides: Dir[]) {
  const pane = 2, h = Math.min(2.1, a.room.h - 0.6);
  const run = (s: Dir) => { let c = 0; for (let t = pane / 2 + 0.3; t < a.len(s) - pane / 2; t += pane) if (bare(a, s, t, pane)) c++; return c; };
  const best = sides.map((s) => [s, Math.min(run(s), 5) + (s === 0 ? 0.5 : 0)] as const).sort((m, n) => n[1] - m[1])[0];
  if (best[1] < 1 || a.annex) return sides[0];
  const s = best[0], L = a.len(s), n = Math.min(6, Math.floor((L - 0.6) / pane));
  for (let i = 0; i < n; i++) {
    const t = L / 2 + (i - (n - 1) / 2) * pane;
    if (!bare(a, s, t, pane)) continue;
    const it = a.make(a.onWall(s, t, 'mirror', { w: pane, h, y: 0.25 }, -0.07));
    a.items.push(it); a.hung.push(inset(itemRect(it), -0.1));
  }
  return s;
}

function rowsOf(a: Arranger, s: Dir, k: string, du: number, dv: number, max: number, front: number) {
  const L = a.len(s), deep = s % 2 ? a.W : a.D, at = (t: number, v: number) => a.wallUV(s, t, v), face = opp(s);
  const lead = at(L / 2, Math.min(1.5, front / 2));
  if (deep < front * 0.7 + dv * 0.8 || L < du + 0.4) return void a.put(P(k, a.W / 2, a.D / 2, face, { t: a.tint }));
  if (deep < front + dv + 0.8) front = 0.4;
  else if (a.put(P(k, lead[0], lead[1], s, { t: 1 })) && k === 'yoga_mat') a.npc(lead[0], lead[1], s, 'staff');
  const step = Math.max(1, Math.sqrt(((L - 1.6) * (deep - front - 1)) / (du * dv) / max)), su = du * step, sv = dv * step;
  const nr = Math.max(1, Math.floor((deep - front - 0.8) / sv)), nc = Math.max(1, Math.floor((L - 1.4) / su));
  for (let j = 0; j < nr; j++) for (let i = 0; i < nc - (j % 2 && nc > 2 ? 1 : 0); i++) {
    const m = nc - (j % 2 && nc > 2 ? 1 : 0);
    const [u, v] = at(L / 2 + (i - (m - 1) / 2) * su, front + (j + 0.5) * sv);
    if (a.put(P(k, u, v, face, { t: a.tint + i + j * 2 })) && k === 'yoga_mat' && (i + j * 3) % 5 === 1 && a.npcs.length < 5) a.npc(u, v, face);
  }
}

function studio(a: Arranger, purpose: Sport) {
  const q = lengthwise(a), area = a.W * a.D, want = (w: string) => a.wants.includes(w);
  const sides: Dir[] = purpose === 'cycle' || (purpose === 'yoga' && q.A < 5) ? [q.fwd, q.back, q.up, q.down] : [q.up, q.down, q.fwd, q.back];
  a.budget = Math.max(a.budget, 120);
  const quiet = /yoga/.test((a.room.src.name ?? '').toLowerCase()) && Array.isArray(a.room.src.furnishings) && !want('wall_mirror');
  const s = purpose === 'cardio' ? q.up : quiet || (purpose === 'cycle' && want('projection_screen')) ? sides[0] : mirrors(a, sides);
  if (want('projection_screen')) a.hang('screen', [s, opp(s)]);
  switch (purpose) {
    case 'cycle': {
      const [w, , d] = a.size('exercise_bike');
      rowsOf(a, s, 'exercise_bike', Math.max(1.2, w + 0.55), d + 0.8, 40, 2.3);
      return;
    }
    case 'cardio': {
      const kinds = ['treadmill', 'exercise_bike', ...(want('rowing_machine') && a.knows('rowing_machine') ? ['rowing_machine'] : [])];
      const L = a.len(s), deep = s % 2 ? a.W : a.D, nu = Math.floor((L - 1.6) / 1.5), nv = Math.max(1, Math.floor((deep - 1.2) / 3.4)), skip = Math.ceil((nu * nv) / 60), turn = cardioRows(a, kinds, Math.ceil(nu / skip), nv);
      for (let j = 0; j < nv; j++) for (let i = 0; i < Math.max(1, nu); i += skip) {
        const k = turn ? turn(j) : kinds[(j + Math.floor(i / 4)) % kinds.length], t = L / 2 + (i - (Math.max(1, nu) - 1) / 2) * 1.5, close = a.size(k)[2] / 2 + 0.15;
        if (nv === 1) { if (!a.put(P(k, ...a.wallUV(s, t, close), opp(s)))) a.put(P(k, ...a.wallUV(opp(s), t, close), s)); }
        else a.put(P(k, ...a.wallUV(s, t, 1.8 + j * 3.4), opp(s)));
      }
      people(a, 1);
      return;
    }
    case 'dance': {
      for (const side of [s, ...sides.filter((o) => o !== s && o % 2 !== s % 2)].slice(0, 2)) {
        const L = a.len(side), n = Math.min(5, Math.floor((L - 1) / 3));
        for (let i = 0; i < n; i++) { const t = L / 2 + (i - (n - 1) / 2) * 3.02; if (bare(a, side, t, 3)) a.items.push(a.make(a.onWall(side, t, 'ballet_barre', {}, -0.07))); }
      }
      if (!a.annex && area > 30) a.against('piano', [opp(s), ...sides], 0.15);
      people(a, 3);
      return;
    }
    default: {
      if (want('bleachers') && !a.annex && q.A > 12) a.row('bleachers', opp(s), 1, 3);
      const amp = a.annex ? undefined : a.spec('speaker', want('speaker'));
      if (amp) for (const t of [0.6, a.len(s) - 0.6]) a.put(a.onWall(s, t, amp, {}, 0.1));
      if (!a.annex && want('cubbies')) a.against(a.knows('cubbies') ? 'cubbies' : 'cabinet', [opp(s), ...sides], 0.2);
      if (!a.annex && want('exercise_bike')) a.row('exercise_bike', opp(s), 0.6, 2);
      rowsOf(a, s, 'yoga_mat', 1.5, 2.5, 30, 2.4);
    }
  }
}

const lay = (a: Arranger, p: Part) => { a.items.push(a.make(p)); return p; };
const words = (a: Arranger) => `${a.room.src.name ?? ''} ${a.room.src.use ?? ''}`.toLowerCase();
const real = (a: Arranger, w: string) => a.spec(w, true);

const COURTS = { tennis: [23.77, 10.97, 4, 2, 1.07, 0], volleyball: [18, 9, 3, 2.2, 2.4, 1], badminton: [13.4, 6.1, 1.8, 1.3, 1.55, 2], pickleball: [13.41, 6.1, 2.5, 1.5, 0.92, 3] } as const;

function courts(a: Arranger, game: keyof typeof COURTS) {
  const q = lengthwise(a), [len, wide, end, side, nh, t] = COURTS[game];
  if (q.A < wide * 0.6 || q.L < len * 0.5) { a.against('bench', [q.up, q.down]); return; }
  a.budget = Math.max(a.budget, 60);
  const seats = a.room.src.kind === 'arena_floor';
  const span = (l: number, c: number) => [Math.floor((l - end) / (len + end * 1.3)), Math.floor((c - side) / (wide + side * 1.3))];
  let best = { cross: false, nl: 1, nc: 1, k: Math.min(1, q.L / (len + end), q.A / (wide + side)) };
  const [option] = [false, true].map((cross) => { const [nl, nc] = span(cross ? q.A : q.L, cross ? q.L : q.A); return { cross, nl, nc, k: 1 }; }).sort((m, n) => n.nl * n.nc - m.nl * m.nc);
  if (option.nl * option.nc > 0) best = option;
  const { cross, k } = best, most = a.room.src.kind === 'arena_floor' ? 1 : game === 'badminton' ? 8 : 6;
  let { nl, nc } = best;
  while (nl * nc > most) if (nc > 1 && (nc >= nl || nl === 1)) nc--; else nl--;
  const cl = len * k, cw = wide * k, sl = cross ? q.A : q.L, sc = cross ? q.L : q.A;
  const at = (l: number, c: number) => (cross ? [c, l] : [l, c]) as [number, number];
  const face = cross ? q.fwd : q.up, toL = cross ? q.up : q.fwd;
  for (let i = 0; i < nl; i++) for (let j = 0; j < nc; j++) {
    const l = (sl / nl) * (i + 0.5), c = (sc / nc) * (j + 0.5);
    lay(a, q.part('net_court', ...at(l, c), face, { w: cl, d: cw, t }));
    a.put(q.part('sport_net', ...at(l, c), toL, { w: cw + (game === 'badminton' ? 0 : 1.6 * k), h: Math.min(nh, a.room.h - 0.6), t: t === 3 ? 0 : t }));
    if (i + j < 6) { a.npc(...q.at(...at(l - cl * 0.38, c - cw * 0.15)), toL); a.npc(...q.at(...at(l + cl * 0.38, c + cw * 0.15)), opp(toL)); }
  }
  if (seats || a.wants.includes('bleachers')) { if (!a.row('bleachers', q.fwd, 1, 4)) a.row('bench', q.fwd, 0.3, 4); }
  else if (!a.annex) a.row('bench', q.up, 6, 3);
}

function wallCourt(a: Arranger, squash: boolean) {
  const len = squash ? 9.75 : 12.19, wide = squash ? 6.4 : 6.1;
  if (a.annex || Math.min(a.W, a.D) < 3.5) return;
  const order: Dir[] = a.D > a.W * 0.8 ? [0, 2, 1, 3] : [1, 3], fitsWall = (d: Dir) => bare(a, d, a.len(d) / 2, Math.min(a.len(d), wide + 1.5), true);
  const s: Dir = order.find(fitsWall) ?? order[0], L = s ? a.W : a.D, n = Math.max(1, Math.floor(a.len(s) / (wide * 1.6)));
  const cw = Math.min(a.len(s) / n, wide + 1.5), cl = Math.min(L, len + 0.8), t = squash ? 1 : 0;
  for (let i = 0; i < n; i++) {
    const m = (a.len(s) / n) * (i + 0.5);
    lay(a, P('wall_court', ...a.wallUV(s, m, cl / 2), opp(s), { w: cw, d: cl, t }));
    if (bare(a, s, m, cw, true)) lay(a, a.onWall(s, m, 'wall_court_front', { w: cw, h: Math.min(a.room.h - 0.1, squash ? 4.8 : 6.1), t }, -0.08));
    a.npc(...a.wallUV(s, m, cl * 0.6), opp(s));
  }
}

function pitch(a: Arranger, game: 'football' | 'soccer' | 'turf') {
  if (a.annex) return;
  const q = lengthwise(a), { L, A } = q, yard = 0.9144;
  let len: number, wide: number;
  if (game === 'football') {
    const fit = (spare: number) => Math.min(1, (L - spare) / (120 * yard), (A - 8) / (53.3 * yard));
    const spare = [10, 14, 18, 24].find((s) => [-1, 1].every((t) => a.fits(a.make(q.part('goalposts', L / 2 + t * (60 * yard * fit(s) + 1), A / 2, t < 0 ? q.fwd : q.back, { h: Math.min(10, a.room.h - 0.4) }))))) ?? 10;
    len = 120 * yard * fit(spare); wide = 53.3 * yard * fit(spare);
  } else { len = Math.min(L - 5, 100); wide = Math.min(A - 4, len * 0.65); len = Math.min(len, Math.max(wide * 2, 20)); }
  if (wide < 6) { a.against('bench'); return; }
  const floorTurf = a.room.src.finish === 'artificial_turf' || a.room.src.kind !== 'gymnasium';
  a.budget = Math.max(a.budget, 60);
  lay(a, q.part('pitch', L / 2, A / 2, q.up, { w: len, d: wide, t: game === 'football' ? 0 : game === 'turf' ? 3 : floorTurf ? 1 : 2 }));
  const l0 = (L - len) / 2, c0 = (A - wide) / 2;
  if (game !== 'turf') for (const s of [-1, 1]) {
    const f = s < 0 ? q.fwd : q.back;
    if (game === 'football') occupy(a, a.make(q.part('goalposts', L / 2 + s * (len / 2 + 1), A / 2, f, { h: Math.min(10, a.room.h - 0.4) })));
    else {
      const g = a.goal(), model = a.def(g) !== CATALOG.hockey_goal;
      a.put(model ? q.part(g, L / 2 + s * (len / 2 + 0.5), A / 2, f) : q.part('play_goal', L / 2 + s * (len / 2 + 0.6), A / 2, f, len > 60 ? { w: 7.3, h: Math.min(2.44, a.room.h - 0.3), d: 1.2 } : {}));
    }
  }
  if (game === 'football') for (const s of [-1, 1]) for (let i = -3; i <= 3; i++) a.put(q.part('bench', L / 2 + i * 2.4, s < 0 ? Math.max(0.4, c0 - 3) : Math.min(A - 0.4, A - c0 + 3), s < 0 ? q.up : q.down));
  else if (c0 > 3.5 && a.wants.includes('bleachers')) a.row('bleachers', q.fwd, 1, 4);
  else a.row('bench', q.up, 0.5, 3, L / 2 - 8, L / 2 + 8);
  people(a, clamp(Math.round((len * wide) / 400), 2, 8));
}

function tunnels(a: Arranger, q: ReturnType<typeof lengthwise>, l0: number, l1: number, c0: number, c1: number, most: number) {
  const len = Math.min(l1 - l0, 20), n = Math.min(most, Math.floor((c1 - c0) / 4.3)), h = Math.min(3.6, a.room.h - 0.25);
  if (len < 7) return 0;
  const ways = a.keep;
  let got = 0;
  for (let i = 0; i < n; i++) {
    const it = a.make(q.part('cage_tunnel', l0 + len / 2, c0 + 2.15 + i * 4.3, q.back, { d: len, h }));
    const r = itemRect(it);
    if (ways.some((w) => overlaps(w, r))) continue;
    a.items.push(it); got++;
    if (got <= 3) a.npc(...q.at(l0 + len - 2.2, c0 + 2.6 + i * 4.3), q.down);
  }
  return got;
}

function baseball(a: Arranger) {
  if (a.annex) return;
  const q = lengthwise(a), { L, A } = q, cages = a.wants.includes('batting_cage') || /cage|batting/.test(words(a));
  if (A < 20 || /throwing|batting/.test((a.room.src.name ?? '').toLowerCase())) {
    if (!tunnels(a, q, Math.max(0.5, (L - 20) / 2), L - 1.5, Math.max(0.3, (A - 4.3 * Math.min(4, Math.floor(A / 4.3))) / 2), A, 4)) a.against('bench');
    return;
  }
  const row = cages && L - 16 > A * 0.75 ? Math.min(16, L * 0.33) : 0, strip = cages && !row ? 4.3 * 2 : 0;
  const len = Math.min(L - row - 4, 60), wide = Math.min(A - strip - 3, 60);
  lay(a, q.part('infield', L - 2 - len / 2, strip + (A - strip) / 2, q.up, { w: len, d: wide }));
  if (row) tunnels(a, q, 1, row, (A - 4.3 * Math.min(5, Math.floor((A - 4) / 4.3))) / 2, A - 2, 5);
  else if (strip) tunnels(a, q, Math.max(0.5, L - 22), L - 2, 1, 1 + strip, 2);
  else a.put(q.part('backstop', 0.6, A / 2, q.fwd, { w: Math.min(14, A - 4), h: Math.min(4, a.room.h - 0.3) }));
  people(a, 5);
}

function golf(a: Arranger, bays: boolean) {
  const q = lengthwise(a), { L, A } = q, text = words(a);
  if (!bays && /simulator/.test(text)) {
    if (A < 2.8 || L < 4) return;
    const s: Dir = q.back;
    lay(a, a.onWall(s, a.len(s) / 2, 'range_bay', { w: Math.min(A - 0.3, 4.2), d: Math.min(L - 1, 5), h: Math.min(3, a.room.h - 0.15), t: 1 }, 0.05));
    a.npc(...a.wallUV(s, a.len(s) / 2, Math.min(L - 1, 5) / 2), opp(s));
    a.against('sofa', [opp(s)]);
    return;
  }
  if (bays) {
    const n = Math.max(1, Math.floor((L - 0.6) / 3.6)), s = bare(a, q.up, L / 2, 2, true) ? q.up : q.down;
    for (let i = 0; i < Math.min(n, 10); i++) {
      const t = L / 2 + (i - (Math.min(n, 10) - 1) / 2) * 3.6;
      lay(a, P('range_bay', ...a.wallUV(s, t, Math.min(A / 2, 1.8)), opp(s), { d: Math.min(A, 3), h: 2, t: 0 }));
      if (i % 3 === 0) a.npc(...a.wallUV(s, t + 0.6, Math.min(A / 2, 1.8)), opp(s));
    }
    return;
  }
  if (A < 1.6) return;
  const big = A > 10 && L > 18;
  if (big) lay(a, q.part('pitch', L / 2, A / 2, q.up, { w: L - 1.5, d: A - 1.5, t: 3 }));
  const n = big ? clamp(Math.floor(L / 12), 1, 3) : 1, gl = Math.min((L / n) * (big ? 0.7 : 0.8), 14), gw = Math.min(A * (big ? 0.55 : 0.75), 9);
  for (let i = 0; i < n; i++) {
    const l = (L / n) * (i + 0.5), c = A / 2 + (big ? (i % 2 ? 1 : -1) * A * 0.12 : 0);
    lay(a, q.part('putting_green', l, c, q.up, { w: gl, d: gw, t: big ? 1 : 0 }));
    lay(a, q.part('golf_flag', l + gl * 0.2, c, q.up, { t: i, h: big ? 1.9 : 0.9 }));
    if (big) lay(a, q.part('golf_flag', l - gl * 0.2, c + gw * 0.15, q.up, { t: i + 1 }));
    a.npc(...q.at(l - gl * 0.3, c - gw * 0.1), q.fwd);
  }
  if (big) a.row('bench', q.fwd, 1, 2);
}

function livestock(a: Arranger) {
  if (a.annex) return;
  const q = lengthwise(a);
  if (q.A < 6) { a.against('bench'); return; }
  a.budget = Math.max(a.budget, 80);
  const len = q.L - 3.4, wide = q.A - 3.4, l0 = 1.7, c0 = 1.7;
  lay(a, q.part('ring_floor', q.L / 2, q.A / 2, q.up, { w: len, d: wide }));
  const run = (total: number, place: (t: number, w: number) => Part) => {
    for (const half of [0, 1]) {
      const from = half ? total / 2 + 1.8 : 0, seg = total / 2 - 1.8, n = Math.max(1, Math.round(seg / 5));
      for (let i = 0; i < n; i++) a.put(place(from + ((i + 0.5) * seg) / n, seg / n - 0.01));
    }
  };
  run(len, (t, w) => q.part('ring_fence', l0 + t, c0, q.up, { w }));
  run(len, (t, w) => q.part('ring_fence', l0 + t, q.A - c0, q.down, { w }));
  run(wide, (t, w) => q.part('ring_fence', l0, c0 + t, q.fwd, { w }));
  run(wide, (t, w) => q.part('ring_fence', q.L - l0, c0 + t, q.back, { w }));
  people(a, 3);
}

function therapy(a: Arranger) {
  const q = lengthwise(a);
  a.budget = Math.max(a.budget, 60);
  if (!a.wants.includes('exam_table') && !a.wants.includes('massage_table') && a.knows('massage_table')) a.via.set('exam_table', 'massage_table');
  for (let t = 1.2; t < q.L / 2 && t < 12; t += 2.6) a.put(a.onWall(q.up, t, 'exam_table', {}, 0.2));
  const bars = q.L * 0.72, c = q.A * 0.55;
  if (q.L > 8 && q.A > 4) { a.put(q.part('parallel_bars', bars, c - 1, q.fwd)); a.put(q.part('parallel_bars', bars, c + 1, q.fwd)); }
  if (q.A > 6) for (let i = 0; i < 4; i++) a.put(a.onWall(q.down, 1.5 + i * 1.6, i % 2 ? 'exercise_bike' : 'treadmill', {}, 0.2));
  if (q.A > 6) a.put(a.onWall(q.down, q.L * 0.72, 'crash_pad', { w: 3, d: 1.8, t: 0 }, 0.3));
  if (a.wants.some((w) => /dumbbell/.test(w))) a.against('weights', [q.back, q.fwd]);
  people(a, 3);
}

function strength(a: Arranger) {
  const rack = a.wants.some((w) => /squat|weight_rack|weight_machine|power_rack/.test(w));
  const [rw0, , rd0] = a.size('squat_rack'), su = Math.max(3, rw0 + 1.2), sv = Math.max(3.2, rd0 + 1.4);
  a.row('weights', 0, 1, 4);
  if (a.wants.includes('rowing_machine')) a.grid(1, 1.5, a.W - 1, Math.min(5, a.D / 3), 1.5, 3, (u, v) => P('exercise_bike', u, v), 10);
  if (!(rack && strengthFloor(a, a.wants.includes('rowing_machine') ? 5.5 : 2))) a.grid(0.8, a.wants.includes('rowing_machine') ? 5.5 : 2, a.W - 0.8, a.D - 1.2, su, sv, (u, v, i, j) => P(rack && (i + j) % 3 !== 2 ? 'squat_rack' : 'weight_bench', u, v), 30);
  if (!a.items.some((i) => i.kind === 'squat_rack') && rack) a.against('squat_rack', [1, 3, 0]);
  a.against('weight_bench', [3, 1]); a.hang('mirror', [1, 3], 0.5, { w: 4, h: 1.6, y: 0.5 });
  people(a, 2);
}

type Hall = 'bowling' | 'engines' | 'barn' | 'greenhouse' | 'assembly' | 'show' | 'prayer' | 'ark' | 'chairs' | 'balcony' | 'tables' | 'playroom' | 'escape' | 'media' | 'tutor' | 'bare' | 'sauna' | 'quiet' | 'patio' | 'control' | 'cell' | 'interview' | 'games' | 'vehicles';
function hallOf(a: Arranger, raw: string): Hall | undefined {
  const r = a.room, src = r.src, list = Array.isArray(src.furnishings) ? src.furnishings.map((f) => vocab(f?.item ?? '')) : [], has = (w: string) => list.includes(w);
  const text = words(a);
  if (raw === 'bowling_alley') return a.local.includes('bowling_lane') ? undefined : 'bowling';
  if (raw === 'apparatus_bay' || has('fire_engine')) return 'engines';
  if (raw === 'barn_floor') return 'barn';
  if (raw === 'greenhouse') return 'greenhouse';
  if (raw === 'chapter_room') return 'chairs';
  if (raw === 'other') {
    if (/vacant|sublease|unassigned|covered drive|belfry|"grave"|organ loft|technical space|burn room|firefighter|hose-advance|drill room|tower (base|training)|theater support/.test(text)) return 'bare';
    if (/sauna|ablution|pet wash/.test(text)) return 'sauna';
    if (/reflect|respite|lactation/.test(text)) return 'quiet';
    if (/outdoor (terrace|courtyard|communal|landscaped|therapeutic)|open-air|courtyard|porch/.test(text)) return 'patio';
    if (/control (room|booth)|master control|projection booth/.test(text)) return 'control';
    if (/holding cell/.test(text)) return 'cell';
    if (/interview room/.test(text)) return 'interview';
    if (/orchestra pit/.test(text)) return 'chairs';
  }
  switch (r.kind) {
    case 'ballroom':
      if (has('drum_kit') || (/concert/.test((src.name ?? '').toLowerCase()) && has('grand_piano') && !has('banquet_table'))) return 'show';
      if (list.some((w) => /banquet|dining|cafe|round_table|bar/.test(w))) return undefined;
      if (/story/.test(text)) return 'playroom';
      if (has('folding_table') && !/auditorium/.test(text) && !has('lectern')) return 'tables';
      if (/presentation|meeting room|meeting hall|program room|auditorium|lectures|conference center/.test(text) || (has('projection_screen') && has('chair'))) return 'assembly';
      return undefined;
    case 'worship':
      if (has('prayer_rug') || /musalla|mosque/.test(text)) return 'prayer';
      if (has('torah_ark')) return 'ark';
      if (has('rug') && !has('pew')) return 'playroom';
      return has('chair') && !has('pew') ? 'chairs' : undefined;
    case 'theater': return /balcony|upper (rear )?rows/.test(`${src.name ?? ''}`.toLowerCase()) ? 'balcony' : undefined;
    case 'game_room':
      if (/escape room/.test(text)) return 'escape';
      if (list.some((w) => /pool_table|ping_pong|arcade/.test(w))) return ['pool_table', 'ping_pong_table', 'arcade_cabinet'].some(has) ? 'games' : undefined;
      if (has('toy_shelf') || has('play_structure') || /child(ren)?'?s?|gross motor/.test(text)) return 'playroom';
      return has('folding_table') || /card|tabletop/.test(text) ? 'tables' : undefined;
    case 'studio':
      if (has('easel')) return undefined;
      if (has('music_stand') || has('grand_piano')) return 'tutor';
      if (list.some((w) => /^(camera|mixing_console|microphone|green_screen|dj_booth)$/.test(w)) || /broadcast|recording|podcast|radio|on.?air|\bmedia|sound stage|video studio|control booth|portrait|photo/.test((src.name ?? '').toLowerCase())) return 'media';
      if (has('study_table') || has('communal_table')) return 'tables';
      return undefined;
    case 'workshop': return raw === 'warehouse_floor' && has('parking_stall') ? 'vehicles' : undefined;
    default: return undefined;
  }
}

const LOOSER = new Set<Hall>(['media', 'tutor', 'games', 'chairs', 'show', 'barn', 'ark', 'greenhouse']);

function loose(a: Arranger, from: number, most = 160) {
  a.budget = Math.max(a.budget, most + 30);
  const span = Math.min(a.W - 2, 22), k = clamp(Math.sqrt((span * (a.D - from - 1.6)) / 0.75 / most), 1, 1.6), du = 0.62 * k, per = Math.floor(span / du);
  let n = 0;
  for (let v = from; v < a.D - 1.6 && n < most; v += 1.1 * k) for (let i = 0; i < per && n < most; i++) {
    const u = a.W / 2 + (i - (per - 1) / 2) * du;
    if (per > 8 && Math.abs(u - a.W / 2) < 0.8) continue;
    if (a.put(P('chair', u, v, 2))) n++;
  }
}

function hall(a: Arranger, what: Hall) {
  const { W, D } = a, q = lengthwise(a), has = (w: string) => a.wants.includes(w), area = W * D, text = words(a);
  feature(a);
  switch (what) {
    case 'bowling': {
      if (a.annex || q.L < 10 || q.A < 1.7) return;
      const pair = q.A >= 3.5, bw = pair ? 3.4 : 1.7, k = clamp(Math.floor((q.A - 0.3) / bw), 1, 4), len = Math.min(23, q.L - (q.L > 18 ? 4.5 : 2));
      const far = doorL(a, q) > q.L / 2 ? q.back : q.fwd, used = q.A > 12 ? k : Math.min(k, q.A > 6.5 && has('pool_table') ? 1 : 2), roomy = q.A - used * bw > 1.8;
      for (let i = 0; i < used; i++) a.put(q.part('bowling_pair', far === q.back ? len / 2 + 0.1 : q.L - len / 2 - 0.1, roomy ? 0.2 + bw * (i + 0.5) : q.A / 2 + (i - (used - 1) / 2) * bw, opp(far), { w: bw, d: len, h: Math.min(2.4, a.room.h - 0.2), t: pair ? 0 : 1 }));
      if (q.A - used * bw > 3) a.put(has('pool_table') ? q.part('pool_table', q.L / 2, q.A - 1.4, q.up) : a.onWall(q.down, q.L / 2, 'sofa'));
      a.against(has('bench') ? 'bench' : 'sofa', [opp(far)]);
      people(a, 2);
      return;
    }
    case 'engines': {
      let parked = 0;
      for (const [len, along] of [[9.5, true], [9.5, false], [7, true], [7, false], [5.6, true]] as [number, boolean][]) {
        if (parked) break;
        const run = along ? q.L : q.A, span = along ? q.A : q.L, o = { d: len, h: Math.min(3.1, a.room.h - 0.12), w: len < 8 ? 2.2 : 2.5 };
        for (let c = 1.8; c + 1.8 <= span + 0.01 && parked < 4; c += 0.5) for (const m of [0.5, 0.3, 0.7]) {
          const l = len / 2 + 1.2 + (run - len - 2.4) * m;
          if (run < len + 2.4) break;
          if (occupy(a, a.make(along ? q.part('engine_truck', l, c, q.fwd, o) : q.part('engine_truck', c, l, q.up, o)))) { parked++; c += 2; break; }
        }
      }
      a.row('lockers', q.up, 0.1, 3) || a.row('lockers', q.fwd, 0.1, 2);
      people(a, 1);
      return;
    }
    case 'barn': {
      const pen = real(a, 'animal_stall'), hay = a.knows('hay_bale') ? 'hay_bale' : 'hay_stack';
      if (pen) {
        const d = a.size(pen)[2];
        a.row(pen, q.up, 0.05, 20, 0.5, q.L - 2.5, true);
        if (q.A > 2 * d + 2.5) a.row(pen, q.down, 0.05, 20, 0.5, q.L - 2.5, true);
        if (q.A > 3 * d + 6) for (let l = 4; l < q.L - 4; l += a.size(pen)[0] + 0.05) a.put(q.part(pen, l, q.A / 2, q.up));
      }
      a.row(hay, q.back, 0.05, 3);
      people(a, 1);
      return;
    }
    case 'greenhouse': {
      a.budget = Math.max(a.budget, 160);
      if (/conservatory/.test(text)) {
        if (!a.annex && q.A > 7) [[0.5, 0.5], [0.4, 0.5], [0.6, 0.5]].some(([m, n]) => occupy(a, { ...a.make(q.part('pool_basin', q.L * m, q.A * n, q.up, { w: 5, d: 3.4, h: 0.06, t: 2 })), solid: true }));
        for (const s of [q.up, q.down, q.fwd, q.back]) a.row('plant', s, 0.5, 30);
        a.grid(1.5, 1.5, W - 1.5, D - 1.5, 3.5, 3.5, (u, v, i, j) => ((i + j) % 3 ? [P('plant', u, v), P('plant', u + 0.7, v + 0.2), P('plant', u + 0.2, v + 0.75)] : P('bench', u, v)), 12);
        people(a, 2);
        return;
      }
      if (a.knows('grow_bench')) a.via.set('workbench', 'grow_bench');
      const [bw, , bd] = a.size('workbench'), along = q.fwd === 1;
      if (q.A < 2 * bd + 3.6) { a.row('workbench', q.up, 0.1, 30, 1, q.L - 1, true); return; }
      a.grid(1, 1, W - 1, D - 1, along ? bw + 0.05 : 2 * bd + 1.6, along ? 2 * bd + 1.6 : bw + 0.05, (u, v, i, j) => ((along ? i : j) % 6 === 5 ? null : [rel(P('workbench', u, v, q.up), 'workbench', bd / 2, 0, 0), rel(P('workbench', u, v, q.up), 'workbench', -bd / 2 - 0.01, 0, 2)]), 70);
      people(a, 1);
      return;
    }
    case 'assembly':
    case 'chairs': {
      if (what === 'assembly') { const sw = Math.min(4, W * 0.5); a.hang('screen', [0, 1, 3], 0.5, a.room.h > 3.6 ? { w: sw } : {}); }
      if (!a.annex) { if (a.room.kind === 'worship' && has('altar')) a.put(P('altar', W / 2, 1.5)); a.try((u, v) => P('lectern', u, v), [[W / 2 + 1.8, 2], [W / 2, 1.6], [W / 2 - 2, 2]]); }
      if (!a.annex && (has('piano') || has('grand_piano'))) a.against('piano', [1, 3], 0.1);
      loose(a, a.annex ? 1.2 : clamp(D * 0.25, 2.6, 4), a.annex ? 40 : 160);
      return;
    }
    case 'show': {
      if (a.annex) return;
      if (has('grand_piano')) { a.try((u, v) => P('piano', u, v), spotsIn(a, 2.2, 3)); loose(a, 4.5); return; }
      const sw = Math.max(2, Math.min(W - 1.8, 7)), sd = Math.min(3, D * 0.28), amp = real(a, 'speaker');
      a.put(P('stage', W / 2, sd / 2 + 0.05, 0, { w: sw, d: sd, h: 0.4 }));
      if (amp) for (const s of [-1, 1]) a.put(P(amp, clamp(W / 2 + s * (sw / 2 + 0.45), 0.45, W - 0.45), 0.6, 0));
      people(a, 5);
      return;
    }
    case 'ark':
      a.against('torah_cabinet', [0, 1, 3], 0.5);
      a.try((u, v) => P('lectern', u, v, 2), spotsIn(a, 2.2, 1.8)); loose(a, 3.6);
      return;
    case 'prayer':
      if (!a.annex && has('minbar')) a.put(P('minbar_steps', W * 0.62, 1.05, 0, { h: Math.min(2.2, a.room.h - 0.3) }));
      lay(a, P('prayer_rows', W / 2, D / 2, 2, { w: W - 0.6, d: D - 0.6 }));
      people(a, 1);
      return;
    case 'balcony': tiers(a, 'seat_row', 1.6, 1.2); return;
    case 'tables':
      a.hang(a.room.kind === 'studio' ? 'whiteboard' : 'wall_tv', [0, 1, 3]);
      if (!a.grid(1, 1.5, W - 1, D - 1.5, 3.6, 3, (u, v) => tableSet(a, 'table', 'chair', u, v), 16)) a.try((u, v) => tableSet(a, 'table', 'chair', u, v), spotsIn(a, D / 2));
      decor(a, 2, 1); people(a, 1);
      return;
    case 'playroom': {
      const shelf = real(a, 'toy_shelf') ?? 'cabinet';
      a.row(shelf, q.up, 0.3, 5); a.row(shelf, q.fwd, 0.3, 3);
      const rw1 = Math.min(5, W - 2), rd1 = Math.min(4, D * 0.4);
      if (rw1 > 1.5 && rd1 > 1.5) a.put(P('rug', W / 2, D * 0.4, 0, { w: Math.min(rw1, a.size('rug')[0] * 1.5), d: Math.min(rd1, a.size('rug')[2] * 1.5) }));
      a.against('armchair', [1, 3], 0.4);
      if (area > 60) a.grid(1.5, D * 0.65, W - 1.5, D - 1.5, 3.5, 3, (u, v) => tableSet(a, 'table', 'chair', u, v), 3);
      decor(a, 2, 0);
      return;
    }
    case 'escape': {
      const ks = (a.room.src.furnishings ?? []).flatMap((f) => knownKind(f?.item ?? '') ?? []);
      for (const k of ks) {
        if (a.def(k).y !== undefined) { if (k === 'art') decor(a, 4, 0); continue; }
        if (k === 'desk' || k === 'lab_bench') a.try((u, v) => (k === 'desk' ? deskSet('desk', u, v, 0, false, 'chair') : P(k, u, v)), spotsIn(a, D * 0.45));
        else if (k === 'armchair') a.try((u, v) => [P('coffee_table', u, v), P('rug', u, v), P('armchair', u - 1.3, v, 1), P('armchair', u + 1.3, v, 3)], spotsIn(a, D * 0.45));
        else a.row(k, ks.indexOf(k) % 2 ? 0 : 1, 0.4, k === 'cabinet' && has('safe') ? 1 : 2, 0.6);
      }
      if (has('stage_curtain')) drape(a, Math.min(W - 1, 5), 1, Math.min(3.5, a.room.h - 0.3));
      return;
    }
    case 'media': {
      if (a.annex) return;
      const film = has('camera') || has('green_screen') || /broadcast|photo|portrait|video|sound stage/.test(text);
      const mic = real(a, 'microphone'), mix = has('mixing_console') || !a.room.src.furnishings ? real(a, 'mixing_console') : undefined, cam = real(a, 'camera');
      const live = film && (has('camera') || has('green_screen') || /portrait|photo/.test(text) || !mix);
      if (live && (D <= 4.2 || W <= 2.8)) { if (has('lectern')) a.against('lectern', [0, 1, 3], 0.5, {}, undefined, true); if (cam) a.try((u, v) => P(cam, u, v, 2), spotsIn(a, Math.min(D - 1, 3.5))); return; }
      if (live) {
        const bw = Math.min(W - 1.5, 6), bd = Math.min(2.5, D * 0.3);
        lay(a, P('backdrop', W / 2, bd / 2, 0, { w: bw, d: bd, h: Math.min(a.room.h - 0.4, 3.6), t: has('green_screen') ? 1 : 0 }));
        if (has('lectern')) a.put(P('lectern', W / 2, bd * 0.7)); else if (has('sofa')) a.put(P('sofa', W / 2, 0.8)); else if (area > 60 && /broadcast|tv|production/.test(text)) a.put(P('table', W / 2, bd * 0.8));
        a.npc(W / 2 + 0.6, bd * 0.4, 0, 'staff');
        if (cam) for (const s of W > 7 ? [-1.5, 1.5] : [0]) a.try((u, v) => P(cam, u, v, 2), [[W / 2 + s, Math.min(D - 2, bd + 3)], [W / 2 + s, bd + 2]]);
      }
      const station = (u: number, v: number, f: Dir) => { const k = mix ?? 'desk', p = P(k, u, v, f), d = a.size(k)[2]; return [p, ...(mix ? [] : [P('computer', u, v, f)]), rel(p, 'office_chair', d / 2 + 0.35, 0, 2)]; };
      if (live) { if (mix || has('computer_workstation')) a.try((u, v) => station(u, v, 2), [[1.5, D - 1.2], [W - 1.5, D - 1.2], ...spotsIn(a, D * 0.8)]); }
      else if ((has('computer_workstation') && /lab/.test(text)) && a.grid(0.8, 1.5, W - 0.8, D - 1, 2, 2.4, (u, v, i) => (i % 4 === 3 ? null : deskSet('desk', u, v, 0)), 16)) people(a, 1);
      else {
        if (!a.try((u, v) => station(u, v, 0), spotsIn(a, D * 0.4))) a.against(mix ?? 'desk', [0, 1, 3], 0.5, {}, (p) => [rel(p, 'office_chair', a.size(p.k)[2] / 2 + 0.35, 0, 2)]);
        if (mic) a.put(P(mic, W / 2 + 1.2, 1.2, 0));
        if (area > 40) a.against('sofa', [3, 1], 0.7);
      }
      return;
    }
    case 'tutor':
      a.against('piano', [0, 1, 3]); a.against('desk', [3, 1, 0], 0.7, {}, (p) => [rel(p, 'chair', 0.65, 0, 2)]);
      a.against('bookshelf', [1, 3]); a.against('chair', [1, 3, 2], 0.6);
      return;
    case 'games': {
      const ks = [['pool_table', 'pool_table'], ['ping_pong_table', 'ping_pong']].filter(([w]) => has(w)).map(([, k]) => k);
      const arcade = has('arcade_cabinet');
      if (arcade) { a.row('arcade', 0, 0.15, 10); if (!ks.length) { a.row('arcade', 1, 0.15, 10, 1.2); a.row('arcade', 3, 0.15, 10, 1.2); } }
      if (ks.length && !a.grid(1, 1.5, W - 1, D - 1.5, 5, 4.5, (u, v, i, j) => P(ks[(i + j) % ks.length], u, v), 10)) a.try((u, v) => P(ks[0], u, v, W < D ? 1 : 0), spotsIn(a, D / 2));
      if (has('sofa')) a.against('sofa');
      people(a, 2);
      return;
    }
    case 'bare':
      if (has('hay_bale')) a.row(a.knows('hay_bale') ? 'hay_bale' : 'hay_stack', 0, 0.3, 3);
      else if (has('pallet')) a.row('crates', 0, 0.3, 3);
      return;
    case 'sauna':
      if (has('sink')) { a.row('sink', q.up, 0.4, 8); a.row('sink', q.down, 0.4, 6); return; }
      for (const s of [0, 1, 3] as Dir[]) a.row('bench', s, 0.05, 6, 0.6, a.len(s) - 0.6);
      return;
    case 'interview':
      a.try((u, v) => tableSet(a, 'cafe_table', 'chair', u, v, W > D ? 1 : 0), spotsIn(a, D / 2, D * 0.4));
      return;
    case 'cell': a.against('bench', [0, 1, 3]); return;
    case 'quiet':
      a.against('armchair', [1, 3, 0]); if (/lactation/.test(text)) a.against('fridge', [3, 1], 0.2, {}, undefined, true);
      else { lay(a, P('prayer_rows', W / 2, 1.2 + Math.min(1.3, D / 4), 2, { w: Math.min(3, W - 0.4), d: 1.6 })); a.against('armchair', [3, 1], 0.7); }
      a.against('plant', [0, 1, 3], 0.1);
      return;
    case 'patio': {
      if (has('hot_tub') && !a.annex) a.try((u, v) => P('hot_tub', u, v), [[W / 2, Math.min(D / 2, 3)], [W * 0.3, 2.5], [W * 0.7, 2.5]]);
      if (has('hot_tub')) loungers(a, q.down, 6);
      const grill = a.annex ? undefined : a.spec('grill', has('grill'));
      if (grill) a.against(grill, [1, 3], 0.2);
      const seat = has('bench') ? 'bench' : 'armchair';
      if (has('sofa')) a.grid(1.5, 1.5, W - 1.5, D - 1.5, 6, 6, (u, v) => loungeSet(u, v, 0, a.tint), 4);
      else if (!a.grid(1.5, 1.5, W - 1.5, D - 1.5, 5, 5, (u, v) => (seat === 'bench' && !has('cafe_table') ? P('bench', u, v) : tableSet(a, 'cafe_table', 'chair', u, v)), 10)) a.against(seat);
      for (const s of [q.up, q.down]) a.row('plant', s, 4, 6);
      return;
    }
    case 'control': {
      const mix = real(a, 'mixing_console');
      a.hang('wall_tv', [0, 1, 3]);
      if (mix) a.try((u, v) => [P(mix, u, v), P('office_chair', u, v + 0.8, 2)], spotsIn(a, Math.min(2, D / 2), 1.5));
      a.grid(1, 3.5, W - 1, D - 1, 2.2, 2.6, (u, v) => deskSet('desk', u, v, 0), 6);
      return;
    }
    case 'vehicles':
      for (let c = 3.2; c < q.A - 2.8; c += 11) for (let l = 2, i = 0; l < q.L - 1.8; l += 3.2, i++) if (i % 3 !== 2 && a.put(q.part('parked_car', l, c, q.up, { t: i + a.tint }))) lay(a, q.part('bay', l, c, q.up));
      a.row('shelf', q.fwd, 0.3, 4);
      return;
    default: { const never: never = what; return never; }
  }
}
const doorL = (a: Arranger, q: ReturnType<typeof lengthwise>) => { const [u, v] = a.back(a.door?.at ?? a.at(0, 0)); return q.fwd === 1 ? u : v; };

function sport(a: Arranger, purpose: Sport) {
  a.featured = a.featured.filter((w) => !SPORT_KIT.has(w) && !Object.hasOwn(CATALOG, w));
  const extra = a.featured.splice(0);
  switch (purpose) {
    case 'pool': case 'deck': case 'empty': swim(a, purpose); break;
    case 'climbing': climb(a); break;
    case 'rink': rink(a); break;
    case 'track': track(a); break;
    case 'mats': mats(a); break;
    case 'cycle': case 'cardio': case 'yoga': case 'dance': studio(a, purpose); break;
    case 'tennis': case 'volleyball': case 'badminton': case 'pickleball': courts(a, purpose); break;
    case 'racquetball': case 'squash': wallCourt(a, purpose === 'squash'); break;
    case 'football': case 'soccer': case 'turf': pitch(a, purpose); break;
    case 'baseball': baseball(a); break;
    case 'golf': case 'hitting': golf(a, purpose === 'hitting'); break;
    case 'livestock': livestock(a); break;
    case 'therapy': therapy(a); break;
    case 'strength': strength(a); break;
    default: { const never: never = purpose; return never; }
  }
  a.featured = extra;
  feature(a);
  if (purpose !== 'empty') boards(a);
}

function banners(a: Arranger) {
  const r = a.room;
  if (r.area < 120 || r.h < 3.2 || r.look?.banner) return;
  const k = 'banner';
  if (!a.spec(k, true) || a.def(k).y === undefined) return;
  const def = a.def(k), [w0, h0, d0] = def.size, clear = r.h - (r.h > 5 ? clamp(r.h * 0.1, 0.35, 1.4) + 0.3 : 0.25), low = r.h > 8 ? 3.4 : Math.min(2.6, r.h * 0.42);
  const scale = Math.min(1, (clear - low) / h0);
  if (scale < 0.55) return;
  const w = w0 * scale, h = h0 * scale, y = clamp(r.h * 0.58 - h / 2, low, clear - h), pitch = w + clamp(w * 0.8, 1.8, 4), most = clamp(Math.round(r.area / 180), 3, 8);
  const o = { y, w, h, d: d0 };
  const spots: { it: Item; wall: number }[] = [], walls = r.walls.filter((wl) => wl.len >= w + 1);
  const total = walls.reduce((s, wl) => s + wl.len, 0), gap = Math.max(pitch, total / (most * 1.6));
  walls.forEach((wl, wi) => {
    const sg = wl.left === r.i ? 1 : -1, nx = -wl.dz * sg, nz = wl.dx * sg, off = (wl.left < 0 || wl.right < 0 ? 0 : HALF) + d0 / 2 + 0.02, n = Math.max(1, Math.floor(wl.len / gap));
    for (let i = 0; i < n; i++) for (const shift of [0, 0.2, -0.2]) {
      const t = ((i + 0.5 + shift) / n) * wl.len;
      if (t < w / 2 + 0.3 || t > wl.len - w / 2 - 0.3 || wl.cuts.some((c) => c.t0 < t + w / 2 + 0.2 && c.t1 > t - w / 2 - 0.2 && c.y0 < y + h && c.y1 > y - 0.1)) continue;
      const x = wl.a[0] + wl.dx * t + nx * off, z = wl.a[1] + wl.dz * t + nz * off, yaw = yawFromDir(nx, nz), box = inset(itemRect({ x, z, w, d: d0, yaw }), -0.35);
      if (a.plan.roomAt(x, z) !== r.i || a.items.some((q) => q.y < y + h && q.y + q.h > y - 0.3 && overlaps(itemRect(q), box))) continue;
      spots.push({ it: { ...a.make(P(k, 0, 0, 0, o)), x, z, yaw }, wall: wi });
      break;
    }
  });
  spots.sort((m, n) => walls[n.wall].len - walls[m.wall].len);
  const kept = spots.length > most ? Array.from({ length: most }, (_, i) => spots[Math.floor(((i + 0.5) * Math.min(spots.length, most * 1.5)) / most)]) : spots;
  for (const s of kept) a.items.push(s.it);
}

const FOOD = /^(restaurant|fast_food|cafe|dessert)\b/;
const foremost = (a: Arranger) => !a.plan.rooms.some((q) => q !== a.room && q.src.tenant === a.room.src.tenant && q.reached && q.area > a.room.area);

const onShow = (a: Arranger) => a.items.some((i) => i.kind === CUSTOM && a.local.includes(i.src ?? '') && /fossil|skeleton|exhibit/.test(i.src ?? ''));

function recipe(a: Arranger, kind: Kind, raw: string) {
  const { W, D, tint: t } = a, area = W * D, big = area > 60;
  const look = a.room.look;
  if (look?.set && signature(a, look.set)) return;
  if (senseLayout(a, raw)) return;
  if (furnishBrand(a)) return;
  const purpose = sportOf(a.room.src, a.room.kind);
  if (purpose) return sport(a, purpose);
  const venue = hallOf(a, raw);
  if (venue) return hall(a, venue);
  if (kind === 'bar' && !a.annex && furnishBar(a, () => anchors(a.plan, a.room, a.o.keep), () => annexes(a.room))) return;
  if (!a.annex && furnishTrade(a, () => feature(a), () => anchors(a.plan, a.room, a.o.keep))) return;
  const trade = `${a.about} ${a.trade}`;
  const house = () => (FOOD.test(a.trade) || kind !== 'dining') ? (a.spec('boba_counter', /boba|bubble.?tea|milk.?tea/.test(trade)) ?? a.spec('poke_counter', /\bpok[eé]/i.test(trade)) ?? a.spec('sushi_counter', /sushi/.test(trade))) : undefined;
  const pot = () => (FOOD.test(a.trade) || kind !== 'dining') ? a.spec('hotpot_table', /hot.?pot|shabu/.test(trade)) : undefined;
  if (kind === 'dining' && (house() || pot())) kind = /^(cafe|dessert)/.test(a.trade) ? 'cafe' : 'restaurant';
  if (a.featured.length && !['cafe', 'restaurant', 'bar', 'shop'].includes(kind)) feature(a);
  if (kind === 'gallery' && onShow(a)) {
    for (let i = 0; i < 6; i++) a.hang('art', ([0, 1, 3, 2] as Dir[]).slice(i % 4), 0.2 + (i % 3) * 0.3, { t: t + i * 5 });
    people(a, 1);
    return;
  }
  if (a.attraction) {
    a.grid(1.2, 1.5, W - 1.2, D - 1.5, 4.5, 4.5, (u, v) => tableSet(a, 'high_table', 'stool', u, v), 3);
    people(a, 2);
    return;
  }
  if (kind === 'bar' && raw === 'dance_floor') {
    const dj = area >= 30 ? a.spec('dj_booth', true) : undefined, amp = a.spec('speaker', true);
    if (dj) {
      const p = a.against(dj, [0, 1, 3], 0.5, {}, amp ? (q) => [-1, 1].map((s) => rel(q, amp, 0, s * (a.size(dj)[0] / 2 + a.size(amp)[0] / 2 + 0.3), 0)) : undefined);
      if (p) a.npc(rel(p, dj, a.size(dj)[2] / 2 + 1, 0, 0).u, rel(p, dj, a.size(dj)[2] / 2 + 1, 0, 0).v, opp(p.f));
    }
    if (area > 30) for (let i = 0; i < 2; i++) a.hang('neon', [1, 3, 0], 0.3 + i * 0.4, { y: 1.9, t: t + i });
    people(a, clamp(Math.floor(area / 15), 0, 8));
    return;
  }
  const diners = (v0: number, v1: number, k = 'cafe_table', gap = 2.4) => {
    const n = a.grid(0.5, v0, W - 0.5, v1, gap, gap, (u, v, i, j) => tableSet(a, k, 'chair', u, v, ((i + j) % 2) as Dir), cap(area, 8, 40, 90));
    return n < Math.max(3, area / 25) && k === 'cafe_table' ? n + sideSeats(a, v0, v1) : n;
  };
  if (refit(a, kind, raw)) return;
  switch (kind) {
    case 'lobby': {
      if (area < 16) return;
      if (a.wants.includes('bench') && !a.wants.some((w) => /sofa|chair|table/.test(w))) { signature(a, 'foyer'); return; }
      if (area > 30 && !a.annex) desk(a, 'reception', [1, 3, 0], undefined, 0.5);
      if (raw === 'waiting_room') for (const s of [1, 3, 0, 2] as Dir[]) a.row('armchair', s, 0.1, 4);
      else if (!(area > 50 && a.grid(1.5, 1.5, W - 1.5, D - 2, 6, 6, (u, v, i) => (raw === 'atrium' ? tableSet(a, 'cafe_table', 'chair', u, v) : raw === 'vestibule' ? null : loungeSet(u, v, (i % 2) as Dir, t)), 10))) { a.against('sofa', [3, 1, 0], 0.6); a.against('armchair', [1, 3, 0], 0.8); a.against('armchair', [1, 3, 0], 0.2); }
      if (area > 60) a.against('display_case', [3, 1, 0], 0.3);
      a.hang('board', [1, 3, 0]); a.hang('clock', [0, 1]);
      if (/platform/.test(raw)) a.grid(2, 2, W - 2, D - 2, 5, 4, (u, v) => P('bench', u, v), 20);
      decor(a, 2, 2); people(a, area > 60 ? 2 : 1);
      return;
    }
    case 'restroom': {
      if (area < 8) return recipe(a, 'bathroom', raw);
      const n = a.row('stall', 0, 0, 8);
      if (!n) a.row('stall', 1, 0, 6) || a.against('toilet', [0, 1, 3]);
      const urinal = a.spec('urinal', area > 15 && mensRoom(a.room.src.name ?? '', a.about));
      if (urinal) for (let i = 0; i < (area > 30 ? 3 : 2); i++) a.against(urinal, [3, 0], 0.85 - i * 0.15);
      const v = (area > 12 && a.against('vanity', [1, 3, 2], 0.65)) || a.against('sink', [1, 3, 2], 0.65);
      if (v && a.size(v.k)[1] < 1.3) a.items.push(a.make(a.onWall(v.f, v.f % 2 ? v.v : v.u, 'mirror', { w: v.k === 'vanity' ? 2.1 : 0.7, y: 1.15 }, -0.07)));
      if (area > 40) { a.row('sink', 3, 0.4, 6); a.row('stall', 1, 0, 8); }
      const dryer = v && a.spec('hand_dryer', true);
      if (dryer) hangDryer(a, dryer, v);
      a.against('trash', [2, 1, 3], 0.9);
      return;
    }
    case 'bathroom':
      a.against('bathtub', [0, 1, 3], 0.2) || a.against('shower', [0, 1, 3], 0.1);
      a.against('toilet', [0, 1, 3], 0.75);
      a.against('sink', [1, 3, 0, 2], 0.5); if (a.size('sink')[1] < 1.3) a.hang('mirror');
      return;
    case 'classroom': {
      if (area < 25) return recipe(a, 'meeting', raw);
      const items = a.wants;
      a.hang(a.R() < 0.4 ? 'chalkboard' : 'whiteboard', [0, 1, 3]);
      if (W > 9) a.hang('screen', [0], 0.2, { w: 2.4, h: 1.5 });
      if (a.try((u, v) => P('instructor', u, v, 0), [[W * 0.75, 1.5], [W * 0.25, 1.5], [W / 2, 1.4]])) a.npc(a.W * 0.5, 1.1, 0, 'staff');
      const tablet = /tablet.?(arm|chair)/i.test(a.about) ? a.spec('tablet_arm_chair', true) : undefined;
      if (items.includes('fixed_lecture_seat') && !items.includes('study_table') && W > 5 && D > 6) tiers(a, 'seat_row', Math.min(3.8, D * 0.32), Math.max(1.25, a.size('seat_row')[2] + 0.4));
      else if (tablet) tabletRows(a, tablet);
      else if (items.includes('study_table') || area > 220) a.grid(1, 3, W - 1, D - 1.5, 3.3, 3, (u, v) => tableSet(a, 'table', 'chair', u, v), 40);
      else seats(a);
      a.put(P('projector', W / 2, Math.min(5, D / 2), 2)); a.hang('clock', [1, 3]); a.against('trash', [1, 3], 0.95);
      return;
    }
    case 'lecture':
      a.hang('screen', [0], 0.5, { w: Math.min(5, W * 0.5), h: Math.min(2.4, a.plan.height - 1) }); a.hang('chalkboard', [0], 0.15); a.hang('chalkboard', [0], 0.85);
      a.put(P('instructor', W * 0.68, 2.2, 0)); a.put(P('lectern', W * 0.35, 2, 0)); a.npc(W * 0.5, 1.6, 0, 'staff');
      tiers(a, 'seat_row', Math.min(4.5, D * 0.3), 1.25);
      return;
    case 'theater': {
      if (raw === 'stage') {
        const gap = a.room.faces?.door;
        if (gap && !a.annex) {
          const [cu, cv] = a.back(gap.at), w = Math.min(gap.w, W - 0.4), c = clamp(cu, w / 2, W - w / 2);
          drape(a, w, Math.min(D, cv), Math.min(gap.h + 0.1, a.room.h - 0.1), c);
          const got = (k: string) => a.wants.includes(k);
          if (got('projection_screen')) { const sw = Math.min(w * 0.5, 9, (gap.h - 2) * 1.5); a.items.push(a.make(P('screen', c, 0.5, 0, { w: sw, h: sw / 1.6, y: 0.8 }))); }
          if (got('grand_piano')) a.put(P('piano', c - w * 0.28, D * 0.6, 1));
        }
        a.put(P('lectern', W / 2 + 1, D * 0.7, 0)); a.npc(W / 2 - 0.5, D * 0.65, 0, 'staff');
        return;
      }
      if (a.room.faces) {
        if (a.wants.includes('column') && a.room.look?.classic) for (const u of [0.5, W - 0.5]) for (let v = 3; v < D - 2; v += 6.5) a.put(P('pillar', u, v, 0, { t: 1 }));
        tiers(a, 'seat_row', clamp(D * 0.12, 2.2, 4), 1.15);
        return;
      }
      const sd = clamp(D * 0.2, 2.5, 6);
      const sw = [0.7, 0.55, 0.4].map((f) => Math.min(W * f, 18)).find((s) => a.put(P('stage', W / 2, sd / 2 + 0.05, 0, { w: s, d: sd, h: 0.4 })));
      if (sw) a.items.push({ ...a.make(P('lectern', W / 2 + 1, sd * 0.6, 0, { y: 0.4 })), solid: false }); else a.put(P('lectern', W / 2 + 1, sd * 0.6, 0));
      tiers(a, 'seat_row', sd + 2.2, 1.2);
      return;
    }
    case 'worship':
      a.put(P('altar', W / 2, 1.8, 0)); a.put(P('lectern', W / 2 - 2.6, 2.4, 0)); a.against('piano', [1, 3], 0.08);
      a.hang('art', [0], 0.5, { w: 2, h: 1.5, y: 1.8 });
      tiers(a, 'pew', Math.min(5, D * 0.3), 1.15); people(a, 1);
      return;
    case 'lab':
      a.against('fume_hood', [0, 1, 3], 0.2); a.against('fume_hood', [0, 1, 3], 0.8);
      if (raw !== 'research_lab') a.hang('whiteboard', [0, 1, 3]);
      a.grid(1, 1.8, W - 1, D - 1.4, 4.8, 3.5, (u, v) => tableSet(a, 'lab_bench', 'stool', u, v), 18);
      a.row('cabinet', 3, 0.05, 4); a.against('fridge', [1, 3], 0.9); people(a, 1);
      return;
    case 'computer_lab':
      a.hang('whiteboard', [0]);
      a.grid(0.8, 2.4, W - 0.8, D - 1.2, 1.56, 2.3, (u, v, i) => (i % 4 === 3 ? null : deskSet('desk', u, v, 0)), 60);
      a.against('printer', [1, 3]);
      return;
    case 'office': {
      if (area > 45 || (raw === 'leasing_office' && area > 24)) { if (raw === 'leasing_office') desk(a, 'reception'); return recipe(a, 'open_office', raw); }
      const s = a.try((u, v) => [...deskSet('desk', u, v, 2), P('chair', u - 0.4, v + 0.85, 2), P('chair', u + 0.4, v + 0.85, 2)], spotsIn(a, Math.max(1.5, D * 0.42), 1.6, D * 0.55));
      if (s && a.R() < 0.4) a.npc(s[0] + 1.2, s[1] - 0.6, 0);
      a.row('bookshelf', a.pick<Dir>([1, 3]), 0.02, 2); a.against('cabinet'); decor(a, 1, 1);
      return;
    }
    case 'open_office':
      if (raw === 'admin_suite' && !a.npcs.length) desk(a, 'reception', [1, 3], undefined, 0.6);
      const [cu, , cv] = a.size('cubicle');
      if (raw !== 'admin_suite' && t % 2 && W > 8 && D > 7) a.grid(1.2, 1.2, W - 1.2, D - 1.5, cu + 0.02, cv * 2 + 2.2, (u, v, i) => (i % 4 === 3 ? null : [P('cubicle', u, v + cv / 2, 0), P('cubicle', u, v - cv / 2, 2), P('office_chair', u, v + cv / 2 + 0.3, 2), P('office_chair', u, v - cv / 2 - 0.3, 0)]), 40);
      else a.grid(1.2, 1.2, W - 1.2, D - 1.5, 1.7, 4.6, (u, v, i) => (i % 4 === 3 ? null : [...deskSet('desk', u, v - 0.4, 2), ...deskSet('desk', u, v + 0.4, 0)]), 60);
      a.against('printer'); a.row('cabinet', 1, 0.05, 3); a.hang('whiteboard', [1, 3]); decor(a, 2, 2); people(a, big ? 2 : 1);
      return;
    case 'meeting': {
      const [cw, , cd] = a.size('conference_table');
      const f: Dir = W > D ? 0 : 1, many = Math.max(W, D) > 12;
      if (many) a.grid(0.8, 1, W - 0.8, D - 1, f ? cd + 2.6 : cw + 2.2, f ? cw + 2.2 : cd + 2.6, (u, v) => tableSet(a, 'conference_table', 'office_chair', u, v, f), 8);
      else if (Math.max(W, D) > cw + 1.6 && Math.min(W, D) > 3.2) a.try((u, v) => tableSet(a, 'conference_table', 'office_chair', u, v, f, D > cw + 3), spotsIn(a, D / 2, D * 0.4).map(([u, v]) => [W / 2 + (u - W / 2) * 0.5, v]));
      if (!a.items.length) a.try((u, v) => tableSet(a, 'table', 'chair', u, v, f), spotsIn(a, D / 2, D * 0.4));
      a.hang('wall_tv', [0]); a.hang('whiteboard', [1, 3]); decor(a, 0, 1);
      return;
    }
    case 'library': {
      const stacks = raw === 'stacks', read = raw === 'reading_room' || raw === 'study_lounge';
      const cut = stacks ? W : read ? 0 : W * 0.5;
      if (stacks) a.budget = Math.max(a.budget, 200);
      if (cut) a.grid(1, 1.2, cut - 0.6, D - 1.6, 4.2, 2.4, (u, v, i, j) => P('stacks', u, v, 0, { t: i * 5 + j }), cap(area, 11, 70, 160));
      if (stacks) return;
      if (!read && area > 150) desk(a, 'reception', [3], undefined, 0.75);
      if (a.wants.includes('bookshelf')) for (const s of [1, 3] as Dir[]) a.row('bookshelf', s, 0.02, 12);
      const quiet = raw === 'reading_room';
      a.grid(cut ? cut + 0.6 : 1, 1.2, W - 1, D - 1.5, quiet ? 4.4 : 4.8, 3.8, (u, v, i, j) => ((!quiet && (i + j) % 5 === 4) || (raw === 'study_lounge' && j % 2) ? loungeSet(u, v, 0, t) : tableSet(a, read ? 'reading_table' : 'table', read ? 'chair' : 'office_chair', u, v)), cap(area, 20, 40, 80));
      a.row('bookshelf', 0, 0.02, 30);
      decor(a, 2, 2); people(a, 2);
      return;
    }
    case 'lounge':
      if (furnishAmenity(a, () => anchors(a.plan, a.room, a.o.keep))) return;
      if (area > 50) {
        a.grid(1, 1, W - 1, D - 1.2, 5, 4.6, (u, v, i, j) => ((i + j) % 3 === 2 ? tableSet(a, 'table', 'chair', u, v) : loungeSet(u, v, ((i + j) % 2) as Dir, t + ((i + j) % 3))), 16);
        a.against('vending', [1, 3]); a.against('tv', [0, 1, 3]); a.against('bookshelf', [3, 1]);
      } else living(a);
      decor(a, 2, 2); people(a, area > 40 ? 2 : 1);
      return;
    case 'dining':
    case 'ballroom':
    case 'counter': {
      if (kind === 'counter' || (kind === 'dining' && area > 80)) {
        const n = clamp(Math.floor(W / 5), 1, kind === 'counter' ? 5 : 4);
        for (let i = 0; i < n; i++) { const c = desk(a, /circulation|nurse/.test(raw) ? 'reception' : /checkout|pharm/.test(raw) ? 'counter' : 'serving_counter', [0, 1, 3], 'kitchen_counter', (i + 0.5) / n); if (c) a.hang('menu', [c.f], (i + 0.5) / n, { y: Math.min(2.1, a.plan.height - 0.9) }); }
        if (kind === 'counter') { if (D > 8) diners(4.5, D - 1.5, 'high_table', 2.6); a.against('cooler'); return; }
      }
      if (kind === 'ballroom') {
        a.grid(1.5, 2, W - 1.5, D - 1.5, 4, 4, (u, v, i, j) => [...tableSet(a, 'round_table', 'chair', u, v), ...((i + j) % 2 ? [] : [P('chandelier', u, v)])], 30);
        a.against('piano'); decor(a, 3, 2); people(a, 2);
        return;
      }
      a.grid(1, area > 80 ? 4.5 : 1, W - 1, D - 1.5, 4, 3.2, (u, v) => tableSet(a, 'table', 'chair', u, v), 60);
      a.against('vending'); a.against('cooler', [1, 3]); a.against('trash', [2, 1]); decor(a, 3, 2); people(a, 3);
      return;
    }
    case 'dining_room':
      if (!a.grid(0.5, 0.5, W - 0.5, D - 0.8, 4, 3.4, (u, v) => tableSet(a, 'table', 'chair', u, v, 0, true), 6)) diners(0.3, D - 0.3);
      a.put(P('chandelier', W / 2, D / 2)); a.against('dresser'); decor(a, 2, 1);
      return;
    case 'kitchen_pro':
      a.row('stove', 0, 0.05, 3); a.row('prep_table', 0, 0.1, 3); a.row('fridge', 1, 0.05, 3); a.row('sink', 1, 0.3, 2); a.row('shelf', 3, 0.1, 4);
      a.grid(1.6, 1.8, W - 1.6, D - 1.6, 3.6, 2.8, (u, v) => P('prep_table', u, v), 10); people(a, 1);
      return;
    case 'kitchen':
      kitchenRun(a, [0, 1, 3]);
      if (area > 11) a.try((u, v) => tableSet(a, area > 16 ? 'table' : 'cafe_table', 'chair', u, v), [[W / 2, D * 0.55], [W * 0.6, D * 0.55], [W * 0.4, D * 0.55]]);
      if (area > 45) a.grid(1.5, 2, W - 1.5, D - 1.5, 4, 3.4, (u, v) => tableSet(a, 'table', 'chair', u, v), 8);
      if (raw === 'break_room') a.against('vending');
      a.put(P('mat', W / 2, 1.1)); decor(a, 1, 0);
      return;
    case 'living':
      if (area > 70) return recipe(a, 'lounge', raw);
      living(a); if (area > 22) a.against('fireplace', [0, 3, 1], 0.5); decor(a, 2, 2);
      return;
    case 'bedroom':
      bedSet(a); a.against('dresser', [2, 1, 3]); a.against('wardrobe'); a.against('desk', [3, 1], 0.5, {}, (p) => [rel(p, 'chair', 0.6, 0, 2)]);
      if (raw === 'hotel_room') a.against('tv');
      if (area > 40) { bedSet(a, 'bed', [1, 3, 0]); living(a); }
      a.put(P('rug', W / 2, D * 0.65, 0, { w: 1.8, d: 1.3 })); decor(a, 1, 1);
      return;
    case 'dorm': {
      const n = clamp(Math.round(area / 9), 1, 4);
      for (let i = 0; i < n; i++) a.against('twin_bed', i % 2 ? [3, 1, 0] : [1, 3, 0], i < 2 ? 0.1 : 0.6, { t: t + i });
      for (let i = 0; i < n; i++) a.against('desk', [0, i % 2 ? 3 : 1, 1, 3], i % 2 ? 0.8 : 0.2, {}, (p) => [rel(p, 'computer', 0, 0, 0), rel(p, 'chair', 0.62, 0, 2)]);
      a.against('wardrobe', [2, 1, 3], 0.1); a.against('wardrobe', [1, 3], 0.95); a.against('dresser');
      a.put(P('rug', W / 2, D / 2, 0, { w: Math.min(2, W - 2.2), d: 1.5 }));
      if (a.def('wall_bookcase').y !== undefined) a.hang('wall_bookcase', [1, 3, 0], 0.6);
      for (let i = 0; i < 3; i++) a.hang('poster', i % 2 ? [3, 1] : [1, 3], 0.25 + i * 0.2, { t: t + i });
      people(a, a.R() < 0.3 ? 1 : 0);
      return;
    }
    case 'apartment': {
      kitchenRun(a, [2, 1, 3]);
      for (let i = 0; i < clamp(Math.floor(area / 45), 1, 4); i++) bedSet(a, 'bed', ([[1, 3, 0], [3, 1, 0], [0, 1, 3]] as Dir[][])[i % 3]);
      if (area > 90) a.grid(2, 2.5, W - 2, D - 2.5, 6, 5, (u, v, i) => (i % 2 ? tableSet(a, 'table', 'chair', u, v) : loungeSet(u, v, 0, t)), 6);
      else { living(a); a.try((u, v) => tableSet(a, 'cafe_table', 'chair', u, v), spotsIn(a, D * 0.65)); }
      a.against('dresser'); a.against('desk', [0, 1, 3], 0.5, {}, (p) => [rel(p, 'chair', 0.6, 0, 2)]); decor(a, 2, 1);
      return;
    }
    case 'shop': {
      const biz = a.about, merch = look?.set === 'merch', niche = merch || /cloth|apparel|boutique|wear|fashion|thrift|vintage|shoe|spirit/.test(biz), books = /book/.test(biz);
      if (merch) { if (area > 300 && !a.annex) colonnade(a, 0); else a.row('cooler', 1, 0.05, 2, 1); for (const [u, v] of [[1.2, D - 1.2], [W - 1.2, D - 1.2], [W / 2, D - 1.4]]) if (a.knows('mannequin')) a.put(P('mannequin', u, v, 0)); }
      const c = desk(a, 'counter', [1, 3, 0], 'wall_shelf', 0.72);
      feature(a);
      if (c) for (let i = 1; i < (area > 500 ? 3 : 1); i++) a.try((u, v) => P('counter', u, v, 2), [[W * (0.25 * i + 0.1), D - 4]]);
      const fresh = merch ? undefined : a.spec('open_cooler', /grocer|supermarket/.test(trade));
      if (fresh && !a.row(fresh, 0, 0.05, clamp(Math.floor(area / 60), 1, 6)) && !a.against(fresh, [3, 1, 0, 2])) a.against(fresh, [0, 1, 3], 0.5, {}, undefined, true);
      if (!niche && !books) a.row('cooler', 0, 0.05, area > 300 ? 12 : 3);
      else a.row(books ? 'bookshelf' : 'wall_shelf', 0);
      a.row(books ? 'bookshelf' : 'wall_shelf', c?.f === 3 ? 1 : 3, 0.05, 8); a.row('wall_shelf', c?.f === 3 ? 3 : 1, 0.05, 4, 0.3, D * 0.4);
      const k = niche ? 'clothes_rack' : books ? 'stacks' : 'gondola';
      a.grid(1.3, 1.6, W - 1.3, D - 2, niche ? 3 : books ? 2.8 : 2.7, niche ? 2.6 : 4.3, (u, v, i, j) => (j % 3 === 2 && !books ? P('display_table', u, v, 1, { t: i + j }) : P(k, u, v, 1, { t: i * 3 + j + t })), 110);
      if (a.items.length < 6) a.try((u, v) => P('display_table', u, v), spotsIn(a, D / 2));
      decor(a, 0, 1); people(a, area > 150 ? 3 : 1);
      return;
    }
    case 'cafe': case 'restaurant': case 'bar': {
      const isBar = kind === 'bar', sides: Dir[] = W > 12 && D > 12 ? [0, 1, 3] : [0, 3, 1];
      const stall = isBar || a.owns('counter') ? undefined : house(), hot = isBar ? undefined : pot();
      const host = isBar ? undefined : a.spec('host_stand', !a.annex && area > 70 && foremost(a) && !a.wants.some((w) => knownKind(w) === 'counter') && /sit_down/.test(a.trade) && !stall);
      const back = isBar || (a.owns('back_bar') && !a.owns('kitchen_counter')) ? 'back_bar' : 'kitchen_counter';
      const c = host ? null : ((stall ? desk(a, stall, sides, back, 0.5) : null) ?? desk(a, isBar ? 'bar_counter' : 'counter', sides, back, 0.5));
      if (host && a.door) {
        const [du, dv] = a.back(a.door.at), spots: XZ[] = [];
        for (const v of [2.2, 3, 1.8, 4]) for (const o of [1.6, -1.6, 2.4, -2.4, 0]) spots.push([clamp(du, 1, W - 1) + o, clamp(dv, 0, D) - v]);
        const at = spots.find(([u, v]) => a.put(P(host, u, v, 0)));
        if (at) a.npc(at[0], at[1] - 0.75, 0, 'staff');
      }
      feature(a);
      if (c && isBar) for (let s = -1.5; s <= 1.5; s += 0.75) a.put(rel(c, 'stool', 0.8, s, 2));
      if (c && c.k === 'sushi_counter') { const [cw, , cd] = a.size(c.k); for (let s = -cw / 2 + 0.32; s < cw / 2; s += 0.64) a.put(rel(c, 'stool', cd / 2 + 0.32, s, 2)); }
      if (c && !isBar) {
        a.hang('menu', [c.f], (c.f % 2 ? c.v / D : c.u / W));
        if (area > 150 && Math.min(W, D) > 9 && !a.annex && !stall) desk(a, 'serving_counter', [c.f], undefined, 0.2);
        if (kind === 'cafe' && !stall && !a.def(c.k).flush && a.knows('espresso_machine')) { const m = a.make(rel(c, 'espresso_machine', -0.05, 0.5, 2, { y: a.size(c.k)[1] })); if (m.model && m.h < 0.8) a.items.push(m); }
      }
      if (kind === 'restaurant' && !hot) for (let v = 4.5; v < D - 2.5; v += 2.3) a.put(P('booth', W - 0.7, v, 3));
      if (isBar) {
        a.try((u, v) => P('pool_table', u, v), [[W / 2, D * 0.55], [W * 0.7, D * 0.6]]);
        a.against('arcade'); a.row('arcade', 1, 0.1, 2, 4, 7);
        for (let i = 0; i < 3; i++) a.hang(i % 2 ? 'neon' : 'wall_tv', [1, 3, 0], 0.3 + i * 0.2, { y: 1.9, t: t + i });
      }
      const v0 = c && c.f === 0 ? 4 : 1;
      if (hot) { if (!diners(v0, D - 1.2, hot, 2.9)) sideSeats(a, v0, D - 1.2, hot); }
      else if (isBar) { const seat = a.local.includes('chair'); a.grid(0.8, v0, W - 0.8, D - 1.8, 2.6, 2.6, (u, v) => (seat ? tableSet(a, 'cafe_table', 'chair', u, v) : tableSet(a, 'high_table', 'stool', u, v)), 24); }
      else if (kind === 'restaurant' && area > 120) a.grid(1, v0, W - 2.6, D - 1.8, 3.4, 3, (u, v, i, j) => tableSet(a, (i + j) % 2 ? 'cafe_table' : 'table', 'chair', u, v), 40);
      else diners(v0, D - 1.6);
      if (kind === 'cafe') a.against('sofa', [3, 1], 0.7);
      decor(a, isBar ? 0 : 3, isBar ? 0 : 2); people(a, area > 80 ? 3 : 1);
      return;
    }
    case 'bank':
      desk(a, 'reception', [0, 1], undefined, 0.3); desk(a, 'reception', [0, 1], 'cabinet', 0.7);
      a.row('atm', 3, 0.3, 2); a.grid(2, 3, W - 2, D - 3.5, 5.5, 5, (u, v) => [...deskSet('desk', u, v, 2), P('chair', u, v + 0.9, 2)], 6);
      decor(a, 2, 2); people(a, 1);
      return;
    case 'clinic': {
      const bed = raw === 'patient_room' ? 'hospital_bed' : 'exam_table';
      if (area > 60) desk(a, 'reception', [1, 3], undefined, 0.75);
      if (!a.grid(0.8, 0.2, W - 0.8, Math.min(D, area > 60 ? D - 4 : D), 3.6, 4.2, (u, v) => [P(bed, u - 0.5, v, 0), P('cabinet', u + 0.8, v - 0.6, 3), P('chair', u + 0.8, v + 0.4, 3)], area > 30 ? 12 : 1)) a.against(bed, [0, 1, 3]);
      a.against('sink'); a.against('chair', [1, 3, 2]); a.hang('clock'); people(a, area > 40 ? 1 : 0);
      return;
    }
    case 'salon':
      desk(a, 'reception', [2, 1, 3], undefined, 0.2);
      for (const s of [1, 3, 0] as Dir[]) for (let q = 1.2; q < a.len(s) - 1; q += 1.8) {
        const [u, v] = a.wallUV(s, q, 1.1);
        if (a.solidWall(s, q, 0.8) && a.put([P('salon_chair', u, v, opp(s)), a.onWall(s, q, 'nightstand')], true)) a.items.push(a.make(a.onWall(s, q, 'mirror', { y: 0.9, h: 1.1 }, -0.07)));
      }
      people(a, 1);
      return;
    case 'gym': {
      if (!v2Floor(a.plan) && layCourts(a, (it) => occupy(a, it), raw)) return;
      const cw = Math.min(28, W - 4), cd = Math.min(15, D - 4, cw * 0.55);
      if (Math.min(W, D) < 8) { a.against('bench', [0, 1, 3, 2]); return; }
      if (cw < 10) { a.against('hoop', [1, 3]); return; }
      const n = Math.max(1, Math.floor(D / (cd + 6)));
      for (let i = 0; i < Math.min(n, 4); i++) {
        const m = cw > 16 && W > 64 ? Math.floor((W - 2) / 34) : 1;
        for (let j = 0; j < m; j++) {
          const u = (W * (j + 0.5)) / m, v = (D * (i + 0.5)) / n;
          a.put(P('court', u, v, 0, { w: cw, d: cd }));
          a.put(P('hoop', u - cw / 2 - 0.3, v, 1)); a.put(P('hoop', u + cw / 2 + 0.3, v, 3));
        }
      }
      if (D > cd + 8 || raw !== 'court') a.row('bleachers', 0, 1, 4);
      a.hang('wall_tv', [0, 2], 0.5, { w: 4, h: 1.8, y: Math.min(4, a.plan.height - 2) });
      people(a, 3);
      return;
    }
    case 'fitness':
      if (!fitnessFloor(a)) {
        a.grid(1, 1.2, W - 1, Math.min(D - 1.5, 7), 1.5, 3, (u, v, i, j) => P(j === 1 || (j === 0 && i % 5 === 4) ? 'exercise_bike' : 'treadmill', u, v, 0), 24);
        a.grid(1, 7.5, W - 1, D - 1.5, 3.2, 3.2, (u, v, i, j) => ((i + j) % 2 ? P('squat_rack', u, v, 0) : P('weight_bench', u, v, 0)), 30);
      }
      a.row('weights', 1, 0.5, 3); a.hang('mirror', [3], 0.5, { w: 4, h: 1.6, y: 0.5 }); people(a, 2);
      return;
    case 'locker':
      a.row('lockers', 0); a.row('lockers', 1, 0.05, 6); a.row('lockers', 3, 0.05, 6);
      a.grid(1, 1.8, W - 1, D - 1.5, 4.5, 3.6, (u, v, _i, j) => (j % 2 ? [P('lockers', u, v, 0), P('lockers', u, v - 0.52, 2)] : [P('bench', u, v)]), 16);
      return;
    case 'laundry': {
      const coin = /laundr/.test(a.trade) || /laundromat|coin.?op/.test(a.about);
      const washer = a.spec('laundromat_washer', coin) ?? 'washer', dryer = a.spec('laundromat_dryer', coin) ?? (a.knows('dryer') ? 'dryer' : 'washer'), folding = a.knows('folding_table') ? 'folding_table' : 'table';
      if (a.row(washer, 0, 0.05, 10, 0.3, a.len(0) / 2)) a.row(dryer, 0, 0.05, 8, a.len(0) / 2);
      a.row(dryer, 1, 0.05, 8); a.row(washer, 3, 0.05, 6);
      a.try((u, v) => P(folding, u, v), spotsIn(a, D / 2)); a.against('vending', [2]);
      return;
    }
    case 'mailroom': for (let i = 0; i < 4; i++) a.hang('mailboxes', [0, 1, 3], 0.3 + i * 0.2); a.against('lockers', [3]); return;
    case 'game_room':
      a.grid(1.2, 1.5, W - 1.2, D - 1.5, 5, 4.5, (u, v, i, j) => P((i + j) % 2 ? 'ping_pong' : 'pool_table', u, v), 10);
      a.row('arcade', 0, 0.15, 8); a.against('sofa'); people(a, 2);
      return;
    case 'music':
      if (a.wants.includes('carillon_console')) { a.row('bench', 2, 0.3, 1); people(a, 1); return; }
      a.against('piano', [0, 1]); a.against('chair');
      if (area > 50) a.grid(1.5, 3, W - 1.5, D - 1.5, 1.1, 1.6, (u, v, i) => (i % 6 === 5 ? null : P('chair', u, v, 2)), 80);
      people(a, 1);
      return;
    case 'gallery':
      if (raw === 'observatory_dome') {
        if (a.annex) return;
        const off: XZ[] = [];
        for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) off.push([i * 0.25, j * 0.25]);
        off.sort((m, n) => Math.hypot(...m) - Math.hypot(...n));
        off.some(([m, n]) => ([0, 1, 2, 3] as Dir[]).some((f) => occupy(a, a.make(P('telescope', W / 2 + m, D / 2 + n, f)))));
        a.against('bench', [1, 3, 0, 2], 0.5); a.hang('art', [0, 1, 3]); people(a, 1);
        return;
      }
      a.grid(1, 1, W - 1, D - 1, 3.4, 3.4, (u, v, i, j) => P(['display_case', 'statue', 'display_case', 'bench'][(i + j * 3) % 4], u, v, ((i + j) % 2) as Dir), 30);
      for (const s of [0, 1, 3, 2] as Dir[]) for (let f = 0.1; f < 0.95; f += Math.max(0.1, 3 / a.len(s))) a.hang('art', [s], f, { t: Math.floor(a.R() * 99), w: 1.2 + Math.round(a.R() * 3) * 0.3, h: 0.9 + Math.round(a.R() * 2) * 0.3 });
      people(a, 2);
      return;
    case 'studio':
      a.grid(1, 1.5, W - 1, D - 1.5, 2.6, 2.6, (u, v, i, j) => (j % 2 ? [P('easel', u, v, 2, { t: i })] : deskSet('desk', u, v, 0, false, 'stool')), 40);
      a.row('shelf', 1, 0.1, 3); decor(a, 4, 0); people(a, 1);
      return;
    case 'stands': {
      const h = Math.min(2.4, a.plan.height - 0.8);
      if (h > 1) a.grid(0.5, 0.5, W - 0.5, D - 2, 10, 8, (u, v) => P('bleachers', u, v, 0, { h }), 20);
      return;
    }
    case 'storage':
      a.row('shelf', 0); a.row('shelf', 1, 0.1, 6);
      a.grid(1.5, 1.8, W - 1.2, D - 1.5, 3.4, 3.4, (u, v, i, j) => P((i + j) % 2 ? 'crates' : 'shelf', u, v, 0, { t: i }), 30);
      a.against('crates', [3]);
      return;
    case 'workshop': case 'mechanical': {
      if (/server/.test(raw)) { a.grid(1.5, 1.5, W - 1.5, D - 1.5, 0.7, 3.2, (u, v, i) => (i % 10 === 9 ? null : P('server_rack', u, v)), 120); return; }
      a.row(kind === 'mechanical' ? 'machine' : 'workbench', 1, 0.5, 5); a.row(kind === 'mechanical' ? 'cabinet' : 'shelf', 0, 0.3, 8);
      const tall = a.plan.height > 4.5 && /warehouse|workshop/.test(raw) && area > 400;
      if (raw === 'service_bay') a.grid(1, 1.5, W - 1, D - 1.5, 5, 7, (u, v, i) => P('parked_car', u, v, 0, { t: i + t }), 6);
      else a.grid(1.8, 2, W - 1.8, D - 2, tall ? 7 : 4.5, tall ? 5 : 4, (u, v, i, j) => (tall ? P('rack', u, v, 0, { h: Math.min(5, a.plan.height - 1), t: i + j }) : P(kind === 'mechanical' ? (i % 2 ? 'server_rack' : 'machine') : ['workbench', 'crates', 'machine'][(i + j) % 3], u, v, 0, { t: i })), 60);
      people(a, kind === 'workshop' ? 1 : 0);
      return;
    }
    case 'garage': {
      for (let v = 3, row = 0; v < D - 3; v += row++ % 2 ? 12.5 : 5.6) for (let u = 2; u < W - 2 && a.items.length < 400; u += 2.8) {
        if (Math.round((u - 2) / 2.8) % 4 === 0 && a.put(P('column', u, v, 0, { h: a.plan.height }))) { a.items[a.items.length - 1].h = a.plan.height; continue; }
        a.put(P('bay', u + 1, v, row % 2 ? 0 : 2));
        if (a.R() < 0.4) a.put(P('parked_car', u + 1, v, row % 2 ? 2 : 0, { t: Math.floor(a.R() * 99) }));
      }
      return;
    }
    case 'hall': case 'corridor': case 'concourse': case 'stairs': case 'elevator': case 'reserved':
      return;
    default: { const never: never = kind; return never; }
  }
}

const around = (x: number, z: number, r: number): Rect => ({ x0: x - r, z0: z - r, x1: x + r, z1: z + r });

export function anchors(plan: Plan, r: PRoom, keep: XZ[] = []): XZ[] {
  const out: XZ[] = [];
  for (const d of r.doors) {
    const n = inward(d, r.i), o = 0.45;
    const k = plan.nearest(d.at[0] + n[0] * o, d.at[1] + n[1] * o, 1.2, (q) => plan.cellRoom[q] === r.i && !!plan.reach[q]);
    if (k >= 0) out.push(plan.pt(k));
  }
  for (const e of plan.exits) if (e.door.a === r.i) out.push(e.spot);
  for (const l of plan.links) if (l.room === r.i) out.push(l.spot);
  for (const p of keep) if (plan.roomAt(p[0], p[1]) === r.i) out.push(p);
  return out;
}

const PERIMETER = new Set<Sport>(['pool', 'rink', 'climbing', 'football', 'soccer', 'baseball', 'livestock', 'tennis', 'volleyball', 'badminton', 'pickleball']);
function clearZones(plan: Plan, r: PRoom, pts: XZ[]): Rect[] {
  const zones: Rect[] = pts.map((p) => around(p[0], p[1], 0.55)), g = plan.grid;
  for (const d of r.doors) {
    const n = inward(d, r.i), hw = Math.min(d.w, 3) / 2 + 0.25;
    const c: [number, number] = [d.at[0] + n[0] * 0.7, d.at[1] + n[1] * 0.7];
    zones.push(Math.abs(n[0]) > Math.abs(n[1]) ? { x0: c[0] - 0.8, x1: c[0] + 0.8, z0: c[1] - hw, z1: c[1] + hw } : { x0: c[0] - hw, x1: c[0] + hw, z0: c[1] - 0.8, z1: c[1] + 0.8 });
  }
  zones.push(...keepOut(r));
  for (const e of plan.exits) if (e.land && plan.roomAt(e.land[0], e.land[1]) === r.i) zones.push(around(e.land[0], e.land[1], 1.6));
  for (const e of plan.exits) if (e.door.a === r.i) zones.push(around(e.spot[0], e.spot[1], 1), around(e.spot[0] + e.door.n[0] * 1.5, e.spot[1] + e.door.n[1] * 1.5, 0.8));
  const purpose = sportOf(r.src, r.kind);
  if (pts.length < 2 || (purpose && PERIMETER.has(purpose)) || r.src.kind === 'apparatus_bay' || r.src.kind === 'observatory_dome' || openFloor(r) || (courtHall(r) && !v2Floor(plan)) || (SEATED.has(r.kind) && Math.min(rw(r.inner), rd(r.inner)) > 9 && rArea(r.inner) > r.area * 0.8)) return zones;
  if ((r.look?.set === 'court' && r.faces) || r.look?.set === 'exhibit_hall') {
    const n = r.faces ? inward(r.faces.door, r.i) : null, alongX = n ? Math.abs(n[1]) > Math.abs(n[0]) : rw(r.inner) >= rd(r.inner), c = rCenter(r.inner);
    const b = r.inner, on = (p: XZ): XZ => (alongX ? [clamp(p[0], b.x0 + 1, b.x1 - 1), clamp(c[1], b.z0 + 1, b.z1 - 1)] : [clamp(c[0], b.x0 + 1, b.x1 - 1), clamp(p[1], b.z0 + 1, b.z1 - 1)]);
    const link = (p: XZ, q: XZ) => zones.push({ x0: Math.min(p[0], q[0]) - 0.6, x1: Math.max(p[0], q[0]) + 0.6, z0: Math.min(p[1], q[1]) - 0.6, z1: Math.max(p[1], q[1]) + 0.6 });
    link(on([b.x0, b.z0]), on([b.x1, b.z1]));
    for (const p of pts) link(p, on(p));
    return zones;
  }
  trails(g, pts.map((p) => g.idx(p[0], p[1])), plan.cellRoom, plan.reach, r.i, (k) => zones.push(around(g.cx(k), g.cz(k), 0.5)));
  return zones;
}

export interface Stair { link: PLink; o: XZ; yaw: number; w: number; run: number; rise: number; at: XZ; back: number; half: number }
export const stairRect = (s: Stair, pad = 0): Rect => {
  const [fx, fz] = yawForward(s.yaw), len = s.run + s.half, bx = s.o[0] + (fx * len - fz * s.back) / 2, bz = s.o[1] + (fz * len + fx * s.back) / 2;
  return itemRect({ x: bx, z: bz, w: s.w + s.back + pad * 2, d: len + pad * 2, yaw: s.yaw });
};
export function stairFlights(plan: Plan): Stair[] {
  const out: Stair[] = pavilionStairs(plan);
  for (const l of plan.links) {
    const r = plan.rooms[l.room];
    if (l.kind === 'elevator' || r.kind !== 'stairs' || out.some((s) => s.link.room === l.room)) continue;
    const b = inset(r.inner, 0.12), door = r.doors[0], [cx, cz] = rCenter(b);
    if (!door) continue;
    const n = inward(door, r.i), fwd: XZ = Math.abs(n[0]) > Math.abs(n[1]) ? [Math.sign(n[0]), 0] : [0, Math.sign(n[1])];
    const ext = (d: XZ): [number, number] => (d[0] ? [rw(b), rd(b)] : [rd(b), rw(b)]);
    const across: XZ = fwd[0] ? [0, door.at[1] < cz ? 1 : -1] : [door.at[0] < cx ? 1 : -1, 0];
    const clear = r.doors.map((d): XZ => { const q = inward(d, r.i); return [d.at[0] + q[0] * 0.55, d.at[1] + q[1] * 0.55]; });
    const fit = (dir: XZ, pair: boolean): Stair | null => {
      const [len, wid] = ext(dir), land = clamp(len * 0.36, 1.3, 1.8), half = pair ? 0.9 : 0;
      const run = Math.min(len - land - half, pair ? 3.4 : 4.2), broad = isGrand(r) ? 2.4 : 1.5, w = pair ? Math.min(broad, (wid - 0.2) / 2) : Math.min(broad, wid - (dir === fwd ? 0.1 : 1.5));
      if (run < 1.3 || w < 1 || (pair && (wid < 2.9 || len < 4.4))) return null;
      const rise = Math.min(run * 0.65, pair ? plan.height * 0.48 : plan.height - 0.4);
      const back = pair ? w + 0.12 : 0, sx = -dir[1], sz = dir[0];
      const off = (door.at[0] - cx) * sx + (door.at[1] - cz) * sz, lean = !pair && wid > w + 1 ? -Math.sign(off || 1) * (wid - w) / 2 : 0;
      const s0 = Math.max(-len / 2 + land, Math.min(len / 2 - run - half, -len / 2 + land + 0.4)), side = lean - back / 2;
      const st: Stair = { link: l, o: [cx + dir[0] * s0 + sx * side, cz + dir[1] * s0 + sz * side], yaw: yawFromDir(dir[0], dir[1]), w, run, rise, back, half, at: [cx + dir[0] * (s0 - 0.6) + sx * lean * 0.5, cz + dir[1] * (s0 - 0.6) + sz * lean * 0.5] };
      const box = stairRect(st, 0.15);
      return clear.some((p) => inRect(box, p[0], p[1])) ? null : st;
    };
    const st = fit(fwd, true) ?? fit(across, false) ?? fit(fwd, false) ?? spareFlight(plan, l, stairRect);
    if (st) out.push(st);
  }
  return out;
}

function annexes(r: PRoom): Rect[] {
  if (filledWhole(r)) return [];
  if (r.area - rArea(r.inner) < 40 || (rArea(r.inner) > r.area * 0.85 && !r.look)) return [];
  const cell = Math.max(0.5, Math.sqrt(rArea(r.box) / 8000)), g = new Grid(r.box, cell, 0), m = new Uint8Array(g.n), out: Rect[] = [];
  g.fill(r.poly, (k) => (m[k] = 1));
  g.forRect(r.inner, (k) => (m[k] = 0));
  for (let i = 0; i < 4; i++) {
    const q = maxRect(m, g.w, [0, 0, g.w, g.h]);
    if (!q) break;
    const box = { x0: g.x0 + q[0] * cell, z0: g.z0 + q[1] * cell, x1: g.x0 + q[2] * cell, z1: g.z0 + q[3] * cell };
    if (rArea(box) < (r.look?.set === 'court' ? 20 : 30)) break;
    for (let j = q[1]; j < q[3]; j++) m.fill(0, j * g.w + q[0], j * g.w + q[2]);
    if (Math.min(rw(box), rd(box)) >= (r.look?.set === 'court' ? 3 : 4)) out.push(box);
  }
  return out;
}

type Furnishing = { items: Item[]; npcs: Npc[] };
export function furnish(plan: Plan, o: FurnishOpts = {}): Furnishing {
  const steps = furnishing(plan, o);
  let s = steps.next();
  while (!s.done) s = steps.next();
  return s.value;
}
export function* furnishing(plan: Plan, o: FurnishOpts = {}): Generator<void, Furnishing> {
  noteEateries(plan, o);
  const made = yield* furnishAll(plan, o);
  const laid = yield* v2Furnishing(plan, made);
  laid.items = yield* clearWindowsSteps(plan, laid.items, o.keep);
  yield;
  return yield* dressEateriesSteps(plan, o, laid);
}
function* furnishAll(plan: Plan, o: FurnishOpts): Generator<void, Furnishing> {
  const claimed = v2Rooms() && !!v2Floor(plan);
  if (!claimed && !plan.rooms.some((r) => r.src.space)) return yield* furnishRooms(plan, o);
  const items: Item[] = [], npcs: Npc[] = [];
  for (const r of plan.rooms) {
    if (!r.reached) continue;
    yield;
    const usual = (avoid: Rect[] = [], k = 1) => {
      const g = furnishRooms(plan, k === 1 ? o : { ...o, density: (o.density ?? 1) * k }, r, avoid);
      let s = g.next(); while (!s.done) s = g.next();
      return s.value;
    };
    const generated = (): Furnishing => {
      if (!r.src.space) return usual();
      try {
        const feat = placeFeatures(plan, r, o);
        const got = furnishSpace(plan, r, o, [...clearZones(plan, r, anchors(plan, r, o.keep)), ...feat.taken], (avoid = [], k = 1) => usual([...feat.taken, ...avoid], k));
        got.items.push(...feat.items);
        return got;
      } catch (err) { console.warn(`[interiors] looks of ${r.src.id}`, err); return usual(); }
    };
    const got = (claimed ? v2Room(plan, r, generated) : undefined) ?? generated();
    items.push(...got.items); npcs.push(...got.npcs);
  }
  const mats = furnishRooms(plan, o, null);
  let s = mats.next(); while (!s.done) s = mats.next();
  items.push(...s.value.items);
  return { items, npcs };
}
function* furnishRooms(plan: Plan, o: FurnishOpts, only?: PRoom | null, avoid: Rect[] = []): Generator<void, Furnishing> {
  const items: Item[] = [], npcs: Npc[] = [], density = o.density ?? 1;
  rememberFurnishing(plan, o, npcs);
  const total = plan.rooms.reduce((s, r) => s + r.area, 0), scale = clamp(6000 / Math.max(total, 1), 0.35, 1);
  for (const r of only === undefined ? plan.rooms : only ? [only] : []) {
    if (!r.reached) continue;
    yield;
    const pavilion = furnishPavilion(plan, r, o, resolve);
    if (pavilion) { items.push(...pavilion.items); npcs.push(...pavilion.npcs); continue; }
    if (Array.isArray(r.src.furniture)) { items.push(...givenItems(plan, r, r.src.furniture, o)); continue; }
    const flat = furnishApartment(plan, r, o);
    if (flat) { items.push(...flat); continue; }
    const deck = furnishDeck(plan, r, o, avoid);
    if (deck) { items.push(...deck); continue; }
    const raw = String(r.src.furnishingSet || r.src.kind).toLowerCase();
    if (isOpen(r) && r.look?.set !== 'promenade') { items.push(...corridor(plan, r, o)); continue; }
    const zones = [...clearZones(plan, r, anchors(plan, r, o.keep)), ...avoid];
    const sliver = Math.min(rw(r.inner), rd(r.inner)) < 2.8 && Math.max(rw(r.inner), rd(r.inner)) > 10 && (r.kind === 'classroom' || r.kind === 'lecture' || r.kind === 'lobby' || r.kind === 'lounge');
    if (sliver) { items.push(...corridor(plan, r, o)); continue; }
    if (rw(r.inner) < 1.4 || rd(r.inner) < 1.4) continue;
    const budget = (q: Rect) => Math.round(clamp(rArea(q) * 1.2, 30, 420) * scale * (0.5 + density / 2));
    const a = new Arranger(plan, r, o, zones, budget(r.inner), SHAPE[r.kind]);
    const early = new Set<string>();
    for (const w of a.local) {
      if ((raw === 'observatory_dome' && w === 'telescope') || (r.kind === 'classroom' && w === 'tablet_arm_chair')) { early.add(w); continue; }
      const k = knownKind(w);
      if (early.has(w) || (k && !special(r.kind, w, k))) continue;
      const { def, model } = resolve(w, o, r, k);
      if (!model || def.hang || def.y !== undefined || def.ghost || def.seat || def.size[1] <= 0.3) continue;
      early.add(w); a.featured.push(w);
    }
    const i0 = items.length, n0 = npcs.length;
    const eats = furnishEatery(a, anchors(plan, r, o.keep), () => annexes(r), avoid);
    if (!eats) recipe(a, r.kind, raw);
    feature(a);
    const solo = r.look?.set ? undefined : hallOf(a, raw);
    if (!['stairs', 'elevator', 'garage'].includes(r.kind) && raw !== 'stage' && !isOpen(r) && !eats) for (const q of annexes(r)) {
      const sub = new Arranger(plan, r, o, zones, budget(q), SHAPE[r.kind], q);
      if (furnishTrade(sub, () => {}, () => anchors(plan, r, o.keep))) { items.push(...sub.items); continue; }
      if (solo || branded(r) || (r.look?.set && r.look.set !== 'merch')) recipe(sub, r.kind, raw);
      else if (r.kind === 'stands' || r.kind === 'lecture' || r.kind === 'theater' || r.kind === 'worship' || r.kind === 'classroom') tiers(sub, r.kind === 'worship' ? 'pew' : 'seat_row', 1.5, 1.25);
      else if (r.kind === 'gym') sub.grid(1.5, 1.5, sub.W - 1.5, sub.D - 1.5, 5, 4, (u, v) => P('bench', u, v), 8);
      else if (r.kind === 'counter' || r.kind === 'lobby') sub.grid(1.5, 1.5, sub.W - 1.5, sub.D - 1.5, 5, 5, (u, v) => tableSet(sub, 'cafe_table', 'chair', u, v), 8);
      else if (r.kind === 'bar' && raw === 'dance_floor') recipe(sub, r.kind, raw);
      else if (r.kind === 'shop' || r.kind === 'cafe' || r.kind === 'restaurant' || r.kind === 'bar') sub.grid(1, 1, sub.W - 1, sub.D - 1, 2.8, r.kind === 'shop' ? 4.3 : 2.6, (u, v, i) => (r.kind === 'shop' ? P('gondola', u, v, 1, { t: i }) : r.kind === 'bar' ? tableSet(sub, 'high_table', 'stool', u, v) : tableSet(sub, 'cafe_table', 'chair', u, v)), 30);
      else recipe(sub, r.kind, raw);
      items.push(...sub.items);
    }
    const purpose = sportOf(r.src, r.kind);
    const listed = (Array.isArray(r.src.furnishings) ? r.src.furnishings : []).map((f) => f?.item);
    const hall = !!purpose || r.kind === 'gym';
    if (hall && a.wants.includes('banner')) banners(a);
    const have = new Set(a.items.flatMap((i) => [i.kind, i.src ?? i.kind]));
    if (r.kind === 'classroom' && (have.has('tablet_arm_chair') || have.has('seat_row'))) have.add('student_desk');
    for (const w of r.look?.set && SELF_CONTAINED.has(r.look.set) ? a.local : a.wants) {
      const k = knownKind(w), exact = a.knows(w);
      if (early.has(w) || (a.attraction && !a.local.includes(w))) continue;
      if (w === 'statue' && onShow(a)) continue;
      if ((w === 'banner' && hall) || (purpose && (!a.local.includes(w) || SPORT_KIT.has(w) || k))) continue;
      if (have.has(w) || (k && have.has(k)) || (!k && !exact)) continue;
      if (solo && !a.local.includes(w)) {
        if (w === 'greenhouse_bench' || (k && !LOOSER.has(solo))) continue;
        if (solo === 'media' && k && !(listed.includes(w) && /wall_tv|screen|mirror|atm|whiteboard|lectern|armchair/.test(k))) continue;
      }
      if ((k === 'hoop' || k === 'court') && r.kind === 'gym' && Math.min(a.W, a.D) < 8) continue;
      const { def, kind } = resolve(w, o, r, k);
      if (!k && kind !== CUSTOM) continue;
      if (k) have.add(k);
      have.add(w);
      if (def.hang && a.local.includes(w)) { if (!a.grid(1, 1, a.W - 1, a.D - 1, 4.5, 4.5, (u, v) => P(w, u, v), clamp(Math.round((a.W * a.D) / 25), 8, 16)) && a.W > 1 && a.D > 1) a.put(P(w, a.W / 2, a.D / 2)); continue; }
      if (def.hang || ['computer', 'stage', 'court', 'bay', 'column'].includes(kind) || def.size[0] * def.size[2] > rArea(r.inner) / 4) continue;
      if (def.y !== undefined) { if (def.size[2] < (a.local.includes(w) ? 0.6 : 0.3)) a.hang(w); continue; }
      if (def.seat || (!def.ghost && def.size[1] <= 0.3)) continue;
      a.against(w, [1, 3, 0, 2], 0.3 + a.R() * 0.4);
    }
    items.push(...a.items);
    npcs.push(...a.npcs);
    const sittable = a.items.filter((i) => i.seat);
    const nSit = ['classroom', 'dining', 'cafe', 'restaurant', 'library', 'bar', 'lounge', 'computer_lab', 'open_office', 'lab', 'meeting'].includes(r.kind) ? clamp(Math.floor(sittable.length / 8), 0, r.look ? 10 : 3) : 0;
    for (let i = 0; i < nSit; i++) { const s = sittable[Math.floor(a.R() * sittable.length)]; if (!npcs.some((n) => n.x === s.x && n.z === s.z)) npcs.push({ x: s.x, z: s.z, yaw: s.yaw, role: 'sit', room: r.i }); }
    if (!solo) seatDiners(plan, r, o, items, npcs, i0, n0, () => anchors(plan, r, o.keep), avoid, eats ? missedEatery(plan, r, o) : undefined);
  }
  for (const e of only ? [] : plan.exits) {
    const d = e.door, m = o.modelOf?.('mat', 'mat', plan.rooms[d.a], 0);
    items.push({ kind: 'mat', x: d.at[0] + d.n[0] * 0.8, z: d.at[1] + d.n[1] * 0.8, y: 0, yaw: yawFromDir(d.n[0], d.n[1]), w: Math.min(d.w + 0.4, 2.8), h: m?.def.size[1] ?? 0.015, d: m?.def.size[2] ?? 1.2, solid: false, tint: 0, room: d.a, model: m?.key });
  }
  return { items, npcs };
}

function corridor(plan: Plan, r: PRoom, o: FurnishOpts): Item[] {
  const out: Item[] = [], R = makeRng(5, `corr:${o.building}:${r.src.id}`);
  const hall = r.look?.set === 'alumni';
  const home = r.kind === 'hall', kinds = home ? ['art'] : hall ? ['alumni_photo', 'alumni_photo', 'alumni_photo', 'alumni_photo', 'board', 'alumni_photo', 'alumni_photo', 'alumni_photo', 'display_screen', 'bench'] : r.kind === 'concourse' ? ['board', 'trash', 'vending'] : ['board', 'fountain', 'art', 'trash', 'art'];
  let i = Math.floor(R() * 5);
  for (const w of r.walls) {
    if (w.len < 4 || out.length > (hall ? 90 : 40)) continue;
    const sg = w.left === r.i ? 1 : -1;
    for (let t = home ? w.len / 2 : 2 + R() * 4; t < w.len - 1.2; t += hall ? 1.8 + (i % 5 ? 0 : 3) : 9 + R() * 6) {
      const x = w.a[0] + w.dx * t, z = w.a[1] + w.dz * t, nx = -w.dz * sg, nz = w.dx * sg;
      if (w.cuts.some((c) => c.t0 < t + (hall ? 1.1 : 1.6) && c.t1 > t - (hall ? 1.1 : 1.6)) || plan.links.some((l) => Math.hypot(l.at[0] - x, l.at[1] - z) < 3)) continue;
      if (!plan.free(plan.grid.idx(x + nx * 1.6, z + nz * 1.6))) continue;
      const { kind, def, model } = resolve(kinds[i % kinds.length], o, r, undefined, i++), [iw, ih, id] = def.size;
      if (hall && kind === 'bench') { if (!plan.free(plan.grid.idx(x + nx * 2.8, z + nz * 2.8))) { t -= 1.4; continue; } }
      else if (isSolid(def, ih, def.y ?? 0)) continue;
      const off = (w.left < 0 || w.right < 0 ? 0 : HALF) + id / 2 + 0.005;
      out.push({ kind, x: x + nx * off, z: z + nz * off, y: def.y ?? 0, yaw: yawFromDir(nx, nz), w: iw, h: ih, d: id, solid: kind === 'bench', seat: kind === 'bench' && def.seat, tint: i, room: r.i, model });
      if (hall && kind !== 'alumni_photo') t += 1.5;
    }
  }
  return out;
}

export function stamp(plan: Plan) {
  const g = plan.grid;
  for (const it of plan.items) {
    if (!it.solid) continue;
    cover(g, inset(itemRect(it), -0.3), plan.cellRoom, plan.block, plan.lanes);
  }
}

function wayIn(plan: Plan, base: Uint8Array, root = plan.root) {
  if (!plan.block[root]) return root;
  if (plan.wings.length) {
    const was = plan.block.slice();
    for (let k = 0; k < was.length; k++) if (was[k] === 2) plan.block[k] = 0;
    base = plan.flood([root]);
    plan.block.set(was);
  }
  const ways = [...plan.exits.map((e) => e.spot), ...plan.links.map((l) => l.spot)].map((p) => plan.grid.idx(p[0], p[1])).filter((k) => k >= 0 && base[k]);
  return ways.find((k) => !plan.block[k]) ?? ways[0] ?? root;
}

function blockers(plan: Plan, base: Uint8Array, from: number[], bad: Set<number>, lost: number[]): Set<Item> {
  const g = plan.grid, prev = new Int32Array(g.n).fill(-1), cost = new Float64Array(g.n).fill(Infinity), weight = new Int32Array(g.n), solid = plan.items.filter((it) => it.solid);
  for (const it of solid) { const r = inset(itemRect(it), -0.3), c = 2 + Math.round(Math.min(20, rArea(r) / 4)); g.forRect(r, (k) => (weight[k] += c)); }
  const todo = new Set(lost);
  for (const i of bad) {
    const [x, z] = plan.rooms[i].spot, near = (open: boolean) => plan.nearest(x, z, 20, (q) => !!base[q] && plan.cellRoom[q] === i && !(open && plan.block[q]));
    const k = near(true);
    todo.add(k >= 0 ? k : near(false));
  }
  todo.delete(-1);
  const nb = [1, -1, g.w, -g.w], levels: number[][] = [from.slice()];
  for (const k of from) { prev[k] = k; cost[k] = 0; }
  const crossed = new Set<number>();
  for (let c = 0; c < levels.length && todo.size; c++) {
    const level = levels[c];
    if (!level) continue;
    for (let h = 0; h < level.length; h++) {
      const k = level[h];
      if (cost[k] !== c) continue;
      if (todo.delete(k)) for (let q = k; prev[q] !== q; q = prev[q]) if (plan.block[q] === 2) crossed.add(q);
      for (const o of nb) {
        const m = k + o;
        if (!base[m]) continue;
        const next = c + (plan.block[m] === 2 ? weight[m] : 0);
        if (next >= cost[m]) continue;
        cost[m] = next; prev[m] = k;
        (levels[next] ??= []).push(m);
      }
    }
    level.length = 0;
  }
  for (const k of from) if (plan.block[k] === 2) crossed.add(k);
  const out = new Set<Item>();
  if (crossed.size) for (const it of solid) {
    let hit = false;
    g.forRect(inset(itemRect(it), -0.3), (k) => { if (crossed.has(k)) hit = true; });
    if (hit) out.add(it);
  }
  return out;
}

export function settle(plan: Plan, items: Item[], keep: XZ[] = [], strict = true) {
  const clear = () => { for (let k = 0; k < plan.block.length; k++) if (plan.block[k] === 2) plan.block[k] = 0; };
  clear();
  const base = plan.flood(plan.starts());
  plan.reach = base;
  items = parkVehicles(plan, items, keep);
  const need = new Map<number, number[]>();
  for (const r of plan.rooms) if (r.reached) need.set(r.i, anchors(plan, r, keep).map((p) => plan.grid.idx(p[0], p[1])));
  const sealed = plan.rooms.filter((r) => r.kind === 'reserved').map((r) => inset(r.box, 0.01));
  if (sealed.length) items = items.filter((it) => !sealed.some((q) => overlaps(itemRect(it), q)));
  plan.items = items = strict ? clearApproaches(plan, items) : items;
  stamp(plan);
  const from = plan.starts().map((k) => wayIn(plan, base, k));
  let got = plan.flood(from);
  for (let pass = 0; strict; pass++) {
    const seen = roomsIn(got, plan.cellRoom, plan.rooms.length), bad = new Set<number>(), lost: number[] = [], hit = new Set<number>();
    for (const [i, ks] of need) {
      const cut = ks.filter((k) => base[k] && !got[k]);
      if (!seen[i]) bad.add(i);
      if (!seen[i] || cut.length) { lost.push(...cut); hit.add(i); }
    }
    if (!hit.size) break;
    const drop = pass < 3 ? blockers(plan, base, from, bad, lost) : new Set<Item>();
    plan.items = plan.items.filter((it) => (drop.size ? !drop.has(it) : !(hit.has(it.room) && it.solid)));
    clear(); stamp(plan);
    got = plan.flood(from);
    if (!drop.size) break;
  }
  if (strict) got = openRooms(plan, base, from, got, stamp, new Set());
  [plan.root, ...plan.wings] = from;
  plan.reach = got;
  for (const r of plan.rooms) if (r.reached) {
    const c = rCenter(r.inner);
    r.spot = plan.spotNear(c[0], c[1], r.i, Math.max(rw(r.box), rd(r.box))) ?? r.spot;
  }
  if (strict) mendHomes(plan, base, keep);
  if (strict) mendSettled(plan, keep);
}
