import * as THREE from 'three/webgpu';
import type { Ctx } from '../../core/types.ts';
import type { WeatherParams } from '../render/weather.ts';
import type { HeroLight, HeroLightmap } from './api.ts';
import { measureLight as gradeLight } from './hero-grade.ts';
import { inRect, type Rect } from './geom.ts';
import { flattenAway, measureAway } from './hero-away.ts';
import { flattenShade, type CastOut, type CastSet, type ShadeJob, type ShadeOut } from './hero-flatten.ts';
import { refileSpec } from './hero-refile.ts';
import { gatherLight, measureLight, planOf, type LayerRef, type LightJob, type LightOut, type PartRef, type Texels } from './hero-measure.ts';
import { atOnce, type Pace, type Steps } from './hero-pace.ts';
import { Pack, type Attr } from './hero-pack.ts';
import { gatherOrder, shapeOf } from './hero-casters.ts';
import { beginShade, endShade } from './climb/drawshade.ts';
import { cullRuns, drawRuns, gridFor, keepRuns, levelIndex, planLevels } from './hero-shade-cull.ts';
import { FloorLight, daylight, skyOf, type FieldData, type RGB } from './hero-daylight.ts';
import { CONTACT, Rig, contactMaterial, type Layered } from './hero-layers.ts';
import type { HeroLevel, HeroSpec } from './hero-spec.ts';
import { sealedNow, someOpen, windowsOf } from './hero-open.ts';
import { NightRig, keepNight, keepNightShare, measuresNight, nightJob, type NightPick } from './int-interiors/after-dark-light.ts';

export interface Bake { lm: HeroLightmap; t: THREE.Texture | null; sky: THREE.Texture | null; attr: string | null;   each?: true }

interface EnvInner {
  daylight?: { color: THREE.Color };
  host?: { state: { weather: WeatherParams } };
  model?: { now: WeatherParams };
  sun?: { light: THREE.Light; strength: { value: number }; cascades: { dirty: boolean } | null };
  room?: { ambient: { value: THREE.Vector3 }; day: { value: THREE.Vector3 }; sunLeak: { value: number } };
}

const LIN = Float32Array.from({ length: 256 }, (_, i) => (i <= 10 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));
const ROOM_ENV = 0.75;
const ROOM_FILL = 1.1;
const SUN = 1;
const BUDGET = 120000;

function pixels(t: THREE.Texture, k: number): Texels | null {
  const img = t.image as ImageBitmap | undefined;
  if (!img?.width) return null;
  const s = Math.min(1, 512 / Math.max(img.width, img.height)), w = Math.max(1, Math.round(img.width * s)), h = Math.max(1, Math.round(img.height * s));
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d', { willReadFrequently: true });
  if (!g) return null;
  g.drawImage(img, 0, 0, w, h);
  const px = g.getImageData(0, 0, w, h).data, srgb = t.colorSpace === THREE.SRGBColorSpace;
  const lut = Float32Array.from(LIN, (v, i) => (srgb ? v : i / 255) * k);
  return { px, w, h, lut };
}

export function plain3(a: Attr) {
  if (!(a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute && a.itemSize === 3 && a.array instanceof Float32Array) return a as THREE.BufferAttribute;
  const out = new Float32Array(a.count * 3);
  for (let i = 0; i < a.count; i++) { const r = a.getX(i); out[i * 3] = r; out[i * 3 + 1] = a.itemSize > 2 ? a.getY(i) : r; out[i * 3 + 2] = a.itemSize > 2 ? a.getZ(i) : r; }
  return new THREE.BufferAttribute(out, 3);
}
const under = (o: THREE.Object3D | null, re: RegExp) => { for (; o; o = o.parent) if (re.test(o.name)) return true; return false; };
export const isProxy = (o: THREE.Object3D) => under(o, /^shadow_proxy/i);
export const isGlass = (m: THREE.Mesh, mat: THREE.Material) => { const name = mat.name || m.name || m.parent?.name || ''; return /^glass/i.test(name) && !/ware|dark|black|frost|opaque|spandrel|mirror/i.test(name); };

function each(m: THREE.Mesh, limit: number, f: (M: THREE.Matrix4, i: number) => void) {
  const im = m as THREE.InstancedMesh;
  if (!im.isInstancedMesh) { f(m.matrixWorld, 0); return; }
  const I = new THREE.Matrix4(), M = new THREE.Matrix4(), step = Math.max(1, Math.ceil(im.count / limit));
  for (let i = 0; i < im.count; i += step) { im.getMatrixAt(i, I); f(M.multiplyMatrices(m.matrixWorld, I), i); }
}

type Covered = { m: THREE.Mesh; b: Bake; l: HeroLevel | null };
export interface Joint {
  sky: boolean;
  join(floors: FloorLight[], gain: { lamps: number; day: number }[], exp: number, alone?: FieldData[]): void;
  room: (shell: number, small: number) => [number, number];
  spend: (shell: number, small: number) => void;
}
type Env = (NonNullable<Ctx['services']['env']> & EnvInner) | undefined;
const boxOf = (L: HeroLevel[]): Rect => ({ x0: Math.min(...L.map((l) => l.box.x0)), z0: Math.min(...L.map((l) => l.box.z0)), x1: Math.max(...L.map((l) => l.box.x1)), z1: Math.max(...L.map((l) => l.box.z1)) });

function* lightJob(spec: HeroSpec, parts: Covered[], exp: number, day = parts.some((p) => p.b.sky || p.b.attr), pick?: NightPick): Steps<LightJob> {
  const L = spec.levels, P = new Pack(), estimate = !day && spec.windows.length > 0;
  const maps: Texels[] = [], known = new Map<string, number>();
  const px = (t: THREE.Texture, k: number) => {
    const id = `${t.uuid}*${k}`;
    if (!known.has(id)) { const m = pixels(t, k); known.set(id, m ? maps.push(m) - 1 : -1); }
    return known.get(id)!;
  };
  const tris = (m: THREE.Mesh) => (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3;
  const total = parts.reduce((s, p) => s + tris(p.m) * Math.min(4, (p.m as THREE.InstancedMesh).isInstancedMesh ? (p.m as THREE.InstancedMesh).count : 1), 0);
  const refs: PartRef[] = [];
  for (const { m, b, l } of parts) {
    const g = m.geometry, U = g.attributes[b.t?.channel ? `uv${b.t.channel}` : 'uv'];
    const k = b.lm.scale ?? 1, kd = b.lm.daylight?.scale ?? k;
    if (b.t && !pick) for (const [t, s] of [[b.t, k], [b.sky, kd]] as const) if (t && !known.has(`${t.uuid}*${s}`)) { px(t, s); yield; }
    const had = known.size;
    const map = (t: THREE.Texture | null, s: number): LayerRef | null => { const f = t ? px(t, s) : -1; return f >= 0 ? { map: f, v: P.s(U, 2), k: s, each: false } : null; };
    const baked = (A: Attr, s: number): LayerRef => ({ map: -1, v: P.s(A, 3), k: s, each: !!(A as THREE.InstancedBufferAttribute).isInstancedBufferAttribute });
    const lamps = pick ? pick(b, g, { map: -1, v: P.s(g.attributes.position, 3), k: 0, each: false }, map, baked) : b.t ? map(b.t, k) : baked(g.attributes.bakelight, k), sky = pick ? null : b.t ? map(b.sky, kd) : b.attr ? baked(g.attributes.skylight, kd) : null;
    if (pick && known.size > had) yield;
    if (!lamps) continue;
    const im = m as THREE.InstancedMesh, copies: number[] = [], at = new Float64Array(im.isInstancedMesh ? 4 * 16 : 16);
    each(m, 4, (M, i) => { at.set(M.elements, copies.length * 16); copies.push(i); });
    refs.push({ ...P.shape(g), l: l ? L.indexOf(l) : -1, at, copies, lamps, day: sky });
  }
  const floors = L.map((l) => ({
    y: l.y, low: l.low, h: l.h, estimate: estimate && someOpen(l),
    rooms: l.rooms.length ? l.rooms.map((r) => ({ id: r.room.id, poly: r.room.polygon })) : l.floor.outline ? [{ id: '', poly: l.floor.outline }] : [],
    windows: windowsOf(l, spec.windows.filter((w) => w.level === l.level || (!!w.n && w.y + w.h / 2 > l.y + 1 && w.y - w.h / 2 < l.y + l.h))),
  }));
  return { box: boxOf(L), exp, day, stride: Math.max(1, Math.ceil(total / BUDGET)), layers: spec.layers, floors, parts: refs, maps, series: P.series, index: P.index, refile: L.length > 1 ? refileSpec(spec) : undefined };
}

const scaleOf = (shadows: boolean) => 1 / (shadows ? 0.88 : 1.05);
const exposureOf = (spec: HeroSpec, shadows: boolean) => spec.exposure * scaleOf(shadows);
interface Measured { shadows: boolean; out: LightOut; night?: LightOut }
function held(o: LightOut | undefined, L: HeroLevel[]) {
  if (!o?.gathered) return undefined;
  const G = planOf(boxOf(L), L.length);
  return { G, gain: o.gain, floors: o.gathered.map((d) => FloorLight.gathered(G, d)) };
}

const FLAT = 900000;

class Casters {
  readonly set: CastSet = { parts: [], nv: 0, ni: 0 };
  private P: Pack;
  constructor(P: Pack = new Pack()) { this.P = P; }
  add(m: THREE.Mesh, limit = FLAT) {
    const s = shapeOf(m), g = s?.g ?? m.geometry, P = g.attributes.position, im = m as THREE.InstancedMesh, C = this.set;
    if (!P) return true;
    const ni = g.index?.count ?? P.count, copies = s ? s.only.length : im.isInstancedMesh ? im.count : 1;
    if ((C.ni + ni * copies) / 3 > limit) return false;
    C.nv += P.count * copies; C.ni += ni * copies;
    let n = 0;
    const at = new Float64Array(copies * 16), only = s && new Set(s.only);
    each(m, Infinity, (M, i) => { if (!only || only.has(i)) at.set(M.elements, n++ * 16); });
    C.parts.push({ ...this.P.shape(g), at: n === copies ? at : at.subarray(0, n * 16), end: C.ni, l: levelIndex(m) });
    return true;
  }
  alone(origin: number[]): ShadeJob { return { covers: [], sets: [this.set], grid: null, origin, least: Infinity, series: this.P.series, index: this.P.index }; }
}

function casterMesh({ pos, idx, sphere, runs }: CastOut, reach = Infinity, under?: THREE.Object3D) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  keepRuns(under, g, runs, idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(sphere[0], sphere[1], sphere[2]), sphere[3]); g.instanceCount = 0;
  const m = new THREE.Mesh(g, CASTER);
  m.name = 'casters'; m.castShadow = true; m.receiveShadow = false; m.raycast = () => {};
  m.onBeforeShadow = (r, o, cam) => { endShade(g); g.instanceCount = ((cam as THREE.OrthographicCamera).right ?? 0) > reach || !drawRuns(g) || !beginShade(g, r, o, cam) ? 0 : 1; };
  m.onAfterShadow = () => { g.instanceCount = 0; endShade(g); };
  return m as THREE.Mesh;
}
const CASTER = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });

export async function takeProxies(root: THREE.Object3D, o: number[]) {
  const taken: THREE.Mesh[] = [], C = new Casters();
  root.updateWorldMatrix(true, true);
  root.traverse((c) => { if ((c as THREE.Mesh).isMesh && isProxy(c)) taken.push(c as THREE.Mesh); });
  for (const m of taken) {
    C.add(m, FLAT * 2);
    for (const k of [...m.children]) m.parent?.attach(k);
    m.removeFromParent();
  }
  return C.set.ni ? casterMesh((await flattenAway(C.alone(o))).sets[0]) : null;
}

export interface Footing { at: THREE.Matrix4; box: THREE.Box3 }

export function contactShadows(feet: Footing[], o: number[], free: { dispose(): void }[]) {
  const P: number[] = [], U: number[] = [], E: number[] = [], v = new THREE.Vector3(), c = new THREE.Vector3(), s = new THREE.Vector3();
  for (const { at, box } of feet) {
    box.getCenter(c); box.getSize(s);
    const k = at.getMaxScaleOnAxis(), hw = (s.x * k) / 2, hd = (s.z * k) / 2, depth = Math.min(0.45, 0.22 + s.y * k * 0.2) * (Math.max(hw, hd) < 0.15 ? 0.6 : 1);
    const a = Math.max(0.03, hw - 0.08), b = Math.max(0.03, hd - 0.08);
    for (const [i, j] of [[-1, -1], [-1, 1], [1, 1], [-1, -1], [1, 1], [1, -1]]) {
      const x = i * (a + CONTACT), z = j * (b + CONTACT);
      v.set(c.x + x / k, box.min.y + 0.015 / k, c.z + z / k).applyMatrix4(at);
      P.push(v.x - o[0], v.y - o[1], v.z - o[2]); U.push(x, z); E.push(a, b, depth);
    }
  }
  if (!P.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setAttribute('edge', new THREE.Float32BufferAttribute(E, 3));
  const mat = contactMaterial(), m = new THREE.Mesh(g, mat);
  m.name = 'contact'; m.renderOrder = -1; m.raycast = () => {};
  free.push(g, mat);
  return m;
}

export class LiveLight {
  readonly rig: Rig;
  readonly sun: boolean;
  private floors: FloorLight[];
  private gain: { lamps: number; day: number }[];
  private estimate: boolean;
  private exp: number;
  private fillE: number;
  readonly scale: number;
  private casters: THREE.Mesh[] = []; private loose: THREE.Mesh[] = []; private casting = true;
  private ctx: Ctx; private spec: HeroSpec;
  private now: RGB = [0, 0, 0];
  private fresh = true;
  private joint: Joint | undefined;
  private leads = true;

  private env() { return this.ctx.services.env as Env; }

  static async prepare(ctx: Ctx, spec: HeroSpec, parts: Covered[], environment: number, pace?: Pace, joint?: Joint) {
    const shadows = !!(ctx.services.env as Env)?.sun?.light.castShadow, exp = exposureOf(spec, shadows);
    const job = function* (steps: Steps<LightJob>): Steps<LightJob> { const J = yield* steps; return joint ? { ...J, gather: true } : J; };
    const out = await measureAway(() => job(lightJob(spec, parts, exp, joint?.sky)), pace);
    const night = measuresNight(spec, parts, !!joint) ? await measureAway(() => job(nightJob((pick) => lightJob(spec, parts, exp, false, pick))), pace) : undefined;
    return new LiveLight(ctx, spec, parts, environment, joint, { shadows, out, night });
  }

  constructor(ctx: Ctx, spec: HeroSpec, parts: Covered[], environment: number, joint?: Joint, ready?: Measured) {
    this.ctx = ctx; this.spec = spec; this.joint = joint;
    const L = spec.levels, shadows = ready?.shadows ?? !!this.env()?.sun?.light.castShadow, sky = joint?.sky ?? parts.some((p) => p.b.sky || p.b.attr);
    this.sun = shadows && (sky || spec.windows.length > 0);
    this.scale = scaleOf(shadows);
    this.exp = exposureOf(spec, shadows);
    this.fillE = environment * ROOM_ENV * this.exp;
    this.estimate = !sky && spec.windows.length > 0;
    if (joint) {
      const got = held(ready?.out, L) ?? gatherLight(atOnce(lightJob(spec, parts, this.exp, sky)));
      this.gain = got.gain; this.floors = got.floors;
      joint.join(this.floors, this.gain, this.exp, ready?.out.gathered?.map((d) => d.alone));
      if (measuresNight(spec, parts, true)) keepNightShare(this.floors, (held(ready?.night, L) ?? gatherLight(atOnce(nightJob((pick) => lightJob(spec, parts, this.exp, false, pick))))).floors, this.gain, ready?.night?.gathered?.map((d) => d.alone));
      this.rig = new Rig(got.G, this.floors, this.fillE);
      this.rig.night = NightRig.of(ctx, spec, this.floors);
      return;
    }
    const out = ready?.out ?? measureLight(atOnce(lightJob(spec, parts, this.exp))), G = planOf(boxOf(L), L.length);
    this.gain = out.gain;
    this.floors = out.floors.map((f) => new FloorLight(G, f.base, [], f));
    if (measuresNight(spec, parts)) keepNight(this.floors, ready?.night ?? measureLight(atOnce(nightJob((pick) => lightJob(spec, parts, this.exp, false, pick)))), this.gain);
    this.rig = new Rig(G, this.floors, this.fillE);
    this.rig.night = NightRig.of(ctx, spec, this.floors);
  }

  refill(floors: FloorLight[], lead: boolean) {
    this.floors = floors; this.leads = lead;
    const next = new Rig(floors[0].G, floors, this.fillE);
    (this.rig.field.image.data as Uint16Array).set(next.field.image.data as Uint16Array);
    this.rig.field.needsUpdate = true; next.dispose();
    this.rig.night?.fill(floors);
  }

  get surround() { return this.sun ? { floors: this.floors, baked: !this.estimate } : null; }

  plan(b: Bake | undefined, l: HeroLevel | null, glass: boolean) {
    const g = this.gain[Math.max(0, l ? this.spec.levels.indexOf(l) : 0)];
    const lit: Layered = { rig: this.rig, from: !b ? 'around' : b.t ? 'map' : 'vertex', day: !b || (this.estimate && !glass) ? 'around' : b.sky ? 'map' : b.attr ? 'vertex' : 'none', sun: this.sun, channel: b?.t?.channel ?? 0, glass };
    if (this.rig.night && b) lit.night = this.rig.night.plan(b, g.lamps * this.exp);
    return { lit, lamps: g.lamps * this.exp, day: g.day * this.exp, key: b && this.spec.layers.normalize ? `${l?.level}` : '' };
  }

  gather(group: THREE.Group, ms: THREE.Mesh[]) {
    if (!this.sun) return;
    const { job, take } = this.castPlan(group, ms, new Pack(), gridFor(group));
    if (job.sets.length) take(flattenShade(job));
  }
  async gatherAway(spec: HeroSpec, group: THREE.Group, nodes: Map<number, THREE.Object3D>, ms: THREE.Mesh[], pace?: Pace) {
    const P = new Pack(), levels = planLevels(spec, group, nodes, ms, P), { job, take } = this.castPlan(group, ms, P, levels.plan);
    const covers = levels.plan?.covers ?? [];
    if (!job.sets.length && !covers.length) return levels.take([]);
    const out = await flattenAway({ ...job, covers }, pace);
    const held = levels.take(out.covers);
    take(out);
    return held;
  }
  private castPlan(group: THREE.Group, ms: THREE.Mesh[], P: Pack, grid: Pick<ShadeJob, 'grid' | 'least'> | null) {
    const shell = new Casters(P), small = new Casters(P), [big, few] = this.joint?.room(FLAT, FLAT / 3) ?? [FLAT, FLAT / 3];
    for (const m of gatherOrder(ms)) {
      const mat = m.material as THREE.MeshStandardMaterial;
      if (!m.castShadow) continue;
      if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
      const im = m as THREE.InstancedMesh, a = im.isInstancedMesh ? im.instanceMatrix.array : null;
      const r = m.geometry.boundingSphere!.radius * m.matrixWorld.getMaxScaleOnAxis() * (a ? Math.hypot(a[0], a[1], a[2]) : 1);
      const fine = r < 1.2 && !m.userData.glazing;
      if (r < 0.12 && fine) { m.castShadow = false; continue; }
      if (Array.isArray(mat) || mat.alphaTest > 0 || mat.alphaMap || (m as THREE.SkinnedMesh).isSkinnedMesh) { this.loose.push(m); continue; }
      if ((fine ? small : shell).add(m, fine ? few : big)) m.castShadow = false; else this.loose.push(m);
    }
    const sets = [shell, small].filter((C) => C.set.ni);
    const job: ShadeJob = { covers: [], sets: sets.map((C) => C.set), grid: grid?.grid ?? null, origin: this.spec.origin, least: grid?.least ?? Infinity, series: P.series, index: P.index };
    return { job, take: (out: ShadeOut) => sets.forEach((C, i) => { const c = casterMesh(out.sets[i], C === small ? 110 : 600, group); group.add(c); this.casters.push(c); const n = c.geometry.index!.count / 3; this.joint?.spend(C === small ? 0 : n, C === small ? n : 0); }) };
  }
  private stale() { const c = this.env()?.sun?.cascades; if (c) c.dirty = true; }

  arrive() { this.fresh = true; this.stale(); this.rig.show(); }

  update(l: HeroLevel, at: { x: number; z: number }) {
    const env = this.env();
    if (!env) return;
    const w = env.host?.state.weather ?? env.model?.now ?? skyOf(env.weather), d = daylight(env.sunDirection?.y ?? 0.6, w, env.daylight?.color);
    this.rig.day.value.set(...d.day);
    this.rig.night?.update();
    const shut = sealedNow(l);
    this.rig.sun.value = shut ? 0 : d.sun * SUN * this.spec.exposure;
    this.rig.depth.value = env.sun?.strength.value ?? 1;
    this.rig.show();
    const room = env.room;
    if (!room) return;
    room.sunLeak.value = this.sun && !shut && d.sun > 0 ? 1 : 0;
    const casting = this.sun && !shut && d.sun > 0;
    if (casting !== this.casting) {
      this.casting = casting; this.stale();
      for (const c of [...this.casters, ...this.loose]) c.castShadow = casting;
    }
    if (casting && cullRuns(this.casters, l, env.sun!.light.position)) this.stale();
    const f = this.floors[this.spec.levels.indexOf(l)];
    if (!this.leads || !inRect(l.box, at.x, at.z, 5) || (!f.measured && !this.estimate)) return;
    const q = f.at(at.x, at.z), k = this.fresh || this.ctx.config.capture ? 1 : 0.08;
    this.fresh = false;
    if (this.rig.night) q.lamps = this.rig.night.at(f, at.x, at.z, q.lamps);
    for (let c = 0; c < 3; c++) this.now[c] += (Math.min(1.6, Math.max(0.12, q.lamps[c] + q.day[c] * d.day[c] + this.fillE)) - this.now[c]) * k;
    room.ambient.value.set(this.now[0] / ROOM_FILL, this.now[1] / ROOM_FILL, this.now[2] / ROOM_FILL);
    room.day.value.set(0, 0, 0);
  }

  dispose() {
    this.rig.dispose(); this.rig.night?.dispose();
    for (const c of this.casters) c.geometry.dispose();
  }
  private whole: { light: HeroLight; of: FloorLight[] } | null = null;
  get measuredLight(): HeroLight {
    if (!this.whole || this.whole.of.some((f, i) => f !== this.floors[i])) {
      this.whole = { light: gradeLight(this.floors, this.fillE, this.estimate || this.spec.windows.length ? 0.3 : 0), of: [...this.floors] };
    }
    return this.whole.light;
  }

  get state() { return { day: this.rig.day.value.toArray() as number[], sun: this.rig.sun.value as number, gains: this.gain, measured: this.floors.map((f) => f.measured), estimate: this.estimate }; }
}
