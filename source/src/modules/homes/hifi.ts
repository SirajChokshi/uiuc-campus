import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { dropCast, followCast, holdCast } from './rendering/sun/sky/cast.ts';
import type { AssetEntry } from '../../core/assets.ts';
import { boundsOf, inPolygon, yawForward } from '../../core/geo.ts';
import { groundLevel } from '../../core/moved-home.ts';
import { fetchEarly } from '../../core/preload-fetch.ts';
import { lightFloors, lightKnown } from './preload-dress.ts';
import { EarlyLight } from './seamless/tripload-dress.ts';
import { jobOf } from '../../core/indoor-progress.ts';
import type { V3 } from '../../core/physics.ts';
import { HomeLamps } from './rendering/homes/lamps.ts';
import type { Ctx } from '../../core/types.ts';
import type { DryRun } from './early-dry.ts';
import type { EstateSpec, Storey } from './estate.ts';
import { lampShadows, offerLampShadows } from './rendering/lamps/shadow/index.ts';
import { lightLost, loadLightMap, type LightMap } from './hifi-bake.ts';
import { bounce, bounceDay, overhead } from './hifi-bounce.ts';
import { exposureFor, type FloorField, type FieldWindow } from './hifi-field.ts';
import { someOf } from './hifi-fixed.ts';
import { covers, fixedGlazing, matteGlazing, OuterGlass } from './hifi-glass.ts';
import { holdHome } from '../render/features/roomsbounce/bakes.ts';
import { findPanes, frontFaces, type Pane, type Vec } from './hifi-panes.ts';
import { HomeSky } from './rendering/sun/sky/index.ts';
import { roomLight, SharedLight } from './rendering/people/room-light.ts';
import { Reflections } from './hifi-reflect.ts';
import { blocks, MirrorSight } from './mirror-sight.ts';
import { paneHidden } from './reflect-walls.ts';
import { ContactHome } from './rendering/contact/index.ts';
import { Eye } from './rendering/eye.ts';
import type { HomeDoor } from '../render/features/grade/homedoor.ts';
import { HomeLight, isSheer, keepsNormal, outdoorSurface, viewMaterial, type Lit, type Source, convert } from './hifi-shade.ts';
import { findBake, sharesMapExposure, lampUnits, LAYERS, readHifi, roleOf, vertexMode, type Bake, type HifiLight, type HifiSpec, type Layer, type Role } from './hifi-spec.ts';
import { lampShareIn, LiveLamps, paneShare } from './hifi-lamps.ts';
import { splitCircuits, wireCircuits, type Circuits } from './int-homes/switch/circuits.ts';
import { StreetGlass, streetLook, streetReady } from './hifi-street.ts';
import { HomeView } from './hifi-view.ts';
import { reportDaylight } from './rendering/sun/balance/report.ts';
import type { P3 } from './meta.ts';
import { HomeBounce } from './rendering/bounce/index.ts';
import { shareHome } from './seamless/uber-home.ts';
import { noteWindow } from './seamless/uber-light.ts';
import { IndoorSun } from './rendering/sun/beam/sun.ts';
import { shapeLamps } from './rendering/lamps/shape/index.ts';
import { LampFade } from './rendering/lampfade.ts';
import { NightWindows } from './homes-entry/night-windows.ts';

type Std = THREE.MeshPhysicalMaterial;
const shared = new WeakMap<Ctx, Reflections>();
export const reflections = (ctx: Ctx) => { let r = shared.get(ctx); if (!r) shared.set(ctx, (r = new Reflections(ctx))); return r; };

const nameOf = (o: THREE.Object3D): string => o.userData.name ?? o.name;
const std = (m: THREE.Mesh) => m.material as Std;
export const roleFor = (m: Std): Role => roleOf(m.name ?? '', { clear: (m.transparent && m.opacity < 1) || m.transmission > 0, extras: m.userData });
const rgb = (c: string): P3 => { const k = new THREE.Color(c), L = 0.2126 * k.r + 0.7152 * k.g + 0.0722 * k.b || 1; return [k.r / L, k.g / L, k.b / L].map((v) => 1 + (Math.min(v, 2.5) - 1) * 0.6) as P3; };

interface Part { mesh: THREE.Mesh; mat: Std; role: Role; indoor: boolean; shell: boolean; leaf: boolean; floor: number; chain: THREE.Object3D[]; bake: Bake | null; vertex: HifiSpec['bake']['vertex'] }

function worldPositions(mesh: THREE.Mesh, M: THREE.Matrix4) {
  const P = mesh.geometry.attributes.position, out = new Float32Array(P.count * 3), v = new THREE.Vector3();
  for (let i = 0; i < P.count; i++) v.fromBufferAttribute(P, i).applyMatrix4(M).toArray(out, i * 3);
  return out;
}

function panesOf(mesh: THREE.Mesh, M: THREE.Matrix4, o?: Parameters<typeof findPanes>[2]) {
  const g = mesh.geometry, pos = worldPositions(mesh, M);
  let idx: ArrayLike<number> | null = g.index?.array ?? null;
  if (M.determinant() < 0) {
    const src = idx ?? Array.from({ length: pos.length / 3 }, (_, i) => i), f = Uint32Array.from(src);
    for (let i = 0; i + 2 < f.length; i += 3) [f[i], f[i + 1]] = [f[i + 1], f[i]];
    idx = f;
  }
  return findPanes(pos, idx, o);
}

let caster: THREE.Material | undefined, view: THREE.Material | undefined;
function shadowOnly(m: THREE.Mesh) {
  if (!caster) { caster = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }); caster.shadowSide = THREE.DoubleSide; }
  m.material = caster; m.castShadow = true; m.receiveShadow = false; m.count = 0; m.raycast = () => {};
  m.onBeforeShadow = () => { m.count = 1; }; m.onAfterShadow = () => { m.count = 0; };
}

const sharpness = (q: string) => (q === 'low' ? 2 : q === 'medium' ? 4 : 8);
function aniso(m: Std, a: number) { for (const t of [m.map, m.normalMap, m.roughnessMap, m.metalnessMap, m.aoMap]) if (t) t.anisotropy = a; }

interface Glow { m: THREE.MeshStandardMaterial; k: number }
const strength = new WeakMap<THREE.Material, number>();
const glowing = (m: THREE.MeshStandardMaterial): Glow => { if (!strength.has(m)) strength.set(m, m.emissiveIntensity); return { m, k: strength.get(m)! }; };

const shadowed = (m: Std, chain: THREE.Object3D[]) => [m.userData?.castShadow, ...chain.map((c) => c.userData?.castShadow)].find((v) => typeof v === 'boolean') as boolean | undefined;
const EMITS: Role[] = ['lamp', 'window', 'glow', 'screen', 'view'];
const blend = (m: THREE.Material, sheer = false) => { if (m.transparent) { m.depthWrite = sheer; m.forceSinglePass = true; } };

export function dressFar(o: THREE.Object3D, fallback: HifiSpec['bake']['vertex'] = null, quality = 'high', shared: HomeBounce | null = null, home?: Pick<AssetEntry, 'id' | 'extra'>) {
  const dusk = new NightWindows(home);
  const glow: Glow[] = [], lamps: Glow[] = [], made = new Map<THREE.Material, THREE.Material>(), seen = new Set<THREE.Material>();
  const outer: { mesh: THREE.Mesh; mat: Std }[] = [];
  o.updateMatrixWorld(true);
  o.traverse((n) => { const m = n as THREE.Mesh; if (m.isMesh && !Array.isArray(m.material) && std(m)?.isMeshStandardMaterial && roleFor(std(m)) === 'surface' && !nameOf(m).startsWith('shadow_proxy') && !nameOf(m.parent ?? m).startsWith('shadow_proxy')) outer.push({ mesh: m, mat: std(m) }); });
  const under = overhead(outer, 0, o.matrixWorld.clone().invert());
  const walk = (n: THREE.Object3D, chain: THREE.Object3D[]) => {
    if ((n as THREE.Light).isLight) { n.visible = false; return; }
    const up = [n, ...chain], m = n as THREE.Mesh;
    for (const c of n.children) walk(c, up);
    if (!m.isMesh || Array.isArray(m.material)) return;
    if (up.some((q) => nameOf(q).startsWith('shadow_proxy'))) { shadowOnly(m); return; }
    const mat = std(m), role = roleFor(mat);
    m.castShadow = shadowed(mat, up) ?? !(mat.transparent || mat.transmission > 0 || EMITS.includes(role));
    if (!mat.isMeshStandardMaterial) return;
    blend(mat); aniso(mat, sharpness(quality));
    const ao = !!m.geometry.attributes.color && vertexMode(mat.userData.vertexColor, fallback) === 'ao';
    if (ao || (role === 'surface' && keepsNormal(mat)) || under.has(mat)) {
      let c = made.get(mat); if (!c) { const q = outdoorSurface(mat, ao); made.set(mat, (c = under.has(mat) ? bounce(q) : q)); }
      m.material = c; return;
    }
    if (seen.has(mat)) return;
    seen.add(mat);
    if (role === 'window') { glow.push(glowing(mat)); dusk.add(mat); }
    if (role === 'lamp') lamps.push(glowing(mat));
  };
  walk(o, []);
  const unlit = shared?.distant(o, (m) => roleFor(m as Std) === 'surface');
  return { glow: (night: number) => { shine(glow, lamps, night); dusk.follow(night); for (const g of glow) g.m.emissiveIntensity *= dusk.glow(g.m); }, free: () => { dusk.free(); unlit?.(); made.forEach((c) => c.dispose()); } };
}
function shine(glow: Glow[], lamps: Glow[], night: number) {
  for (const g of glow) g.m.emissiveIntensity = g.k * (0.03 + night);
  for (const g of lamps) g.m.emissiveIntensity = g.k * (0.25 + 0.75 * night);
}

export async function loadCollider(ctx: Ctx, path: string) {
  try {
    const g = await new GLTFLoader().parseAsync(await (await fetchEarly(ctx.assets, path)).arrayBuffer(), '');
    g.scene.updateMatrixWorld(true);
    const v: number[] = [], i: number[] = [];
    g.scene.traverse((n) => {
      const m = n as THREE.Mesh; if (!m.isMesh) return;
      const base = v.length / 3, pos = worldPositions(m, m.matrixWorld), ix = m.geometry.index;
      for (const x of pos) v.push(x);
      for (let k = 0, c = ix ? ix.count : pos.length / 3; k < c; k++) i.push(base + (ix ? ix.getX(k) : k));
    });
    return i.length ? { v, i } : null;
  } catch (e) { console.warn('[homes] collider', path, e); return null; }
}

const LIGHT_AGAIN_MS = 1000;

export class HifiHome {
  readonly spec: HifiSpec;
  private ctx: Ctx; private es: EstateSpec; private group: THREE.Group; private id: string;
  private R: Reflections;
  private lamps = new LampFade<HifiLight>();
  private light?: HomeLight; private fields: FloorField[] = []; private want = 1; private seenAt = -9; private eye = new Eye();
  private recorded: { u: { value: number }; at: number } = { u: { value: 1 }, at: 1 };
  private ebbing = false; private casting = false; private stood = new THREE.Vector3();
  private owned: THREE.Material[] = []; private maps: LightMap[] = [];
  private mirrors: { pane: Pane; floor: number; room: string | null }[] = []; private mirrorMeshes: THREE.Mesh[] = [];
  private sight: MirrorSight | null = null;
  private casters: { m: THREE.Mesh; floor: number }[] = [];
  private contact?: ContactHome;
  private glow: Glow[] = []; private porch: Glow[] = [];
  private baked = new Set<number>();
  private bounce: HomeBounce | null = null;
  private uncast?: () => void;
  readonly daylight: HomeBounce | null;
  private toWorld: THREE.Matrix4;
  private lampShapes: ReturnType<typeof shapeLamps>;
  private people = new SharedLight((i) => this.fields[i] ? roomLight(this.light!, this.fields[i], i, this.es.floors[i].y, this.es.origin, this.es.yaw, this.spec.lights.filter((l) => l.level === this.es.floors[i].level)) : null);
  private on = 1; private t = 0; private lastSwitch = true; private evicted = false;

  constructor(ctx: Ctx, e: AssetEntry, es: EstateSpec, group: THREE.Group, first = true) {
    this.ctx = ctx; this.es = es; this.group = group; this.spec = readHifi(e); this.id = e.id;
    this.outlook = new HomeView(ctx, e, es);
    this.outer = new OuterGlass(es, this.spec.windows, e.extra);
    this.R = reflections(ctx);
    this.daylight = HomeBounce.home(ctx, group, es, Math.min(60, Number(e.lods?.find((l) => l.path)?.max_distance_m) || 60));
    this.toWorld = new THREE.Matrix4().makeRotationY(es.yaw).setPosition(...es.origin);
    for (const l of this.spec.lights) if (!l.outdoor && !l.room && !es.rooms.some((r) => [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => inPolygon(r.poly, l.p[0] + a, l.p[2] + b)))) l.outdoor = true;
    const env = ctx.services.env;
    offerLampShadows(ctx);
    if (first && env?.addLamp) for (const l of this.spec.lights) if (l.outdoor) env.addLamp(this.W(l.p), l.color, lampUnits(l.power), Math.max(6, l.range));
    this.lampShapes = shapeLamps(env, this.id, this.spec.lights, this.toWorld, (x, z) => ctx.geo.height(x, z), !!ctx.config.capture);
  }
  private W(p: P3): V3 { const v = new THREE.Vector3(...p).applyMatrix4(this.toWorld); return { x: v.x, y: v.y, z: v.z }; }
  private floorAt(y: number) { let i = 0; this.es.floors.forEach((f, k) => { if (y > f.y - 0.15) i = k; }); return i; }
  private roomAt(i: number, x: number, z: number) { const L = this.es.floors[i].level; return this.es.rooms.find((r) => r.level === L && inPolygon(r.poly, x, z)); }

  private parts(o: THREE.Object3D): Part[] {
    const B = this.spec.bake, leaves = new Set(this.es.doors.map((d) => d.node)), out: Part[] = [], uv = B.texCoord ? `uv${B.texCoord}` : 'uv';
    const level = new Map(this.es.floors.map((f, i) => [f.node, i]));
    const walk = (n: THREE.Object3D, chain: THREE.Object3D[]) => {
      if ((n as THREE.Light).isLight) { n.visible = false; return; }
      const up = [n, ...chain], mesh = n as THREE.Mesh;
      if (mesh.isMesh && !Array.isArray(mesh.material)) {
        const names = up.map(nameOf);
        if (names.some((s) => s.startsWith('shadow_proxy'))) shadowOnly(mesh);
        else {
          const mat = std(mesh); let role = roleFor(mat);
          if (role === 'surface' && !mat.userData?.role && mat.transmission > 0.5) role = mat.roughness > 0.25 ? 'frosted' : 'glass';
          const indoor = names.includes('interior'), leaf = up.some((q) => leaves.has(q.name));
          const A = mesh.geometry.attributes, inst = !!(mesh as THREE.InstancedMesh).isInstancedMesh;
          const can = indoor && role === 'surface' && !leaf && !!mat.isMeshStandardMaterial;
          const bake = can && !inst && A[uv] ? findBake(B, up.map((q) => ({ name: nameOf(q), extras: q.userData })), { name: mat.name, extras: mat.userData }) : null;
          const vertex = A.color ? vertexMode(mat.userData?.vertexColor, B.vertex) : null;
          const fl = names.map((s) => level.get(s)).find((i) => i !== undefined) ?? -1;
          out.push({ mesh, mat, role, indoor, shell: names.some((s) => /_shell|_ceiling/.test(s)), leaf, floor: fl, chain: up, bake, vertex: vertex === 'ao' || (can && !inst) ? vertex : null });
        }
      }
      for (const c of n.children) walk(c, up);
    };
    walk(o, []);
    return out;
  }

  private soon?: EarlyLight;
  get lit() { return lightKnown(this.es); }
  mapsAhead(ahead: [string, Promise<ArrayBuffer>][], up: (t: THREE.Texture) => void) {
    const B = this.spec.bake;
    this.soon?.drop();
    this.soon = new EarlyLight((p, got) => loadLightMap(this.ctx, p, B.encoding, B.texCoord, got), up, ahead);
  }
  async lightAhead(shape: THREE.Object3D) {
    await this.soon?.begin(shape, (o) => this.parts(o), (parts, maps) => lightFloors(this.ctx, this.es, this.spec, parts, maps, this.windows(parts)));
  }
  dropAhead() { this.soon?.drop(); this.soon = undefined; }

  whole = false;
  gaveUp = false;
  async dress(o: THREE.Object3D, dry?: DryRun) {
    this.dry = dry;
    o.updateMatrixWorld(true);
    const B = this.spec.bake, parts = this.parts(o), F = this.es.floors;
    const paths = [...new Set(parts.flatMap((p) => (p.bake ? Object.values(p.bake.maps) : [])))];
    const loaded = new Map<string, LightMap>(), J = jobOf<'homestead'>(this);
    const reflected = this.ctx.services.env?.uniforms ? streetReady() : null;
    await Promise.all(paths.map(async (p) => { const m = await (dry ? dry.map(B.texCoord) : J.item('lightmaps', this.soon ? this.soon.take(p) : loadLightMap(this.ctx, p, B.encoding, B.texCoord), p)); if (m) { loaded.set(p, m); this.maps.push(m); } }));
    const lost = dry ? [] : paths.filter((p) => !loaded.has(p) && lightLost(p));
    if (lost.length) {
      await new Promise((r) => setTimeout(r, LIGHT_AGAIN_MS));
      await Promise.all(lost.map(async (p) => { const m = await loadLightMap(this.ctx, p, B.encoding, B.texCoord); if (m) { loaded.set(p, m); this.maps.push(m); } }));
    }

    await reflected;
    if (!dry && this.soon?.lit) await this.soon.lit;
    if (this.whole && lost.some((p) => !loaded.has(p) && lightLost(p))) { this.gaveUp = true; return; }

    const wins = dry ? F.map(() => []) : this.windows(parts);
    const calibration = dry ? dry.light(boundsOf(this.es.rooms.flatMap((r) => r.poly[0])), this.ctx.config.quality === 'low' ? 15000 : 40000) : await lightFloors(this.ctx, this.es, this.spec, parts, loaded, wins);
    const { G, fields } = calibration;
    if (!dry) this.lampShapes?.(parts);
    for (const i of calibration.baked) this.baked.add(i);

    const sun = !!this.ctx.renderer?.shadowMap.enabled && this.ctx.scene.children.some((c) => (c as THREE.Light).isLight && c.castShadow);
    const L = (this.light = new HomeLight(`${this.id}#${++serials}`, G, fields, F, this.toWorld, this.R, B.encoding, B.texCoord, sun));
    holdCast(L, this.ctx, this.es, fields, this.spec.windows, () => this.windows(parts), o, parts);
    L.soft = B.normalize; this.fields = fields; L.tune(B.controls, fields);
    const made = new Map<string, THREE.Material>(), q = this.ctx.config.quality, an = q === 'low' ? 2 : q === 'medium' ? 4 : 8;
    HomeLamps.attach(L, this.ctx, this.es, fields, this.spec.lights, parts);
    const budget = new Map<number, number>();
    this.circuits = dry ? null : wireCircuits(this.es, L, fields);
    if (!dry) holdHome(L, G, fields, F, this.toWorld.elements);
    const street = (this.street = new StreetGlass(`street:${this.id}#${serials}`, this.ctx.services.env, this.es.origin[1] + groundLevel(this.es.floors, this.es.inside.p[1])));
    HomeSky.attach(L, this.ctx, this.es, fields, dry || this.spec.windows.length ? [] : this.windows(parts), this.spec.windows, !!dry);
    const doorOf = (p: Part) => (p.leaf ? this.es.doors.find((d) => p.chain.some((c) => c.name === d.node)) : undefined);
    const outer = new Set<Part>(), offers = new Map<string, Parameters<HomeView['pane']>[1][]>();
    for (const p of street.usable ? parts.slice() : []) {
      if (p.role !== 'glass' || !p.mat.isMeshStandardMaterial) continue;
      const im = p.mesh as THREE.InstancedMesh;
      const f = this.outer.facing({ name: p.mat.name ?? '', extras: p.mat.userData, indoor: p.indoor, shell: p.shell, door: doorOf(p)?.node, painted: !!p.mat.map && !!p.mat.roughnessMap },
        () => (im.isInstancedMesh ? null : { pos: worldPositions(p.mesh, p.mesh.matrixWorld), idx: p.mesh.geometry.index?.array ?? null }));
      if (f === true) outer.add(p);
      else if (f) {
        const g = p.mesh.geometry, twin = new THREE.Mesh(someOf(g, f, 1), p.mat);
        p.mesh.geometry = someOf(g, f, 0); this.cut.push(twin.geometry, p.mesh.geometry);
        twin.name = p.mesh.name; twin.userData = { ...p.mesh.userData }; twin.layers.mask = p.mesh.layers.mask; twin.visible = p.mesh.visible;
        p.mesh.add(twin); twin.updateMatrixWorld(true);
        const q = { ...p, mesh: twin, chain: [twin, ...p.chain] };
        parts.push(q); outer.add(q);
      }
    }
    const over = new Set<Part>();
    if (street.alone && outer.size) {
      const behind: Vec[] = [];
      for (const p of parts) {
        if (p.indoor || p.role !== 'window' || !matteGlazing(p.mat.userData)) continue;
        const pos = worldPositions(p.mesh, p.mesh.matrixWorld);
        for (let i = 0; i + 2 < pos.length; i += 3) behind.push([pos[i], pos[i + 1], pos[i + 2]]);
      }
      if (behind.length) for (const p of outer) if (!p.indoor && !p.leaf && covers(panesOf(p.mesh, p.mesh.matrixWorld, { min: 0.05, gap: 0.1, both: true }), behind)) over.add(p);
    }
    const under = overhead(parts.filter((p) => !p.indoor && p.role === 'surface' && p.mat.isMeshStandardMaterial), F[0]?.y ?? 0);
    for (const p of parts) {
      const { mesh, mat, role, indoor } = p;
      if (!mat.isMeshStandardMaterial) continue;
      aniso(mat, an);
      const forced = shadowed(mat, p.chain);
      const layers: Lit['layers'] = {};
      if (p.bake) for (const k of LAYERS) { const m = loaded.get(p.bake.maps[k] ?? ''); if (m) layers[k] = { map: m.tex, scale: p.bake.scale * calibration.gain(k, 'map', p.floor) }; }
      if (!Object.keys(layers).length && p.vertex && p.vertex !== 'ao') {
        layers[p.vertex] = { attr: 'color', scale: B.vertexScale * calibration.gain(p.vertex, calibrationKind(p, B), p.floor) };
        if (p.vertex === 'daylight' && mesh.geometry.attributes._lightmap) layers.lamps = { attr: '_lightmap', scale: B.vertexScale * calibration.gain('lamps', calibrationKind(p, B), p.floor) };
      }
      const lit: Lit = { indoor, layers, vertexAO: p.vertex === 'ao' && indoor };
      const key = `${mat.uuid}|${+indoor}|${p.vertex}|${LAYERS.map((k) => tag(layers[k])).join()}`;
      const plain = !indoor && role !== 'glass' && role !== 'frosted' && role !== 'view';
      let out: THREE.Material = mat;
      const fixed = !indoor && (role === 'surface' || role === 'window') && street.usable && fixedGlazing(mat.name ?? '', mat.userData);
      if (fixed) {
        let mm = made.get(`${key}|fixed`);
        if (!mm) {
          const c = convert(mat, null)!; street.reflect(c); noteWindow(c, street); mm = c; this.glow.push(glowing(c as unknown as Std));
          made.set(`${key}|fixed`, mm); this.owned.push(mm);
        }
        out = mm;
      } else if (role === 'mirror' && indoor && this.panes(p)) out = L.mirror();
      else if (role === 'view') out = view ??= viewMaterial();
      else if (role === 'frosted') out = L.frosted(mat);
      else if (!plain) {
        const far = outer.has(p), k = far ? `${key}|street${over.has(p) ? '+' : ''}` : key;
        let mm = made.get(k);
        if (!mm) {
          mm = L.surface(role === 'glass' ? glaze(mat) : mat, lit, role === 'lamp' ? 'lamp' : role === 'glass' ? 'glass' : 'surface', far ? { of: street, look: streetLook(mat.color, authored(mat)), over: over.has(p) } : undefined);
          made.set(k, mm); if (mm !== mat) this.owned.push(mm);
        }
        out = mm;
      } else if (p.vertex === 'ao' || (role === 'surface' && keepsNormal(mat)) || under.has(mat)) {
        let mm = made.get(key);
        if (!mm) { const q = outdoorSurface(mat, p.vertex === 'ao'); made.set(key, (mm = under.has(mat) ? bounce(q) : q)); this.owned.push(mm); }
        out = mm;
      }
      if (out === mat && role === 'window' && !this.glow.some((g) => g.m === mat)) this.glow.push(glowing(mat));
      if (out === mat && role === 'lamp' && !this.porch.some((g) => g.m === mat)) this.porch.push(glowing(mat));
      const sheer = indoor && role === 'surface' && isSheer(out);
      blend(out, sheer);
      mesh.material = out;
      mesh.receiveShadow = !sheer;
      if (role === 'glass') {
        mesh.renderOrder = 2;
        const o = { indoor, shell: p.shell, hinge: doorOf(p)?.at }, all = offers.get(key) ?? [];
        all.push(o); offers.set(key, all);
        for (const m of [made.get(key), made.get(`${key}|street`), made.get(`${key}|street+`)]) if (m) for (const a of all) this.outlook.pane(m, a);
      }
      else if (sheer) mesh.renderOrder = 3;
      const clear = out.transparent || (!!fixed && out !== mat) || role === 'mirror' || role === 'frosted' || EMITS.includes(role);
      mesh.castShadow = forced ?? (!clear && (!indoor || p.shell));
      if (forced === undefined && indoor && !p.shell && !clear && !p.leaf && p.floor >= 0 && this.R.tier.casters && !this.baked.has(p.floor)) {
        const tris = (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3, used = (budget.get(p.floor) ?? 0) + tris;
        if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
        if (used < 120000 && (mesh.geometry.boundingSphere?.radius ?? 0) > 0.3) { budget.set(p.floor, used); this.casters.push({ m: mesh, floor: p.floor }); }
      }
    }
    if (!dry && this.mirrored) this.sight = new MirrorSight(parts.filter((p) => p.indoor && p.shell && !p.leaf && p.role === 'surface' && blocks(p.mesh, p.chain.map(nameOf).join(' '))).map((p) => p.mesh), this.toWorld);
    if (sun) L.sunlight = new IndoorSun(this.ctx, o, this.toWorld, F, fields, wins, this.spec.windows, dry ? [] : parts.filter((p) => !this.casters.some((c) => c.m === p.mesh)), (x, z, i) => L.lampShare(x, z, i));
    this.bounce = HomeBounce.of(this.ctx, parts, this.toWorld, F[0]?.y ?? 0, !!dry, this.daylight);
    shareHome(this.ctx, o, street, this.bounce);
    if (!dry) this.uncast = lampShadows(this.ctx, o, parts, this.spec.lights, this.toWorld);
  }

  private dry?: DryRun;
  private panes(p: Part) {
    if ((p.mesh as THREE.InstancedMesh).isInstancedMesh) return false;
    if (this.dry) return this.dry.mirror();
    const found = panesOf(p.mesh, p.mesh.matrixWorld).filter((q) => q.area > q.w * q.h * 0.5);
    if (!found.length) return false;
    const walls = this.es.boxes.filter((b) => b.kind !== 'furniture' && b.s[1] > 1);
    const clear = ([x, y, z]: Vec) => !!this.roomAt(this.floorAt(y), x, z) && !walls.some(({ c, s, yaw }) => {
      const dx = x - c[0], dz = z - c[2], co = Math.cos(yaw), si = Math.sin(yaw);
      return Math.abs(y - c[1]) < s[1] / 2 && Math.abs(dx * co - dz * si) < s[0] / 2 && Math.abs(dx * si + dz * co) < s[2] / 2;
    });
    for (const q of frontFaces(found, clear)) {
      const floor = p.floor >= 0 ? p.floor : this.floorAt(q.c[1]), x = q.c[0] + q.n[0] * 0.5, z = q.c[2] + q.n[2] * 0.5, room = this.roomAt(floor, x, z);
      if (!room && !q.n[1]) continue;
      const V = (a: Vec) => new THREE.Vector3(...a).transformDirection(this.toWorld).toArray() as Vec;
      this.mirrors.push({ pane: { ...q, c: new THREE.Vector3(...q.c).applyMatrix4(this.toWorld).toArray() as Vec, n: V(q.n), u: V(q.u), v: V(q.v) }, floor, room: room?.id ?? null });
    }
    this.mirrorMeshes.push(p.mesh);
    return true;
  }

  private windows(parts: Part[]): FieldWindow[][] {
    const out: FieldWindow[][] = this.es.floors.map(() => []);
    if (this.spec.windows.length) {
      for (const w of this.spec.windows) { const i = this.es.floors.findIndex((f) => f.level === w.level), [nx, nz] = yawForward(w.yaw); if (i >= 0) out[i].push({ x: w.p[0], z: w.p[2], nx, nz, w: w.w, h: w.h }); }
      return out;
    }
    for (const p of parts) {
      if ((p.role !== 'glass' && p.role !== 'frosted' && p.role !== 'view') || p.leaf) continue;
      const im = p.mesh as THREE.InstancedMesh, found: Pane[] = [];
      for (let k = 0; k < (im.isInstancedMesh ? im.count : 1); k++) {
        const M = p.mesh.matrixWorld.clone();
        if (im.isInstancedMesh) { const I = new THREE.Matrix4(); im.getMatrixAt(k, I); M.multiply(I); }
        found.push(...panesOf(p.mesh, M, { min: 0.15, gap: 0.2, both: true }));
      }
      for (const q of found) {
        if (q.n[1] || q.h < 0.4) continue;
        const i = this.floorAt(q.c[1]), f = this.es.floors[i];
        if (q.c[1] > f.y + f.h + 0.3) continue;
        const side = (s: number) => [0.4, 0.8, 1.3].some((t) => this.roomAt(i, q.c[0] + q.n[0] * t * s, q.c[2] + q.n[2] * t * s));
        const a = side(1), b = side(-1);
        if (a === b) continue;
        const s = a ? 1 : -1;
        out[i].push({ x: q.c[0], z: q.c[2], nx: q.n[0] * s, nz: q.n[2] * s, w: q.w, h: q.h });
      }
    }
    return out;
  }

  lights(f: Storey, on: boolean): (() => void)[] {
    const env = this.ctx.services.env; if (!env?.addLamp) return [];
    this.t = 0;
    const C = this.circuits ?? splitCircuits(this.es);
    C?.show(on);
    const by = this.spec.bake.controls.daytimeLamps, live = (this.live = by ? new LiveLamps(by, env, Math.min(1, Math.max(0, env.daylight?.level ?? 1 - env.night))) : null);
    return this.spec.lights.filter((l) => l.level === f.level && !l.outdoor && (l.daylight ? env.night < 0.6 : C ? C.lit(l, on) : on || !l.switchable))
      .map((l) => {
        const off = env.addLamp(this.W(l.p), l.color, lampUnits(l.power * (l.daylight ? 1 - env.night : 1)), Math.max(6, l.range));
        return live && !l.daylight ? live.hold(l.room || this.roomAt(this.floorAt(l.p[1]), l.p[0], l.p[2])?.id || '', off) : off;
      });
  }
  private live: LiveLamps | null = null;
  private circuits: Circuits | null = null;

  update(dt: number, here: { s: Storey; room: string | null } | null, on: boolean, moved = false) {
    const env = this.ctx.services.env, night = env?.night ?? 0, L = this.light;
    shine(this.glow, this.porch, night);
    bounceDay(env?.daylight?.level ?? 1 - night);
    (this.bounce ?? this.daylight)?.update(dt, !!here);
    if (!L) return;
    this.on = +on;
    L.lamps?.update(dt, here?.s ?? null);
    const sky = (env as { daylight?: { level: number; color: THREE.Color } } | undefined)?.daylight;
    let day: number;
    if (sky) { day = sky.level; L.day.value.set(sky.color.r, sky.color.g, sky.color.b); }
    else {
      const el = env?.sunDirection.y ?? 0.6, dull = ['rain', 'storm', 'overcast', 'fog', 'snow'].includes(env?.weather ?? '') ? 0.7 : 1, warm = (1 - THREE.MathUtils.smoothstep(el, 0.05, 0.45)) * 0.5;
      day = THREE.MathUtils.smoothstep(el, -0.1, 0.25) * (1 - night * 0.9) * dull;
      L.day.value.set(1 + warm * 0.2, 1, 1 - warm * 0.25).multiplyScalar(day);
    }
    L.lamp.value = 0.85 + 0.3 * (1 - day); L.daylight.value = Math.min(1, Math.max(0, day));
    if (this.circuits) this.circuits.show(on); else L.on.value = this.on;
    followCast(L, dt, here ? this.es.floors.indexOf(here.s) : -1);
    L.dusk(day, !!(env as { host?: { shared?: { exposure?: unknown } } } | undefined)?.host?.shared?.exposure);
    const i = here ? this.es.floors.indexOf(here.s) : -1, due = (this.t -= dt) <= 0 || this.at !== here || moved;
    reportDaylight(this.ctx, L, this.fields, i, this.toWorld, this.spec.bake);
    if (!here) this.want = 1 - 0.6 * day;
    else if (due) {
      const p = toLocal(this.ctx.services.player.position, this.toWorld), B = this.spec.bake;
      const adapt = B.controls.adapt ?? +B.normalize, m = adapt > 0 ? this.fields[i]?.meter(p.x, p.z) : null;
      if (adapt <= 0) this.want = 1;
      else if (m) this.want = exposureFor(m.day * day / (B.gain * B.daylightGain || 1) + (m.lamp * L.lamp.value * L.lampShare(p.x, p.z, i)) / (B.gain * B.lampsGain || 1), day, adapt);
    }
    const now = L.seen.value as number, t = this.ctx.time, snap = this.ctx.config.capture || t - this.seenAt > 1;

    const p = this.ctx.services.player.position, leap = !!here !== !!this.at && this.stood.distanceTo(p as THREE.Vector3) > LEAP + LEAP_PACE * dt;
    if (dt > 0 || moved || snap) this.stood.set(p.x, p.y, p.z);
    const cut = snap || moved || leap;
    const door = (env as { host?: { shared?: { homeDoor?: HomeDoor } } } | undefined)?.host?.shared?.homeDoor;
    if (door) {
      if (cut || !here) door.end(this);
      else if (!this.at) door.begin(this, t);
    }
    if (door?.holds(this)) {
      L.seen.value = this.eye.pace(now, this.want, dt, door.step(dt, t));
      door.ahead = Math.log2(this.want / L.seen.value);
    } else L.seen.value = cut ? this.eye.snap(this.want) : this.eye.step(now, this.want, dt);
    const S = this.street!.on;
    S.value = snap ? +!here : THREE.MathUtils.clamp(S.value + (here ? -dt : dt) * 2, 0, 1);
    const was = this.seenAt; this.seenAt = t;
    this.R.sky();
    if (this.ebbing || this.R.leaving) {
      if (this.ebbing && !here && !cut) this.ebbing = this.R.ebb(dt);
      else {
        if (this.R.leaving && (here || cut)) { if (this.ebbing && !cut) this.R.stay(); else this.R.clear(); }
        this.ebbing = false;
      }
    }
    this.R.fade(dt);
    L.sunlight?.update(i, here?.room ?? null, due, L.seen.value, cut ? undefined : dt);
    this.people.show(env, i);
    if (moved) this.lamps.clear(L);
    const hold = !here && !cut && !!L.sunlight?.fading;
    if (this.casting && !hold) { this.casting = false; if (!here) for (const c of this.casters) c.m.castShadow = false; }
    if (due) {
      this.t = 0.3; this.at = here;
      this.casting = hold && this.casters.length > 0;
      if (!this.casting) for (const c of this.casters) c.m.castShadow = c.floor === i && day > 0.05;
      if (t - was > 1) this.lamps.clear(L);
      if (!here && !cut) this.lamps.leave(L); else this.pick(here);
      (this.contact ??= new ContactHome(this.ctx, this.es, this.fields, L, this.spec.lights, this.group)).show(i);
    }
    this.lamps.step(dt, L);
    L.sky?.update(dt, i);
    this.outlook.update(here?.s ?? null);
    const by = this.spec.bake.controls.daytimeLamps;
    if (by) {
      this.live?.follow(L.daylight.value);
      if (!here) L.mirrored.value = 1;
      else if (here.room) L.mirrored.value = paneShare(lampShareIn(by, here.room, L.daylight.value));
      else if (L.daylight.value <= 0) L.mirrored.value = 1;
    }
  }
  ahead(s: Storey) {
    const L = this.light, i = this.es.floors.indexOf(s);
    if (!L || this.evicted || i < 0 || this.ctx.config.capture) return false;
    if (this.outlook.ahead(s) || L.sky?.ahead?.(i) || this.people.ahead(i)) return true;
    this.contact ??= new ContactHome(this.ctx, this.es, this.fields, L, this.spec.lights, this.group);
    return this.contact.ahead(i);
  }
  dressNear(o: THREE.Object3D, home?: Pick<AssetEntry, 'id' | 'extra'>) {
    const far = dressFar(o, this.spec.bake.vertex, this.ctx.config.quality, this.daylight, home);
    shareHome(this.ctx, o, undefined, this.daylight, true);
    return far;
  }
  textures(): THREE.Texture[] { return [...this.maps.map((m) => m.tex), ...(this.light?.textures() ?? [])]; }
  private at: unknown = null;
  private outlook: HomeView;
  private outer: OuterGlass; private street?: StreetGlass; private cut: THREE.BufferGeometry[] = [];

  private pick(here: { s: Storey; room: string | null } | null) {
    const L = this.light!, C = this.circuits;
    if (!here || !this.R.tier.lamps) { this.lamps.clear(L); return; }
    const c = this.ctx.camera.position;
    const near = this.spec.lights.filter((l) => l.level === here.s.level && !l.outdoor && !l.daylight && (C ? C.lit(l, this.on > 0.5) : this.on > 0.5 || !l.switchable))
      .map((l) => { const w = this.W(l.p); return { l, w, d: Math.hypot(w.x - c.x, w.z - c.z) * (l.room === here.room ? 0.5 : 1) }; });
    this.lamps.choose(near, this.R.tier.lamps, C ? `${this.on}:${C.flips}` : this.on, this.ctx.config.capture, L, (l) => {
      const k = rgb(l.color), e = 7 * l.power;
      return [k[0] * e, k[1] * e, k[2] * e, Math.min(9, Math.max(3, l.range))];
    });
  }

  draw(here: { s: Storey; room: string | null }, on: boolean, before?: () => void) {
    if (this.circuits) { this.circuits.show(on); if (here.room) on = this.circuits.litIn(here.room, on); }
    if (!before) { this.reflect(here, on); return; }
    this.R.before = before;
    try { this.reflect(here, on); } finally { this.R.before = null; }
  }
  private reflect(here: { s: Storey; room: string | null }, on: boolean) {
    const R = this.R, room = here.room && this.es.rooms.find((r) => r.id === here.room), i = this.es.floors.indexOf(here.s);
    if (this.evicted || !this.light || !R.ready()) return;
    if (room && R.tier.probe) {
      const joined = this.fields[i]?.together(room.id) ?? [], space = joined.length ? joined : [room], id = space[0].id, ring = space.flatMap((r) => r.poly[0]), within = (q: P3) => space.some((r) => inPolygon(r.poly, q[0], q[2]));
      const b = boundsOf(ring), y = here.s.y, h = here.s.clear;
      let at = this.spec.probes.find((p) => space.some((r) => r.id === p.room))?.p;
      if (!at) {
        at = [(b.minX + b.maxX) / 2, y + Math.min(1.5, h * 0.6), (b.minZ + b.maxZ) / 2];
        const p = this.ctx.services.player.position.clone().applyMatrix4(this.toWorld.clone().invert());
        if (!within(at) || Math.max(b.maxX - b.minX, b.maxZ - b.minZ) > 16) at = [Math.round(p.x / 4) * 4, at[1], Math.round(p.z / 4) * 4];
        if (!within(at)) at = [p.x, at[1], p.z];
      }
      const big = Math.max(b.maxX - b.minX, b.maxZ - b.minZ) > 16, box = new THREE.Box3();
      for (const [x, z] of ring) box.expandByPoint(new THREE.Vector3(x, y, z).applyMatrix4(this.toWorld));
      box.max.y += h;
      const pos = new THREE.Vector3(...at).applyMatrix4(this.toWorld), env = this.ctx.services.env;
      const place = big ? `${this.id}/${id}/${Math.round(at[0])},${Math.round(at[2])}` : `${this.id}/${id}`;
      const rec = this.recorded;
      rec.u = this.light.seen; rec.at = this.eye.kept; R.recorded = rec.at === rec.u.value ? null : rec;
      try { R.probe(this.group, place, { at: pos, min: box.min, max: box.max, key: `${+on}/${Math.round((this.light.day.value.y as number) * 6)}/${env?.weather}` }, on !== this.lastSwitch); } finally { R.recorded = null; }
      this.lastSwitch = on;
    }
    const same = here.room ? new Set([here.room, ...(this.fields[i]?.together(here.room) ?? []).map((r) => r.id)]) : null;
    const panes = this.mirrors.filter((m) => m.floor === i && (!m.room || !same || same.has(m.room))).map((m) => m.pane);
    const sight = this.sight && (this.sight.warm() || this.ctx.config.capture) ? this.sight : null;
    if (sight) sight.behind ??= (p) => paneHidden(this.ctx.camera, this.group, p);
    R.mirror([this.group, this.ctx.services.player?.character.object], panes.length ? panes : this.mirrors.filter((m) => m.floor === i).map((m) => m.pane), (off) => { for (const m of this.mirrorMeshes) m.visible = !off; }, sight);
  }

  get lateCasters(): ReadonlySet<THREE.Object3D> { return new Set(this.casters.map((c) => c.m)); }
  get mirrored() { return this.mirrors.length > 0 && this.R.tier.mirror > 0; }

  leave() { this.ebbing = this.R.leave(); this.people.show(this.ctx.services.env, -1); }

  dispose() {
    this.contact?.show(-1);
    (this.ctx.services.env as { host?: { shared?: { homeDoor?: HomeDoor } } } | undefined)?.host?.shared?.homeDoor?.end(this);
    if (this.ebbing && this.R.leaving) this.R.clear();
    this.ebbing = false;
    this.evicted = true; this.sight = null; dropCast(this.light);
    this.uncast?.();
    this.people.show(this.ctx.services.env, -1);
    this.outlook.dispose();
    if (this.light) this.circuits?.free(this.light);
    this.light?.dispose();
    for (const m of this.owned) m.dispose();
    for (const g of this.cut) g.dispose();
    for (const m of this.maps) m.free();
    if (!this.dry || this.bounce !== this.daylight) this.bounce?.dispose();
  }
}
let serials = 0;
const LEAP = 1.5, LEAP_PACE = 15;
const scratch = new THREE.Vector3(), inverse = new THREE.Matrix4();
const toLocal = (p: V3, M: THREE.Matrix4) => scratch.set(p.x, p.y, p.z).applyMatrix4(inverse.copy(M).invert());

const calibrationKind = (p: Part, B: HifiSpec['bake']) => (sharesMapExposure(p.mat.userData?.vertexSharesExposure, B.vertexJoined) ? 'joined' : 'attr');
const tag = (s?: Source) => (!s ? '' : 'map' in s ? s.map.uuid + s.scale : s.attr + s.scale);

const authored = (m: Std) => (m.transmission > 0 && !m.transparent ? (1 - m.transmission) * 0.5 : m.opacity);

function glaze(m: Std): Std {
  const g = new THREE.MeshStandardMaterial() as Std;
  for (const k of ['map', 'normalMap', 'roughnessMap', 'alphaMap', 'normalScale'] as const) if (m[k]) (g as unknown as Record<string, unknown>)[k] = m[k];
  g.name = m.name; g.userData = { ...m.userData };
  const peak = Math.max(m.color.r, m.color.g, m.color.b, 0.05);
  g.color.copy(m.color).multiplyScalar(1 / peak).lerp(new THREE.Color(1, 1, 1), 0.4).multiplyScalar(0.35);
  g.opacity = THREE.MathUtils.clamp(authored(m) * 0.6, 0.04, 0.4);
  g.roughness = Math.min(0.3, m.roughness);
  g.metalness = 0;
  return g;
}
