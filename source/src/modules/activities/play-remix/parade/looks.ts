import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../../core/types.ts';
import type { AudioService } from '../../../audio/api.ts';
import type { Anim, Appearance, Character, RideFit } from '../../../characters/api.ts';
import type { SpawnOpts, Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import { FLOAT_DECK, prop } from '../../packs/jobs/props.ts';
import { Synth, type Voice } from '../../packs/quadlife/synth.ts';
import { castLook, type CastLook, castModelGender, castNameGender, groupOf, groupRole, knownModels, recurringLook } from '../persona.ts';
import { MARSHAL } from './api.ts';
import { pickModel, type ModelInfo } from '../../../characters/api.ts';

export { FLOAT_DECK };

type T3 = [number, number, number];
interface ParadeInfo {
  kind: 'float' | 'vehicle' | 'mount' | 'prop' | 'held' | 'pickup';
  title?: string; deck_m?: number; states?: string[]; flat?: boolean;
  text_area?: Record<string, { size_m: [number, number]; center: T3; local_center?: T3; back_local_center?: T3; points?: T3 }>;
  ride?: { kind: VehicleKind; model?: string; pose?: string; seat?: T3; seat_offset_m?: T3; fit?: RideFit };
  size: T3; solids: { center: T3; size: T3 }[];
}
interface Anchor { name: string; position: THREE.Vector3; yaw: number }
interface ParadeModel {
  readonly object: THREE.Object3D; readonly id: string; readonly info: ParadeInfo | null; readonly ready: Promise<boolean>; readonly level: number; readonly gone: boolean;
  pranked(on?: boolean): void; state(name: string): void; turn(node: string, rad: number): number; topper(pose: { hidden?: boolean } | null): void;
  node(name: string): THREE.Object3D | null; anchor(name: string): Anchor | null; crew(): Anchor[]; spot(name: string, out?: THREE.Vector3): THREE.Vector3 | null; remove(): void;
  lay?(x: number, z: number, yaw: number, ground: (x: number, z: number) => number): void;
}
interface MakeOpts { spare?: () => THREE.Object3D | null; level?: number }
export interface ParadeKit {
  readonly low: boolean;
  has(id: string): boolean; info(id: string): ParadeInfo | null; floats(): string[]; rivals(): string[]; replacing(old: string): string | null;
  prepare(ids: Iterable<string>): Promise<void>;
  make(id: string, o?: MakeOpts): ParadeModel; carry(v: Vehicle, id: string, o?: MakeOpts): ParadeModel; mount(v: Vehicle, id: string, o?: MakeOpts & { side?: 'left' | 'right' }): ParadeModel;
  update(dt: number, eye: { x: number; y: number; z: number }): void; dispose(): void;
}
type MakeKit = (assets: Ctx['assets'], o?: { quality?: string }) => ParadeKit;
function loader(): MakeKit | undefined {
  try { return Object.values(import.meta.glob<{ paradeKit?: MakeKit }>('../../climb/parade/kit.ts', { eager: true }))[0]?.paradeKit; } catch {
    return undefined;
  }
}
interface Items {
  prepareParadeItems?(a: Ctx['assets']): { release(): void };
  wearSnare?(ch: Character): () => void;
  setParadeScore?(ch: Character, n: number | null): void;
  throwFrom?(ch: Character): THREE.Vector3;
  THROW?: { dur: number; release: number };
}
function items(): Items {
  try { return Object.values(import.meta.glob<Items>('../../../characters/climb/parade/extend.ts', { eager: true }))[0] ?? {}; } catch { return {}; }
}
let ITEMS = items(), makeKit = loader();
export const useKit = (f: MakeKit | undefined, i: Items = {}) => { makeKit = f; ITEMS = i; };

interface Spec {
    match: RegExp;
  not?: RegExp;
    now?: string[];
    spare?: string;
    kind?: ParadeInfo['kind'][];
}
const L = (match: RegExp, now: string[] = [], spare?: string, not?: RegExp, kind?: Spec['kind']): Spec => ({ match, now, spare, not, kind });
const H = (match: RegExp) => L(match, [], undefined, undefined, ['held']);
const M = (match: RegExp) => L(match, [], undefined, undefined, ['mount']);
const FLAT = /deflat|(^|_)flat|collapse/;

const MODELS = {
  balloons: L(/balloon/, [], 'balloons', /water/),
  barrier: L(/barrier|barricade/, ['prop_barricade'], 'box'),
  arch: L(/(^|_)arch/, [], undefined, /start/),
  archStart: L(/arch.*start|start.*arch/),
  bunting: L(/bunting/, [], undefined, /barrier|barricade/),
  cannon: L(/cannon/),
  roofCannon: M(/cannon/),
  pennant: M(/pennant/),
  sash: M(/sash/),
  flag: L(/flag/, [], undefined, /hand/),
  cartToppled: L(/supply_cart|(toppled|tipped|fallen|overturned).*cart|cart.*(toppled|tipped|fallen|overturned)/, ['prop_sl_boxes'], 'box'),
  supplies: L(/spill|supplies/, ['prop_sl_boxes', 'prop_sl_crates', 'prop_sl_boxes_flat'], 'box', /cart/),
  snackCart: L(/(snack|food|popcorn|hot_?dog).*cart|cart.*(snack|food|popcorn)/, ['prop_front_produce_stand', 'prop_table_cafe_umbrella']),
  trophy: L(/trophy/, [], undefined, undefined, ['held', 'prop', 'pickup']),
  waterBalloon: L(/^water_balloon$/, [], 'waterBalloon', undefined, ['held', 'prop', 'pickup']),
  waterBalloons: L(/(bucket|crate|pile|tub).*balloon|balloon.*(bucket|crate|pile|tub)|water_balloons/, ['prop_sl_crates'], 'box'),
  kazoo: L(/inflatable|giant_kazoo|kazoo_(giant|inflat|big)|big_kazoo/, [], 'cluster', FLAT),
  kazooFlat: L(/(kazoo|inflatable).*(deflat|_flat|collapse)|(deflat|flat|collapse).*(kazoo|inflatable)/),
  crate: L(/refill|ammo|confetti_(crate|box|chest)|supply_crate/, ['prop_sl_crates'], 'box'),
  foam: L(/foam|slick/),
  detour: L(/detour/, ['prop_sandwich_board'], 'box'),
  signpost: L(/sign_?post|route_sign/, ['prop_sandwich_board']),
  judges: L(/judge/),
  trailBanner: L(/trail\w*_banner|banner_trail|tow\w*_banner/, [], undefined, undefined, ['mount', 'prop']),
  repair: L(/repair|tool_?(kit|box)/, [], undefined, undefined, ['held', 'prop', 'pickup']),
  stage: L(/stage/),
  sign: L(/sandwich|a_?frame/, ['prop_sandwich_board']),
  cone: L(/(^|_)cone/, ['prop_traffic_cone'], 'box'),
  barrel: L(/barrel/, ['prop_construction_barrel'], 'box'),
  chair: L(/chair/, ['prop_chair_adirondack']),
  table: L(/table/, ['prop_table_cafe_umbrella']),
  heldKazoo: H(/^kazoo/),
  heldDrum: H(/snare|drum$/),
  heldFlag: H(/flag/),
  heldMegaphone: H(/megaphone|bullhorn/),
  heldClipboard: H(/clipboard|score/),
  heldBaton: H(/baton/),
  heldString: H(/silly_string/),
} satisfies Record<string, Spec>;
export type Look = keyof typeof MODELS;
export const LOOKS = Object.keys(MODELS) as Look[];

export const FLOATS: { key: string; name: string; match: RegExp }[] = [
  { key: 'cap', name: 'the giant mortarboard', match: /mortar|grad/ },
  { key: 'rocket', name: 'the rocketry club’s rocket', match: /rocket/ },
  { key: 'corn', name: 'the agronomy club’s golden corn', match: /corn/ },
  { key: 'drum', name: 'the drumline’s big drum', match: /drum/ },
  { key: 'court', name: 'the homecoming court float', match: /homecoming|court|royal/ },
  { key: 'football', name: 'the football float', match: /football|gridiron/ },
];

interface Cast { match: RegExp; now: Partial<Appearance>; job?: string; model?: string }
const PEOPLE = {
  marshal: { job: 'parade_marshal', model: 'chr_parade_marshal_f', match: /marshal|juniper/, now: { outfit: 'staff', shirt: '#f26a1b', backpack: false } },
  band: { job: 'parade_band', match: /band|drummer|marching/, now: { outfit: 'athlete', shirt: '#1c3f7a', backpack: false } },
  prankster: { job: 'parade_prankster', match: /prank|kazoo/, now: { outfit: 'casual', shirt: '#8a3ffc', backpack: false } },
  judge: { match: /judge/, now: { outfit: 'staff', occupation: 'professor', backpack: false } },
  cheerleader: { job: 'parade_cheer', match: /cheerlead|cheer/, now: { outfit: 'athlete', shirt: '#f26a1b', backpack: false } },
  court: { match: /homecoming|court|prom/, now: { outfit: 'casual', shirt: '#e2457a', backpack: false } },
  crew: { match: /float[_ -]?crew|parade[_ -]?crew/, now: { outfit: 'casual', shirt: '#f26a1b', backpack: false } },
  player: { match: /football|softball|baseball|jersey/, now: { outfit: 'athlete', shirt: '#f26a1b', backpack: false } },
} satisfies Record<string, Cast>;
export type Who = keyof typeof PEOPLE;
const ROLES: Record<Who, string> = { marshal: 'parade marshal', band: 'band member', prankster: 'prankster', judge: 'judge', cheerleader: 'cheerleader', court: 'homecoming court', crew: 'float crew', player: 'player' };

interface Ride { match: RegExp; kind: VehicleKind; color: string }
const RIDES = {
  raiderScooter: { match: /scooter|moped|bike/, kind: 'scooter', color: '#7b3fe4' },
  raiderVan: { match: /van/, kind: 'van', color: '#7b3fe4' },
  raiderCar: { match: /car|hatch|kart|buggy/, kind: 'hatchback', color: '#7b3fe4' },
} satisfies Record<string, Ride>;
export type RideLook = keyof typeof RIDES;

const MOVES = {
  kazoo: { ids: ['parade_kazoo', 'kazoo', 'play_kazoo', 'kazoo_play'], now: 'cheer' },
  drum: { ids: ['parade_drum', 'parade_snare', 'drum', 'drumming', 'play_drum'], now: 'cheer_pump' },
  march: { ids: ['parade_march', 'march', 'marching'], now: 'walk' },
  waveFlag: { ids: ['parade_flag', 'parade_wave_flag', 'wave_flag', 'flag_wave'], now: 'wave' },
  megaphone: { ids: ['parade_megaphone', 'megaphone', 'shout'], now: 'angry' },
  throw: { ids: ['parade_throw', 'throw_balloon', 'lob'], now: 'throw' },
  prank: { ids: ['parade_spray', 'parade_prank', 'parade_silly_string', 'prank', 'spray', 'sneak'], now: 'interact' },
  judge: { ids: ['score_card', 'hold_card', 'judge'], now: 'hands_on_hips' },
  seated: { ids: ['parade_score'], now: 'sit' },
  repair: { ids: ['parade_repair', 'repair', 'fix', 'hammer'], now: 'kneel' },
  wave: { ids: ['parade_wave'], now: 'wave' },
  cheer: { ids: ['parade_cheer', 'parade_pompom', 'cheerleader', 'pom_pom', 'cheer_routine'], now: 'cheer_jump' },
} satisfies Record<string, { ids: string[]; now: Anim }>;
export type Move = keyof typeof MOVES;

let ball: { geo: THREE.BufferGeometry; mat: THREE.Material } | undefined;
const STANDINS: Record<string, (shadows: boolean) => THREE.Object3D> = {
  waterBalloon: () => {
    ball ??= { geo: new THREE.SphereGeometry(0.09, 16, 12).scale(1, 1.15, 1), mat: new THREE.MeshStandardNodeMaterial({ color: '#8a3ffc', roughness: 0.18, metalness: 0 }) };
    return new THREE.Mesh(ball.geo, ball.mat);
  },
  cluster: (shadows) => {
    const g = new THREE.Group();
    [[-1.6, 0.3, 1], [0, -0.4, 1.15], [1.6, 0.3, 1], [-0.8, 1, 0.85], [0.8, 1, 0.9]].forEach(([x, z, k], i) => {
      const b = prop('balloons', shadows); b.position.set(x, 0, z); b.scale.setScalar(k); b.rotation.y = i * 1.3; g.add(b);
    });
    return g;
  },
};

interface Model { id: string; key: string; info: ParadeInfo }
interface Spot3 { x: number; y: number; z: number; yaw?: number }
const keyOf = (id: string) => id.replace(/^prop_parade_/, '');

function lettering(text: string, color: string, w: number, h: number) {
  const c = document.createElement('canvas'); c.width = 512; c.height = Math.round((512 * h) / w);
  const g = c.getContext('2d')!;
  g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = 'rgba(10,14,30,0.55)'; g.fillRect(8, 8, c.width - 16, c.height - 16);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  let px = Math.round(c.height * 0.62);
  do g.font = `800 ${px}px system-ui, sans-serif`; while ((px -= 4) > 20 && g.measureText(text).width > c.width - 40);
  g.fillText(text, c.width / 2, c.height / 2 + 3, c.width - 30);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicNodeMaterial({ map: t, color: '#c8c8c8' });
}

function shown(o: THREE.Object3D) { let p = o; while (p.parent) p = p.parent; return (p as THREE.Scene).isScene === true; }

export class Looks {
  private ctx?: Ctx; private kit?: ParadeKit;
  private models: Model[] = [];
  private found = new Map<string, string[]>();
  private floats: (string | undefined)[];
  private rival?: string;
  private shadows: boolean;
  private live: { g: THREE.Object3D; m: ParadeModel; off?: () => void; lost: number; each?: () => void }[] = [];
  private sweep = 0; private ended = false; private gone = false;
  private held?: { release(): void }; private free: (() => void)[] = [];

  constructor(ctx?: Ctx, shadows = true) {
    this.ctx = ctx; this.shadows = shadows;
    const kit = (this.kit = makeKit && ctx?.assets ? makeKit(ctx.assets, { quality: ctx.config?.quality }) : undefined);
    if (kit && ctx?.camera) kit.update(0, ctx.camera.position);
    if (kit) for (const e of ctx!.assets.find('props', 'parade_kit')) { const info = kit.info(e.id); if (info) this.models.push({ id: e.id, key: keyOf(e.id), info }); }
    const all = kit?.floats() ?? [];
    this.floats = FLOATS.map((f, i) => kit?.replacing(`float${i}`) ?? all.find((id) => f.match.test(keyOf(id))));
    for (const id of all) if (!this.floats.includes(id)) this.floats.push(id);
    this.rival = kit?.rivals()[0];
    if (ctx?.assets) this.held = ITEMS.prepareParadeItems?.(ctx.assets);
  }

  update(dt: number) {
    if (this.gone || !this.ctx) return;
    if (!this.kit) { if (this.ended) this.dispose(); return; }
    this.kit.update(dt, this.ctx.camera.position);
    for (const q of this.live) q.each?.();
    if ((this.sweep -= dt) > 0) return;
    this.sweep = 1;
    this.live = this.live.filter((q) => {
      if (q.m.gone) { q.off?.(); return false; }
      q.lost = shown(q.g) ? 0 : q.lost + 1;
      if (q.lost < 3) return true;
      q.off?.(); q.m.remove(); return false;
    });
    if (this.ended && !this.live.length) this.dispose();
  }
  end() { this.ended = true; }
  get alive() { return !this.gone; }
  dispose() { if (!this.gone) { this.gone = true; for (const q of this.live) q.off?.(); this.live = []; for (const f of this.free) f(); this.kit?.dispose(); this.held?.release(); } }
  private track(g: THREE.Object3D, m: ParadeModel, each?: () => void) { const q = { g, m, lost: 0, each, off: undefined as (() => void) | undefined }; this.live.push(q); return q; }

   
  named(n: string): Look | undefined { return Object.hasOwn(MODELS, n) ? (n as Look) : undefined; }

  ids(look: Look): string[] {
    let ids = this.found.get(look);
    if (ids) return ids;
    const s: Spec = MODELS[look], kinds = s.kind ?? ['prop', 'pickup'];
    const swapped = s.spare && this.kit?.replacing(s.spare);
    ids = this.models.filter((m) => kinds.includes(m.info.kind) && s.match.test(m.key) && !s.not?.test(m.key)).map((m) => m.id);
    if (!ids.length && swapped && look === s.spare) ids = [swapped];
    if (!ids.length && look === 'kazooFlat') ids = this.ids('kazoo').filter((id) => this.flat(id));
    if (!ids.length) ids = (s.now ?? []).filter((id) => this.ctx?.assets?.get?.(id));
    this.found.set(look, ids);
    return ids;
  }
  private flat(id: string) { return this.kit?.info(id)?.states?.find((s) => FLAT.test(s)); }
  has(look: Look) { return this.real(look) || !!(MODELS[look] as Spec).spare; }
  real(look: Look) { return this.ids(look).length > 0; }
  own(look: Look) { const id = this.ids(look)[0]; return !!id && !!this.kit?.has(id); }
  preload(looks: readonly Look[]) {
    const mine: string[] = [];
    for (const l of new Set(looks)) for (const id of this.ids(l).slice(0, 2)) {
      if (this.kit?.has(id)) mine.push(id); else this.ctx?.assets.gltf(id, 1).catch(() => null);
    }
    void this.kit?.prepare(mine);
  }

  private stand(name: string | undefined) { return name ? STANDINS[name]?.(this.shadows) ?? prop(name, this.shadows) : null; }

  make(look: Look, pick = 0, ready?: (o: THREE.Object3D) => void, spare?: string): THREE.Group {
    const g = new THREE.Group(), ids = this.ids(look), or = spare ?? (MODELS[look] as Spec).spare, id = ids[Math.abs(Math.floor(pick)) % (ids.length || 1)];
    g.name = `jobs-${look}`;
    if (id && this.kit?.has(id)) {
      const m = this.kit.make(id, { spare: () => this.stand(or) });
      const st = look === 'kazooFlat' ? this.flat(id) : undefined;
      if (st) m.state(st);
      if (look === 'crate') m.turn('lid', 1.2);
      g.add(m.object); this.track(g, m);
      void m.ready.then(() => ready?.(m.object));
      return g;
    }
    const fall = () => { const o = this.stand(or); if (o) { g.add(o); ready?.(o); } };
    if (!id || !this.ctx) fall();
    else this.ctx.assets.model(id, 1).then((o) => { if (o) { g.add(o); ready?.(o); } else fall(); }, fall);
    return g;
  }

  span(g: THREE.Object3D, width: number) {
    const q = this.live.find((l) => l.g === g), P = this.ctx?.physics, solids = q?.m.info?.solids ?? [];
    if (!q || q.off || !solids.length) return;
    const inner = Math.min(...solids.filter((s) => s.center[1] - s.size[1] / 2 < 1).map((s) => Math.abs(s.center[0]) - s.size[0] / 2));
    const k = Number.isFinite(inner) && inner > 1 ? Math.min(1.6, Math.max(1, (width / 2 + 0.3) / inner)) : 1;
    g.scale.x = k;
    if (!P || inner * k < width / 2 - 0.5) return;
    g.updateMatrixWorld(true);
    const cols = solids.map(({ center, size }) => P.addBox(g.localToWorld(new THREE.Vector3(...center)), { x: size[0] * k, y: size[1], z: size[2] }, g.rotation.y, { kind: 'prop', id: q.m.id }));
    q.off = () => { for (const c of cols) P.remove(c); };
  }

  solid(g: THREE.Object3D) {
    const q = this.live.find((l) => l.g === g), P = this.ctx?.physics;
    if (!q || q.off || !P) return;
    g.updateMatrixWorld(true);
    const cols = (q.m.info?.solids ?? []).map(({ center, size }) => P.addBox(g.localToWorld(new THREE.Vector3(...center)), { x: size[0], y: size[1], z: size[2] }, g.rotation.y, { kind: 'prop', id: q.m.id }));
    q.off = () => { for (const c of cols) P.remove(c); };
  }
  lay(g: THREE.Object3D, ground: (x: number, z: number) => number) {
    const m = this.live.find((l) => l.g === g)?.m;
    if (!m?.info?.flat || !m.lay) return;
    const yaw = g.rotation.y;
    m.lay(g.position.x, g.position.z, yaw, ground);
    g.position.copy(m.object.position); g.rotation.copy(m.object.rotation);
    m.object.position.set(0, 0, 0); m.object.rotation.set(0, 0, 0, 'XYZ');
  }
  size(look: Look): T3 | null { return this.own(look) ? this.kit!.info(this.ids(look)[0])?.size ?? null : null; }
  sign(g: THREE.Object3D, ways: { text: string; color: string; yaw: number }[]) {
    const q = this.live.find((l) => l.g === g);
    if (!q || typeof document === 'undefined') return;
    const boards = Object.entries(q.m.info?.text_area ?? {}).filter(([, a]) => a.local_center && a.points);
    const hung: { node: string; o: THREE.Group }[] = [];
    boards.forEach(([node, a], i) => {
      const w = ways[i];
      if (!w) return;
      const [bw, bh] = a.size_m, dir = w.yaw - g.rotation.y;
      q.m.turn(node, dir - Math.atan2(-a.points![0], -a.points![2]));
      const mat = lettering(w.text, w.color, bw, bh), geo = new THREE.PlaneGeometry(bw, bh), o = new THREE.Group();
      this.free.push(() => { mat.map?.dispose(); mat.dispose(); geo.dispose(); });
      const front = new THREE.Mesh(geo, mat); front.position.set(a.local_center![0], a.local_center![1], a.local_center![2] - 0.004); front.rotation.y = Math.PI; o.add(front);
      if (a.back_local_center) { const back = new THREE.Mesh(geo, mat); back.position.set(a.back_local_center[0], a.back_local_center[1], a.back_local_center[2] + 0.004); o.add(back); }
      hung.push({ node, o });
    });
    q.each = () => { for (const b of hung) { const n = q.m.node(b.node); if (n && b.o.parent !== n) n.add(b.o); } };
    q.each();
  }

  private anchors(id: string | undefined, re: RegExp): Spot3[] {
    const a = id ? (this.ctx?.assets.get(id)?.extra?.anchors ?? {}) as Record<string, { position: number[]; yaw?: number }> : {};
    return Object.keys(a).filter((k) => re.test(k)).sort().map((k) => ({ x: a[k].position[0], y: a[k].position[1], z: a[k].position[2], yaw: a[k].yaw ?? 0 }));
  }
  seats(look: Look): Spot3[] {
    if (!this.own(look)) return [];
    const off = this.ctx?.services.characters?.seatOffset?.('sit')?.y ?? 0.45;
    return this.anchors(this.ids(look)[0], /^anchor_sit/).map((s) => ({ ...s, y: s.y - off }));
  }

   
  mount(look: Look, v: Vehicle, side?: 'left' | 'right'): { turn(a: number, up?: number): void; muzzle(): THREE.Vector3 | null; remove(): void } | null {
    const id = this.ids(look)[0];
    if (!id || !this.kit?.has(id)) return null;
    const m = this.kit.mount(v, id, side ? { side } : {});
    this.track(m.object, m);
    return { turn: (a, up = 0) => { m.turn('turret', a); m.turn('barrel', up); }, muzzle: () => (m.level >= 0 ? m.spot('anchor_muzzle') : null), remove: () => m.remove() };
  }

   
  get fleet() { return this.floats.map((_, i) => i).filter((i) => i < 4 || this.floats[i]); }
  floatName(i: number) { const id = this.floats[i]; return (id && this.kit?.info(id)?.title) || FLOATS[i % FLOATS.length].name; }
  riders(i: number | 'rival'): Who[] {
    if (i === 'rival') return ['prankster', 'prankster', 'prankster'];
    const id = this.floats[i], key = FLOATS[i]?.key, n = this.anchors(id, /^(anchor_)?crew_/).length || 3;
    const who: Who[] = key === 'court' ? ['court', 'court', 'court'] : key === 'football' ? ['player', 'cheerleader', 'band'] : key === 'drum' ? ['band', 'band', 'cheerleader'] : ['crew', 'band', 'cheerleader'];
    return who.slice(0, n);
  }
  riderRole(i: number | 'rival', who: Who, k: number) {
    if (i === 'rival') return ROLES[who];
    const id = this.floats[i], key = FLOATS[i]?.key, name = this.floatName(i);
    if (key === 'court') return k === 0 ? 'homecoming queen' : k === 1 ? 'homecoming king' : ROLES[who];
    const group = [name, key, id?.replace(/_/g, ' ')].find((g) => groupOf(g, true));
    if (!group) return ROLES[who];
    if (who === 'player') return key === 'football' ? 'football' : groupRole(ROLES[who], group);
    return groupOf(group, false) ? groupRole(ROLES[who], group) : ROLES[who];
  }

  float(i: number | 'rival', v: Vehicle): FloatLook {
    const root = new THREE.Group(); root.name = 'jobs-float';
    v.object.add(root);
    const look = new FloatLook(root), id = i === 'rival' ? this.rival : this.floats[i];
    const built = () => {
      const o = prop(`float${i === 'rival' ? 3 : i % 4}`, this.shadows);
      o.scale.set(v.size.x / 2.02, v.size.y / 1.92, v.size.z / 5.8);
      if (i === 'rival') { const m = (o.material as THREE.MeshStandardNodeMaterial).clone(); m.color.set('#b58cff'); o.material = m; }
      look.deck = FLOAT_DECK * o.scale.y; look.spots = []; look.model = undefined;
      return o;
    };
    if (!id || !this.kit) { root.add(built()); return look; }
    look.deck = this.kit.info(id)?.deck_m ?? FLOAT_DECK;
    look.spots = this.anchors(id, /^(anchor_)?crew_/);
    const m = (look.model = this.kit.carry(v, id, { spare: built }));
    root.add(m.object);
    this.track(root, m);
    void m.ready.then((ok) => { if (ok && !look.spots.length) look.spots = m.crew().map((a) => ({ x: a.position.x, y: a.position.y, z: a.position.z, yaw: a.yaw })); });
    look.loose = () => this.topperOf(id);
    return look;
  }
  private topperOf(id: string) {
    const m = this.kit!.make(id, { level: this.kit!.low ? 1 : 0 });
    let at = -1;
    const only = () => {
      if (m.level === at) return;
      const t = m.node('topper');
      if (!t) return;
      at = m.level;
      m.object.traverse((o) => { if ((o as THREE.Mesh).isMesh) { let p: THREE.Object3D | null = o; while (p && p !== t) p = p.parent; if (!p) o.visible = false; } });
      const a = m.anchor('topper');
      if (a) m.object.position.copy(a.position).negate();
    };
    void m.ready.then(only);
    const g = new THREE.Group(); g.add(m.object);
    this.track(g, m, only);
    return g;
  }

  person(who: Who, seed: number, name?: string, role = ROLES[who]): CastLook {
    const c: Cast = PEOPLE[who], C = this.ctx?.services?.characters;
    const { gender } = castLook({ seed }, { role, name: name ?? (who === 'marshal' ? MARSHAL : undefined) }, C);
    const own = { seed, gender, role };
    if (c.job) {
      const model = c.model && castModelGender({ id: c.model }) === gender ? c.model : undefined;
      const has = (id: string) => !!this.ctx?.assets?.get?.(id);
      if (has(model ?? `chr_${c.job}_f`) || has(`chr_${c.job}_m`)) return { ...own, outfit: 'staff', occupation: c.job, backpack: false, ...(model ? { model } : {}) };
    }
    const m = pickModel(knownModels(this.cast(who, c.match)), gender, seed);
    const plain: CastLook = m ? { ...own, model: m.id, backpack: false } : { ...c.now, ...own };
    const named = name ?? (who === 'marshal' ? MARSHAL : undefined);
    return named && castNameGender(named) ? recurringLook(C, { name: named, id: `parade:${named}`, gender, shirt: c.now.shirt, backpack: false, outfit: c.now.outfit === 'player' ? undefined : c.now.outfit }, plain, role) : plain;
  }
  private casts = new Map<Who, ModelInfo[]>();
  private cast(who: Who, re: RegExp) {
    let l = this.casts.get(who);
    if (!l) {
      l = (this.ctx?.services.characters?.models?.() ?? []).filter((m) => { const w = `${m.id} ${m.name} ${m.occupation ?? ''}`.toLowerCase(); return re.test(w) && (who !== 'band' || /parade|march|drum/.test(w)); });
      this.casts.set(who, l);
    }
    return l;
  }

  private shell(r: RideLook) {
    const s = RIDES[r];
    return this.models.find((m) => m.info.kind === 'vehicle' && m.info.ride && m.info.ride.kind !== 'taxi' && (s.match.test(m.key) || m.info.ride.kind === s.kind));
  }
  ride(r: RideLook): { kind: VehicleKind; o: SpawnOpts } {
    const s = RIDES[r], q = this.shell(r)?.info.ride;
    if (q) return { kind: q.kind, o: q.model ? { modelId: q.model } : {} };
    return { kind: s.kind, o: { color: s.color } };
  }
  cover(r: RideLook, v: Vehicle): ((ch: Character) => (() => void)) | null {
    const q = this.shell(r);
    if (!q || !this.kit) return null;
    const m = this.kit.carry(v, q.id), ride = q.info.ride!;
    this.track(m.object, m);
    if (!ride.pose) return null;
    return (ch) => {
      const pose = ride.pose as Anim, off = this.ctx?.services.characters?.seatOffset?.(pose) ?? new THREE.Vector3(...(ride.seat_offset_m ?? [0, 0, 0])), w = new THREE.Vector3();
      v.unoccupied = true;
      if (ride.fit) ch.fitRide?.(ride.fit);
      ch.play(pose, 0);
      return () => {
        if (!m.spot('anchor_rider', w) && !m.spot('anchor_driver', w)) { w.copy(v.position); if (ride.seat) w.set(...ride.seat).applyAxisAngle(THREE.Object3D.DEFAULT_UP, v.yaw).add(v.position); }
        ch.object.position.set(w.x, w.y - off.y, w.z); ch.object.rotation.y = v.yaw;
      };
    };
  }

  act(who: Who): Anim {
    if (who === 'band') return this.anim('drum');
    if (who === 'prankster') return this.anim('kazoo');
    return this.anim(who === 'cheerleader' ? 'cheer' : 'wave', 'wave');
  }
  equip(who: Who, ch: Character) { if (who === 'band') ITEMS.wearSnare?.(ch); }
  score(ch: Character, k: number) { ITEMS.setParadeScore?.(ch, Math.round(k * 10)); }
  get windup() { return ITEMS.THROW && this.anim('throw') !== MOVES.throw.now ? ITEMS.THROW.release : 0; }
  hand(ch: Character): THREE.Vector3 | null { return this.windup ? ITEMS.throwFrom?.(ch) ?? null : null; }
  deck(look: Look): Spot3[] { return this.own(look) ? this.anchors(this.ids(look)[0], /^(anchor_)?crew_/) : []; }

  anim(m: Move, or?: Anim): Anim {
    const s = MOVES[m], C = this.ctx?.services.characters;
    for (const id of s.ids) if (C?.clipInfo?.(id as Anim)) return id as Anim;
    return or ?? s.now;
  }
}

export class FloatLook {
  root: THREE.Group; deck = FLOAT_DECK; pranked = false; model?: ParadeModel;
    spots: Spot3[] = [];
    loose?: () => THREE.Object3D;
  constructor(root: THREE.Group) { this.root = root; }
  get real() { return !!this.model; }
  spot(n: number): Spot3 { return this.spots[n] ?? this.spots[n % (this.spots.length || 1)] ?? { x: [-0.55, 0.55, 0][n % 3], y: this.deck, z: n % 3 === 2 ? 0.6 : 1.7 }; }
  setPranked(on: boolean) {
    this.pranked = on;
    if (this.model) this.model.pranked(on);
    else this.root.rotation.z = on ? 0.035 : 0;
  }
  detach(): THREE.Object3D | null {
    if (!this.model || !this.loose) return null;
    this.model.topper({ hidden: true });
    return this.loose();
  }
  reattach() { this.model?.topper(null); }
}


type Layer = [name: string, volume?: number, pitch?: number];
type Note = [voice: Voice, gain: number, delay?: number, hz?: number];
interface Cue {   clips?: string[];   play: Layer[];   kit?: Note[];   gap?: number }

const KAZOO = ['sfx_kazoo', 'kazoo', 'sfx_kazoo_toot', 'sfx_party_horn', 'party_horn', 'sfx_rubber_duck_kazoo', 'sfx_rubber_duck'];
export const CUES = {
  drums: { play: [['amb_drumline']] },
  crowd: { play: [['amb_crowd']] },
  rivalBand: { clips: ['amb_kazoo', 'amb_kazoo_band'], play: [['amb_drumline', 0.7, 1.45]] },
  stadium: { play: [['amb_stadium', 0.6]] },
  fire: { clips: ['sfx_confetti_cannon', 'sfx_party_popper', 'board_pop'], play: [['bus_brake', 0.45, 1.7], ['paper', 0.8, 1.2]], kit: [['kick', 0.5, 0, 1.3]] },
  hit: { play: [['impact_soft', 0.6, 1.2], ['paper', 0.6, 1.4]] },
  empty: { play: [['click', 0.8, 0.8]], gap: 1 },
  refill: { play: [['collect', 0.7], ['handbrake', 0.5, 1.3]] },
  pickup: { play: [['collect', 0.7]] },
  kazoo: { clips: KAZOO, play: [['horn_moped', 0.7, 1.6]], gap: 0.9 },
  kazooFanfare: { clips: ['sfx_kazoo_fanfare', ...KAZOO], play: [['bowl_brass', 0.5, 1.6], ['horn_moped', 0.7, 1.5]], gap: 4 },
  kazooTaunt: { clips: KAZOO, play: [['horn_moped', 0.7, 1.5], ['life_laugh', 0.6]], gap: 2 },
  kazooSad: { clips: ['sfx_sad_trombone', 'sfx_kazoo_sad'], play: [['horn_moped', 0.6, 0.8]], kit: [['tuba', 0.35, 0, 98], ['tuba', 0.35, 0.3, 87]], gap: 4 },
  raid: { clips: ['sfx_kazoo_fanfare', ...KAZOO], play: [['horn_moped', 0.8, 1.4], ['whistle', 0.5]], gap: 4 },
  prank: { play: [['spray', 0.9], ['horn_moped', 0.6, 1.7]] },
  hurt: { play: [['impact_plastic', 0.7], ['ooh', 0.4]], gap: 1.2 },
  topper: { play: [['impact_wood', 0.9, 0.8], ['gasp', 0.7], ['ooh', 0.7]] },
  wreck: { play: [['hit_crumple', 0.9], ['ooh', 1], ['buzzer', 0.5]] },
  clean: { play: [['splash', 0.7], ['checkpoint', 0.5]] },
  repair: { play: [['hammer', 0.8], ['checkpoint', 0.5]] },
  splash: { play: [['splash', 0.9, 1.1]] },
  splashBig: { play: [['splash_big', 0.8]] },
  pop: { clips: ['sfx_balloon_pop', 'board_pop'], play: [['clap', 1, 0.8], ['impact_plastic', 0.6, 1.6]] },
  deflate: { clips: ['sfx_balloon_deflate'], play: [['bus_brake', 0.9, 0.7], ['bike_brake', 0.25, 0.5]] },
  throw: { play: [['swing', 0.7]] },
  slip: { play: [['tire_chirp', 0.7], ['puddle_splash', 0.7]], gap: 1 },
  foam: { play: [['spray', 0.8, 0.7]] },
  topple: { play: [['impact_wood', 0.9], ['impact_plastic', 0.7, 0.8]] },
  cheer: { play: [['cheer']] },
  whoop: { play: [['life_whoop', 0.8]] },
  applause: { play: [['applause']] },
  roar: { play: [['bowl_roar']] },
  chant: { play: [['bowl_chant', 0.7]] },
  groan: { play: [['ooh', 0.7]], gap: 1 },
  laugh: { play: [['life_laugh', 0.7]], gap: 1.5 },
  fanfare: { play: [['bowl_brass', 0.8]], gap: 2 },
  honk: { play: [['horn_double', 0.6]] },
  whistle: { play: [['whistle', 0.6]] },
  bell: { play: [['bike_bell', 0.7]] },
  drumHit: { play: [], kit: [['snare', 0.6], ['kick', 0.6], ['crash', 0.35]] },
  drumRoll: { play: [], kit: Array.from({ length: 12 }, (_, i): Note => ['snare', 0.25 + i * 0.03, i * 0.07]).concat([['crash', 0.5, 0.86], ['kick', 0.7, 0.86]]) },
  good: { play: [['checkpoint', 0.7]] },
  bad: { play: [['buzzer', 0.6]], gap: 1 },
  alert: { play: [['notify', 0.8]], gap: 1 },
  tick: { play: [['countdown', 0.6]] },
  win: { play: [['bowl_brass', 0.9], ['bowl_roar', 0.8]], kit: [['crash', 0.5]] },
} satisfies Record<string, Cue>;
export type Sound = keyof typeof CUES;

type V3 = { x: number; y: number; z: number };
export class Sounds {
  private a?: AudioService; private kit: Synth; private last = new Map<Sound, number>(); private ear: () => V3;
  constructor(a: AudioService | undefined, ear: () => V3) {
    this.a = a; this.ear = ear; this.kit = new Synth(a);
    a?.warm?.([...new Set(Object.values(CUES).flatMap((c: Cue) => c.play.map((l) => l[0])))].filter((n) => !n.startsWith('amb_')));
    this.kit.warm(['kick', 'snare', 'crash', 'tuba']);
  }
  private clip(c: Sound) { return (CUES[c] as Cue).clips?.find((n) => this.a?.has?.(n)); }
  private layers(c: Sound): Layer[] { const clip = this.clip(c); return clip ? [[clip]] : CUES[c].play; }
  name(c: Sound) { return this.layers(c)[0]?.[0] ?? 'notify'; }
  play(c: Sound, volume = 1, at?: V3) {
    const q: Cue = CUES[c], now = performance.now() / 1000;
    if (q.gap && now - (this.last.get(c) ?? -99) < q.gap) return;
    this.last.set(c, now);
    const clip = this.clip(c);
    if (clip) { this.a?.play(clip, { volume, at, pitch: clip === 'sfx_kazoo' || clip === 'sfx_confetti_cannon' ? 0.97 + Math.random() * 0.06 : 1 }); return; }
    const jitter = 0.95 + Math.random() * 0.1;
    for (const [n, v = 1, p = 1] of q.play) this.a?.play(n, { volume: v * volume, at, pitch: p * jitter });
    if (!q.kit) return;
    const e = this.ear(), k = at ? Math.max(0, 1 - Math.hypot(at.x - e.x, at.z - e.z) / 80) : 1;
    if (k > 0.05) for (const [v, g, d, hz] of q.kit) this.kit.hit(v, g * volume * k, d, hz);
  }
  close() { this.kit.close(); }
}
