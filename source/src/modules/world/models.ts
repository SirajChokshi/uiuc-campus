import type { AssetEntry } from '../../core/assets.ts';
import type { Bounds, Prop } from '../../core/data.ts';
import type { PropAnchor } from './api.ts';
import { frontsTake } from '../signage/kit/front-sites.ts';
import { Rules, rulesOf, type Form, type Role as Whole, type Rule } from './gis.ts';
import { treatmentsOf, type Grounds } from './grounds.ts';
import { kindOf, type Barrier, type Hardware, type Item, type Kind, type Site } from './props.ts';
import { lampHeight } from './survey.ts';
import { pinOf } from './band-tower-approach.ts';
import { STUFF_TAGS, bulbOf, capacityOf, colorName, finishOf, fixturesOf, isBackless, isShare, isWave, paintOf, stuffOf, surveyed, vivid, yes, type Finish } from './traits.ts';
import { clamp, hash2, hashStr } from './util.ts';

const has = (e: AssetEntry, ...tags: string[]) => tags.some((t) => e.tags?.includes(t));
export const height = (e: AssetEntry) => e.scale?.size_m?.[1] ?? 4;
const face = (e: AssetEntry) => e.extra?.sign_face as { material?: string; materials?: string[]; default_text?: string; always_on?: boolean; background?: string; text_color?: string; size_m?: number[] } | undefined;

const spotOf = (e: AssetEntry) => {
  const p = e.extra?.placement as { at?: [number, number]; yaw?: number } | string | undefined;
  return typeof p === 'object' && Array.isArray(p?.at) ? p : undefined;
};
export const blankFace = (e: AssetEntry) => {
  const f = face(e);
  return f && (f.default_text || e.subcategory === 'street_sign') ? f.materials ?? [f.material ?? 'sign_face'] : undefined;
};
export const faceColors = (e: AssetEntry) => `${face(e)?.background ?? '#13294b'}${face(e)?.text_color ?? '#ffffff'}`;
export const plateKind = (e: AssetEntry) => {
  const s = face(e)?.size_m;
  return Array.isArray(s) && s[0] > 0 && s[1] > 0 ? `plate${Math.round(clamp(344 / (s[0] / s[1]), 86, 344))}` : 'plate';
};
export const alwaysLit = (e: AssetEntry, mat: string) => /emergency|beacon/.test(`${e.subcategory} ${mat}`) || (!!face(e)?.always_on && !!face(e)!.materials?.includes(mat));

type Role = [subs: string[], fits?: (e: AssetEntry) => boolean];
const ROLES: Record<string, Role> = {
  lamp: [['streetlight', 'street_light', 'street_lamp', 'lamp'], (e) => height(e) >= 5.5 || declares(e, 'streetlight')],
  post_lamp: [['post_lamp', 'path_light', 'lamp_post', 'lamp'], (e) => height(e) < 5.5],
  lot_lamp: [['lot_light', 'area_light']], floodlight: [['floodlight', 'light_mast', 'stadium_light']],
  bench: [['bench']], hydrant: [['hydrant', 'fire_hydrant']], emergency_phone: [['emergency_phone']],
  bike_rack: [['bike_rack'], (e) => !has(e, 'bikeshare', 'bike_share')], bike_share: [['bike_share', 'bike_rack'], (e) => has(e, 'bikeshare', 'bike_share')],
  bike_shelter: [['bike_shelter', 'shelter'], (e) => has(e, 'bike', 'bicycle')],
  stop_sign: [['stop_sign']], yield_sign: [['yield_sign']], oneway_sign: [['oneway_sign', 'one_way_sign']], ped_sign: [['pedestrian_sign', 'crossing_sign']],
  bin: [['trash_can', 'waste_basket', 'bin', 'trash', 'trash_bin'], (e) => !has(e, 'recycling')],
  recycling: [['recycling', 'trash_can'], (e) => e.subcategory === 'recycling' || has(e, 'recycling')],
  bike_repair: [['bike_repair', 'bike_repair_station', 'bicycle_repair_station', 'bike_fix_station']],
  bollard: [['bollard']], mailbox: [['mailbox']], meter: [['parking_meter']], picnic: [['picnic_table']],
  drinking: [['drinking_fountain']], cabinet: [['utility_box', 'electrical_box', 'street_cabinet', 'cabinet']], signal_cabinet: [['signal_cabinet', 'cabinet'], (e) => has(e, 'signal')],
  crossbuck: [['railroad_crossing', 'crossbuck']], manhole: [['manhole']], flagpole: [['flagpole']], dumpster: [['dumpster']],
  charger: [['charging_station', 'ev_charger']], utility_pole: [['utility_pole', 'power_pole', 'telephone_pole']],
  planter: [['planter']], rrfb: [['rrfb']], delineator: [['delineator']], tree_grate: [['tree_grate']], lawn_chair: [['chair']],
  cafe_table: [['cafe_table', 'table'], (e) => has(e, 'cafe', 'patio', 'bistro')],
  kiosk: [['kiosk'], (e) => has(e, 'flyer', 'flyers', 'column') && !has(e, 'transit')],
  notice_board: [['kiosk', 'notice_board', 'info_board'], (e) => has(e, 'bulletin', 'notice') && !has(e, 'flyer', 'flyers', 'transit')],
  transit_kiosk: [['kiosk'], (e) => has(e, 'transit', 'bus')],
  building_sign: [['building_sign', 'sign'], (e) => has(e, 'building') && !!blankFace(e)],
  guide_sign: [['sign'], (e) => has(e, 'wayfinding') && !!spotOf(e)],
};
const MUTCD: Record<string, string> = { stop_sign: 'R01-01', yield_sign: 'R01-02', oneway_sign: 'R06-01', ped_sign: 'W11-02', bike_sign: 'R03-17', no_entry_sign: 'R05-01',
  no_parking_sign: 'R07-01', access_sign: 'R07-08' };
const PER_AREA = 3, AREA = 600;
export const varietyFor = (scale: number) => Math.round(8 * scale * scale) + 1;
const blade = (e: AssetEntry) => e.extra?.blade_size_m as number[] | undefined;
export interface Setting { campus: boolean; district?: string; place?: string[]; lawn?: boolean; paved?: boolean }
const HOMES = ['stadium', 'modern', 'quad', 'plaza'];
const NO_DISTRICTS = new Set<string>(), ONE: [number, number] = [1, 1];
export const districtTag = (name: string) => name.toLowerCase().replace(/[^a-z]/g, '');

type Tags = Record<string, string>;
const capacity = (e: AssetEntry) => Number(e.extra?.capacity) || 0;
const backless = (e: AssetEntry) => has(e, 'backless') || height(e) < 0.65;
const colored = (e: AssetEntry, name: string) => has(e, name, ...(name === 'silver' || name === 'gray' ? ['gray', 'grey', 'silver', 'galvanized'] : []));
const isLocal = (e: AssetEntry) => Array.isArray(e.extra?.placements);
const declares = (e: AssetEntry, sub: string) => Array.isArray(e.extra?.engine_kinds) && e.extra.engine_kinds.includes(sub);
const inBox = (b: Bounds, x: number, z: number) => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ;
export const pitchOf = (e: AssetEntry) => Number(e.extra?.segment_length_m) || e.scale?.size_m?.[0] || 2;
interface Area { e: AssetEntry; kinds: string[]; boxes: Bounds[] }
function areaOf(e: AssetEntry): Area | undefined {
  const u = e.extra?.local_use as { engine_kinds?: unknown; boxes?: unknown } | undefined;
  if (!u || !Array.isArray(u.boxes)) return undefined;
  const boxes = (u.boxes as number[][]).filter((b) => Array.isArray(b) && b.length === 4 && b.every(Number.isFinite)).map(([minX, minZ, maxX, maxZ]) => ({ minX, minZ, maxX, maxZ }));
  return { e, kinds: Array.isArray(u.engine_kinds) ? u.engine_kinds : [], boxes };
}

const PAINTED = new Set(['bollard', 'picnic']);

const ANCHOR = /^anchor_(seat|use|view|water)(_\d+)?$/;
export const anchorKind = (name: string) => ANCHOR.exec(name)?.[1] as PropAnchor['kind'] | undefined;
const SITE_KINDS: [string, string[]][] = [['shelter', ['shelter', 'canopy', 'pavilion', 'gazebo']], ['fountain', ['fountain']], ['statue', ['statue', 'sculpture', 'monument', 'memorial']], ['planter', ['planter']], ['bench', ['bench']], ['deck', ['deck']]];
export function siteKind(e: AssetEntry, src?: string): string {
  if (has(e, 'gate', 'gateway', 'archway')) return 'gate';
  const k = (src && kindOf(src)) || kindOf(e.subcategory ?? '') || SITE_KINDS.find(([, t]) => has(e, ...t))?.[0];
  if (k) return k === 'sculpture' ? 'statue' : k === 'lamp' ? 'post_lamp' : k;
  return (e.extra?.light || e.extra?.lights) && has(e, 'lamp', 'light', 'streetlight') ? 'post_lamp' : 'asset';
}
const GENERATED: Record<string, Kind> = {
  lamp: 'lamp', post_lamp: 'lamp', lot_lamp: 'lamp', bench: 'bench', hydrant: 'hydrant', emergency_phone: 'emergency_phone', bike_rack: 'bike_rack', bike_share: 'bike_rack', bike_shelter: 'bike_rack',
  bin: 'bin', recycling: 'bin', cabinet: 'cabinet', signal_cabinet: 'cabinet', planter: 'planter', lawn_chair: 'lawn_chair', cafe_table: 'cafe_table', kiosk: 'kiosk', notice_board: 'notice_board',
  transit_kiosk: 'transit_kiosk', oneway_sign: 'oneway_sign', ped_sign: 'ped_sign', no_entry_sign: 'no_entry_sign', no_parking_sign: 'no_parking_sign', bike_sign: 'bike_sign',
};
function provided(e: AssetEntry): Kind | undefined {
  if (has(e, 'indoor')) return undefined;
  const sub = e.subcategory ?? '';
  if (e.extra?.departure_faces || /^(transit|bus)_(display|kiosk)$/.test(sub)) return 'transit_kiosk';
  for (const [role, kind] of Object.entries(GENERATED)) {
    const [subs, fits] = ROLES[role] ?? [[]];
    if ((MUTCD[role] && e.extra?.mutcd === MUTCD[role]) || (subs.some((n) => n === sub || declares(e, n)) && (!fits || fits(e)))) return kind;
  }
  return GENERATED[siteKind(e)];
}
const FIXTURE: [RegExp, string[]][] = [[/cobra/, ['cobra']], [/teardrop|pendant/, ['teardrop', 'pendant', 'bell', 'acorn', 'lantern']], [/globe/, ['globe']], [/bollard/, ['bollard']]];
const fixture = (mount = '') => FIXTURE.find(([re]) => re.test(mount))?.[1];
const bare = (e: AssetEntry) => !has(e, 'black', 'decorative', 'globe', 'lantern', 'acorn', 'pendant', 'teardrop', 'banner', 'bronze', 'led');
const dark = (e: AssetEntry) => has(e, 'black', 'decorative') || (!has(e, 'cobra') && !bare(e));
const isLamp = (k: string) => k === 'lamp' || k === 'post_lamp' || k === 'lot_lamp';

function formOf(e: AssetEntry, rules: Rule[]): Form {
  const x = e.extra ?? {}, f: Form = {}, has = (...k: string[]) => rules.some((r) => k.includes(r.kind));
  const w = x.wires && typeof x.wires === 'object' ? Object.values(x.wires as Record<string, number[]>).filter((v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)) : [];
  if (w.length) f.wires = w.sort((a, b) => b[1] - a[1]);
  if (has('lift_gate') || /gate_arm|lift_gate/.test(e.subcategory ?? '')) {
    const parts = (e.collider as { parts?: { center?: number[] }[] } | undefined)?.parts;
    f.boom = (parts?.[1]?.center?.[0] ?? 1) < 0 ? -1 : 1;
  }
  if (has('signal_pole')) {
    const st = Object.keys((x.signal as { states?: object } | undefined)?.states ?? {}), arm = Number(x.arm_length_m) || 0;
    const role: Whole | undefined = arm ? 'arm' : st.includes('signal_walk') ? 'walk' : st.includes('signal_red') || (!st.length && !x.button) ? 'post' : !st.length ? 'button' : undefined;
    if (role) { f.role = role; if (arm) f.arm = arm; if (x.light || x.lights) f.lit = true; }
  }
  return f;
}

export interface Dress { sy: number; paint?: Exclude<Finish, 'bare'>; bulb?: number; banner?: boolean; own?: boolean }

export interface Mark { at: [number, number, number]; yaw?: number }
export function marksOf(e: AssetEntry) {
  const out = new Map<string, Mark>();
  for (const [k, a] of Object.entries((e.extra?.anchors ?? {}) as Record<string, number[] | { position?: number[]; yaw?: number }>)) {
    const p = Array.isArray(a) ? a : a?.position, yaw = Array.isArray(a) ? undefined : a?.yaw;
    if (Array.isArray(p) && p.length === 3 && p.every(Number.isFinite)) out.set(k, { at: [p[0], p[1], p[2]], yaw: Number.isFinite(yaw) ? yaw : undefined });
  }
  return out;
}
export const unlisted = (marks: Map<string, Mark>, n: string) => {
  const k = anchorKind(n);
  return !marks.has(n) && (!k || ![...marks.keys()].some((q) => anchorKind(q) === k));
};
export const replacedBy = (e: AssetEntry): string[] => [...new Set([e.extra?.replaces_building, ...(isLocal(e) ? (e.extra!.placements as { replaces_building?: unknown }[]).map((p) => p?.replaces_building) : [])].flat().filter((id): id is string => typeof id === 'string'))];

export interface SignalKit { arms: { id: string; len: number; lit?: boolean }[]; post?: string;   lone?: string; head?: string; button?: string }

export class Catalog {
  private byId = new Map<string, AssetEntry>();
  private shared: AssetEntry[] = [];
  private bySub = new Map<string, AssetEntry[]>();
  private pool = new Map<string, AssetEntry[]>();
  private mixed = new Map<string, AssetEntry[]>();
  private used = new Map<string, Set<string>>();
  private segments: AssetEntry[] = [];
  private areas: Area[] = [];
  private blades = new Map<string, string>();
  private fitted: Rule[] = [];
  private rules: Rules;
  private lone?: string;
  variety = 9;

  private taken = new Set<string>();

  constructor(entries: Iterable<AssetEntry>) {
    for (const e of entries) {
      if (e.extra?.storefront) for (const id of frontsTake([e])) this.taken.add(id);
      if (e.category !== 'props' || e.extra?.storefront) continue;
      const origin = e.scale?.origin ?? 'ground_center';
      const lone = e.subcategory === 'signal' && origin === 'center' && has(e, 'head');
      if (origin !== 'ground_center' && !isLocal(e) && !lone && !/pedestrian_signal|push_button/.test(e.subcategory ?? '')) continue;
      this.byId.set(e.id, e);
      if (isLocal(e) || has(e, 'indoor')) continue;
      if (lone) { this.lone ??= e.id; continue; }
      const fit = rulesOf(e.id, e.extra?.gis);
      if (fit.length) { const f = formOf(e, fit); if (Object.keys(f).length) fit[0].form = f; }
      this.fitted.push(...fit);
      if (fit.length && (/_variant$/.test(e.subcategory ?? '') || fit.every((r) => !kindOf(r.kind) && r.kind !== 'wall' && r.kind !== 'fence'))) continue;
      const area = areaOf(e);
      if (area) { this.areas.push(area); continue; }
      if (e.extra?.segment_length_m) { this.segments.push(e); continue; }
      this.shared.push(e);
      if (e.subcategory === 'street_sign') {
        const n = e.extra?.osm_name ?? e.extra?.street_name ?? (blankFace(e) ? '' : undefined);
        if (typeof n === 'string') this.blades.set(n.toLowerCase(), e.id);
        continue;
      }
      if (!e.subcategory || e.subcategory === 'sign' || /signal|push_button|shelter/.test(e.subcategory) || /modular|segment|_kit/.test(e.id)) continue;
      this.bySub.set(e.subcategory, [...(this.bySub.get(e.subcategory) ?? []), e]);
    }
    this.rules = new Rules(this.fitted);
  }

  fit(src: Prop | undefined) { return src && this.fitted.length ? this.rules.pick(src) : undefined; }
  keys() {
    const roles = [...Object.keys(ROLES), ...Object.keys(MUTCD)].filter((k) => this.variants(k).length);
    const spots = this.variants('guide_sign').map((e) => { const p = spotOf(e)!; return `spot:${e.id}:${p.at![0]}:${p.at![1]}:${p.yaw ?? 0}`; });
    const tags = this.variants('planter').filter((e) => !e.extra?.engine_default).flatMap((e) => (e.tags ?? []).map((t) => `tag:planter:${t}`));
    return [...tags, ...[...this.byId.values()].filter((e) => (e.scale?.origin ?? 'ground_center') === 'ground_center').map((e) => e.id), ...[...new Set([...this.bySub.keys(), ...roles])].map((k) => `kind:${k}`), ...spots, ...this.fitted.map((r) => `gis:${JSON.stringify(r)}`)];
  }
  get(id: string) { return this.byId.get(id); }
  has(kind: string) { return this.variants(kind).length > 0; }

  sites(): Site[] {
    const out: Site[] = [];
    for (const e of this.byId.values()) {
      if (!isLocal(e)) continue;
      const sz = e.scale?.size_m ?? [1, 1, 1], r = clamp(Math.max(sz[0], sz[2]) / 2, 0.5, 15), provides = provided(e);
      for (const p of e.extra!.placements as Partial<Site>[]) {
        const at = Array.isArray(p?.at) && p.at.length >= 2 && p.at.every(Number.isFinite) ? p.at : undefined;
        const what = siteKind(e), keep = what === 'post_lamp' ? Math.max(4, r + 2) : (p?.y ?? 0) > 0 ? 0 : what === 'statue' || what === 'fountain' || what === 'shelter' ? Math.min(r + 0.3, 4) : 0;
        if (at || p?.prop_id) out.push({ keep: keep || undefined, asset: e.id, prop_id: p.prop_id, at, yaw: Number.isFinite(p.yaw) ? p.yaw : undefined, y: Number.isFinite(p.y) ? p.y : undefined, r, provides });
      }
    }
    return this.taken.size ? out.map((s) => (this.taken.has(s.asset) ? { ...s, gone: true } : s)) : out;
  }

  grounds(): Grounds[] {
    const out: Grounds[] = [];
    for (const e of this.byId.values()) {
      if (!isLocal(e)) continue;
      (e.extra!.placements as (Partial<Site> & { ground?: unknown })[]).forEach((p, i) => {
        const ground = p ? treatmentsOf(p.ground ?? e.extra!.ground) : [];
        if (!ground.length) return;
        const at = Array.isArray(p.at) && p.at.length >= 2 && p.at.every(Number.isFinite) ? p.at : undefined;
        out.push({ id: `${e.id}@${i}`, prop_id: p.prop_id, at, yaw: Number.isFinite(p.yaw) ? p.yaw : undefined, ground });
      });
    }
    return out;
  }
  scaleOf(it: Item, id: string): [number, number] {
    const e = this.byId.get(id), src = it.src;
    if (!e || !src) return ONE;
    if (it.kind === 'flagpole' && src.height && !/height/.test(src.tags?.inferred ?? '')) { const k = clamp(src.height / height(e), 0.5, 2); return [k, k]; }
    const own = Number(e.extra?.radius_m);
    if (!(own > 0) || !(src.radius! > 0)) return ONE;
    const k = clamp(src.radius! / own, 0.4, 3);
    return [k, Math.sqrt(k)];
  }

  signals(): SignalKit {
    const of = (sub: string) => this.shared.find((e) => e.subcategory === sub)?.id;
    const sig = this.shared.filter((e) => e.subcategory === 'signal');
    return {
      arms: sig.filter((e) => Number(e.extra?.arm_length_m) > 0).map((e) => ({ id: e.id, len: Number(e.extra!.arm_length_m), lit: !!(e.extra!.light || e.extra!.lights) || undefined })).sort((a, b) => a.len - b.len),
      lone: this.lone,
      post: sig.find((e) => !e.extra?.arm_length_m)?.id, head: of('pedestrian_signal'), button: of('push_button'),
    };
  }

  segment(kind: Barrier['kind'], h: number, tags: Tags = {}, at?: readonly [number, number]) {
    const rail = /rail/.test(tags.fence_type ?? '') || /rail/.test(tags.barrier ?? '');
    if (at && kind === 'fence' && tags.barrier !== 'chain') {
      const own = this.areas.find((a) => a.e.subcategory === 'railing' && a.boxes.some((b) => inBox(b, at[0], at[1])));
      if (own && (/height/.test(tags.inferred ?? '') || Math.abs(Math.log(h / height(own.e))) < 0.45)) return own.e;
    }
    const fits = (e: AssetEntry) => {
      switch (kind) {
        case 'chain': return has(e, 'chainlink', 'chain_link');
        case 'guard': return /jersey|concrete|block/.test(`${tags.barrier} ${tags.material}`) ? has(e, 'jersey') : has(e, 'wbeam') || e.subcategory === 'guardrail';
        case 'wall': return e.subcategory === 'wall';
        case 'curbwall': case 'wood': return false;
        case 'fence':
          if (tags.barrier === 'chain') return has(e, 'chain') && !has(e, 'chainlink');
          return rail ? has(e, 'handrail', 'pipe') : has(e, 'picket', 'wrought');
        default: { const never: never = kind; return never; }
      }
    };
    let best: AssetEntry | undefined, gap = rail ? 0.7 : kind === 'wall' ? 0.55 : 0.45;
    for (const e of this.segments) {
      const d = Math.abs(Math.log(h / height(e)));
      if (d < gap && fits(e)) { gap = d; best = e; }
    }
    return best;
  }

  variants(kind: string, speed?: string): AssetEntry[] {
    const key = speed ? `${kind}:${speed}` : kind;
    let out = this.pool.get(key);
    if (out) return out;
    const all = this.shared;
    out = [];
    if (kind === 'speed_sign') out = speed ? all.filter((e) => (e.extra?.speed_limit_mph !== undefined ? String(e.extra.speed_limit_mph) === speed
      : /speed/.test(`${e.id} ${e.subcategory}`) && new RegExp(`(^|\\D)${speed}(\\D|$)`).test(e.id))) : [];
    else if (MUTCD[kind]) out = all.filter((e) => e.extra?.mutcd === MUTCD[kind]);
    const [subs, fits] = ROLES[kind] ?? [[]];
    if (!out.length) for (const n of subs) {
      out.push(...all.filter((e) => (e.subcategory === n || declares(e, n)) && (!fits || fits(e))));
      if (out.length && !fits) break;
    }
    out = [...out.filter((e) => e.extra?.engine_default), ...out.filter((e) => !e.extra?.engine_default)];
    this.pool.set(key, out);
    return out;
  }

  streetSign(names: string[] = []) {
    const of = (n: string) => {
      const id = this.blades.get(n.toLowerCase()) ?? this.blades.get('');
      const e = id ? this.byId.get(id)! : undefined;
      return e && { id: e.id, text: blankFace(e) ? n : undefined, top: Number(e.extra?.mount_height_m) || height(e) - 0.25, h: blade(e)?.[1] ?? 0.23 };
    };
    return [of(names[0] ?? ''), names[1] ? of(names[1]) : undefined];
  }

  copies(it: Item, id: string) {
    const e = this.byId.get(id), want = capacityOf(it.src?.tags), each = e && capacity(e);
    if (it.kind !== 'bike_rack' || !want || !each) return 1;
    return clamp(Math.round(want / each), 1, 6);
  }
  twin(it: Item, id: string, at: Setting) {
    if (it.kind !== 'bin' || !yes(it.src?.tags?.dual) || has(this.byId.get(id)!, 'dual', 'double', 'combo') || this.rules.pick(it.src!, true)) return undefined;
    const rec = it.src!.kind === 'recycling';
    if (!this.has(rec ? 'bin' : 'recycling')) return undefined;
    return this.pick({ ...it, asset: undefined, src: { ...it.src!, kind: rec ? 'trash_can' : 'recycling' } }, at);
  }
  dress(it: Item, id: string): Dress | undefined {
    const t = it.src?.tags, e = this.byId.get(id);
    if (e && it.kind === 'floodlight' && it.src && pinOf(it) && lampHeight(it.src)) return { sy: clamp(lampHeight(it.src) / height(e), 0.8, 1.3), own: true };
    if (!e || !t || !surveyed(t) || !isLamp(it.kind)) return undefined;
    const h = lampHeight(it.src!), own = this.fitted.length > 0 && id === this.rules.pick(it.src!, true), f = finishOf(t), tone = f ?? (t.lamp_use && !t.lamp_mount ? 'black' : undefined);
    return {
      sy: h && !/globe/.test(t.lamp_mount ?? '') ? clamp(h / height(e), 0.8, 1.3) : 1,
      paint: !own && tone && tone !== 'bare' && bare(e) ? tone : undefined,
      bulb: own ? undefined : bulbOf(t), own: own || undefined, banner: (!own && yes(t.banner) && !has(e, 'banner', 'banners')) || undefined,
    };
  }
  hardware(h: Hardware | undefined, id: string | undefined) {
    if (!h) return id;
    return h.model ?? (h.paint !== undefined && id && !has(this.byId.get(id)!, h.src.tags?.colour ?? '') ? undefined : id);
  }

  private lampFor(it: Item, at: Setting, districts: ReadonlySet<string>): string | undefined {
    const t = it.src!.tags!, want = fixture(t.lamp_mount), f = finishOf(t), banner = yes(t.banner), city = !t.lamp_use;
    for (const a of this.areas) if ((a.kinds.includes(it.kind) || ROLES[it.kind][0].some((k) => a.kinds.includes(k))) && a.boxes.some((b) => inBox(b, it.x, it.z))) return a.e.id;
    if (it.low) return undefined;
    if (it.kind === 'lot_lamp') return this.variants('lot_lamp')[0]?.id;
    if (it.kind === 'lamp' && !want && fixturesOf(t) >= 2 && this.has('lot_lamp')) return this.variants('lot_lamp')[0].id;
    let c = this.variants(it.kind).filter((e) => (it.kind === 'lamp') === height(e) >= 5.5);
    if (!c.length) return this.variants(it.kind)[0]?.id;
    const keep = (g: (e: AssetEntry) => boolean) => { const k = c.filter(g); if (k.length) c = k; return k.length > 0; };
    const here = (e: AssetEntry) => !!at.district && has(e, at.district), place = at.place ?? [];
    if (want) keep((e) => has(e, ...want));
    if (f === 'bare') keep(bare); else if (f) keep(dark);
    if (banner) keep((e) => has(e, 'banner', 'banners'));
    else if (want && c.every((e) => has(e, 'banner'))) {
      const plain = this.areas.map((a) => a.e).filter((e) => has(e, ...want) && !has(e, 'banner') && height(e) >= 5.5);
      if (plain.length) c = plain;
    }
    if (c.length > 1) {
      if (!keep(here)) {
        keep((e) => !!e.extra?.engine_default || !e.tags?.some((q) => districts.has(q)));
        keep((e) => (city ? has(e, 'street', 'downtown', 'city') : has(e, 'campus')));
      }
      const home = c.filter((e) => !e.extra?.engine_default && HOMES.some((q) => has(e, q) && place.includes(q)));
      if (home.length) c = home; else keep((e) => !HOMES.some((q) => has(e, q)) || !!e.extra?.engine_default);
      if (/hps|sodium/.test(t.lamp_type ?? '')) keep((e) => !has(e, 'led'));
      if (!want && !banner) keep((e) => !has(e, 'banner'));
    }
    return c.find(here)?.id ?? c[0].id;
  }

  pick(it: Item, at: Setting, districts: ReadonlySet<string> = NO_DISTRICTS): string | undefined {
    if (it.yard) return undefined;
    if (it.asset && this.byId.has(it.asset)) return it.asset;
    const src = it.src?.kind ?? '', t = it.src?.tags ?? {};
    let role: string = it.kind;
    if (isLamp(role) && surveyed(t)) return this.lampFor(it, at, districts);
    if (role === 'bin' && (src === 'recycling' || (!it.src && at.place?.includes('stadium') && hash2(it.x, it.z, 3) < 0.5)) && this.has('recycling')) role = 'recycling';
    if (role === 'bike_rack' && isShare(it.src) && this.has('bike_share')) role = 'bike_share';
    if (role === 'cabinet' && !it.src && this.has('signal_cabinet')) role = 'signal_cabinet';
    if (it.beacon && this.has('rrfb')) role = 'rrfb';
    if (this.areas.length) {
      const subs = ROLES[role]?.[0] ?? [role], own = this.areas.find((a) => a.kinds.some((k) => k === role || subs.includes(k)) && a.boxes.some((b) => inBox(b, it.x, it.z)));
      if (own) return own.e.id;
    }
    let c = role === 'asset' ? this.bySub.get(it.asset ?? '') ?? [] : this.variants(role, role === 'speed_sign' ? it.text?.[0] : undefined);
    if (!c.length) return undefined;
    const keep = (f: (e: AssetEntry) => boolean) => { const k = c.filter(f); if (k.length) { c = k; return true; } return false; };
    const here = (e: AssetEntry) => !!at.district && has(e, at.district), first = c[0].extra?.engine_default ? c[0] : undefined;
    if (districts.size) keep((e) => e === first || here(e) || !e.tags?.some((q) => districts.has(q)));
    if (role === 'utility_pole' && !keep((e) => has(e, 'transformer') === !!it.size) && !it.size) return undefined;

    let told = false;
    const want = (f: (e: AssetEntry) => boolean) => { const ok = keep(f); told ||= ok; return ok; };
    if (it.src) {
      if (role === 'bench' && (t.backrest || t.material)) { want((e) => backless(e) === isBackless(t)); }
      const stuff = stuffOf(t), paint = paintOf(t), name = paint === undefined ? '' : colorName(paint);
      if (stuff && !want((e) => has(e, t.material)) && !want((e) => has(e, ...STUFF_TAGS[stuff])) && role === 'picnic' && stuff === 'wood') return undefined;
      if (paint !== undefined && !want((e) => colored(e, name)) && vivid(paint) && PAINTED.has(role)) return undefined;
      if (role === 'bike_rack') {
        const type = t.bicycle_parking, n = capacityOf(t);
        if (isWave(t)) want((e) => has(e, 'wave', 'serpentine'));
        else if (type) want((e) => !has(e, 'wave', 'serpentine'));
        if (n > 4) keep((e) => !capacity(e) || capacity(e) > 4);
        else if (n || type === 'bollard') want((e) => capacity(e) > 0 && capacity(e) <= 4);
      }
    } else if (role === 'bike_rack') keep((e) => !capacity(e) || capacity(e) > 4);
    if (c.length === 1) return c[0].id;

    const place = at.place ?? [], venue = place.includes('stadium');
    keep((e) => venue || !has(e, 'event'));
    if (venue) keep((e) => has(e, 'stadium'));
    if (c.length === 1) return c[0].id;
    const def = c[0].extra?.engine_default ? c[0] : undefined;
    if ((!told || role === 'bench') && !(def && here(def))) keep(here);
    keep((e) => (at.campus ? has(e, 'campus') : has(e, 'street', 'downtown', 'city', 'park')));
    c = this.limit(role, c);

    if (role === 'post_lamp' || role === 'lamp') {
      const home = c.filter((e) => e !== def && HOMES.some((q) => has(e, q) && place.includes(q)));
      if (def && (here(def) || has(def, ...place))) return def.id;
      if (home.length) c = home; else keep((e) => !HOMES.some((q) => has(e, q)));
    }
    const ci = Math.floor(it.x / 160), cj = Math.floor(it.z / 160), u = hash2(ci, cj, role.length * 7);
    if (c.length > PER_AREA) {
      const k = `${role}${c.map((e) => e.id)}${Math.floor(it.x / AREA)},${Math.floor(it.z / AREA)}`;
      let m = this.mixed.get(k);
      if (!m) {
        const score = (e: AssetEntry) => (e === def ? 0 : 1) + (hash2(Math.floor(it.x / AREA), Math.floor(it.z / AREA), hashStr(e.id)));
        this.mixed.set(k, (m = [...c].sort((a, b) => score(a) - score(b)).slice(0, PER_AREA)));
      }
      c = m;
    }
    const ground = at.paved ? ['plaza', 'concrete', 'sidewalk', 'terrace'] : at.lawn ? ['lawn'] : [];
    const w = c.map((e) => {
      const home = e === def ? [] : HOMES.filter((q) => has(e, q));
      if (home.length) return home.some((q) => place.includes(q)) ? 5 : 0.5;
      return (e === def ? 2 : 1) * (has(e, ...ground) ? 2 : 1);
    });
    let r = u * w.reduce((a, b) => a + b, 0);
    const pick = (c.find((_, i) => (r -= w[i]) <= 0) ?? c[0]).id;
    let s = this.used.get(role);
    if (!s) this.used.set(role, (s = new Set()));
    s.add(pick);
    return pick;
  }
  private limit(role: string, c: AssetEntry[]) {
    const s = this.used.get(role);
    if (!s || s.size < this.variety) return c;
    const k = c.filter((e) => s.has(e.id));
    return k.length ? k : c.slice(0, 1);
  }
}

export function levelsOf(e: AssetEntry, scale: number) {
  const size = e.scale?.size_m ?? [1, 1, 1], h = size[1], big = isLocal(e) ? Math.max(...size) * 1.5 : Math.max(...size);
  const src = e.lods?.length ? e.lods : [{ level: 0 }];
  const guess = clamp(Math.max(big * 45, h > 2.2 ? 120 : 80), 60, isLocal(e) ? 700 : 450);
  const near = [25, 80, 250].map((d) => d * clamp(big / 2.5, 0.6, 2.4));
  const skip = scale < 0.7 && src.length > 1 && (src[0].triangles ?? 0) > 2500 ? 1 : 0;
  let prev = 0;
  return src.slice(skip).map((l, i, a) => {
    const last = i === a.length - 1, d = l.max_distance_m ?? (last ? guess : near[Math.min(2, i + skip)]);
    prev = Math.max(prev + 1, (last && isLocal(e) ? Math.max(d, guess) : d) * scale);
    return { level: l.level, until: prev };
  });
}
