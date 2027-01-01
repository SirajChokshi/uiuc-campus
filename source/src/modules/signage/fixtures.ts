import type { AssetEntry } from '../../core/assets.ts';
import type { Prop, XZ } from '../../core/data.ts';
import { yawForward, yawFromDir } from '../../core/geo.ts';
import { findBrand, normalize } from './brands.ts';
import { mountSize, turnPanes } from './kit/authored.ts';
import { bestBoard, parseBoard } from './kit/board.ts';
import { fitKit, isPart, lookOf, ownStripe, striped, num, PART_ALIAS, parseKit, parseLights, parseScope, parseTints, scoped, shift, slideTo, strs, vec, type Colors, type Fit, type Kit, type Margins, type Slide, type Light, type PartType, type Scope, type Tints } from './kit/spec.ts';
import { courseFit, showcase } from './kit/showcase.ts';
import { detached, overlaps, rebuilt, retired, takenBy } from './kit/rebuilt.ts';
import type { Frontage } from './layout.ts';
import { withoutSuperseded, outsideShowcase } from './kit/revised-kit.ts';
import { nameHost } from './storefronts/fleurish.ts';
import { classify, overridden, type AwningKind, type Style } from './style.ts';
import { clamp } from './util.ts';
import { overSideWindow } from './storefronts/rons-side-sign.ts';

export const FIXTURES = {
  awning: 'wall', awning_slope: 'wall', awning_round: 'wall', awning_stripe: 'wall', awning_open: 'wall', canopy: 'wall',
  marquee: 'wall', fascia_sign: 'wall', blade_sign: 'wall', barber_pole: 'wall', wall_lamp: 'wall',
  patio_rail: 'ground', patio_set: 'ground', patio_set_umbrella: 'ground', picnic_table: 'ground', sandwich_board: 'ground', planter: 'ground',
  monument_sign: 'ground', pylon_sign: 'ground',
  display_rack: 'ground', bench: 'ground', patio_heater: 'ground', bike_rack: 'ground', trash_can: 'ground', bollard: 'ground',
  entrance: 'wall', custom: 'ground',
  window_bay: 'wall', transom: 'wall', door: 'wall', double_door: 'wall', bulkhead: 'wall', sill: 'wall', pier: 'wall', blank_bay: 'wall', fascia_band: 'wall', cornice: 'wall', storefront: 'wall',
} as const;
export type FixtureType = keyof typeof FIXTURES;
type V3 = [number, number, number];

const ALIAS: Record<string, FixtureType> = {
  ...PART_ALIAS,
  awning_shed: 'awning_slope', awning_dome: 'awning_round', awning_striped: 'awning_stripe', awning_flat: 'canopy', marquee_sign: 'marquee',
  fascia: 'fascia_sign', wall_sign: 'fascia_sign', projecting_sign: 'blade_sign', a_frame: 'sandwich_board', railing: 'patio_rail', fence: 'patio_rail',
  patio_fence: 'patio_rail', patio_table: 'patio_set', pole_sign: 'pylon_sign',
  entry: 'entrance', portico: 'entrance', portal: 'entrance', entrance_surround: 'entrance',
};
export const EXTRAS: FixtureType[] = ['display_rack', 'bench', 'patio_heater', 'bike_rack', 'trash_can', 'bollard'];
export const AWNING_TYPE: Record<Exclude<AwningKind, 'none'>, FixtureType[]> = {
  shed: ['awning_slope', 'awning'], dome: ['awning_round', 'awning'], striped: ['awning_stripe', 'awning'], open: ['awning_open', 'awning'], canopy: ['canopy'],
};
const AS_AWNING: Partial<Record<FixtureType, AwningKind>> = { awning: 'shed', awning_slope: 'shed', awning_round: 'dome', awning_stripe: 'striped', awning_open: 'open', canopy: 'canopy' };

export function slotOf(t: FixtureType): string {
  if (AS_AWNING[t] || t === 'entrance') return 'awning';
  if (t === 'marquee' || t === 'fascia_sign') return 'fascia';
  if (t === 'patio_set' || t === 'patio_set_umbrella' || t === 'picnic_table') return 'seating';
  if (t === 'monument_sign' || t === 'pylon_sign') return 'post';
  return t;
}
const SIGNED = new Set(['fascia', 'blade_sign', 'post', 'sandwich_board']);
const kept = (t: FixtureType, lod: number) => !lod || isPart(t) || slotOf(t) === 'fascia' || slotOf(t) === 'post';

export interface Face { center: V3; size: [number, number]; yaw: number; tilt: number; round: boolean; bare?: boolean }
interface Placement { business_id?: string; prop_id?: string; at?: XZ; yaw?: number; y?: number; y_offset?: number }
type Shape = 'rect' | 'round' | 'tall';
export interface Box { c: V3; s: V3 }

export interface Fixture {
  id: string; type: FixtureType; entry: AssetEntry; wall: boolean;
  min: V3; max: V3;
  module?: number; cats: { key: string; kind?: string }[]; brands: string[]; faces: Face[]; count: number;
  oneOff: boolean; placements: Placement[];
  board?: Margins;
  slots: string[];
  portal: boolean;
  partial: boolean;
  feats: string[];
  shape?: Shape;
  tinted?: boolean;
  scope: Scope; kit?: Kit; tints: Tints; pivot: V3; lights: Light[]; glow: string[];
  boxes?: Box[];
  nodeFaces?: boolean;
}
export const widthOf = (f: Fixture) => f.max[0] - f.min[0];
export const heightOf = (f: Fixture) => f.max[1];
export const depthOf = (f: Fixture) => (f.wall ? -f.min[2] : f.max[2] - f.min[2]);

export interface Spot { fx: Fixture; x: number; y: number; z: number; yaw: number; scale: V3; tint?: string; colors?: Colors; owner: number; far: boolean; slide?: Slide }
export interface Pin { fx: Fixture; at?: XZ; yaw?: number; y?: number; lift?: number }
export interface Kin { fx: Fixture; slots: string[] }

export const strung = (st: Style) => st.kind === 'bar' || [...(st.extras ?? [])].some((e) => /string_light/.test(e));

const BUDGET = [{ copies: 120, tris: 120_000, models: 14, each: 2500 }, { copies: 40, tris: 12_000, models: 6, each: 0 }];
const MASONRY = new Set<PartType>(['pier', 'blank_bay', 'bulkhead', 'fascia_band', 'sill', 'cornice']);
const HIFI_BUDGET = [{ copies: 220, tris: 160_000, models: 24, each: 2500 }, { copies: 60, tris: 30_000, models: 10, each: 0 }];
export const limits = (lod: number, hifi = false) => (hifi ? HIFI_BUDGET : BUDGET)[lod ? 1 : 0];
export const ONE_OFF_TRIS = [20_000, 3000];
export const KIT_BUDGET = [{ copies: 2500, tris: 160_000, models: 90 }, { copies: 1500, tris: 60_000, models: 40 }];

const SAME: Record<string, string> = { retail: 'store', services: 'service', healthcare: 'health', fastfood: 'fast food', gym: 'fitness' };
const catKey = (s: string) => { const k = normalize(s.replace(/^(shop|amenity)[=:]/, '')); return SAME[k] ?? k; };

export function modules(len: number, w: number, modular = true) {
  const n = !modular && len < w * 1.7 ? 1 : Math.max(1, Math.round(len / w)), each = len / n;
  return { at: Array.from({ length: n }, (_, i) => (i + 0.5) * each), k: each / w };
}

export function railRun(len: number, w: number, modular = true, loose = 0.25) {
  let best = { ...modules(len, w, modular), trim: 0 };
  const n0 = best.at.length;
  for (const n of modular ? [n0 - 1, n0, n0 + 1] : [n0]) {
    if (n < 1) continue;
    const trim = clamp(len - n * w, -0.1, loose), each = (len - trim) / n;
    if (Math.abs(Math.log(each / w)) < Math.abs(Math.log(best.k)) - 1e-6) best = { at: Array.from({ length: n }, (_, i) => (i + 0.5) * each), k: each / w, trim };
  }
  return best;
}

export function levelFor(e: AssetEntry, cap: number): number {
  const l = (Array.isArray(e.lods) ? e.lods : []).filter((q) => q?.path);
  return (l.find((q) => (q.triangles ?? 0) <= cap) ?? l[l.length - 1])?.level ?? 0;
}

type Collider = NonNullable<AssetEntry['collider']> & { parts?: Collider[] };
export function boxesOf(f: Fixture): Box[] {
  const c = f.entry.collider as Collider | undefined;
  if (f.boxes?.length) return f.boxes;
  if (f.kit && (f.kit.type !== 'storefront' || !c)) return [];
  if (!c) return f.wall || heightOf(f) < 0.5 ? [] : [{ c: f.min.map((m, i) => (m + f.max[i]) / 2) as V3, s: f.min.map((m, i) => f.max[i] - m) as V3 }];
  return (c.type === 'compound' ? (Array.isArray(c.parts) ? c.parts : []) : [c]).flatMap((p): Box[] => {
    const s = p?.type === 'box' && vec(p.size, 3) ? p.size : (p?.type === 'cylinder' || p?.type === 'capsule') && p.radius! > 0 && p.height! > 0 ? ([p.radius! * 2, p.height!, p.radius! * 2] as V3) : undefined;
    return s && s.every((v) => v > 0.01) ? [{ c: shift(vec(p.center, 3) ? p.center : [0, s[1] / 2, 0], f.pivot), s }] : [];
  });
}

function brandMatches(k: string, brand: string, name: string) {
  if (brand ? ` ${brand} `.includes(` ${k} `) : name === k || (k.includes(' ') && name.startsWith(`${k} `))) return true;
  const a = findBrand(k, '');
  return !!a && a === findBrand(brand || undefined, name);
}

type Choice = { fx: Fixture; rank: number; boards?: Fixture[] };
const BRAND = 20;
const handPainted = (f: Frontage) => overridden(f.business, 'detail.awningColor') || overridden(f.business, 'awningColor') || (overridden(f.business, 'awning') && f.detail.awningColor !== undefined);

export class Fixtures {
  readonly all: Fixture[] = [];
  readonly pins = new Map<Frontage, Pin[]>();
  readonly loose = new Set<Frontage>();
  readonly exact: Frontage[];
  readonly kin = new Map<Frontage, Kin[]>();
  private shared = new Map<FixtureType, Fixture[]>();
  private cache = new Map<Frontage, Map<FixtureType, Choice>>();
  private kits = new Map<Frontage, { family: string; list: Map<PartType, Choice[]> }>();

  constructor(entries: Iterable<AssetEntry>, fronts: Frontage[] = [], props: Prop[] = [], ground: (x: number, z: number) => number = () => 0) {
    this.exact = fronts.filter((f) => f.detail?.exactBays);
    const parsed: Fixture[] = [];
    for (const e of withoutSuperseded(entries)) { const fx = parse(e); if (fx) parsed.push(fx); }
    const gone = retired(parsed);
    this.off = detached(parsed);
    for (const fx of parsed) {
      if (gone.has(fx.id)) continue;
      this.all.push(fx);
      if (!fx.oneOff || fx.kit) this.shared.set(fx.type, [...(this.shared.get(fx.type) ?? []), fx]);
    }
    if (!this.all.length || !fronts.length) return;
    const byId = new Map<string, Frontage[]>(), byProp = new Map(props.map((p) => [p?.id, p]));
    for (const f of fronts) byId.set(f.id, [...(byId.get(f.id) ?? []), f]);
    for (const fx of this.all) for (const p of fx.placements) {
      if (this.off(fx.id, p.business_id)) continue;
      const q = p.prop_id ? byProp.get(p.prop_id) : undefined, at = vec(p.at, 2) ? p.at : vec(q?.at, 2) ? q!.at : undefined;
      const pin: Pin = { fx, at, yaw: num(p.yaw) ?? num(q?.yaw), y: num(p.y), lift: num(p.y_offset) };
      const own = byId.get(p.business_id ?? '') ?? [];
      let host = nameHost(own, pin, nearest(own, pin));
      if (host && skipped(host, fx)) continue;
      if (!host && at) {
        const some = fronts[0], yaw = (pin.yaw ??= 0), [nx, nz] = yawForward(yaw), y = ground(at[0], at[1]);
        host = {
          id: fx.id, business: { id: fx.id, name: '', category: '', at, provenance: { status: 'inferred', sources: [] } }, style: some.style, hours: some.hours, mode: 'kiosk',
          ox: at[0], oz: at[1], tx: nz, tz: -nx, nx, nz, width: 0, y, lowY: y, top: 0, door: -1, yaw, clear: 0, abutL: false, abutR: false, nearby: [], index: -1, detail: {},
        };
        this.loose.add(host);
      }
      if (host) this.pins.set(host, [...(this.pins.get(host) ?? []), pin]);
    }
    overSideWindow(this.pins);
    for (const f of fronts) if (f.ctl?.deferred) for (const g of byId.get(f.id)!) for (const p of this.pins.get(g) ?? []) if (!(p.fx.kit && p.fx.kit.type !== 'storefront') && (p.fx.wall || slotOf(p.fx.type) === 'post' || held(g, p).slots.some((s) => SIGNED.has(s)))) this.kin.set(f, [...(this.kin.get(f) ?? []), { fx: p.fx, slots: ['fascia'] }]);
    for (const [f, pins] of this.pins) for (const g of byId.get(f.id) ?? []) if (g !== f && !g.ctl?.mounted && !this.loose.has(f)) for (const p of pins) {
      if (f.side && slotOf(p.fx.type) === 'fascia' && (g.mode === 'full' || g.mode === 'office')) continue;
      if (p.fx.kit && !(p.fx.kit.type === 'storefront' && p.fx.entry.extra?.replaces && !rebuilt(p.fx.entry))) continue;
      const slots = (held(f, p).slots).filter((s) => SIGNED.has(s) && s !== 'sandwich_board');
      if (slots.length) this.kin.set(g, [...(this.kin.get(g) ?? []), { fx: p.fx, slots }]);
    }
    this.unlist(fronts);
    if (this.all.some((f) => !f.oneOff && f.brands.length)) for (const f of fronts) if (!f.side && (f.mode === 'full' || f.mode === 'office')) this.outfit(f);
  }

  private off: (id: string, business: string | undefined) => boolean;
  private taken?: ReturnType<typeof takenBy>;
  crowded(s: Spot) { return overlaps((this.taken ??= takenBy(this.pins)), s); }

  namers(f: Frontage): Fixture[] {
    return [...(this.pins.get(f) ?? []).filter((p) => held(f, p).slots.some((s) => SIGNED.has(s))).map((p) => p.fx), ...(this.kin.get(f) ?? []).map((k) => k.fx)];
  }

  private unlist(fronts: Frontage[]) {
    const boards = new Map<string, Frontage[]>();
    for (const f of fronts) if (f.mode === 'directory') { const k = `${f.building?.id}|${f.ox}|${f.oz}`; boards.set(k, [...(boards.get(k) ?? []), f]); }
    for (const l of boards.values()) {
      const gone = l.filter((f) => this.namers(f).length);
      if (!gone.length || gone.length === l.length) continue;
      l.sort((a, b) => a.y - b.y);
      const { y, lowY } = l[0];
      [...l.filter((f) => !gone.includes(f)), ...gone].forEach((f, i) => { f.y = y + f.top * i; f.lowY = i ? f.y : lowY; });
    }
  }

  private outfit(f: Frontage) {
    const st: Style = { ...f.style }, b = f.business, d = f.detail;
    const m = this.matches(f);
    for (const [t, { rank }] of m) {
      if (rank < BRAND) continue;
      const aw = AS_AWNING[t];
      if (aw && d.awning === undefined && !overridden(b, 'awning')) st.awning = t === 'awning' && st.awning !== 'none' && st.awning !== 'canopy' ? st.awning : aw;
      if (t === 'blade_sign' && st.blade === 'none' && b.sign?.blade !== false && d.blade === undefined) st.blade = m.get(t)!.fx.shape ?? 'rect';
      if (t === 'sandwich_board' && d.board !== false) st.board = true;
      if (t === 'planter') st.planters = true;
    }
    f.style = st;
  }

  private matches(f: Frontage) {
    let m = this.cache.get(f);
    if (m) return m;
    this.cache.set(f, (m = new Map()));
    const b = f.business, d = f.detail, kind = f.style.kind, brand = normalize(String(b.brand ?? '')), name = normalize(String(b.name ?? ''));
    const keys = (l: unknown[]) => l.filter((c): c is string => typeof c === 'string').map(catKey);
    const fine = keys([d.subcat, d.layout]), broad = keys([b.category, d.cat]);
    const pinned = (this.pins.get(f) ?? []).map((p) => p.fx), look = lookOf(f);
    const parts = new Map<PartType, Choice[]>(), families = new Map<string, number>();
    const reworded = overridden(b, 'name') || (overridden(b, 'sign.text') && ![name, brand].includes(normalize(String(b.sign?.text ?? ''))));
    for (const [t, list] of this.shared) {
      let rank = 0, ties: Fixture[] = [];
      for (const fx of list) {
        if (fx.oneOff) { if (pinned.includes(fx) && fx.kit!.type !== 'storefront') parts.set(fx.kit!.type, [...(parts.get(fx.kit!.type) ?? []), { fx, rank: 100 }]); continue; }
        if ((reworded && (SIGNED.has(slotOf(t)) || fx.slots.includes('fascia')) && !fx.faces.length) || skipped(f, fx) || this.off(fx.id, f.id) || outsideShowcase(fx.id, f)) continue;
        const sc = scoped(fx.scope, f);
        if (!sc || (fx.scope.styles.length && !fx.scope.styles.includes(look))) continue;
        let r = fx.brands.length ? (fx.brands.some((k) => brandMatches(k, brand, name)) ? BRAND : 0)
          : fx.cats.length ? Math.max(...fx.cats.map((c) => (c.key === catKey(kind) || fine.includes(c.key) ? 4 : broad.includes(c.key) ? 3 : c.kind === kind ? 2 : 0)))
          : EXTRAS.includes(t) && !fx.feats.length && !fx.scope.area && sc < 2 ? 0 : 1;
        if (sc > 1) r += BRAND + 4 * sc;
        if (!r || (r < BRAND && !(r = fit(fx, f, r)))) continue;
        if (fx.scope.hifi) r += 0.5 + fx.scope.priority + (fx.scope.styles.length ? 0.5 : 0) + (fx.scope.arch.length || fx.scope.area ? 0.3 : 0);
        if (fx.kit) {
          parts.set(fx.kit.type, [...(parts.get(fx.kit.type) ?? []), { fx, rank: r }]);
          if (fx.kit.family && fx.kit.type !== 'storefront') families.set(fx.kit.family, Math.max(families.get(fx.kit.family) ?? 0, r));
          continue;
        }
        if (r < rank) continue;
        if (r > rank) { rank = r; ties = []; }
        ties.push(fx);
      }
      if (ties.length) m.set(t, { fx: ties[(f.style.seed >>> 3) % ties.length], rank, ...(ties.length > 1 && ties.every((q) => q.board) && { boards: ties }) });
    }
    if (parts.size) {
      const top = Math.max(0, ...families.values()), best = [...families].filter(([, r]) => r >= top - 1e-6).map(([k]) => k).sort();
      const family = best[(f.style.seed >>> 17) % best.length] ?? '';
      for (const [t, l] of parts) { const own = l.filter((c) => t === 'storefront' || c.rank >= 100 || !c.fx.kit!.family || c.fx.kit!.family === family); parts.set(t, own.some((c) => c.fx.kit!.family) || MASONRY.has(t) || t === 'storefront' ? own : l.map((c) => ({ fx: c.fx, rank: c.rank - 2 }))); }
      this.kits.set(f, { family, list: parts });
    }
    return m;
  }

  board(f: Frontage, fx: Fixture, w: number, h: number) { const l = fx.board && this.matches(f).get(fx.type)?.boards; return (l && bestBoard(l, w, h)) || fx; }

  kitted(f: Frontage) { if (!this.shared.size || this.loose.has(f)) return false; this.matches(f); return this.kits.has(f) || !!this.pins.get(f)?.some((p) => p.fx.kit); }

  part(f: Frontage, t: PartType, w: number, h: number, o: { course?: number; words?: string[]; fixed?: boolean; transom?: boolean; bar?: number; ok: (fx: Fixture, fit: Fit) => boolean }): { fx: Fixture; fit: Fit } | undefined {
    if (!this.kitted(f)) return;
    let best: { fx: Fixture; fit: Fit } | undefined, top = -Infinity;
    const offered = this.kits.get(f)?.list.get(t) ?? [], aligned = o.course !== undefined && offered.some((c) => showcase(c.fx.entry));
    offered.forEach(({ fx, rank }, i) => {
      const k = fx.kit!;
      if (o.words && rank < 100) {
        const met = k.materials.some((q) => o.words!.includes(q));
        if (k.materials.length ? !met && (rank < BRAND || (k.strict && rank < 100)) : o.fixed && rank < BRAND && !fx.tinted && !fx.tints.named) return;
        if (met) rank += MASONRY.has(t) ? 1.1 : 0.4;
        if (met && o.words![1] && k.materials.includes(o.words![1])) rank += 0.1;
      }
      if (k.transom !== undefined && k.transom === o.transom) rank += 0.6;
      const fit = fitKit(k, w, h, rank >= 100);
      if (!fit) return;
      if (aligned) rank += courseFit(t, k, fit.sy, o.course);
      if (k.slide && o.bar !== undefined) { fit.slide = slideTo(k, fit.sy, o.bar); fit.err = fit.err * 0.5 + Math.abs(fit.slide![1] - o.bar); }
      const score = (k.family ? 0.2 : 0) + rank - Math.round(fit.err * 12) / 12 - (((i * 7 + (f.style.seed >>> 5)) % 5) / 200);
      if (score > top && o.ok(fx, fit)) { top = score; best = { fx, fit }; }
    });
    return best;
  }

  pick(f: Frontage, types: FixtureType[], lod = 0, shape?: Shape): Fixture | undefined {
    if (!this.shared.size || this.loose.has(f)) return;
    const m = this.matches(f), aw = f.style.awning;
    let best: Choice | undefined;
    for (const t of types) {
      const c = m.get(t);
      if (!c || !kept(t, lod) || (best && c.rank <= best.rank)) continue;
      if (shape && c.rank < BRAND && (shape === 'tall' || f.style.bladeSet) && (c.fx.shape ?? 'rect') !== shape) continue;
      if (slotOf(t) === 'awning') {
        if (c.fx.tinted === false && handPainted(f)) continue;
        if (aw === 'striped' && ownStripe(f.style.stripe) && !striped(c.fx.tints)) continue;
        if (t === 'awning' && (aw === 'dome' || aw === 'striped') && (c.rank < BRAND || overridden(f.business, 'awning') || overridden(f.business, 'detail.awning'))) continue;
      }
      best = c;
    }
    return best?.fx;
  }

  uses(f: Frontage, lod: number): Set<Fixture> {
    const out = new Set([...(this.pins.get(f) ?? []), ...(this.kin.get(f) ?? [])].map((p) => p.fx)), st = f.style;
    if (!this.shared.size || this.loose.has(f)) return out;
    const shop = f.mode === 'full' || f.mode === 'office';
    if (shop && f.style.scene !== 'garage' && this.kitted(f)) for (const l of this.kits.get(f)?.list.values() ?? []) for (const c of l) out.add(c.fx);
    for (const [t, { fx, ...m }] of this.matches(f)) {
      const s = slotOf(t);
      if (!kept(t, lod)) continue;
      const may = s === 'post' ? !!f.post || (f.mode === 'kiosk' && !f.truck && f.width < 3.3)
        : t === 'fascia_sign' ? shop || f.mode === 'wall'
        : t === 'sandwich_board' ? st.board && (shop || !!f.truck)
        : !shop ? false
        : s === 'awning' ? st.awning !== 'none' && AWNING_TYPE[st.awning].includes(t)
        : t === 'marquee' ? st.sign === 'marquee'
        : t === 'blade_sign' ? st.blade !== 'none' || (st.sign === 'marquee' && st.bladeSet !== false)
        : t === 'wall_lamp' ? (st.sign !== 'lightbox' || !!st.extras?.has('gooseneck')) && st.sign !== 'marquee'
        : f.door < 0 ? false
        : t === 'barber_pole' ? st.scene === 'barber' || [...(st.extras ?? [])].some((e) => /barber_pole/.test(e))
        : t === 'planter' ? st.planters
        : s === 'seating' || t === 'patio_rail' || t === 'patio_heater' ? st.patio : true;
      if (may) { out.add(fx); for (const b of m.boards ?? []) out.add(b); }
    }
    return out;
  }
}

function fit(fx: Fixture, f: Frontage, r: number) {
  const st = f.style;
  if (fx.feats.length) {
    const said = fx.feats.some((k) => st.extras?.has(k));
    return said ? r + 5 : fx.feats.includes('string_lights') && strung(st) ? r + 4 : 0;
  }
  if (fx.shape) {
    const want = st.blade === 'round' || (st.blade === 'tall' && f.top > 5.2) ? st.blade : 'rect';
    if (fx.shape === want) return r + 4;
    if (fx.shape === 'tall' || (st.bladeSet && (fx.shape !== 'rect' || want !== 'tall'))) return 0;
  }
  return r;
}

function skipped(f: Frontage, fx: Fixture) {
  if (f.claimed) return true;
  const v = f.detail?.skipFixtures;
  if (v === true) return !rebuilt(fx.entry);
  if (!v) return false;
  return (Array.isArray(v) ? v : [v]).some((s) => typeof s === 'string' && (s === fx.id || typeOf(s) === fx.type));
}

export function held(f: Frontage, p: Pin): { slots: string[]; u?: number; d?: number; a?: number; snapped?: boolean } {
  const { fx } = p, slots = fx.slots;
  if (!p.at) return { slots };
  const dx = p.at[0] - f.ox, dz = p.at[1] - f.oz, u = dx * f.tx + dz * f.tz, d = dx * f.nx + dz * f.nz;
  const t = p.yaw === undefined ? 0 : yawFromDir(f.nx, f.nz) - p.yaw, a = Math.atan2(Math.sin(t), Math.cos(t));
  const mount = fx.wall && f.mode !== 'kiosk' && f.mode !== 'directory';
  if (mount && Math.abs(a) < 0.45 && u > -3 && u < f.width + 3 && d > (p.yaw !== undefined ? -30 : -6) && d < 5) return { slots, u, d, a, snapped: true };
  const near = Math.hypot(u - clamp(u, 0, f.width), d) < 15 && (fx.wall || (p.y ?? 0) < 2.5);
  return { slots: near ? slots : slots.filter((s) => SIGNED.has(s)), u, d, a };
}

function nearest(list: Frontage[], p: Pin): Frontage | undefined {
  const main = list.find((f) => !f.side) ?? list[0];
  if (list.length < 2 || !p.at) return main;
  const dir = p.yaw !== undefined && p.fx.wall ? yawForward(p.yaw) : undefined, [x, z] = p.at;
  const score = (f: Frontage) => {
    const u = (x - f.ox) * f.tx + (z - f.oz) * f.tz, d = (x - f.ox) * f.nx + (z - f.oz) * f.nz;
    return Math.hypot(u - clamp(u, 0, f.width), d) + (dir ? (1 - dir[0] * f.nx - dir[1] * f.nz) * 8 : 0);
  };
  return list.reduce((a, b) => (score(b) < score(a) - 0.5 ? b : a), main);
}

const typeOf = (v: unknown): FixtureType | undefined => {
  const raw = String(v ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  return Object.hasOwn(FIXTURES, raw) ? (raw as FixtureType) : Object.hasOwn(ALIAS, raw) ? ALIAS[raw] : undefined;
};

function parse(e: AssetEntry): Fixture | undefined {
  const x = (e?.extra?.storefront ?? (e?.category === 'storefronts' && typeOf(e.subcategory) ? { type: e.subcategory } : undefined)) as Record<string, unknown> | undefined;
  if (!x || typeof x !== 'object' || typeof e.path !== 'string' || !e.path || e.category === 'audio' || e.category === 'materials') return;
  const type = typeOf(x.type) ?? (e.category === 'storefronts' && x.type === undefined ? typeOf(e.subcategory) : undefined);
  const list = e.extra?.placements, placements = (Array.isArray(list) ? (list as Placement[]) : []).filter((p) => p && typeof p === 'object');
  const oneOff = placements.length > 0;
  if (!oneOff && (!type || type === 'custom' || type === 'entrance')) return;
  const t = type ?? 'custom', module = num(x.modular_width_m)! >= 0.2 ? num(x.modular_width_m) : undefined;
  const [w, h, d] = (oneOff && mountSize(x)) || (vec(e.scale?.size_m, 3) && e.scale!.size_m!.every((v) => v > 0) ? e.scale!.size_m! : [module ?? 1, 1, 0.6]);
  const origin = e.scale?.origin, part = isPart(t), wall = part || (typeof origin === 'string' ? /wall/.test(origin) : FIXTURES[t] === 'wall');
  const pivot: V3 = vec(x.pivot, 3) ? [x.pivot[0], x.pivot[1], x.pivot[2]] : [0, 0, 0];
  const sf = x.sign_faces ?? x.sign_face;
  const faces = ((Array.isArray(sf) ? sf : sf ? [sf] : []) as Partial<Face>[]).filter((q) => q && vec(q.center, 3) && vec(q.size, 2) && q.size[0] > 0.05 && q.size[1] > 0.05)
    .map((q): Face => ({ center: pivot.some(Boolean) ? shift(q.center!, pivot) : q.center!, size: q.size!, yaw: num(q.yaw) ?? 0, tilt: clamp(num(q.tilt) ?? 0, -1.2, 1.2), round: q.round === true, ...(q.bare === true && { bare: true }) }));
  const nodeFaces = !faces.length && (strs(e.nodes).some((n) => /^sign_face/.test(n)) || x.sign_face === true || x.sign_faces === true);
  const brands = strs(x.brands).map(normalize).filter(Boolean), given = strs(x.business_categories);
  const cats = given.some((c) => /^(\*|all|any)$/i.test(c.trim())) ? [] : given.map((c) => { const kind = classify(c, ''); return { key: catKey(c), kind: kind === 'store' ? undefined : kind }; });
  if (!oneOff && (wall !== (FIXTURES[t] === 'wall') || (SIGNED.has(slotOf(t)) && !faces.length && !nodeFaces && !brands.length))) return;
  const own = slotOf(t), tags = strs(e.tags).map((s) => s.toLowerCase());
  const word = String(x.variant ?? '').toLowerCase();
  const grounded = own === 'awning' && !module && wall && (t === 'entrance' || (h > 3 && placements.some((p) => (num(p.y) ?? 0) < 1)));
  const lettered = !!(e.license as { trademark_note?: unknown } | undefined)?.trademark_note || faces.length > 0 || tags.some((s) => /^(sign|lettered|lettering|letters|letterboard|wordmark)$/.test(s));
  const more = t === 'storefront' ? [...strs(x.replaces).flatMap((s) => { const k = typeOf(s); return k && !isPart(k) ? [slotOf(k)] : []; }),
    ...(!(Array.isArray(x.replaces) || typeof x.replaces === 'string') && !faces.length && !nodeFaces && (oneOff ? lettered : brands.length) ? ['fascia'] : [])]
    : !oneOff ? [] : Array.isArray(x.replaces) || typeof x.replaces === 'string' ? strs(x.replaces).flatMap((s) => { const k = typeOf(s); return k ? [slotOf(k)] : []; })
    : own === 'awning' && lettered ? ['fascia'] : [];
  const cover = x.coverage;
  let feats = strs(x.features).map((s) => s.trim().toLowerCase());
  if (!feats.length && t === 'patio_rail' && /string|lights/.test(word)) feats = ['string_lights'];
  const q = faces[0];
  const shape: Shape | undefined = t !== 'blade_sign' ? undefined : /round|circle|disc/.test(word) ? 'round' : /tall|vertical/.test(word) ? 'tall' : /rect|square/.test(word) ? 'rect'
    : q ? (q.round ? 'round' : q.size[1] > q.size[0] * 2 ? 'tall' : 'rect') : undefined;
  return {
    slots: [...new Set([own, ...more])],
    portal: grounded, partial: oneOff && own === 'awning' && (cover === 'local' || (cover !== 'front' && grounded)), feats, shape,
    id: e.id, type: t, entry: e, wall, min: [-w / 2, 0, wall ? -d : -d / 2], max: [w / 2, h, wall ? 0 : d / 2],
    ...(t === 'fascia_sign' && !oneOff && e.extra?.hifi ? { board: parseBoard(x, w, h) } : {}),
    scope: parseScope(e, x), kit: part ? turnPanes(parseKit(t, x, module ?? w, h, pivot, oneOff), x) : undefined, tints: parseTints(x.tint), pivot,
    lights: oneOff ? parseLights(x.lights, pivot) : [], glow: t === 'storefront' && e.extra?.replaces && !rebuilt(e) ? strs(x.emissive_materials) : [...strs(e.extra?.emissive_materials), ...strs(x.emissive_materials)], nodeFaces,
    module, cats, brands, faces, oneOff, placements, count: clamp(Math.round(num(x.count) ?? (t === 'bollard' ? 3 : 1)), 1, 8),
  };
}
