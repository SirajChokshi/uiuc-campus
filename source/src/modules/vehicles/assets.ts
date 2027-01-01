import * as THREE from 'three';
import type { AssetEntry, Assets } from '../../core/assets.ts';
import { isHifi, tiersOf } from '../../core/hifi.ts';
import type { RideFit } from '../characters/api.ts';
import type { SpawnOpts, VehicleKind } from './api.ts';
import { isTaxi, looksOf } from './cabby-fleet/retired.ts';
import { laidLoops } from './climb/bars/loops.ts';
import { HELM_PENDING, settleHelm } from './cabinfit/helm.ts';
import { assetLayout, helmOf, refineLayout } from './cabinfit/layout.ts';
import { driverDoor, levelDoors } from './cardoor.ts';
import { rigBrakes } from './climb/brakes/brakes.ts';
import { fanOf, sliceFolds, within } from './climb/bellows/fan.ts';
import { giveBack, lampSource, withhold } from './climb/damage/hidden.ts';
import { noteDoors } from './dooranim/layout.ts';
import { mended } from './climb/mend/tyres.ts';
import { Components, linearLevels, Packed, STRIDE } from './compiled.ts';
import { seatBases, seated } from './climb/seats/base.ts';
import { FINISH_STEP, finishFor, isDetailedCar, FINISH } from './finish.ts';
import { wheelCode, wheelParts } from './climb/wheels/rims.ts';
import type { Skin } from './material.ts';
import { fitGlass } from './drive-models/glass.ts';
import { fitLamps } from './njam/bikelamps.ts';
import { L, M, MeshBuilder, RIG, SECTION, WHITE_UV, type P3, type Rig } from './mesh.ts';
import { cabinOf, lightCabin, type Cabin } from './climb/research/buscabin.ts';
import { denseOf } from './dense.ts';
import { MidAtlas } from './drive-atlas/atlas.ts';
import { shrunkSize, stillLent } from './drive-skins/share.ts';
import { HIP, rideFit, slotSign, steeringThrough, type Steering, type Model, type Part, type Sign, type SignPreset, type SignSlot, type WheelSlot } from './model.ts';
import { authoredHue, authoredLens, coverBareLamps, glowsColoured, hues, isLens, lensTint, readLens } from './climb/lamps/lens.ts';
import { sampleFleet } from './mix.ts';
import { restorePaint } from './climb/farpaint/mask.ts';
import { arched } from './climb/mend/arches.ts';
import { crankRigs } from './nride/cranks.ts';
import { spent } from './memcap/spent.ts';
import { paneTone } from './popin/parked-panes.ts';
import { deferring, gathering, settled } from './drive-load/away.ts';
import { remadeBy, remakeOf, type Remake } from './skin-pixels.ts';
import { SPECS, type Spec } from './specs.ts';
import { releaseAuthored } from './wreck/authored/index.ts';
import { notesFor, noting, type Notes } from './wreck/authored/read.ts';

const ALIASES: Record<VehicleKind, string[]> = {
  sedan: ['sedan', 'saloon'], hatchback: ['hatchback', 'compact'], suv: ['suv', 'crossover'], pickup: ['pickup', 'pickup_truck'],
  van: ['van', 'minivan'], sports: ['sports', 'sports_car', 'sportscar', 'coupe'], taxi: ['taxi', 'cab'], police: ['police', 'police_car'],
  ambulance: ['ambulance'], firetruck: ['firetruck', 'fire_truck', 'fire_engine'], bus: ['bus', 'city_bus', 'transit_bus'],
  truck: ['truck', 'box_truck', 'delivery_truck'], bike: ['bike', 'bicycle', 'ebike', 'e_bike'], scooter: ['scooter', 'escooter', 'e_scooter'],
};
const KNOWN = new Set([...Object.values(ALIASES).flat(), 'other']);

export type Role = VehicleKind | 'articulated' | 'cutaway' | 'coach' | 'school' | 'moped' | 'cart' | 'plow' | 'foodtruck';
export const KIND_OF: Record<Role, VehicleKind> = { ...(Object.fromEntries(Object.keys(ALIASES).map((k) => [k, k])) as Record<VehicleKind, VehicleKind>), articulated: 'bus', cutaway: 'bus', coach: 'bus', school: 'bus', moped: 'scooter', cart: 'hatchback', plow: 'hatchback', foodtruck: 'truck' };
const EXTRA: Record<string, Partial<Spec>> = {
  articulated: { name: 'Articulated bus', l: 18.5, mass: 16000, accel: 2.2, steer: 0.58 },
  cutaway: { name: 'Shuttle bus', l: 7.2, mass: 5000, accel: 3.6, brake: 9, r: 0.37, tw: 0.26 },
  coach: { name: 'Coach', w: 2.59, h: 3.5, l: 13.9, mass: 12000, accel: 2.6, top: 36, steer: 0.72 },
  school: { name: 'School bus', w: 2.44, h: 3.2, l: 11.5, mass: 9000, r: 0.52, accel: 2.5, top: 30, color: '#f2a900' },
  foodtruck: { name: 'Food truck' },
  plow: { name: 'Sidewalk plow', w: 1.6, h: 2.05, l: 3.5, mass: 1300, r: 0.34, tw: 0.22, accel: 2.4, top: 10, brake: 8, grip: 1.2, tough: 0.6 },
  moped: { name: 'Moped', w: 0.72, h: 1.23, l: 1.77, mass: 220, r: 0.22, accel: 3, top: 13.4 },
  cart: { name: 'Utility cart', w: 1.22, h: 1.85, l: 2.9, mass: 700, r: 0.25, tw: 0.18, accel: 2.6, top: 9, brake: 8, grip: 1, tough: 0.6, color: '#ffffff' },
};
export const specOf = (role: Role): Spec => (EXTRA[role] ? { ...SPECS[KIND_OF[role]], ...EXTRA[role] } : SPECS[KIND_OF[role]]);

const SERVICES: Record<string, Role> = { intercity: 'coach', charter: 'coach', coach: 'coach', school: 'school' };
const LOCAL = new Set(['transit', 'local', 'city', 'fixed_route']);
const SHUTTLES = new Set(['paratransit', 'cutaway', 'ondemand', 'on_demand', 'shuttle']);

function extraRole(e: AssetEntry): Role | 'none' | undefined {
  const x = e.extra ?? {}, tags = e.tags ?? [];
  if (['bus', 'school_bus', 'schoolbus', 'coach'].includes(e.subcategory ?? '') || x.kind === 'bus') {
    const service = typeof x.service === 'string' ? x.service.toLowerCase() : '';
    if (Object.hasOwn(SERVICES, service)) return x.articulation ? 'none' : SERVICES[service];
    if (SHUTTLES.has(service)) return 'cutaway';
    if (service && !LOCAL.has(service)) return 'none';
    if (fleetCount(e) === 0) return 'none';
    if (tags.some((t) => t === 'intercity' || t === 'motorcoach') || e.subcategory === 'coach') return x.articulation ? 'none' : 'coach';
    if (tags.includes('schoolbus') || e.subcategory?.startsWith('school')) return 'school';
    return x.articulation ? 'articulated' : x.fixed_route === false || tags.includes('cutaway') ? 'cutaway' : undefined;
  }
  if ((e.subcategory === 'truck' || x.kind === 'truck') && tags.some((t) => t === 'foodtruck' || t === 'food_truck' || t === 'food')) return 'foodtruck';
  if (e.subcategory !== 'other') return undefined;
  if (x.kind === 'sidewalk_plow') return 'plow';
  return x.kind === 'moped' || tags.includes('moped') ? 'moped' : x.kind === 'cart' || tags.includes('cart') ? 'cart' : undefined;
}
export const roleOf = (kind: VehicleKind, body?: SpawnOpts['body']): Role => (kind === 'bus' && body && body !== 'standard' ? body : kind);

export function matchAssets(entries: Iterable<AssetEntry>, kind: Role): AssetEntry[] { return rank(entries, kind).map((o) => o.e); }

function fleetCount(e: AssetEntry) {
  const c = e.extra?.fleet_active_2025;
  return typeof c === 'number' && Number.isFinite(c) && c >= 0 ? c : undefined;
}

function fleetWeights(role: Role, list: readonly AssetEntry[]): number[] | null {
  if (KIND_OF[role] !== 'bus') return null;
  const counts = list.map(fleetCount), known = counts.filter((c): c is number => !!c);
  if (!known.length) return null;
  const mean = known.reduce((a, b) => a + b, 0) / known.length;
  return list.map((e, i) => counts[i] ?? (isRare(e) ? 1 : mean));
}

export function chooseFleet(all: Iterable<AssetEntry>, role: Role, n: number, turn: number) {
  const ranked = rank(all, role);
  if (!ranked.length || KIND_OF[role] !== 'bus') return null;
  const list = ranked.filter((o) => o.score >= ranked[0].score).map((o) => o.e), w = fleetWeights(role, list);
  return w ? sampleFleet(list, w, n, turn) : null;
}

export function chooseAssets(all: Iterable<AssetEntry>, role: Role, n: number, area: number): AssetEntry[] {
  const fleet = chooseFleet(all, role, n, area);
  if (fleet) return fleet.map((d) => d.item);
  const ranked = rank(all, role);
  if (ranked.length <= n) return ranked.map((o) => o.e);
  const top = ranked[0].score, fit = ranked.filter((o) => o.score >= top).map((o) => o.e);
  const pool = fit.length >= n ? fit : ranked.map((o) => o.e);
  const pinned = (role === 'bike' || role === 'scooter') && pool[0] === ranked[0].e && ranked[0].score > ranked[1].score ? [pool.shift()!] : [];
  const fine = pool.filter((e) => isDetailedCar(e, role) && !isRare(e));
  if (fine.length) {
    if (fine.length >= n) return Array.from({ length: n }, (_, i) => fine[(area * n + i) % fine.length]);
    for (const e of fine) { pinned.push(e); pool.splice(pool.indexOf(e), 1); }
  }
  const take = (list: AssetEntry[], k: number) => {
    const start = list.length ? (area * k) % list.length : 0;
    return [...list.slice(start), ...list.slice(0, start)].slice(0, k);
  };
  if (KIND_OF[role] === 'bus' && n > 1) {
    const ev = pool.filter(isElectric), rest = pool.filter((e) => !ev.includes(e));
    if (ev.length && rest.length) {
      const k = Math.min(ev.length, Math.max(n - rest.length, Math.min(n - 1, Math.max(1, Math.round((n * ev.length) / pool.length)))));
      return [...take(rest, n - k), ...take(ev, k)];
    }
  }
  const k = n - pinned.length;
  const out = take(pool, k);
  if (k > 1) {
    const seasonal = take(pool.filter((e) => seasonOf(e)), 1)[0];
    if (seasonal && !out.some((e) => seasonOf(e))) out[k - 1] = seasonal;
    if (out.every(isRare)) { const common = take(pool.filter((e) => !isRare(e)), 1)[0]; if (common) out[0] = common; }
  }
  return [...pinned, ...out];
}

const SEASONS = ['spring', 'summer', 'autumn', 'winter'];
export const seasonOf = (e: AssetEntry) => (typeof e.extra?.season === 'string' && SEASONS.includes(e.extra.season) ? e.extra.season : undefined);

const OWN_KINDS: VehicleKind[] = ['sports', 'sedan', 'hatchback', 'suv', 'pickup'];
export const isOwnCar = (e: AssetEntry) => e.extra?.default_car === true && OWN_KINDS.some((k) => matchAssets([e], k).length > 0);
export function ownCar(entries: Iterable<AssetEntry>): { kind: VehicleKind; id: string } | null {
  const marked = [...entries].filter((e) => e.extra?.default_car === true).sort((a, b) => (a.id < b.id ? -1 : 1));
  for (const e of marked) for (const kind of OWN_KINDS) if (matchAssets([e], kind).length) return { kind, id: e.id };
  return null;
}

export function isRare(e: AssetEntry) {
  const r = e.extra?.rare;
  return typeof r === 'boolean' ? r : (e.tags ?? []).some((t) => t === 'maintenance' || t === 'facilities');
}

export const isShared = (e: AssetEntry) => !!e.extra?.shared || (e.tags ?? []).some((t) => t === 'shared' || t === 'bikeshare' || t === 'bike_share');
const UTILITY = new Set(['work', 'utility', 'cargo', 'commercial', 'maintenance', 'facilities', 'security', 'delivery', 'contractor']);

export function isElectric(e: AssetEntry) {
  const drive = String(e.extra?.powertrain ?? e.tags?.find((t) => t === 'electric' || t === 'ev') ?? '');
  return /electric|fuel.?cell|battery|\bev\b|\bbev\b/i.test(drive) && !/hybrid|diesel|gas|petrol/i.test(drive);
}

function rank(entries: Iterable<AssetEntry>, kind: Role): { e: AssetEntry; score: number }[] {
  kind = looksOf(kind);
  const names = ALIASES[kind as VehicleKind], s = specOf(kind), out: { e: AssetEntry; score: number }[] = [];
  for (const e of entries) {
    if (e.category !== 'vehicles' || isTaxi(e)) continue;
    const tags = e.tags ?? [], sub = e.subcategory ?? '', x = e.extra ?? {};
    let score = extraRole(e) || !names ? (extraRole(e) === kind ? 3 : 0) : typeof x.kind === 'string' && x.kind in ALIASES ? (x.kind === kind ? 3 : 0)
      : sub === 'truck' && tags.includes('pickup') ? (kind === 'pickup' ? 1 : 0)
      : KNOWN.has(sub) ? (names.includes(sub) ? 3 : 0)
      : sub === 'other' ? 0
      : names.some((n) => tags.includes(n)) ? 1 : 0;
    if (!score) continue;
    const len = e.scale?.size_m?.[2], tris = e.lods?.find((l) => l.level === 0)?.triangles;
    if (len && (len < s.l * (s.two ? 0.55 : 0.7) || len > s.l * 1.3)) continue;
    if (tris !== undefined && (tris < (s.two ? 3000 : kind === 'cart' || kind === 'plow' ? 6000 : 12000) || tris > (isHifi(e) ? 300000 : 90000))) continue;
    if (e.nodes && !e.nodes.some((n) => n.startsWith('wheel_'))) continue;
    if (x.ride_pose === 'skate') continue;
    if (tags.includes('mtd') || tags.includes('uipd')) score += 1;
    if (isShared(e)) score += 2;
    out.push({ e, score });
  }
  return out.sort((a, b) => b.score - a.score);
}

export function corralSlots(entries: Iterable<AssetEntry>) {
  const found = [...entries].filter((e) => e.category === 'props' && /^(bike_share|bike_rack)$/.test(e.subcategory ?? '') && e.tags?.some((t) => t === 'bikeshare' || t === 'bike_share') && !e.extra?.placements);
  if (found.length !== 1 || !((found[0].scale?.size_m?.[0] ?? 0) > 2)) return undefined;
  const anchors = (found[0].extra?.anchors ?? {}) as Record<string, { position?: unknown; yaw?: unknown }>;
  const out = Object.entries(anchors).filter(([k, a]) => k.startsWith('anchor_bike') && isP3(a?.position)).map(([, a]) => {
    const [x, , z] = a.position as P3;
    return { x, z, yaw: typeof a.yaw === 'number' && Number.isFinite(a.yaw) ? a.yaw : 0 };
  });
  return out.length ? out : undefined;
}

const CHANNEL: [RegExp, number][] = [[/indicator_l/, L.left], [/indicator_r/, L.right], [/head/, L.head], [/brake/, L.brake], [/tail|rear/, L.tail], [/reverse/, L.reverse], [/interior|cabin/, L.cabin], [/emergency|siren/, L.emA]];
const GLOW: Record<number, number> = { [L.head]: 0xfff4e0, [L.tail]: 0xff1008, [L.brake]: 0xff1008, [L.left]: 0xff8a10, [L.right]: 0xff8a10, [L.reverse]: 0xffffff, [L.cabin]: 0xfff0d8 };

const v3 = new THREE.Vector3(), n3 = new THREE.Vector3();
const isP3 = (a: unknown): a is P3 => Array.isArray(a) && a.length === 3 && a.every((n) => typeof n === 'number');

const SIDE = 256;
const texel = (u: number, v: number) => (Math.min(SIDE - 1, Math.floor((v - Math.floor(v)) * SIDE)) * SIDE + Math.min(SIDE - 1, Math.floor((u - Math.floor(u)) * SIDE))) * 4;
const pixelCache = new Map<unknown, { d: Uint8ClampedArray; n: number } | null>();
function sampler(t: THREE.Texture | null) {
  const img = t?.image as CanvasImageSource | undefined;
  if (!img) return null;
  let c = pixelCache.get(img);
  if (c === undefined) {
    try {
      const n = SIDE, cv = document.createElement('canvas'); cv.width = cv.height = n;
      const g = cv.getContext('2d', { willReadFrequently: true })!; g.drawImage(img, 0, 0, n, n);
      c = { d: g.getImageData(0, 0, n, n).data, n };
    } catch { c = null; }
    pixelCache.set(img, c);
  }
  if (!c) return null;
  return { raw: c.d };
}

function packMaps(scene: THREE.Object3D, keepOut: (m: THREE.MeshStandardMaterial) => boolean) {
  const maps = new Set<THREE.Texture>();
  let ok = true;
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh, m = mesh.material as THREE.MeshStandardMaterial;
    if (!mesh.isMesh || Array.isArray(m) || !m.map?.image || keepOut(m)) return;
    const UV = mesh.geometry.attributes.uv;
    if (!UV) { ok = false; return; }
    for (let i = 0; i < UV.count && ok; i++) { const u = UV.getX(i), v = UV.getY(i); if (u < -0.01 || v < -0.01 || u > 1.01 || v > 1.01) ok = false; }
    if (ok) maps.add(m.map);
  });
  if (!ok || maps.size < 2 || maps.size > 15) return null;
  return new MidAtlas(maps);
}

interface Work { color: 'amber' | 'white'; tint: number; mid: number; lamps: P3[] }

function workLamps(scene: THREE.Object3D, x: Record<string, unknown>): Work | undefined {
  const kind = typeof x.emergency_kind === 'string' ? x.emergency_kind : '';
  const color = /amber|yellow|orange/.test(kind) ? 'amber' : /white|clear/.test(kind) ? 'white' : null;
  if (!color) return undefined;
  const groups: { box: THREE.Box3 }[] = [];
  scene.getObjectByName('light_emergency')?.traverse((o) => {
    const P = (o as THREE.Mesh).geometry?.attributes.position;
    if (!P) return;
    for (let i = 0; i < P.count; i++) {
      v3.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld);
      const g = groups.find((q) => q.box.distanceToPoint(v3) < 0.25 && (Math.sign(q.box.min.x) === Math.sign(v3.x) || Math.abs(v3.x) < 0.2));
      if (g) g.box.expandByPoint(v3); else groups.push({ box: new THREE.Box3(v3.clone(), v3.clone()) });
    }
  });
  if (!groups.length) return undefined;
  const lamps = groups.sort((a, b) => b.box.max.y - a.box.max.y).slice(0, 8).map((q) => q.box.getCenter(new THREE.Vector3()).toArray() as P3);
  const xs = groups.flatMap((q) => [q.box.min.x, q.box.max.x]), lo = Math.min(...xs), hi = Math.max(...xs);
  return { color, tint: color === 'amber' ? 0xff8a00 : 0xe8f0ff, mid: hi - lo < 0.3 ? Infinity : (lo + hi) / 2, lamps };
}

interface Bend { rear?: string; bellows?: string; pivot?: P3; max_rad?: number; fan?: Rig | null }

interface Group { b: Packed; verts: number; faces: number; skin: Skin | null; glass?: boolean }
const rp = new Components(), rn = new Components(), ruv = new Components(), rc = new Components(), R = new THREE.Vector3(), tint = new Map<number, THREE.Color>();
const glint = (hex: number, k: number) => { let c = tint.get(hex * 2 + k); if (!c) tint.set(hex * 2 + k, (c = new THREE.Color().set(hex).multiplyScalar(k))); return c; };

interface Compiled { parts: Part[]; sign: MeshBuilder | null; painted: boolean; glazed: boolean }

export function doorRigs(scene: THREE.Object3D, clip: THREE.AnimationClip | undefined): Map<string, Rig> {
  const out = new Map<string, Rig>();
  if (!clip) return out;
  const nodes = new Set(clip.tracks.map((t) => t.name.slice(0, t.name.lastIndexOf('.'))));
  const mixer = new THREE.AnimationMixer(scene), act = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1);
  act.clampWhenFinished = true;
  const list = [...nodes].map((n) => scene.getObjectByName(n)).filter((o): o is THREE.Object3D => !!o);
  scene.updateMatrixWorld(true);
  const closed = list.map((o) => o.matrixWorld.clone());
  act.play(); mixer.setTime(clip.duration); scene.updateMatrixWorld(true);
  list.forEach((o, i) => {
    const e = o.matrixWorld.clone().multiply(closed[i].invert()).elements;
    const c = e[0], s = e[8], ang = Math.atan2(s, c), det = 2 - 2 * c;
    if (Math.abs(ang) < 0.2 || Math.abs(e[5] - 1) > 0.02) return;
    const tx = e[12], tz = e[14];
    out.set(o.name, [((1 - c) * tx + s * tz) / det, ang, ((1 - c) * tz - s * tx) / det, RIG.door]);
  });
  act.stop(); mixer.uncacheRoot(scene); scene.updateMatrixWorld(true);
  return out;
}

function compile(scene: THREE.Object3D, two: boolean, lod: number, signMat: string | undefined, fork: P3 | null, bus: boolean, doors: Map<string, Rig>, swatch: THREE.Color | null, bend?: Bend, work?: Work, detailed = false, room: Cabin | null = null, notes?: Notes, tyreSize?: unknown): Compiled {
  scene.updateMatrixWorld(true);
  const groups = new Map<string, Group>();
  const fills: (() => void)[] = [], lin = linearLevels(), away = gathering(scene, lod);
  const sign = new MeshBuilder();
  let painted = false, glazed = false;
  const pack = lod === 1 && !two ? packMaps(scene, (m) => (signMat ? m.name === signMat : bus && SIGN_MAT.test(m.name)) || m.alphaTest > 0 || (m.transparent && !!m.map)) : null;
  const bare = detailed && lod < 2 && !pack && typeof document !== 'undefined' ? coverBareLamps(scene) : null;
  const nm = new THREE.Matrix3();
  const rims = detailed && lod < 2 ? wheelParts(scene, tyreSize, lod === 1, (t) => { const s = sampler(t); return s && { raw: s.raw, side: SIDE }; }, lin) : null;
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || Array.isArray(mesh.material) || (mesh as THREE.SkinnedMesh).isSkinnedMesh) return;
    const src = mesh.material as THREE.MeshPhysicalMaterial;
    if (bend?.fan && within(mesh, bend.bellows!)) sliceFolds(mesh, bend.fan);
    const geo = mesh.geometry, P = geo.attributes.position;
    if (!P) return;
    let rig: Rig = [0, 0, 0, RIG.fixed], lit = '', section = 0;
    for (let a: THREE.Object3D | null = mesh; a && a !== scene; a = a.parent) {
      if (bend && !section) section = a.name === bend.rear ? 2 : a.name === bend.bellows ? 1 : 0;
      if (!lit && a.name.startsWith('light_')) lit = lampSource(a.name);
      if (rig[3] || rig[1] || rig === bend?.fan) continue;
      const c = a.getWorldPosition(v3);
      const door = doors.get(a.name);
      if (door) rig = door;
      else if (a.name.startsWith('wheel_')) { if (!a.parent?.name.startsWith('wheel_')) rig = [c.x, c.y, c.z, a.name.startsWith('wheel_f') ? RIG.steerRoll : RIG.roll]; }
      else if (fork && a.name === 'steer') rig = [fork[0], fork[1], fork[2], RIG.steer];
      else if (bend?.fan && a.name === bend.bellows) rig = bend.fan;
    }
    const isSign = signMat ? src.name === signMat : bus && SIGN_MAT.test(src.name);
    const lamp: number = isSign ? 0 : CHANNEL.find(([r]) => r.test(lit || (src.name.startsWith('emissive_') ? src.name : '')))?.[1] ?? (src.name.startsWith('emissive_') ? L.always : 0);
    const beacon = !!work && lamp === L.emA, ch = lamp;
    const glass = src.transparent && !src.map;
    const paint = src.name.startsWith('paint');
    const sc = src.color, tinted = paint && !!sc && (Math.max(sc.r, sc.g, sc.b) - Math.min(sc.r, sc.g, sc.b) > 0.05 || (!!swatch && Math.abs(swatch.r - sc.r) + Math.abs(swatch.g - sc.g) + Math.abs(swatch.b - sc.b) < 0.01));
    const albedo = sc && !tinted ? sc : new THREE.Color(1, 1, 1);
    painted ||= paint; glazed ||= glass;
    const fin = detailed && lod < 2 && !isSign && !glass ? finishFor(src, mesh.parent?.name === 'steer' ? 'steer' : mesh.name, ch, rig[3] === RIG.roll || rig[3] === RIG.steerRoll) : 0;
    const map = src.map && !isSign ? src.map : null;
    const flat = lod === 2 && !src.alphaTest;
    const packed = !!pack && !isSign && !src.alphaTest && !(src.transparent && src.map), tile = packed && map ? pack.tiles.get(map) : undefined;
    const tex = flat ? sampler(map) : null, orm = flat || packed ? sampler(src.roughnessMap) : null;
    const keep = !!map && !tex && !packed;
    const pane = glass && lod < 2 && !packed;
    const key = pane ? 'glass' : packed ? 'pack' : keep ? `${map!.uuid}|${src.roughnessMap?.uuid}|${src.normalMap?.uuid}|${src.alphaTest}|${src.side}${fin ? '|f' : ''}` : 'flat';
    let g: Group | null = null;
    if (!isSign) {
      g = groups.get(key) ?? null;
      if (!g) groups.set(key, (g = { b: null!, verts: 0, faces: 0, glass: pane, skin: packed ? { map: pack.tex, orm: null, normal: null, ao: false, alphaTest: 0, double: false, ...(detailed && { finish: true }) } : keep ? { map: map!, orm: ch && !fin ? null : src.roughnessMap, normal: lod < 2 ? src.normalMap : null, ao: !!src.aoMap && src.aoMap === src.roughnessMap, alphaTest: src.alphaTest, double: src.side === THREE.DoubleSide, ...(fin && { finish: true }) } : null }));
    }
    const N = geo.attributes.normal, UV = geo.attributes.uv, I = geo.index, whole: Rig = [rig[0], rig[1], rig[2], section * SECTION + rig[3]];
    if (isSign || !g) {
      fills.push(() => {
        nm.getNormalMatrix(mesh.matrixWorld);
        const flip = mesh.matrixWorld.determinant() < 0, base = sign.count, blank = { ...M.glass };
        sign.rig = whole;
        for (let i = 0; i < P.count; i++) {
          v3.fromBufferAttribute(P, i).applyMatrix4(mesh.matrixWorld);
          if (N) n3.fromBufferAttribute(N, i).applyMatrix3(nm); else n3.set(0, 1, 0);
          if (N) v3.addScaledVector(n3.normalize(), 0.006);
          sign.vert(v3.x, v3.y, v3.z, n3.x, n3.y, n3.z, blank, UV ? UV.getX(i) : 0, UV ? UV.getY(i) : 0);
        }
        const n = I ? I.count : P.count, at = (i: number) => base + (I ? I.getX(i) : i);
        for (let i = 0; i + 2 < n; i += 3) sign.idx.push(at(i), at(flip ? i + 2 : i + 1), at(flip ? i + 1 : i + 2));
      });
      return;
    }
    const G = g;
    const rim = fin === FINISH.wheel && (keep || packed) ? rims?.get(mesh) : undefined;
    notes?.add(mesh, G);
    if (keep && G.skin && !G.skin.orm) G.skin.orm = src.roughnessMap;
    G.verts += P.count; G.faces += (I ? I.count : P.count) - (I ? I.count : P.count) % 3;
    fills.push(() => {
      const C = src.vertexColors ? geo.attributes.color : undefined, n = P.count;
      nm.getNormalMatrix(mesh.matrixWorld);
      const flip = mesh.matrixWorld.determinant() < 0;
      let rough = src.roughness ?? 0.5, metal = ch && keep ? 0.1 : src.metalness ?? 0;
      if (ch && keep) rough = 0.25;
      if (keep && ch && src.roughnessMap) { rough = src.roughness; metal = src.metalness; }
      else if (ch && !keep && src.roughnessMap && !orm) { rough = 0.25; metal = 0.1; }
      let coat = (paint ? 1 : src.clearcoat ?? (ch ? 1 : 0)) * 0.99 + (paint ? 2 : 0), lift = 0;
      const opaque = glass && !pane, tinted = opaque ? M.glass : null;
      if (tinted) { rough = tinted.rough; metal = tinted.metal; coat = tinted.coat * 0.99; }
      if (fin && (keep || packed)) lift = fin * FINISH_STEP + (rim ? wheelCode(rim) : 0);
      else if (pane && detailed) { metal = src.opacity; coat = 1; }
      const split = work ? work.mid : 0;
      const lensed = !ch && !paint && !glass && isLens(src);
      if (lensed) { coat = 0.99; metal *= 0.6; }
      const neutral = !opaque && !beacon && !flat && ch > 0 && !!map && Math.max(albedo.r, albedo.g, albedo.b) - Math.min(albedo.r, albedo.g, albedo.b) < 0.1;
      const bar = ch === L.emA, lampTex = neutral && glowsColoured(ch) && UV ? sampler(map) : null;
      const lens = lampTex ? readLens(geo, { raw: lampTex.raw, side: SIDE }, lin, bar, C) : null;
      const own = neutral && (!!fin || bar || (glowsColoured(ch) ? (lens ? lens.coloured > 0.5 : !!authoredHue(src)) : authoredLens(src)));
      const fixed = beacon ? glint(work!.tint, 0.8) : !opaque && !own && !(fin && map) && GLOW[ch] !== undefined && albedo.r > 0.95 && albedo.g > 0.95 ? glint(GLOW[ch], ch === L.head ? 0.9 : 0.6) : null;
      const dye = own && !bar ? lensTint(albedo, lens, src) : null, shade = own && bar && lens?.each ? hues(C, lens.each, n) : C;
      if (fixed && orm) { rough = 0.25; metal = 0.1; }
      if (away?.open) { away.add(G, geo, fixed ? undefined : shade, { m: mesh.matrixWorld, nm, rig: whole, flip, col: fixed ?? dye ?? albedo, rough, metal, coat, ch, lift, split, keep, lit: room && G.skin && !G.glass ? src : undefined }); return; }
      const base = G.b.count, PS = rp.read(P, 3), first = G.b.shape(n, PS, N ? rn.read(N, 3) : null, mesh.matrixWorld.elements, nm.elements, whole);
      const out = G.b.buf, uv = UV ? ruv.read(UV, 2) : null, vc = shade ? rc.read(shade, 3) : null, col = tinted ? paneTone(bus) : fixed ?? dye ?? albedo;
      const dyed = !opaque && !fixed, sample = dyed ? tex : null, reads = dyed && (tex || packed) ? orm : null, vary = dyed && !!(vc || sample || reads);
      const white = packed && pack ? pack : null;
      white?.add(fixed || opaque ? null : tile, first, n, ch > 0);
      const ar = (dye ?? albedo).r, ag = (dye ?? albedo).g, ab = (dye ?? albedo).b, ao = !!src.aoMap && src.aoMap === src.roughnessMap;

      for (let i = 0, o = first; i < n; i++, o += STRIDE) {
        const u = uv ? uv[i * 2] : 0, v = uv ? uv[i * 2 + 1] : 0;
        if (vary) {
          R.set(ar, ag, ab);
          if (vc) { R.x *= vc[i * 3]; R.y *= vc[i * 3 + 1]; R.z *= vc[i * 3 + 2]; }
          if (sample) { const t = sample.raw, q = texel(u, v); R.x *= lin[t[q]]; R.y *= lin[t[q + 1]]; R.z *= lin[t[q + 2]]; }
          if (reads) {
            const t = reads.raw, q = texel(u, v);
            rough = src.roughness * (t[q + 1] / 255); metal = src.metalness * (t[q + 2] / 255) * (lensed ? 0.6 : 1);
            if (packed && ao) R.multiplyScalar(0.5 + 0.5 * (t[q] / 255));
          }
          out[o + 6] = R.x; out[o + 7] = R.y; out[o + 8] = R.z;
        } else { out[o + 6] = col.r; out[o + 7] = col.g; out[o + 8] = col.b; }
        out[o + 9] = rough; out[o + 10] = metal; out[o + 11] = coat;
        out[o + 12] = (opaque ? 0 : ch === L.emA && v3.set(PS[i * 3], PS[i * 3 + 1], PS[i * 3 + 2]).applyMatrix4(mesh.matrixWorld).x > split ? L.emB : ch) + lift;
        if (white) { out[o + 13] = u; out[o + 14] = v; } else { out[o + 13] = keep ? u : WHITE_UV[0]; out[o + 14] = keep ? v : WHITE_UV[1]; }
      }
      G.b.faces(I, n, base, flip);
      if (room && G.skin && !G.glass && lightCabin(room, src, out, first, n, opaque)) G.skin.cabin = true;
    });
  });
  bare?.();
  const later = away?.close(groups.values(), room, fills, notes && (() => notes.later()));
  if (later) return { parts: later, sign: null, painted, glazed };
  for (const g of groups.values()) g.b = new Packed(g.verts, g.faces);
  for (const f of fills) f();
  pack?.build(groups.get('pack')?.b.buf);
  for (const r of [rp, rn, ruv, rc]) r.drop();
  const made = { parts: [...groups.values()].map((g) => ({ geo: g.b.build(), skin: g.skin, glass: g.glass })), sign: sign.count ? sign : null, painted, glazed };
  notes?.done(made.parts);
  return made;
}

interface SignSpec {
  material?: string; default?: string; size_px?: [number, number]; uv_regions?: Record<string, [number, number, number, number]>;
  slots?: SignSlot[]; routes?: Record<string, { route?: string; direction?: string; text?: string }>;
}
const SIGN_MAT = /^emissive_(destination_?)?sign/;

function assetSign(b: MeshBuilder, spec: SignSpec, presets: SignPreset[] = []): Sign {
  const [w, h] = spec.size_px ?? [1024, 128];
  const panels: Sign['panels'] = Object.entries(spec.uv_regions ?? { front: [0, 0, 1, 1] }).map(([name, [u0, v0, u1, v1]]) => {
    let aspect = 4;
    for (let i = 0; i < b.idx.length; i += 3) {
      const [p, q, r] = [b.idx[i], b.idx[i + 1], b.idx[i + 2]], U = (k: number) => b.uv[k * 2], V = (k: number) => b.uv[k * 2 + 1];
      const cu = (U(p) + U(q) + U(r)) / 3, cv = (V(p) + V(q) + V(r)) / 3;
      if (cu < u0 || cu > u1 || cv < v0 || cv > v1) continue;
      const P = new THREE.Vector3().fromArray(b.pos, p * 3), e1 = new THREE.Vector3().fromArray(b.pos, q * 3).sub(P), e2 = new THREE.Vector3().fromArray(b.pos, r * 3).sub(P);
      const du1 = U(q) - U(p), dv1 = V(q) - V(p), du2 = U(r) - U(p), dv2 = V(r) - V(p), det = du1 * dv2 - du2 * dv1;
      if (Math.abs(det) < 1e-9) continue;
      const T = e1.clone().multiplyScalar(dv2).addScaledVector(e2, -dv1).length() / Math.abs(det), B = e2.clone().multiplyScalar(du1).addScaledVector(e1, -du2).length() / Math.abs(det);
      aspect = ((u1 - u0) * T) / Math.max(1e-6, (v1 - v0) * B);
      break;
    }
    return { rect: [u0 * w, v0 * h, (u1 - u0) * w, (v1 - v0) * h], aspect, role: /rear/.test(name) ? 'rear' : /side/.test(name) ? 'side' : 'front' };
  });
  const rear = (i: number) => b.rigs[i * 4 + 3] >= 2 * SECTION;
  const faces = (back: boolean) => {
    const idx: number[] = [];
    for (let i = 0; i < b.idx.length; i += 3) if (rear(b.idx[i]) === back) idx.push(b.idx[i], b.idx[i + 1], b.idx[i + 2]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv.map((q, i) => (i % 2 ? 1 - q : q)), 2));
    geo.setIndex(idx); geo.userData.shared = true;
    return geo;
  };
  const back = faces(true);
  return { geo: faces(false), rear: back.index!.count ? back : undefined, w, h, panels, presets };
}

export function steeringAxis(x: Record<string, unknown>, steer: P3, hub: WheelSlot): Steering {
  const sa = x.steering_axis as { origin?: unknown; direction?: unknown } | undefined;
  if (isP3(sa?.origin) && isP3(sa.direction) && Math.abs(sa.direction[1]) > Math.abs(sa.direction[2])) return steeringThrough(sa.origin, sa.direction[2] / sa.direction[1], hub);
  return steeringThrough(steer, 0, hub);
}

export type Source = Pick<Assets, 'gltf' | 'texture'> & { owned?: boolean;   maxTex?: number };

function drop(t: THREE.Texture, close: boolean) {
  if (stillLent(t)) return;
  t.dispose();
  if (close && typeof ImageBitmap !== 'undefined' && t.image instanceof ImageBitmap) t.image.close();
}
const mapsOf = (parts: Part[]) => new Set(parts.flatMap(({ skin }) => (skin ? [skin.map, skin.orm, skin.normal].filter((t): t is THREE.Texture => !!t) : [])));

export function release(parts: Part[], close: boolean) {
  releaseAuthored(parts);
  for (const { geo } of parts) geo.dispose();
  for (const t of mapsOf(parts)) drop(t, close);
}

const resized = (img: ImageBitmap, w: number, h: number) => createImageBitmap(img, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' });
const resizedAgain = (again: () => Promise<ImageBitmap>, w: number, h: number) => async () => {
  const img = await again();
  try { return await resized(img, w, h); } finally { img.close(); }
};

async function shrink(parts: Part[], max: number) {
  const coming = settled(parts);
  if (coming) await coming;
  const done = new Set<unknown>();
  for (const t of mapsOf(parts)) {
    const img = t.image as ImageBitmap;
    if (!max || done.has(t.source) || !img?.width || Math.max(img.width, img.height) <= max) continue;
    done.add(t.source);
    const k = max / Math.max(img.width, img.height);
    const [w, h] = shrunkSize(Math.round(img.width * k), Math.round(img.height * k), max), again = remakeOf(img);
    t.source.data = await resized(img, w, h);
    if (again) remadeBy(t.source.data as ImageBitmap, resizedAgain(again as () => Promise<ImageBitmap>, w, h));
    if (img instanceof ImageBitmap) img.close();
    t.needsUpdate = true;
  }
}

function forget(scene: THREE.Object3D, kept: Part[], close?: boolean) {
  giveBack(scene);
  const keep = new Set([...mapsOf(kept)].map((t) => t.image));
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (close) mesh.geometry.dispose();
    for (const val of Object.values(mesh.material)) {
      const t = val as THREE.Texture;
      if (!t?.isTexture) continue;
      pixelCache.delete(t.image);
      if (close && !keep.has(t.image)) drop(t, true);
    }
  });
}

export async function loadAsset(assets: Source, e: AssetEntry, role: Role): Promise<Model | null> {
  if (isTaxi(e)) return null;
  const kind = KIND_OF[role];
  if (e.extra?.damage_spec) assets = noting(assets);
  assets = arched(assets, e.id, !isHifi(e));
  const all = [...new Set((e.lods ?? []).filter((l) => l.path).map((l) => l.level))].sort((a, b) => a - b);
  const k = specOf(role).two ? 0.4 : 1, most = (assets.maxTex ?? 1024) <= 512 ? 60000 : (assets.maxTex ?? 0) > 1024 ? 300000 : 200000, levels = tiersOf(e, most * (k < 1 ? 0.3 : 1), k < 1 ? 10000 : 15000, all);
  if (kind === 'bike') assets = laidLoops(assets, e.tags);
  const best = levels[0] ?? 0, mid = levels[1] ?? best, low = levels[levels.length - 1] ?? best;
  if (e.extra?.damage_spec) { const from = assets; assets = { owned: from.owned, maxTex: from.maxTex, texture: (...q) => from.texture(...q), gltf: async (...q) => { const g = await from.gltf(...q); if (g) withhold(g.scene); return g; } }; }
  if (!e.extra?.damage_spec) assets = mended(assets, role);
  let [near, far] = await Promise.all([assets.gltf(e.id, mid), assets.gltf(e.id, low)]);
  if (kind === 'bus' && !e.extra?.damage_spec && near && seatBases(near.scene, mid === best ? 0 : 1)) { if (far && far !== near) seatBases(far.scene, 1); assets = seated(assets, best); }
  const rigged = (g: typeof near) => { let n = 0; g?.scene.traverse((o) => { if (o.name.startsWith('wheel_') && !o.parent?.name.startsWith('wheel_')) n++; }); return n >= 2; };
  const lazy = mid !== best && rigged(near);
  if (!lazy && (mid !== best || !near)) near = await assets.gltf(e.id, best);
  if (!near) return null;
  far ??= near;
  if (lazy) assets = deferring(assets);
  const scene = near.scene, s = specOf(role), two = !!s.two, x = e.extra ?? {};
  scene.updateMatrixWorld(true);
  const find = (n: string): P3 | undefined => { const o = scene.getObjectByName(n); return o ? (o.getWorldPosition(new THREE.Vector3()).toArray() as P3) : undefined; };
  const wheels: WheelSlot[] = [];
  scene.traverse((o) => { if (o.name.startsWith('wheel_') && !o.parent?.name.startsWith('wheel_')) { const [wx, wy, wz] = o.getWorldPosition(new THREE.Vector3()).toArray(); wheels.push({ x: wx, y: wy, z: wz, front: o.name.startsWith('wheel_f') }); } });
  if (wheels.length < 2) return null;
  const front = wheels.find((w) => w.front) ?? wheels[0];
  const steer = two ? find('steer') : undefined, fork = steer ? steeringAxis(x, steer, front) : null;
  const spec = x.sign as SignSpec | undefined;
  const clips = x.door_clips as { open?: string; duration_s?: number } | undefined;
  const doors = doorRigs(scene, clips?.open ? near.animations.find((a) => a.name === clips.open) : undefined);
  const palette = Array.isArray(x.palette) ? (x.palette as unknown[]).filter((c): c is string => typeof c === 'string' && /^#[0-9a-f]{3,8}$/i.test(c)) : [];
  const swatch = palette.length ? new THREE.Color(palette[0]) : null;
  const bend = role === 'articulated' ? { rear: 'body_rear', bellows: 'bellows', ...(x.articulation as Bend), fan: null as Rig | null } : undefined;
  const hinge = bend && (find(bend.rear) ? (isP3(bend.pivot) ? bend.pivot : find(bend.rear)) : undefined);
  if (bend && hinge) bend.fan = fanOf(scene, bend.rear!, bend.bellows!);
  if (bend && !hinge) return null;
  const work = s.emergency ? undefined : workLamps(scene, x);
  const hinged = !two && !doors.size && !hinge, hingeDoor = hinged ? driverDoor(scene, x.doors) : null;
  if (hingeDoor) doors.set('door_fl', hingeDoor);
  const detailed = !work && isDetailedCar(e, role);
  let cabin: Model['cabin'];
  const cranks = kind === 'bike' && x.ride_pose !== 'standing' && !isShared(e) && !/(^|_)veo(_|$)/i.test(e.id) ? crankRigs(scene) : null;
  const rigsOf = (o: THREE.Object3D, i: number) => {
    if (cranks && i < 2) return (o === scene ? cranks : crankRigs(o))?.rigs ?? doors;
    if (two || i > 1) return doors;
    const rigs = hinged ? levelDoors(o, x.doors, doors) : doors;
    return o.getObjectByName('steer') ? new Map(rigs).set('steer', cabin ? helmOf(cabin) : HELM_PENDING) : rigs;
  };
  const room = kind === 'bus' ? cabinOf(scene) : null;
  const build = (o: THREE.Object3D, i: number, rigs = rigsOf(o, i)) => compile(o, two, i, spec?.material, fork?.pivot ?? null, kind === 'bus', rigs, swatch, bend, work, detailed, i < 2 ? room : null, i < 2 && !two && !hinge ? notesFor(x, o, rigs) : undefined, x.tire);
  const lods = lazy ? [build(scene, 1), build(far.scene, 2)] : [build(scene, 0)];
  if (!lazy) lods.push(lods[0], build(far.scene, 2));
  if (!lods[0].parts.length) return null;
  const stand = two && x.ride_pose === 'standing';
  const anchor = (stand ? find('anchor_rider') : undefined) ?? find('anchor_seat_driver') ?? find('anchor_rider');
  const [ax, ay, az] = anchor ?? s.seat;
  const hip = x.seat_point === 'hip' || (x.seat_point !== 'cushion' && /hip/i.test(String(x.seat_anchor ?? '')));
  const down = !anchor ? (two ? 0 : HIP) : stand ? (find('anchor_rider') ? 0 : 0.9) : hip ? HIP : 0;
  const surface: P3 = [ax, ay - down, az];
  const seat: P3 = [ax, surface[1] + (two ? (stand ? 0.9 : 0) : HIP), az];
  const hand = two ? find('anchor_hand_r') : undefined;
  let controls: RideFit | undefined;
  if (hand) {
    const crank = find('crank'), foot = find('anchor_foot_r');
    const radius = typeof x.crank_length_m === 'number' ? x.crank_length_m : crank && foot ? Math.hypot(foot[1] - crank[1], foot[2] - crank[2]) : undefined;
    controls = rideFit(surface, { hand, crank, crankRadius: crank ? radius : undefined, foot }, fork);
  }
  const head = find('anchor_light_head_r') ?? find('light_head') ?? [s.w * 0.37, 0.9, -s.l / 2];
  if (controls?.crank && kind === 'bike' && (isShared(e) || /(^|_)veo(_|$)/i.test(e.id))) controls.still = true;
  const tail = find('anchor_light_tail_r') ?? (two ? find('light_tail') : undefined) ?? [two ? 0 : Math.abs(head[0]), head[1], 0];
  const r = typeof x.wheel_radius_m === 'number' ? x.wheel_radius_m : front.y || s.r;
  const size = isP3(x.body_size_m) ? x.body_size_m : isP3(e.collider?.size) ? e.collider!.size! : null;
  const last = Math.max(...wheels.map((w) => w.z));
  const tandem = typeof x.wheelbase_rear_m === 'number' && last - x.wheelbase_rear_m > front.z ? x.wheelbase_rear_m / 2 : 0;
  const rear = hinge ? Math.max(...wheels.filter((w) => w.z < hinge[2]).map((w) => w.z)) : last - tandem;
  if (hinge && (rear <= front.z || last <= hinge[2])) return null;
  const bounds = new THREE.Box3();
  for (const q of lods[0].parts) if (q.geo.boundingBox) bounds.union(q.geo.boundingBox);
  const parts = (e.collider as { parts?: { center?: number[]; size?: number[] }[] } | undefined)?.parts ?? (e.collider?.size ? [e.collider] : []);
  const top = Math.max(0, ...parts.map((q) => (q.center && q.size ? q.center[1] + q.size[1] / 2 : 0)));
  const mass = typeof x.mass_kg === 'number' && x.mass_kg > 0 ? Math.min(s.mass * 1.6, Math.max(s.mass * 0.7, x.mass_kg)) : s.mass;
  const axles = rear - front.z > 0.5 ? [front.z, rear] : s.axles;
  const radius = r > 0.2 && r < 0.7 ? r : s.r;
  const dim = bounds.getSize(new THREE.Vector3());
  const fit: Spec = two ? { ...s, axles, l: Math.min(s.l * 1.2, Math.max(s.l * 0.8, dim.z)) } : { ...s, seat, mass, axles, r: radius,
    joint: hinge?.[2], w: size ? size[0] : s.w, l: size ? size[2] : s.l, h: isP3(x.body_size_m) ? x.body_size_m[1] : Math.min(bounds.max.y, top || bounds.max.y) };
  const electric = role === 'scooter' || isElectric(e);
  const exhaust: Model['exhaust'] = [];
  if (!electric && !two) {
    scene.traverse((o) => { if (o.name.startsWith('anchor_exhaust')) exhaust.push([o.name, find(o.name)!]); });
    if (!exhaust.length) exhaust.push(['anchor_exhaust', [fit.w * 0.28, 0.32, fit.l / 2]]);
  }
  const presets: SignPreset[] = [];
  if (spec?.uv_regions) for (const [k, q] of Object.entries(spec.routes ?? {})) {
    const path = e.maps?.[k];
    if (path && q?.text) presets.push({ route: String(q.route ?? ''), dir: q.direction ?? '', text: q.text, load: () => assets.texture(path, true) });
  }
  const model: Model = {
    key: e.id, spec: fit, detail: two ? 1 : 0.65, dense: denseOf(two, e.lods), label: role === 'cutaway' || role === 'coach' ? spec?.routes?.[spec.default ?? '']?.text : undefined,
    trailer: hinge ? { z: hinge[2], axle: last, max: typeof bend?.max_rad === 'number' && bend.max_rad > 0 ? Math.min(1.2, bend.max_rad) : 0.9 } : undefined,
    rare: role === kind && isRare(e), shared: two && isShared(e), utility: !two && (e.tags ?? []).some((t) => UTILITY.has(t)), season: seasonOf(e), work: work && { color: work.color, lamps: work.lamps, split: work.mid },
    exit: two ? undefined : find('anchor_exit'),
    lods: lazy ? [lods[0].parts, lods[0].parts, lods[1].parts] : lods.map((l) => l.parts), wheels, wheelR: r, forkShift: fork ? fork.pivot[2] - front.z : 0, rake: fork?.rake ?? 0,
    sign: lods[0].sign ? assetSign(lods[0].sign, spec ?? {}, presets) : slotSign((spec?.slots ?? []).filter((q) => isP3(q.at) && q.w > 0 && q.h > 0 && Number.isFinite(q.yaw))),
    head: [Math.abs(head[0]), head[1], Math.min(head[2], -fit.l * 0.2)], tail: [Math.abs(tail[0]), tail[1], tail[2] || fit.l / 2],
    beacon: find('anchor_light_emergency') ?? [0, s.h + 0.1, 0],
    doorTime: doors.size && !hingeDoor ? clips?.duration_s || 1.5 : undefined,
    electric, exhaust, seat, surface, anim: stand ? 'ride_stand' : two ? 'ride' : 'drive', fit: controls, glazed: lods[0].glazed, palette: lods[0].painted ? palette : undefined,
    ...(cranks && controls?.crank && { cranks: cranks.rest }),
    ...(detailed && { finished: true }),
    ...(!two && { cabin: assetLayout(e, scene, kind, surface, !!anchor, down, rear) }),
  };
  if (!two) model.doorNotes = noteDoors(scene, e, role, kind, down - HIP, (lazy ? mid : best) >= 2);
  cabin = model.cabin;
  if (cabin && scene.getObjectByName('steer')) settleHelm(lods[0].parts, helmOf(cabin));
  if (two && swatch && lods[0].painted && !lods[lods.length - 1].painted) restorePaint(lods[lods.length - 1].parts, lods[lods.length - 2].parts, swatch, (t) => { const s = sampler(t); return s && { raw: s.raw, side: SIDE }; });
  const kept = lods.flatMap((l) => l.parts);
  forget(scene, kept, assets.owned); if (far !== near) forget(far.scene, kept, assets.owned);
  if (assets.owned) spent(scene);
  if (lazy) model.stream = { load: async () => { const g = await assets.gltf(e.id, best); if (!g) return null; if (model.cabin) refineLayout(model.cabin, g.scene, e, kind, rear); const parts = build(g.scene, 0).parts; if (x.damage_spec) await settled(parts); forget(g.scene, parts, assets.owned); if (assets.owned) await shrink(parts, assets.maxTex ?? 0); return parts; }, state: 'idle', seen: -Infinity, need: 0, mb: 0 };
  if (!x.damage_spec) fitGlass(model, role);
  rigBrakes(model, role);
  if (two) fitLamps(model, kind !== 'bike' || electric || isShared(e) || /(^|_)(veo|ebike)(_|$)/i.test(e.id));
  return model;
}

export function textureMB(parts: Part[]) {
  const seen = new Set<unknown>();
  let px = 0;
  for (const { skin } of parts) for (const t of skin ? [skin.map, skin.orm, skin.normal] : []) {
    const img = t?.image as { width?: number; height?: number } | undefined;
    if (!img || seen.has(t!.source)) continue;
    seen.add(t!.source); px += (img.width ?? 0) * (img.height ?? 0);
  }
  return (px * 4 * 1.33) / 1e6;
}
