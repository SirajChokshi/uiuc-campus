
import * as THREE from 'three/webgpu';
import type { Building, Facade } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import { wakeMatrix } from '../../../core/matrices.ts';
import type { Ctx } from '../../../core/types.ts';
import type {} from '../../buildings/api.ts';
import type {} from '../../heroes/api.ts';
import type {} from '../../landmarks/api.ts';
import type { Layered } from '../hero-layers.ts';
import { FILL, GAIN, type Look } from '../hero-light.ts';
import type { Steps } from '../hero-pace.ts';
import { fittingOf } from '../hero-site.ts';
import { levelOf, nearestLevel, roomIn } from '../hero-spec.ts';
import type { Load } from '../hero.ts';
import type { Doorway } from './walkin-api.ts';
import { LEVEL, SILL } from './walkin-dh.ts';
import { GRAIN_M, GRAIN_MEAN, grainOf } from './walkin-dh-look-grain.ts';
import type { Dress, Guard } from './walkin-dh-look-hook.ts';
import { SNUG, shapeOf, type Built, type Edge, type Face, type Family, type P3, type Shape, type Slot } from './walkin-dh-look-shape.ts';
import { familyByLook, familyOf, indoors, outdoors, type Around, type Ask, type Donor, type Known, type Mat, type Outside, type Told } from './walkin-dh-look-survey.ts';
import { Light, divide, laying, own, shading, shared, wear, type Made, type Stuff } from './walkin-dh-look-wear.ts';
import { jambs } from './walkin-dh-polish-pit.ts';
import type { Flight } from './walkin-dh-view-hook.ts';
import { obj, recordOf, str } from './walkin-leaf-hint.ts';
import { seesFrom } from './walkin-light-plan.ts';
import { OUTER, placed, plain, toWorld, type Frame, type Src } from './walkin-sill-probe.ts';

type Any = any;

const LANDING = 1.2;

export interface Layout {
  f: Frame; side: 'in' | 'out'; sunk: boolean; sill: boolean; split: number;
  a0: number; a1: number; r0: number; r1: number;
  risers: { t: number; y: number }[]; outY: number; inY: number; lo: number; hi: number;
  across: boolean;
  slope?: number;
}

export interface More extends Dress {
  a0?: number; a1?: number;
  slope?: number;
  drop?: number;
  passage?: number;
  walled?: [boolean, boolean];
  through?: boolean;
  mouth?: [number, number];
  plain?: boolean;
  unless?: boolean;
}

export function layoutOf(F: Flight, o: More = {}): Layout | null {
  let R = (F.risers ?? []).filter((r) => Number.isFinite(r.t) && Number.isFinite(r.y)).slice().sort((p, q) => q.t - p.t);
  const rise = F.inY - F.outY;
  if (!R.length || !(Math.abs(rise) > LEVEL * 0.5) || !(F.width > 0.2) || !Number.isFinite(F.x + F.z + F.nx + F.nz)) return null;
  for (let i = 0, y = F.outY; i < R.length; y = R[i++].y) if ((R[i].y - y) * Math.sign(rise) < -0.01) return null;
  let slope = o.slope;
  if (!slope && R.length > 2 && Math.abs(rise) / R.length < 0.07) {
    const each = (R[0].t - R[R.length - 1].t) / (R.length - 1);
    slope = each * R.length;
    R = [{ t: (R[0].t + R[R.length - 1].t) / 2, y: F.inY }];
  }
  const y0 = Math.min(F.inY, F.outY), split = o.split ?? 0;
  const r1 = R[0].t, r0 = R[R.length - 1].t, mid = (r0 + r1) / 2;
  const side = o.side ?? (mid > split ? 'out' : 'in');
  const sunk = o.sunk ?? (side === 'in' ? rise > 0 : rise < 0);
  const sill = o.sill ?? (!slope && Math.abs(rise) <= SILL + 1e-3);
  const across = !o.side && r0 < split - 0.05 && r1 > split + 0.05;
  const gap = Math.max(0, side === 'in' ? split - r1 : r0 - split);
  const run = o.landing !== undefined ? Math.max(0, o.landing) : Math.min(gap, LANDING);
  const land = sunk && o.landing === undefined ? gap : run;
  const a1 = o.a1 ?? (side === 'in' ? r1 + (across ? 0 : land) : r1), a0 = o.a0 ?? (side === 'out' ? r0 - (across ? 0 : land) : r0);
  const risers = R.map((r) => ({ t: r.t, y: r.y - y0 }));
  risers[risers.length - 1].y = F.inY - y0;
  return { f: { x: F.x, y: y0, z: F.z, nx: F.nx, nz: F.nz }, side, sunk, sill, split, a0, a1, r0, r1, risers, outY: F.outY - y0, inY: F.inY - y0, lo: 0, hi: Math.abs(rise), across, slope };
}


const lum = (c: THREE.Color) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
const hex = (s: unknown) => (typeof s === 'string' && /^#?[0-9a-f]{6}$/i.test(s.trim()) ? new THREE.Color(s.trim().startsWith('#') ? s.trim() : `#${s.trim()}`) : null);
const USUAL: Record<Family, string> = { stone: '#b9b2a6', concrete: '#a39e94', brick: '#8a5442', wood: '#8f6440', tile: '#b7b2aa', carpet: '#5d5a58' };
const ROUGH: Record<Family, number> = { stone: 0.4, concrete: 0.85, brick: 0.85, wood: 0.45, tile: 0.5, carpet: 0.95 };

function grained(f: Family, c: THREE.Color | null, rough = ROUGH[f]): Stuff {
  const g = grainOf(f), k = 1 / GRAIN_M[f], col = (c ?? new THREE.Color(USUAL[f])).clone().multiplyScalar(1 / GRAIN_MEAN);
  const top = Math.max(col.r, col.g, col.b);
  if (top > 1) col.multiplyScalar(1 / top);
  return { color: col, rough, metal: 0, map: g.map, normal: g.normal, scale: [k, k] };
}
const flat = (c: THREE.ColorRepresentation, rough: number, metal = 0): Stuff => ({ color: new THREE.Color(c), rough, metal });

const usable = (d: Donor | null): d is Donor => !!d && (!d.mapped || (d.tiled && !!laying(d)));
const BOLD = /check|chequer|pattern|mosaic|harlequin|diamond|encaustic|stripe/i;
const hard = (f: Family | null) => f === 'stone' || f === 'concrete' || f === 'brick' || f === 'tile';

export interface Setting { home: boolean; old: boolean; said?: string; handle?: THREE.Color | null; frame?: THREE.Color | null }

export interface Choice { family: Family; tread: Donor | null; riser: Donor | null; cheek: Donor | null; cap: Donor | null; strip: boolean; color: THREE.Color; bold: boolean }

export function chooseInside(A: Around, S: Setting, want?: Family): Choice {
  const fl = usable(A.floor) ? A.floor : null, wl = usable(A.wall) ? A.wall : null;
  const rough = A.floor ? (A.floor.mat.roughnessMap && A.floor.mat.roughnessMap.name !== 'neutral' ? 0.6 : A.floor.mat.roughness) : 0.6;
  const family = want ?? A.floor?.family ?? familyOf(S.said ?? '') ?? familyByLook(A.floor?.color ?? null, rough, S.home);
  const tread = fl && (!want || fl.family === want) ? fl : null;
  const color = A.floor?.color?.clone() ?? new THREE.Color(USUAL[family]);
  const masonry = wl && (wl.family === 'stone' || wl.family === 'brick' || wl.family === 'concrete' || wl.family === 'wood') ? wl : null;
  let riser = tread, cheek: Donor | null, cap: Donor | null;
  if (family === 'wood') { riser = tread; cheek = tread; cap = tread; }
  else if (family === 'carpet') { cheek = masonry ?? wl; cap = masonry ?? null; }
  else { cheek = masonry && masonry.family !== 'wood' ? masonry : tread; cap = tread; }
  const bold = !!tread && family !== 'wood' && family !== 'brick' && BOLD.test(`${tread.name} ${tread.asset}`);
  if (bold) { riser = null; cap = null; if (cheek === tread) cheek = wl && !BOLD.test(wl.name) && wl.family !== 'wood' && wl.color && lum(wl.color) > 0.15 ? wl : null; }
  return { family, tread, riser, cheek, cap, bold, strip: !S.home && (family === 'stone' || family === 'tile' || family === 'concrete' || family === 'carpet'), color };
}

function railStuff(A: Around, S: Setting, family: Family): Stuff {
  const toned = (c: THREE.Color) => { const h = c.getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace); return new THREE.Color().setHSL(h.h, Math.min(h.s, 0.35), Math.min(0.62, Math.max(0.16, h.l)), THREE.SRGBColorSpace); };
  if (A.metal) return flat(toned(A.metal.color), 0.38, 0.7);
  if (S.handle && lum(S.handle) > 0.03 && lum(S.handle) < 0.8) return flat(toned(S.handle), 0.38, 0.7);
  if (S.old) return flat('#7a6444', 0.38, 0.75);
  return family === 'wood' || S.home ? flat('#2b2a29', 0.45, 0.5) : flat('#a8a8a6', 0.35, 0.8);
}

const coarse = (c: THREE.Color) => { const h = c.getHex(), q = (s: number) => Math.min(255, Math.round(((h >> s) & 255) / 12) * 12) << s; return q(16) | q(8) | q(0); };

const OUT_KEY: Record<Family, string> = { stone: 'limestone', concrete: 'concrete', brick: 'brick_red', wood: 'wood', tile: 'concrete', carpet: 'concrete' };

export interface OutChoice { family: Family; key: string; color: THREE.Color | null; tread: Donor | null; cheek: Donor | null; cheekKey: string; cheekColor: THREE.Color | null }

export function chooseOutside(O: Outside, b: Building | undefined, S: Setting, want?: Family): OutChoice {
  const F: Partial<Facade> = { ...(b?.facade ?? {}), ...(b?.facade?.ground ?? {}) };
  const plinth = b?.facade?.plinth, wallName = F.material ?? '', trimName = F.trimMaterial ?? '';
  const wallFam = O.front?.family ?? familyOf(wallName), trimFam = familyOf(trimName);
  const plinthFam = O.plinth?.family ?? familyOf(plinth?.material ?? '');
  const g = O.ground;
  let family: Family;
  if (want) family = want === 'carpet' || want === 'tile' ? 'concrete' : want;
  else if (g?.family === 'stone' || g?.family === 'wood' || g?.family === 'concrete') family = g.family;
  else if (plinthFam === 'stone' || wallFam === 'stone' || (trimFam === 'stone' && S.old && !S.home)) family = 'stone';
  else if (S.home && wallFam === 'wood' && /siding|wood/i.test(wallName)) family = 'wood';
  else family = 'concrete';
  const stoneKey = /granite/i.test(`${wallName} ${trimName} ${plinth?.material ?? ''} ${O.floor?.name ?? ''}`) ? 'granite' : /sandstone/i.test(wallName) ? 'sandstone' : 'limestone';
  const key = family === 'stone' ? 'mat_limestone_trim' : family === 'brick' && /brick/.test(wallName) ? wallName : OUT_KEY[family];
  const from = (t: Told | null) => (t && t.family === family ? t.color : null);
  let color = from(g) ?? from(O.plinth) ?? from(O.front);
  if (!color) color = familyOf(plinth?.material ?? '') === family ? hex(plinth?.color) : familyOf(wallName) === family ? hex(F.color) : trimFam === family ? hex(F.trimColor) : null;
  if (!color && family === 'concrete') color = new THREE.Color('#a8a49c');
  if (!color && family === 'stone') color = new THREE.Color(stoneKey === 'granite' ? '#8f8b86' : stoneKey === 'sandstone' ? '#9c8068' : '#aaa294');
  if (color && family === 'stone' && lum(color) > 0.36) color = color.clone().multiplyScalar(0.36 / lum(color));
  const tread = usable(O.floor) && O.floor.family === family && O.floor.mapped ? O.floor : null;
  const side = O.plinth?.masonry && (O.plinth.family === 'brick' || O.plinth.family === 'stone') ? O.plinth : O.front?.masonry && (O.front.family === 'brick' || O.front.family === 'stone') ? O.front : null;
  let cheekKey = key, cheekColor = color;
  if (family !== 'wood') {
    if (side) { cheekKey = side.family === 'brick' ? (/brick/.test(wallName) ? wallName : 'brick_red') : stoneKey; cheekColor = side.color; }
    else if (!O.front?.family) {
      const n = plinth?.material && plinth.height !== 0 && hard(familyOf(plinth.material)) ? plinth.material : wallName, fam = familyOf(n);
      if (fam === 'brick' || fam === 'stone') { cheekKey = n; cheekColor = hex(n === plinth?.material ? plinth.color : F.color); }
    }
  }
  const cheek = family !== 'wood' && usable(O.wall) && (O.wall.family === 'brick' || O.wall.family === 'stone') && O.wall.mapped ? O.wall : null;
  return { family, key, color, tread, cheek, cheekKey, cheekColor };
}


export function knowOf(ctx: Ctx, d: Doorway): (m: Mat) => Known {
  const memo = new Map<THREE.Material, Known>(), lib = ctx.services.materials;
  return (m) => {
    let k = memo.get(m);
    if (k) return k;
    k = {};
    const use = d.spec.materials?.get(m.name), e = use && ctx.assets?.get?.(use.asset);
    if (use) {
      k.asset = use.asset;
      k.color = hex(e?.extra?.avg_color);
      k.key = [str(e?.extra?.material_key), e?.subcategory ?? '', ...(e?.tags ?? [])].join(' ');
    } else if ((m as Any).colorNode && lib?.resolve) {
      try { if (lib.resolve(m.name)) { k.key = lib.info(m.name).key; k.color = new THREE.Color(1 / Math.max(m.color.r, 1e-3), 1 / Math.max(m.color.g, 1e-3), 1 / Math.max(m.color.b, 1e-3)); k.asset = m.name; } } catch {   }
    }
    memo.set(m, k);
    return k;
  };
}

function settingOf(d: Doorway): Setting {
  const b = d.building ?? d.spec.b, kind = String(b?.kind ?? '');
  let p: Record<string, unknown> = {};
  try { p = recordOf(d).portal; } catch {   }
  const l = d.spec.levels?.length ? levelOf(d.spec, d.exit?.inside?.level ?? 0) : undefined;
  const r = l && d.in ? roomIn(l, d.in.x, d.in.z, d.in.y) : null;
  const year = b?.yearBuilt ?? 0;
  return {
    home: kind === 'house' || /greek/.test(kind), old: (year > 0 && year < 1945) || /classic|georgian|gothic|collegiate|romanesque|beaux|historic/i.test(b?.style ?? ''),
    said: r?.room.floorMaterial, handle: hex(p.handleColor), frame: hex(obj(p.frame).color) ?? hex(p.color),
  };
}

function innerMeshes(d: Doorway, load: Load, skip: Set<THREE.Object3D>) {
  const out: THREE.Mesh[] = [], off = new Set<THREE.Object3D>(), on = new Set<THREE.Object3D>();
  const s = d.spec;
  if (s.levels?.length && load.nodes) {
    const l = levelOf(s, d.exit?.inside?.level ?? 0) ?? nearestLevel(s, 0), sees = seesFrom(s, l);
    for (const q of s.levels) { const n = load.nodes.get(q.level); if (n) (sees(q) ? on : off).add(n); }
  }
  const walk = (o: THREE.Object3D) => {
    if (off.has(o) || skip.has(o) || (!o.visible && o !== load.group && !on.has(o)) || o.name.startsWith('hinge:') || o.userData.walkinLeaf || o.userData.walkinSteps) return;
    if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh);
    for (const c of o.children) walk(c);
  };
  walk(load.group);
  return out;
}

function outerMeshes(ctx: Ctx, d: Doorway): Src[] {
  const S = ctx.services, id = d.spec.b?.id, out: Src[] = [];
  if (!id || !ctx.scene) return out;
  let joined: string[] = [];
  try { joined = fittingOf(d.spec)?.joined ?? []; } catch {   }
  const ids = [id, ...joined], models = new Set<THREE.Object3D>();
  const at = new THREE.Vector3(d.at.x, d.at.y, d.at.z), sp = new THREE.Sphere();
  const far = (o: THREE.Object3D) => {
    const b = (o as THREE.Mesh).geometry?.boundingSphere;
    return !!b && sp.copy(b).applyMatrix4(o.matrixWorld).distanceToPoint(at) > 12;
  };
  const walk = (o: THREE.Object3D) => {
    if (!o.visible || o.userData.walkinSteps || /^(shadow|caster)|glow|signs|decal/i.test(o.name)) return;
    if ((o as THREE.Mesh).isMesh && !far(o) && plain(o)) out.push({ mesh: o, kind: OUTER, M: placed(o) });
    for (const c of o.children) walk(c);
  };
  const H = S.heroes;
  if (H) {
    for (const i of ids) { const h = H.get(i); if (h?.object) models.add(h.object); }
    for (const h of H.list ?? []) if (h.object && h.spec.inset && ids.includes(h.spec.inset.building)) models.add(h.object);
  }
  for (const m of models) walk(m);
  const shells = ids.map((i) => S.buildings?.shell?.(i)).filter((q) => !!q);
  const mark = S.landmarks?.get?.(id);
  for (const c of ctx.scene.children) {
    if (!c.visible) continue;
    if (c.name.startsWith('buildings:')) {
      if (!shells.length) continue;
      for (const o of c.children) {
        if (!o.visible || far(o) || !(o as THREE.Mesh).geometry?.attributes.aFace || !plain(o)) continue;
        for (const q of shells) if (q.index === o.geometry.index?.array) out.push({ mesh: o, kind: OUTER, M: placed(o), from: q.start, to: q.end });
      }
    } else if (mark && c.name === 'landmarks') { const g = c.children.find((o) => o.name === `landmark:${mark.key}`); if (g) walk(g); }
    else if (mark && c.name.startsWith('landmarks:')) walk(c);
  }
  return out;
}

export interface Leaves { own?: THREE.Mesh[]; gone?: Map<{ mesh: THREE.Mesh; g: THREE.BufferGeometry }, Set<number>> }


export interface Report { side: 'in' | 'out'; sunk: boolean; sill: boolean; family: Family; tread: string; cheek: string; cheeks: string[]; rails: number; draws: number; tris: number; ms: number }

export class Worn {
  private made: { m: Made; parent: THREE.Object3D }[] = [];
  readonly street: THREE.Group;
  readonly guards: Guard[] = [];
  report!: Report;
  foot = 0;
  private on = false;
  private dead = false;
  private scene: THREE.Object3D | null;
  private stale: () => void;

  constructor(f: Frame, scene: THREE.Object3D | null, stale: () => void = () => {}) {
    this.street = new THREE.Group(); this.street.name = 'doorsteps'; this.street.userData.walkinSteps = true;
    this.street.position.set(f.x, f.y, f.z);
    this.scene = scene; this.stale = stale;
  }
  get meshes() { return this.made.map((q) => q.m.mesh); }
  get pieces() { return this.made.map((q) => ({ ...q.m, outdoors: q.m.outdoors === true })); }
  get shown() { return this.on; }
  get lost() { return this.made.some((q) => q.m.src && !q.m.src.parent); }

  add(m: Made | null, parent: THREE.Object3D, f: Frame) {
    if (!m) return;
    const mesh = m.mesh;
    mesh.userData.walkinFoot = this.foot;
    m.outdoors = parent === this.street;
    mesh.userData.walkinLook = m.outdoors ? 'out' : 'in';
    if (m.src) parent = m.src.parent!;
    else if (parent !== this.street) {
      mesh.matrixAutoUpdate = false;
      mesh.matrix.makeTranslation(f.x, f.y, f.z).premultiply(placed(parent).invert());
    }
    this.made.push({ m, parent });
  }

  show(on: boolean) {
    if (this.dead || on === this.on) return;
    this.on = on;
    let outside = false;
    for (const { m, parent } of this.made) {
      if (!m.src && parent === this.street) outside = true;
      if (!on) { m.mesh.removeFromParent(); continue; }
      if (m.src) { if (!m.src.parent) continue; if (!m.own) m.mesh.material = m.src.material; m.src.parent.add(m.mesh); } else parent.add(m.mesh);
      m.mesh.matrixWorldNeedsUpdate = true; wakeMatrix(m.mesh);
      m.mesh.updateMatrixWorld(true);
    }
    if (outside) {
      if (on) { this.scene?.add(this.street); this.street.updateMatrixWorld(true); } else this.street.removeFromParent();
    }
    if (this.made.some((q) => q.m.mesh.castShadow)) this.stale();
  }

  sync() {
    if (!this.on) return;
    for (const { m } of this.made) if (m.src && !m.own && m.mesh.material !== m.src.material) m.mesh.material = m.src.material;
  }

  dispose() {
    this.show(false);
    this.dead = true;
    for (const { m } of this.made) { m.mesh.geometry.dispose(); m.own?.dispose(); }
    this.made = [];
  }
}

const bySlot = (faces: readonly Face[]) => { const by = new Map<Slot, Face[]>(); for (const F of faces) { const l = by.get(F.slot); if (l) l.push(F); else by.set(F.slot, [F]); } return by; };

function lookOf(d: Doorway, load: Load, meshes: readonly THREE.Mesh[]): Look | null {
  for (const m of meshes) { const l = (m.material as Mat)?.look; if (l && !l.layers?.glass) return l.layers ? { ...l, vertex: false, layers: { rig: l.layers.rig, from: 'around', day: 'around', sun: l.layers.sun, channel: 0, glass: false } as Layered } : { fill: l.fill, shade: l.shade, vertex: false }; }
  const s = d.spec, env = s.environment ?? (load.baked ? 0.35 : undefined), rig = load.light?.rig;
  const fill = env === undefined ? 1 / GAIN : env * FILL * (s.exposure ?? 1);
  if (rig) return { fill, shade: false, vertex: false, layers: { rig, from: 'around', day: 'around', sun: !!load.light?.sun, channel: 0, glass: false } };
  return env === undefined ? null : { fill, shade: !!load.baked, vertex: false };
}

export function* build(ctx: Ctx, F: Flight, d: Doorway, load: Load, o: More = {}, leaves: Leaves = {}): Steps<Worn | null> {
  const L = layoutOf(F, o);
  if (!L || !load?.group) return null;
  let ms = 0, t0 = performance.now();
  const lap = function* <T>(s: Steps<T>): Steps<T> { for (;;) { const r = s.next(); if (r.done) return r.value; ms += performance.now() - t0; yield; t0 = performance.now(); } };
  const pause = function* (): Steps { ms += performance.now() - t0; yield; t0 = performance.now(); };
  const { f } = L, hw = F.width / 2, know = knowOf(ctx, d), S = settingOf(d);
  const env = ctx.services.env as Any;
  const W = new Worn(f, ctx.scene ?? null, () => { const c = env?.sun?.cascades; if (c) c.dirty = true; });
  W.foot = L.side === 'in' ? F.outY : F.inY;
  const q = ctx.config?.quality, even = q === 'high' || q === 'ultra';


  const passage = L.side === 'out' && (o.passage ?? 0) > L.split + 0.3 && L.a0 < o.passage! - 0.1 ? o.passage! : undefined;
  const needIn = L.side === 'in' || L.across, needOut = L.side === 'out' || L.across;
  const half = L.slope ? L.slope / 2 : 0, mid = (L.r0 + L.r1) / 2, r0 = L.slope ? mid - half : L.r0, r1 = L.slope ? mid + half : L.r1;
  const probes: [number, number][] | undefined = o.unless && !L.slope ? L.risers.slice(0, -1).map((q, i) => [(q.t + L.risers[i + 1].t) / 2, q.y]) : undefined;
  if (probes) probes.push(L.side === 'out' ? [(L.a0 + L.r0) / 2, L.inY] : [(L.a1 + L.r1) / 2, L.outY]);
  let A: Around | null = null, O: Outside | null = null, inner: THREE.Mesh[] = [];
  if (needIn) {
    inner = innerMeshes(d, load, new Set(leaves.own ?? []));
    const gone = new Map<THREE.Mesh, { g: THREE.BufferGeometry; set: Set<number> }>();
    for (const [s, set] of leaves.gone ?? []) gone.set(s.mesh, { g: s.g, set });
    const ask: Ask = { f, hw, a0: L.a0, a1: L.a1, lo: L.lo, hi: L.hi, floor: L.inY, r0: r0 - 3.5, r1: r0 - 0.05, probes: L.side === 'in' ? probes : undefined };
    A = yield* lap(indoors(inner, ask, know, (s) => { const g = gone.get(s.mesh); return g && s.mesh.geometry === g.g ? (_v, i) => !g.set.has(i / 3) : undefined; }));
  }
  if (needOut) {
    const ask: Ask = { f, hw, a0: Math.max(L.a0, passage ?? L.a0), a1: Math.max(L.a1, r1), lo: L.lo, hi: L.hi, floor: L.outY, r0: r1, r1: r1 + 3, probes: L.side === 'out' ? probes : undefined };
    let list: Src[] = [];
    try { list = outerMeshes(ctx, d); } catch { list = []; }
    yield* pause();
    O = yield* lap(outdoors(list, ask, know));
  }

  const inside = L.side === 'in';
  if ((inside ? A : O)!.there) return null;
  const CI = A ? chooseInside(A, S, o.family) : null, CO = O ? chooseOutside(O, d.building ?? d.spec.b, S, o.family) : null;
  const family = inside ? CI!.family : CO!.family;
  const shape: Shape = {
    width: F.width, risers: L.risers, outY: L.outY, inY: L.inY, a0: L.a0, a1: L.a1, sunk: L.sunk, sill: L.sill, family, outdoors: !inside,
    edges: (inside ? A! : O!).edges.map((e, i): Edge => (o.walled?.[i] && e.wall > SNUG ? { wall: Math.min(e.free, 0.15), free: 0 } : e)) as [Edge, Edge],
    rail: o.rail !== false, strip: inside && CI!.strip && L.risers.length > 1,
    back: L.sunk ? !o.through : (inside ? L.split - L.a1 : L.a0 - L.split) > 0.3,
    slope: L.slope ? { run: L.slope } : undefined, drop: o.drop, passage,
  };
  const B: Built = shapeOf(shape);
  if (!B.faces.length) return null;
  if (o.mouth && L.sunk && inside && !L.slope) B.faces.push(...jambs(hw, o.mouth, L.split, L.lo, L.hi));
  yield* pause();

  const parts = L.across ? divide(B.faces, L.split) : inside ? { in: B.faces, out: [] } : { in: [], out: B.faces };
  const report: Report = { side: L.side, sunk: L.sunk, sill: L.sill, family, tread: '', cheek: '', cheeks: B.cheeks, rails: B.rails, draws: 0, tris: 0, ms: 0 };

  if (parts.in.length && A && CI) {
    const by = bySlot(parts.in), take = (s: Slot) => by.get(s) ?? [];
    const lamp = CI.tread ?? A.floor ?? A.wall;
    const holder = load.nodes?.get(d.exit?.inside?.level ?? 0) ?? load.group;
    const reach = Math.min(r0, L.split) - 0.35;
    const pull = (p: P3): P3 => [Math.max(-hw, Math.min(hw, p[0] * 0.8)), p[1], Math.min(p[2], reach)];
    const lights = new Map<Donor, Light>();
    const lightOf = (D: Donor) => { let l = lights.get(D); if (!l) lights.set(D, (l = new Light(D, D.ax === 1 ? pull : (p) => [p[0], Math.max(L.inY + 0.6, Math.min(L.inY + 1.8, p[1] + 0.6)), Math.min(p[2], reach)]))); return l; };
    const look = lamp ? null : lookOf(d, load, inner);
    const groups = new Map<Donor, Face[]>(), mine = new Map<string, { faces: Face[]; stuff: Stuff }[]>();
    const put = (s: Slot, D: Donor | null, stuff: () => Stuff, group: string) => {
      const faces = take(s);
      if (!faces.length) return;
      if (D) { const g = groups.get(D); if (g) g.push(...faces); else groups.set(D, faces.slice()); return; }
      const g = mine.get(group) ?? []; g.push({ faces, stuff: stuff() }); mine.set(group, g);
    };
    const body = () => grained(CI.family, CI.color);
    const dark = lum(CI.color) > 0.18;
    const rail = railStuff(A, S, CI.family);
    if (L.sill) {
      const metal = !S.home && CI.family !== 'wood' && CI.family !== 'stone';
      put('nose', metal ? null : CI.tread, metal ? () => flat('#a9a7a2', 0.4, 0.8) : body, metal ? 'metal' : 'body');
    } else put('nose', CI.tread, body, 'body');
    put('tread', CI.tread, body, 'body');
    const wallColor = A.wall?.color ?? null;
    const slab = CI.bold ? () => grained('stone', new THREE.Color('#cfc9bd').lerp(CI.color, 0.2)) : body;
    put('riser', CI.riser, slab, 'body');
    put('cheek', CI.cheek, () => (CI.family === 'carpet' ? grained('concrete', wallColor ?? new THREE.Color('#cfc8bb')) : slab()), CI.family === 'carpet' ? 'cheek' : 'body');
    put('cap', CI.cap, () => (CI.family === 'carpet' ? grained('wood', new THREE.Color('#6e4a30')) : slab()), CI.family === 'carpet' ? 'cap' : 'body');
    put('strip', null, () => flat(dark ? '#2e2d2b' : '#b9b5ab', 0.7), 'strip');
    put('rail', null, () => rail, 'metal');
    const bare: Face[] = [];
    for (const [D, faces] of groups) {
      const m = wear(D, f, faces, lightOf(D), D === CI.tread ? 'tread' : 'cheek', !o.plain);
      bare.push(...m.bare);
      W.add(m, holder, f);
      yield* pause();
    }
    const plainParts = [...(mine.get('strip') ?? []), ...(mine.get('metal') ?? [])];
    mine.delete('strip'); mine.delete('metal');
    if (plainParts.length) mine.set('trim', plainParts.length > 1 ? plainParts.map((q) => ({ faces: q.faces, stuff: { ...q.stuff, rough: 0.42, metal: 0.6 } })) : plainParts);
    for (const [name, list] of mine) {
      W.add(own(f, list, lamp, lamp ? lightOf(lamp) : null, look, name, even), holder, f);
      yield* pause();
    }
    W.add(shading(f, take('shade'), bare), holder, f);
    if (inside) { report.tread = CI.tread ? CI.tread.asset || CI.tread.name : `own:${CI.family}`; report.cheek = CI.cheek ? CI.cheek.asset || CI.cheek.name : 'own'; }
  }

  if (parts.out.length && O && CO) {
    const by = bySlot(parts.out), take = (s: Slot) => by.get(s) ?? [], lib = ctx.services.materials;
    const stock = (key: string, c: THREE.Color | null, faces: Face[], name: string) => {
      if (!faces.length) return;
      let m: Made;
      if (lib?.get) {
        let mat: THREE.Material;
        try { mat = lib.get(key, { vertexColors: true, ...(c && { color: coarse(c) }) }); } catch { mat = lib.get('concrete', { vertexColors: true }); }
        m = shared(f, faces, mat, name);
      } else m = shared(f, faces, plainOut(), name, c ?? new THREE.Color(USUAL.concrete));
      W.add(m, W.street, f);
    };
    const lend = (D: Donor, faces: Face[], name: string) => {
      if (!faces.length) return;
      const m = wear(D, f, faces, new Light(D), name);
      m.mesh.castShadow = true; m.mesh.receiveShadow = true;
      W.add(m, W.street, f);
    };
    const body = [...take('tread'), ...take('riser'), ...take('nose'), ...take('strip'), ...take('cap')];
    const cheek = take('cheek');
    const same = !CO.cheek && !CO.tread && CO.cheekKey === CO.key && (!CO.cheekColor || !CO.color || CO.cheekColor.equals(CO.color));
    if (CO.tread) lend(CO.tread, body, 'tread'); else stock(CO.key, CO.color, same ? [...body, ...cheek] : body, 'tread');
    yield* pause();
    if (CO.cheek) lend(CO.cheek, cheek, 'cheek'); else if (!same) stock(CO.cheekKey, CO.cheekColor, cheek, 'cheek');
    const rail = take('rail');
    if (rail.length) {
      const c = O.metal && !O.metal.warm ? O.metal.color : S.frame && lum(S.frame) < 0.2 ? S.frame : new THREE.Color(S.old || S.home || CO.family !== 'concrete' ? '#26272a' : '#9a9c9e');
      W.add(shared(f, rail, railOut(), 'rail', c), W.street, f);
    }
    W.add(shading(f, take('shade'), []), W.street, f);
    if (!inside) { report.tread = CO.tread ? CO.tread.name : CO.key; report.cheek = CO.cheek ? CO.cheek.name : CO.cheekKey; }
  }

  const yaw = yawFromDir(f.nx, f.nz);
  for (const g of B.guards) W.guards.push({ c: toWorld(f, (g[0] + g[3]) / 2, (g[1] + g[4]) / 2, (g[2] + g[5]) / 2), s: { x: g[3] - g[0], y: g[4] - g[1], z: g[5] - g[2] }, yaw });
  const all = W.meshes;
  report.draws = all.length;
  report.tris = all.reduce((n, m) => n + (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3, 0);
  report.ms = ms + performance.now() - t0;
  W.report = report;
  return W;
}

let plainMat: THREE.Material | null = null, railMat: THREE.Material | null = null;
const plainOut = () => (plainMat ??= new THREE.MeshStandardNodeMaterial({ name: 'walkin-steps', vertexColors: true, roughness: 0.85 }));
const railOut = () => (railMat ??= new THREE.MeshStandardNodeMaterial({ name: 'walkin-steps-rail', vertexColors: true, roughness: 0.4, metalness: 0.6 }));
