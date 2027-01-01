
import type { AssetEntry } from '../../core/assets.ts';
import type { Building } from '../../core/data.ts';
import { vocab } from './catalog.ts';
import type { Item, Stair } from './furnish.ts';
import { inPoly } from './geom.ts';
import { isCirculation, type Kind } from './kinds.ts';
import { isArch } from './match.ts';
import { chords } from './ornament.ts';
import { fillRoofed, fillWalled } from './sc-fill/held.ts';
import { runsIn } from './sc-fill/runs.ts';
import type { Plan, PRoom } from './plan.ts';
import { DWELLING, accentWall, isDwelling, isGlazed, isPlainStrip } from './trim-rules.ts';

export type ArchRole = 'door_surround' | 'window_surround' | 'door_leaf' | 'baseboard' | 'chair_rail' | 'wainscot' | 'cornice' | 'wall_panel' | 'pilaster' | 'column'
  | 'balustrade' | 'stair_flight' | 'stair_tread' | 'stair_balustrade' | 'coffer' | 'ceiling_panel' | 'beam' | 'elevator_door' | 'stair_door';

const ROLES: [ArchRole, RegExp][] = [
  ['elevator_door', /elevator|lift/],
  ['stair_balustrade', /(stair|rak|raking|raked).*(balustr|rail|banister)|(balustr|rail|banister).*(stair|rak)/],
  ['stair_tread', /tread|stair_?step|^step$|^steps$/],
  ['stair_door', /(stair|closed|fire).*door/],
  ['stair_flight', /stair/],
  ['balustrade', /balustr|railing|banister|guard_?rail|handrail/],
  ['window_surround', /window/],
  ['door_leaf', /leaf|^door$|door_?(slab|panel)/],
  ['door_surround', /door|surround|casing|architrave|portal|archway/],
  ['pilaster', /pilaster|engaged/],
  ['column', /column|pillar|pier/],
  ['chair_rail', /chair_?rail|dado|mid_?rail/],
  ['baseboard', /base_?board|skirting|^base|^plinth/],
  ['wainscot', /wainscot|panell?ing|boiserie/],
  ['cornice', /cornice|crown|entablature|frieze/],
  ['coffer', /coffer|caisson/],
  ['beam', /beam|joist|girder|rib/],
  ['ceiling_panel', /ceiling|baffle|soffit/],
  ['wall_panel', /wall|panel|slat|cladding/],
];
const roleOf = (s: string): ArchRole | undefined => ROLES.find(([r]) => r === s)?.[0] ?? ROLES.find(([r, re]) => re.test(s))?.[0];

const OLD = /histor|classic|tradition|georgian|colonial|revival|gothic|romanesque|beaux|victo|italianate|queen_anne|empire|tudor|renaissance|baroque|ornate|heritage|(^|_)old(_|$)|deco|craftsman|prairie|mediterranean|foursquare/;
const NEW = /modern|contempor|minimal|industrial|brutal|international|podium/;
const ANY = new Set(['', 'any', 'all', 'generic']);

const PLAIN = new Set<Kind>(['storage', 'mechanical', 'workshop', 'garage', 'kitchen_pro', 'restroom', 'bathroom', 'locker', 'laundry', 'reserved', 'stands', 'gym']);
export const isPublic = (r: PRoom) => (isCirculation(r.kind) && r.kind !== 'hall') || ['lounge', 'library', 'ballroom', 'dining', 'theater', 'worship', 'gallery', 'bank', 'music'].includes(r.kind);

type V3 = [number, number, number];
export interface Arch {
  e: AssetEntry; role: ArchRole; style: string; family: 'historic' | 'modern' | 'residential' | '';
  size: V3;
  run: number; run2: number;
  hole: [number, number]; sill: number;
  rise: number;
  lo: number; hi: number;
  through: boolean;
  buildings: string[]; rooms: string[];
  tris: number;
  era?: 'historic' | 'modern';
  plain: boolean;
  glazed: boolean;
  everywhere: boolean;
}

const num = (v: unknown) => (typeof v === 'number' && v > 0 && Number.isFinite(v) ? v : undefined);
const words = (v: unknown) => (Array.isArray(v) ? v : typeof v === 'string' ? [v] : []).filter((q): q is string => typeof q === 'string' && !!q);
const pair = (v: unknown): [number, number] | undefined => (Array.isArray(v) && num(v[0]) && num(v[1]) ? [v[0], v[1]] : undefined);

export function readArch(e: AssetEntry): Arch | null {
  const size = e.scale?.size_m;
  if (!e?.id || !isArch(e) || !Array.isArray(size) || !size.slice(0, 3).every(num) || size.length < 3) return null;
  const k = (e.extra?.kit ?? {}) as Record<string, unknown>;
  const role = (typeof k.role === 'string' && roleOf(vocab(k.role))) || roleOf(e.id.replace(/^furn_hd_arch_/, ''));
  if (!role) return null;
  const style = vocab(typeof k.style === 'string' ? k.style : /histor|classic|modern|residential/.exec(e.id)?.[0] ?? '');
  const m = k.module_m;
  const grid = role === 'coffer' || role === 'ceiling_panel', stair = role === 'stair_flight' || role === 'stair_tread';
  const fitRun = (v: number | undefined, d: number) => (v && v > d * 0.6 && v < d * 1.1 ? v : d);
  const along = (i: number) => fitRun(Array.isArray(m) && m.length === 3 ? num(m[i]) : grid && Array.isArray(m) ? num(m[i ? 1 : 0]) : num(m), size[i]);
  const run = along(stair ? 2 : 0), run2 = grid && pair(k.grid_m) ? fitRun(pair(k.grid_m)![1], size[2]) : along(2);
  const st = pair(k.stretch) ?? (num(k.stretch) ? [1 / Math.max(1, k.stretch as number), Math.max(1, k.stretch as number)] as [number, number] : [0.7, 1.5]);
  const sill = num(k.sill) ?? 0;
  const tris = e.lods?.filter((l) => l.path).slice(0, 3).at(-1)?.triangles ?? 0;
  const era = OLD.test(style) ? 'historic' : NEW.test(style) ? 'modern' : undefined, home = DWELLING.test(style), about = `${e.id} ${e.name ?? ''}`;
  return {
    era: home ? era : undefined, plain: isPlainStrip(role, era ?? '', about, k.plain), glazed: role === 'door_leaf' && isGlazed(about, k.glazed), everywhere: k.coverage === 'all',
    through: /opening|through|both|wall_center|double/.test(String(k.pivot ?? '')) || num(k.wall_m) !== undefined || k.through === true,
    e, role, style, family: home ? 'residential' : era ?? '', size: [size[0], size[1], size[2]], run, run2, sill,
    hole: pair(k.opening) ?? pair(k.opening_m) ?? pair(k.clear) ?? [Math.max(0.3, size[0] - 0.24), Math.max(0.3, size[1] - sill - 0.12)],
    rise: Math.min(size[1], num(k.rise) ?? num(k.rise_m) ?? (role === 'stair_tread' ? 0.17 : role === 'stair_balustrade' ? Math.max(0.3, size[1] - 1) : size[1])),
    lo: Math.min(st[0], st[1]), hi: Math.max(st[0], st[1]),
    buildings: words(e.extra?.buildings), rooms: words(e.extra?.rooms ?? k.rooms).map(vocab), tris,
  };
}

export function familyOf(b: Pick<Building, 'style' | 'yearBuilt'> | undefined): 'historic' | 'modern' {
  const s = (b?.style ?? '').toLowerCase();
  if (OLD.test(s)) return 'historic';
  if (NEW.test(s)) return 'modern';
  return b?.yearBuilt && b.yearBuilt < 1945 ? 'historic' : 'modern';
}

export interface Fit { a: Arch; n: number; k: V3 }
const CROSS = 1.35;

const LONG = new Set<ArchRole>(['baseboard', 'chair_rail', 'wainscot', 'cornice', 'wall_panel', 'coffer', 'ceiling_panel', 'beam']);
const cost = (a: Arch) => a.tris || 300;

export const TRIM = 'arch';
const key = (a: Arch) => `${a.e.id}|trim`;

export class Trim {
  readonly placed = new Map<string, Item[]>();
  readonly family: 'historic' | 'modern';
  private memo = new Map<string, Arch[]>();
  private budget: number;
  private all: Arch[]; private reserve: number; private b: Building | undefined;
  constructor(all: Arch[], b: Building | undefined, budget = 300000, family?: 'historic' | 'modern') { this.all = all; this.b = b; this.budget = budget; this.reserve = budget / 3; this.family = family ?? familyOf(b); }
  familyIn(r: PRoom) { return r.look?.classic ? 'historic' : this.family; }

  owes(role: ArchRole, r: PRoom) {
    if (this.familyIn(r) === 'historic') return true;
    const a = this.of(role, r)[0];
    if (!a) return false;
    if (a.family === 'residential') return role === 'window_surround' || role === 'cornice';
    return role === 'window_surround' ? isPublic(r) : role === 'cornice' && ['lobby', 'lounge', 'ballroom', 'bank'].includes(r.kind);
  }

  leaf(r: PRoom, glazed: boolean, w: number, h: number): Fit | null {
    return glazed ? this.fitSlab(this.of('door_leaf', r).filter((a) => a.glazed || a.rooms.length > 0), w, h) : this.slab('door_leaf', r, w, h);
  }

  clads(a: Arch, r: PRoom, x: number, z: number, sg: number) {
    if (a.everywhere || a.buildings.length) return true;
    if (!r.walls) return true;
    if (!this.accents.has(r.i)) this.accents.set(r.i, accentWall(r));
    const c = this.accents.get(r.i);
    return !!c && c.sg === sg && c.w.a[0] === x && c.w.a[1] === z;
  }
  private accents = new Map<number, ReturnType<typeof accentWall>>();

  of(role: ArchRole, r: PRoom): Arch[] {
    const id = `${role}|${r.i}`, hit = this.memo.get(id);
    if (hit) return hit;
    const fam = this.familyIn(r), own = [vocab(r.kind), vocab(r.src.kind ?? ''), vocab(r.src.name ?? '')], dwelling = isDwelling(r, this.b?.kind);
    let top = 0, out: Arch[] = [];
    for (const a of this.all) {
      if (a.role !== role) continue;
      const exact = !!a.style && a.style === vocab(this.b?.style ?? ''), named = a.rooms.some((q) => own.includes(q));
      if ((a.buildings.length && !a.buildings.includes(this.b?.id ?? '')) || (a.rooms.length && !named)) continue;
      const home = a.family === 'residential', fits = home ? (dwelling || named) && (!a.era || a.era === fam) : a.family === fam;
      if (!fits && !exact && !(named && (a.buildings.length || ANY.has(a.style)))) continue;
      if (role === 'wainscot' && !named && !a.buildings.length && a.family === 'modern' && r.kind === 'corridor' && !r.look?.wainscot) continue;
      if (!named && !role.startsWith('stair') && role !== 'elevator_door' && PLAIN.has(r.kind)) continue;
      if (r.kind === 'stairs' && !named && !role.startsWith('stair') && role !== 'balustrade' && role !== 'door_surround') continue;
      const score = 1 + (a.buildings.length ? 8 : 0) + (named ? 4 : 0) + (exact ? 3 : home ? (a.era ? 2 : 1) : 0);
      if (score > top) { top = score; out = [a]; } else if (score === top) out.push(a);
    }
    this.memo.set(id, out);
    return out;
  }
  asked(role: ArchRole, r: PRoom) { return this.of(role, r).some((a) => a.rooms.length > 0); }

  private best(list: Arch[], fit: (a: Arch) => Fit | null): Fit | null {
    let out: Fit | null = null, low = Infinity;
    for (const a of list) {
      if (cost(a) > this.left(a.role)) continue;
      const f = fit(a);
      if (!f) continue;
      const c = Math.abs(Math.log(f.k[0])) + Math.abs(Math.log(f.k[1])) + Math.abs(Math.log(f.k[2]));
      if (c < low) { low = c; out = f; }
    }
    return out;
  }
  span(role: ArchRole, r: PRoom, len: number, tall?: number): Fit | null {
    const list = this.of(role, r);
    const fit = (a: Arch, free: boolean): Fit | null => {
      const n = Math.max(1, Math.round(len / a.run)), k = len / (n * a.run), ky = tall ? tall / a.size[1] : 1;
      if (n * cost(a) > this.left(role)) return null;
      return (free ? a.plain : k >= a.lo && k <= a.hi) && ky > 0.5 && ky < 2 ? { a, n, k: [k, ky, 1] } : null;
    };
    return this.best(list, (a) => fit(a, false)) ?? this.best(list, (a) => fit(a, true));
  }
  post(role: ArchRole, r: PRoom, h: number): Fit | null {
    return this.best(this.of(role, r), (a) => {
      const k = h / a.size[1], w = Math.min(1.3, Math.max(0.8, 1 + (k - 1) * 0.5));
      return k >= a.lo && k <= a.hi ? { a, n: 1, k: [w, k, role === 'pilaster' ? 1 : w] } : null;
    });
  }
  frame(role: ArchRole, r: PRoom, w: number, h: number, through = true): Fit | null {
    return this.best(this.of(role, r).filter((a) => a.through === through), (a) => {
      const kx = w / a.hole[0], ky = h / a.hole[1];
      return kx >= a.lo && kx <= a.hi && ky >= Math.min(a.lo, 0.85) && ky <= Math.max(a.hi, 1.2) ? { a, n: 1, k: [kx, ky, 1] } : null;
    });
  }
  slab(role: ArchRole, r: PRoom, w: number, h: number): Fit | null {
    const list = this.of(role, r);
    return this.fitSlab(list.some((a) => !a.glazed) ? list.filter((a) => !a.glazed) : list, w, h);
  }
  private fitSlab(list: Arch[], w: number, h: number) {
    return this.best(list, (a) => {
      const kx = w / a.size[0], ky = h / a.size[1];
      return kx >= a.lo && kx <= a.hi && ky >= Math.min(a.lo, 0.85) && ky <= Math.max(a.hi, 1.2) ? { a, n: 1, k: [kx, ky, 1] } : null;
    });
  }

  through(role: ArchRole, r: PRoom, w: number, h: number): Fit | null {
    const f = this.frame(role, r, w, h);
    return f;
  }

  stair(role: 'stair_flight' | 'stair_tread' | 'stair_balustrade', r: PRoom, w: number, run: number, rise: number, steps: number): Fit | null {
    return this.best(this.of(role, r), (a) => {
      const n = role === 'stair_tread' ? steps : 1, kr = run / n / a.run, ky = rise / n / a.rise, kw = w / a.size[0];
      if (kr < a.lo || kr > a.hi || ky < Math.min(a.lo, 1 / CROSS) || ky > Math.max(a.hi, CROSS)) return null;
      if (role === 'stair_balustrade') return { a, n, k: [kr, ky, 1] };
      return kw > 0.55 && kw < 1.8 ? { a, n, k: [kw, ky, kr] } : null;
    });
  }

  grid(role: ArchRole, r: PRoom, w: number, d: number, want = 0): (Fit & { m: number }) | null {
    let out: (Fit & { m: number }) | null = null, low = Infinity;
    for (const a of this.of(role, r)) {
      const n = Math.max(1, Math.round(w / (want || a.run))), m = Math.max(1, Math.round(d / (want || a.run2))), kx = w / (n * a.run), kz = d / (m * a.run2);
      if (Math.min(kx, kz) < a.lo || Math.max(kx, kz) > a.hi) continue;
      const c = Math.abs(Math.log(kx)) + Math.abs(Math.log(kz)), total = cost(a) * n * m;
      if (c < low && total < this.left(role) && total < 80000) { low = c; out = { a, n, m, k: [kx, 1, kz] }; }
    }
    return out;
  }

  put(f: Fit, room: number, x: number, y: number, z: number, yaw: number) {
    const k = key(f.a), [w, h, d] = f.a.size;
    this.budget -= cost(f.a);
    const it: Item = { kind: TRIM, src: f.a.e.id, x, y, z, yaw, w: w * f.k[0], h: h * f.k[1], d: d * f.k[2], solid: false, tint: 0, room, model: k };
    const l = this.placed.get(k);
    if (l) l.push(it); else this.placed.set(k, [it]);
  }
  get spent() { return this.budget <= 0; }
  private left(role: ArchRole) { return LONG.has(role) ? this.budget - this.reserve : this.budget; }
}

export const dims = (f: Fit): V3 => [f.a.size[0] * f.k[0], f.a.size[1] * f.k[1], f.a.size[2] * f.k[2]];

const turn = (ox: number, oz: number, yaw: number, x: number, z: number): [number, number] => { const c = Math.cos(yaw), s = Math.sin(yaw); return [ox + x * c + z * s, oz - x * s + z * c]; };

export class TrimFace {
  private t: Trim; private x: number; private z: number; private yaw: number; private zf: number; private sg: number; readonly r: PRoom;
  constructor(t: Trim, r: PRoom, x: number, z: number, yaw: number, zf: number, sg: number) { this.t = t; this.r = r; this.x = x; this.z = z; this.yaw = yaw; this.zf = zf; this.sg = sg; }
  private put(f: Fit, at: number, y: number, off = 0) {
    const p = turn(this.x, this.z, this.yaw, at, this.zf + this.sg * (off + dims(f)[2] / 2));
    this.t.put(f, this.r.i, p[0], y, p[1], this.yaw + (this.sg > 0 ? Math.PI : 0));
  }
  run(role: ArchRole, a: number, b: number, y: number, o: { hang?: boolean; tall?: number; max?: number } = {}) {
    if (b - a < 0.25 || this.t.spent) return null;
    if (role === 'wall_panel' && fillWalled(this.r) && !this.t.asked('wall_panel', this.r)) return null;
    const f = this.t.span(role, this.r, b - a, o.tall);
    if (!f) return null;
    if (role === 'wall_panel' && !this.t.clads(f.a, this.r, this.x, this.z, this.sg)) return null;
    const [, h, d] = dims(f), step = (b - a) / f.n;
    if (o.max !== undefined && h > o.max) return null;
    for (let i = 0; i < f.n; i++) this.put(f, a + (i + 0.5) * step, o.hang ? y - h : y);
    return { h, d };
  }
  post(role: ArchRole, at: number, h: number, max = Infinity) {
    const f = this.t.spent ? null : this.t.post(role, this.r, h);
    if (!f || dims(f)[0] > max) return null;
    this.put(f, at, 0);
    return dims(f)[2];
  }
  frame(role: ArchRole, a: number, b: number, y0: number, y1: number, side: number, head: number) {
    const f = this.t.spent ? null : this.t.frame(role, this.r, b - a, y1 - y0, false);
    if (!f) return null;
    const [w, h, d] = dims(f), below = f.a.sill * f.k[1], rim = (w - (b - a)) / 2, top = h - below - (y1 - y0);
    if (rim > side + 0.03 || top > head + 0.03 || (y0 > 0 && below > y0 + 0.03)) return null;
    this.put(f, (a + b) / 2, Math.max(0, y0 - below));
    return { rim, top, d };
  }
}

export function trimFlight(t: Trim, s: Stair, r: PRoom, o: { x: number; y: number; z: number; back?: boolean; rise: number; steps: number; rails: number[] }) {
  const yaw = s.yaw + (o.back ? Math.PI : 0), dir = o.back ? -1 : 1;
  const at = (f: Fit, x: number, y: number, run: number, spin = 0) => { const p = turn(s.o[0], s.o[1], s.yaw, x, o.z - dir * run); t.put(f, r.i, p[0], y, p[1], yaw + spin); };
  const run = o.back && s.rise > 0 ? s.run * Math.min(1, o.rise / s.rise) : s.run;
  const whole = o.back ? null : t.stair('stair_flight', r, s.w, run, o.rise, o.steps), tread = whole ? null : t.stair('stair_tread', r, s.w, run, o.rise, o.steps);
  if (whole) at(whole, o.x, o.y, run / 2);
  else if (tread) for (let i = 0; i < o.steps; i++) at(tread, o.x, o.y + ((i + 1) * o.rise) / o.steps - dims(tread)[1], ((i + 0.5) * run) / o.steps);
  const rail = o.rails.length ? t.stair('stair_balustrade', r, 0, s.run, o.rise, 1) : null;
  if (rail) for (const x of o.rails) at(rail, x, o.y, s.run / 2, Math.PI / 2);
  return { whole: !!whole, tread: tread ? dims(tread)[1] - o.rise / o.steps : 0, stepped: !!tread, railed: !!rail };
}

export function trimRail(t: Trim, s: Stair, r: PRoom, x0: number, z0: number, x1: number, z1: number, y: number) {
  const len = Math.hypot(x1 - x0, z1 - z0), f = t.span('balustrade', r, len);
  if (!f) return false;
  for (let i = 0; i < f.n; i++) {
    const k = (i + 0.5) / f.n, p = turn(s.o[0], s.o[1], s.yaw, x0 + (x1 - x0) * k, z0 + (z1 - z0) * k);
    t.put(f, r.i, p[0], y, p[1], s.yaw - Math.atan2(z1 - z0, x1 - x0));
  }
  return true;
}

export function trimDoor(t: Trim, role: ArchRole, r: PRoom, x: number, z: number, yaw: number, w: number, h: number, max: number) {
  if (h > max) h = max;
  const a = t.of(role, r), f = t.slab(role, r, w, h) ?? (a[0] && Math.abs(a[0].size[1] - h) < 0.4 && a[0].size[0] < w + 0.4 ? { a: a[0], n: 1, k: [1, 1, 1] as V3 } : null);
  if (!f) return null;
  const [, hh, d] = dims(f), p = turn(x, z, yaw, 0, -d / 2);
  if (hh > max + 0.01) return null;
  t.put(f, r.i, p[0], 0, p[1], yaw);
  return { h: hh, d };
}

export function trimCells(t: Trim, role: 'coffer' | 'ceiling_panel'| "ceiling_panel", r: PRoom, want = 0) {
  if (fillRoofed(r)) return null;
  const { x0, z0, x1, z1 } = r.box, w = x1 - x0, d = z1 - z0, g = t.grid(role, r, w, d, want);
  if (!g || t.spent) return null;
  const sx = w / g.n, sz = d / g.m, h = dims(g)[1], cells: [number, number][] = [];
  const whole = r.area > w * d * 0.995;
  for (let i = 0; i < g.n; i++) for (let j = 0; j < g.m; j++) {
    const x = x0 + (i + 0.5) * sx, z = z0 + (j + 0.5) * sz, u = sx / 2 - 0.05, v = sz / 2 - 0.05;
    if (whole || [[1, 1], [-1, 1], [1, -1], [-1, -1]].every(([a, b]) => inPoly(r.poly, x + a * u, z + b * v))) cells.push([x, z]);
  }
  if (cells.length * sx * sz < r.area * 0.5) return null;
  for (const [x, z] of cells) t.put(g, r.i, x, r.h - h, z, 0);
  return { g: (sx + sz) / 2, sx, sz, h };
}

export function trimBeams(t: Trim, r: PRoom, want: number, upright: boolean, both = false) {
  if (!t.of('beam', r).length || t.spent || fillRoofed(r)) return false;
  const held = runsIn(r);
  if (held) {
    let any = false;
    for (const { a, b, at, upright: up } of held.beams(r, want, upright, t.of('beam', r)[0].size[1], both)) {
      const f = t.span('beam', r, b - a);
      if (!f) continue;
      const step = (b - a) / f.n, y = r.h - dims(f)[1];
      for (let k = 0; k < f.n; k++) { const c = a + (k + 0.5) * step; t.put(f, r.i, up ? at : c, y, up ? c : at, up ? Math.PI / 2 : 0); }
      any = true;
    }
    return any;
  }
  const { x0, z0, x1, z1 } = r.box, len = upright ? x1 - x0 : z1 - z0, n = Math.max(1, Math.round(len / want)), lo = upright ? x0 : z0;
  let any = false;
  for (let i = 1; i < n; i++) for (const [a, b] of chords(r.poly, lo + (i * len) / n, upright)) {
    const f = t.span('beam', r, b - a);
    if (!f) continue;
    const step = (b - a) / f.n, y = r.h - dims(f)[1], at = lo + (i * len) / n;
    for (let k = 0; k < f.n; k++) {
      const c = a + (k + 0.5) * step;
      t.put(f, r.i, upright ? at : c, y, upright ? c : at, upright ? Math.PI / 2 : 0);
    }
    any = true;
  }
  return any;
}

export function trimPosts(t: Trim, plan: Plan, into: Map<string, Item[]>) {
  const out = new Set<Item>();
  for (const it of plan.items) {
    const r = plan.rooms[it.room];
    if (!r || it.model || it.src === 'timber_post' || (it.kind !== 'pillar' && it.kind !== 'column')) continue;
    const f = t.post('column', r, r.h), [w, h, d] = f ? dims(f) : [0, 0, 0];
    if (!f) continue;
    const k = Math.min(Math.max(1, (it.w * 0.8) / w), (it.w * 1.3) / w), post: Item = { ...it, kind: TRIM, src: f.a.e.id, y: 0, w: w * k, h, d: d * k, solid: false, model: key(f.a) };
    out.add(it);
    const l = into.get(post.model!);
    if (l) l.push(post); else into.set(post.model!, [post]);
  }
  return out;
}
