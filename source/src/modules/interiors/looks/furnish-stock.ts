import type { AssetEntry, Assets } from '../../../core/assets.ts';
import { CATALOG, itemKind, knownKind, vocab, type ItemDef } from '../catalog.ts';
import { CUSTOM, resolve, type FurnishOpts } from '../furnish.ts';
import { clamp } from '../geom.ts';
import type { Library } from '../library.ts';
import { isArch, type Choice, type Local } from '../match.ts';
import type { PRoom } from '../plan.ts';
import type { Piece } from './spec.ts';

type Exact = NonNullable<FurnishOpts['exact']>;
type ModelOf = NonNullable<FurnishOpts['modelOf']>;
type Got = NonNullable<ReturnType<ModelOf>> & { e?: AssetEntry; turn?: number; repeat?: number; lift?: number };

const plain = new WeakMap<ModelOf | Exact, ModelOf>();
const list = (v: unknown): string[] => (Array.isArray(v) ? v : typeof v === 'string' ? [v] : []).filter((x): x is string => typeof x === 'string' && !!x);

export function exactModel(lib: Library, assets: Assets | undefined): Exact {
  const memo = new Map<string, Choice | null>();
  return (id, kind) => {
    const ck = `${kind}|${id}`;
    let c = memo.get(ck);
    if (c === undefined) memo.set(ck, (c = find(lib, assets?.get(id), id, kind)));
    return c && !lib.broken.has(c.key) ? c : null;
  };
}

function find(lib: Library, e: AssetEntry | undefined, id: string, kind: string): Choice | null {
  const size = e?.scale?.size_m;
  if (!e || id === kind || e.category !== 'furniture' || !Array.isArray(size) || size.length < 3 || !size.every((v) => v > 0)) return null;
  const x = e.extra ?? {};
  if (isArch(e)) {
    const a = lib.arch.find((q) => q.e.id === id);
    if (!a) return null;
    const [w, h, d] = a.size;
    return { key: lib.kitKey(a), e, turn: 0, repeat: 1, def: { seat: CATALOG[kind]?.seat, ghost: h < 0.25, size: [w, h, d] } };
  }
  const buildings = list(x.buildings), businesses = list(x.businesses);
  let c: Choice | null = null;
  if (buildings.length || businesses.length || list(x.local_kinds).length) {
    const rooms = list(x.rooms);
    const own = [...rooms, 'Foellinger Great Hall', 'Plesiosaur display', 'Shebik Family Reading Room', 'Ikenberry Dining Center'];
    const hit: Local[] = (lib.match.at({ building: buildings[0] ?? '', tenants: businesses, rooms, own }) ?? []).filter((l) => l.m.e.id === id);
    if (hit.length) c = lib.choose(kind, id, { local: hit });
  } else c = lib.choose(kind, id, {});
  if (!c || c.e.id !== id) return null;
  return { ...c, local: undefined, def: { ...c.def } };
}

export function pickFor(fallback: ModelOf, exact: Exact): ModelOf {
  const pick: ModelOf = (kind, src, r, vary) => {
    const p = r.src.space?.furniture?.find((q) => q.asset && (q.kind === src || itemKind(q.kind) === kind));
    return (p && exact(p.asset!, kind)) || fallback(kind, src, r, vary);
  };
  plain.set(pick, fallback); plain.set(exact, fallback);
  return pick;
}

export type Role = 'chair' | 'soft' | 'fixed' | 'booth' | 'table' | 'low' | 'desk' | 'gear' | 'front' | 'service' | 'wall' | 'hung' | 'flat' | 'ceiling' | 'top' | 'accent' | 'post';

const ROLES: Partial<Record<Role, string>> = {
  chair: 'chair office_chair stool',
  soft: 'armchair sofa bench salon_chair lounger',
  fixed: 'seat_row pew bleachers',
  booth: 'booth',
  table: 'table cafe_table high_table round_table conference_table reading_table',
  low: 'coffee_table',
  desk: 'student_desk desk',
  gear: 'cubicle stacks gondola display_table clothes_rack shelf rack crates machine server_rack workbench lab_bench prep_table exam_table treadmill exercise_bike squat_rack weight_bench parked_car partition pool_table ping_pong display_case statue easel parallel_bars beam vault hay_stack hot_tub lifeguard_chair',
  front: 'lectern instructor altar stage backdrop minbar_steps',
  service: 'reception counter serving_counter bar_counter',
  flat: 'rug mat yoga_mat bay crash_pad wrestling_mat putting_green prayer_rows',
  accent: 'plant lamp trash nightstand signboard',
  post: 'column pillar',
};
const ROLE = new Map<string, Role>(Object.entries(ROLES).flatMap(([r, ks]) => ks.split(' ').map((k): [string, Role] => [k, r as Role])));
export const FIELDS = new Set(['court', 'pool_basin', 'ice_surface', 'dasher_boards', 'hockey_goal', 'track_surface', 'net_court', 'sport_net', 'wall_court', 'wall_court_front', 'pitch', 'goalposts', 'play_goal', 'infield', 'cage_tunnel', 'backstop', 'ring_floor', 'ring_fence', 'bowling_pair', 'engine_truck', 'range_bay', 'golf_flag', 'starting_block']);

export function roleOf(kind: string, def: ItemDef): Role {
  if (def.hang) return 'ceiling';
  if (def.y !== undefined && def.y > 0.15) return kind === 'computer' || (!CATALOG[kind]?.y && def.y === 0.75 && def.size[2] > 0.2) ? 'top' : 'hung';
  const r = ROLE.get(kind);
  if (r) return r;
  if (def.size[1] < 0.12) return 'flat';
  if (kind === CUSTOM) return def.seat ? 'soft' : def.flush || def.run ? 'wall' : def.size[0] < 0.7 && def.size[2] < 0.7 ? 'accent' : 'gear';
  return 'wall';
}

export function seatsOf(kind: string, w: number, d: number, seat?: boolean) {
  switch (kind) {
    case 'sofa': case 'bench': return clamp(Math.round(w / 0.7), 1, 8);
    case 'seat_row': case 'pew': return Math.max(1, Math.round(w / 0.58));
    case 'bleachers': return Math.max(1, Math.round(w / 0.55)) * Math.max(1, Math.round(d / 0.7));
    case 'booth': return Math.max(w, d) > 1.6 ? 4 : Math.max(1, Math.round(w / 0.65));
    case 'cubicle': return 1;
    default: return seat ? 1 : 0;
  }
}

export interface Lot {
  id: number; kind: string; src: string; def: ItemDef; role: Role; model?: string; color?: number;
  w: number; h: number; d: number; seats: number;
  listed: boolean;
  count?: number;
  left: number; used: number;
  turn: number; surface: number;
  places?: number;
  ring?: number;
  nook?: { chair: [number, number]; top?: [number, number] };
}

const TURNED = new Set(['booth', 'weight_bench', 'ping_pong', 'pool_table']);

export class Stock {
  lots: Lot[] = [];
  private extra = new Map<string, Lot>();
  private o: FurnishOpts; private usual: FurnishOpts; private r: PRoom;
  constructor(o: FurnishOpts, r: PRoom, pieces: Piece[]) {
    this.o = o; this.r = r;
    const base = (o.modelOf && plain.get(o.modelOf)) ?? (o.exact && plain.get(o.exact));
    this.usual = base ? { ...o, modelOf: base } : o;
    for (const p of pieces) {
      const l = this.resolve(p);
      if (l) this.lots.push(l);
    }
  }

  private resolve(p: Piece): Lot | null {
    const src = vocab(p.kind), guess = knownKind(src);
    if (guess && FIELDS.has(guess)) return null;
    const asked = guess ?? itemKind(src), own = (p.asset && this.o.exact?.(p.asset, asked ?? CUSTOM)) as Got | null | undefined;
    if (own) {
      if (asked) return this.lot(asked, src, own, p);
      const named = knownKind(list(own.e?.extra?.engine_kinds)[0] ?? '') ?? knownKind(own.e?.subcategory ?? '');
      return this.lot(named ?? CUSTOM, src, (named && (this.o.exact?.(p.asset!, named) as Got | null)) || own, p);
    }
    const kind = guess ?? (this.o.knows?.(src, this.r) ? null : itemKind(src));
    if (!kind && !this.o.knows?.(src, this.r)) return null;
    if (kind && FIELDS.has(kind)) return null;
    const g = resolve(src, this.usual, this.r, kind);
    if (!kind && !g.model) return null;
    const m = (g.model ? this.usual.modelOf?.(g.kind, src, this.r, 0) : null) as Got | null;
    return this.lot(g.kind, src, m ?? null, p, g.def);
  }

  private lot(kind: string, src: string, m: Got | null, p: Piece | null, def0 = CATALOG[kind]): Lot {
    const def = m?.def ?? def0;
    let [w, h, d] = def.size;
    let turn = 0;
    const base = CATALOG[kind], x = m?.e?.extra ?? {};
    const anchors = Object.entries((x.anchors ?? {}) as Record<string, { position?: number[] }>);
    if (m && base && !m.turn && !def.parts) {
      const ratio = Math.log(w / d);
      if (TURNED.has(kind) && Math.abs(ratio) > 0.3 && ratio * Math.log(base.size[0] / base.size[2]) < 0) {
        [w, d] = [d, w]; turn = Math.PI / 2;
      } else if (kind === 'student_desk' || kind === 'desk') {
        const s = anchors.find(([k]) => /chair|seat/.test(k))?.[1]?.position;
        if (s ? s[2] > 0 : /\+Z/i.test(String(x.facing ?? ''))) turn = Math.PI;
      }
    }
    if (kind === 'student_desk' || kind === 'desk') turn = turn ? 0 : Math.PI;
    const declared = Number(x.seats) > 0 ? Number(x.seats) * (m?.repeat || 1) : 0, n = declared || anchors.filter(([k]) => /seat/.test(k)).length * (m?.repeat || 1);
    let role = roleOf(kind, def);
    const made = m?.e?.id ?? '';
    if (role === 'gear' && /speaker/.test(made)) role = 'accent';
    const one = role === 'chair' || kind === 'armchair' || kind === 'salon_chair';
    let seats = seatsOf(kind, w, d, def.seat);
    if (n && seats && !one && kind !== 'bleachers') seats = Math.min(n, 60);
    const s = Number(x.surface_height_m) || anchors.find(([k]) => /surface/.test(k))?.[1]?.position?.[1] || 0;
    const nookAt = (re: RegExp): [number, number] | undefined => { const q = anchors.find(([k]) => re.test(k))?.[1]?.position; return q && Number.isFinite(q[0]) && Number.isFinite(q[2]) ? [-q[0], -q[2]] : undefined; };
    const nook = kind === 'cubicle' && (!m || def.parts) ? { chair: nookAt(/chair|seat/) ?? [0, 0.2] as [number, number], top: m ? nookAt(/surface/) : undefined } : undefined;
    const sat = anchors.filter(([k, q]) => /chair|seat/.test(k) && Array.isArray(q?.position)).map(([, q]) => Math.hypot(q.position![0], q.position![2]));
    const ring = kind === 'round_table' && sat.length >= 4 ? clamp(sat.reduce((a, b) => a + b, 0) / sat.length, w / 2 + 0.1, w / 2 + 0.4) : undefined;
    return { nook, ring, id: p ? this.lots.length : 100 + this.extra.size, kind, src, def, role, model: m?.key, color: p?.color, w, h, d, seats, listed: !!p, count: p?.count, left: p?.count ?? Infinity, used: 0, turn, places: role === 'table' && declared ? declared : undefined, surface: s > 0.3 && s <= h + 0.01 ? s : h > 1.25 ? 0.75 : h };
  }

  get(kind: string): Lot {
    const own = this.lots.find((l) => l.kind === kind && l.left > 0);
    if (own) return own;
    return this.spare(kind);
  }
  spare(kind: string, src = kind): Lot {
    let l = this.extra.get(src);
    if (!l) {
      const k = CATALOG[kind] ? kind : null, g = resolve(src, this.usual, this.r, k);
      l = this.lot(g.kind, src, (g.model ? this.usual.modelOf?.(g.kind, src, this.r, 0) : null) as Got | null, null, g.def);
      const made = l.kind, like = this.lots.find((q) => q.kind === made);
      if (like && like.count === undefined) l = like;
      this.extra.set(src, l);
    }
    return l;
  }
  deckOf(id: string | undefined, h: number) {
    const m = (id && this.o.exact?.(id, 'stage')) as Got | null | undefined, x = m?.e?.extra ?? {};
    const top = Number(x.surface_height_m) || Object.entries((x.anchors ?? {}) as Record<string, { position?: number[] }>).find(([k]) => /perform|surface|stage/.test(k))?.[1]?.position?.[1];
    return m && top && top > 0 ? (Math.min(top, m.def.size[1]) * h) / m.def.size[1] : h;
  }
  of(...roles: Role[]) { return this.lots.filter((l) => roles.includes(l.role)); }
  has(kind: string) { return this.lots.some((l) => l.kind === kind); }
}

export function next(lots: Lot[], pending?: Map<Lot, number>): Lot | undefined {
  let best: Lot | undefined, bs = Infinity;
  for (const l of lots) {
    const p = pending?.get(l) ?? 0;
    if (l.left - p <= 0) continue;
    const s = (l.used + p) / (l.count ?? 4);
    if (s < bs - 1e-9) { bs = s; best = l; }
  }
  return best;
}
