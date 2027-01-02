import type { Walls } from './ewperf/inoutside.ts';
import { SeenProps } from './ewperf/inoutside-props.ts';
import { LOWEST, fitted } from './fitted.ts';
import { isPlanter } from './planters.ts';
import { takesBarrier } from './realism/trails-build.ts';
import { applyMoves, type Move } from './pathclear/apply.ts';
import { note, rake, settle } from './terrainfix/props/slope.ts';
import * as THREE from 'three/webgpu';
import type { AssetEntry, Assets } from '../../core/assets.ts';
import type { XZ } from '../../core/data.ts';
import { terraceWall } from './creek/fix-walls.ts';
import type { PropAnchor, StreetProp } from './api.ts';
import { RackSlots } from './rack-slots.ts';
import { PAINTS, ShadowSoup, farCascade, geometryOf, join, putMatrix, shapeOf, simplify, type Inst, type Piece, type Proxy, type Shape } from './bake.ts';
import { bannerAt, type SignQuad } from './build-props.ts';
import { FarProps, Lamps, type Live } from './merged.ts';
import type { Model } from './model.ts';
import { lift } from './nport1/footing.ts';
import { Streamer, type Shell } from './realism/proprender.ts';
import type { Stream } from '../../core/stream.ts';
import { Catalog, alwaysLit, anchorKind, blankFace, faceColors, height, levelsOf, marksOf, pitchOf, plateKind, replacedBy, siteKind, unlisted, varietyFor, type Mark, type Setting } from './models.ts';
import type { Beacon, Item } from './props.ts';
import { bulbOf } from './traits.ts';
import { footOf, type Foot } from './racks.ts';
import { readingPads } from './terrainfix/bakes/reading-pads.ts';
import { Spray } from './spray.ts';
import { Loosened, type Copy } from './standin.ts';
import { LabelHosts } from './popin/label-hosts.ts';
import { CHUNK, Grid, clamp, dist, lerp, push } from './util.ts';
import type { Free } from '../../core/vacancy.ts';
import { Away, type Gone, type Owner } from './vacancy.ts';
import { PostGlow } from './rendering/lightpop/postglow.ts';

type LightInfo = {   own?: boolean; color?: string; range_m?: number; on_intensity?: number; intensity_cd?: number; anchor?: string };
const lightsOf = (e: AssetEntry): LightInfo[] => { const l = e.extra?.lights; return Array.isArray(l) ? l : e.extra?.light ? [e.extra.light as LightInfo] : []; };
type Col = NonNullable<AssetEntry['collider']> & { parts?: Col[] };
export interface Solid { x: number; y: number; z: number; w: number; h: number; d: number; round?: boolean }

interface Drawn extends Inst { p: Proto; live?: Live; away?: boolean }
interface Batch { until: number; meshes: THREE.InstancedMesh[]; far?: Piece[]; lens?: Piece[]; toned?: boolean; list: Drawn[]; was: Drawn[] }
interface Proto {
    tall?: boolean;
  lods: Batch[]; radius: number; size: number; near?: Proxy; coarse?: Proxy; lamps: Piece[];
  face?: { c: THREE.Vector3; s: THREE.Vector3 };
  turn: boolean;
  anchors: Map<string, number[]>;
  yaws: Map<string, number>;
  light?: { at: THREE.Vector3 } & LightInfo;
  stream?: Shell<Drawn>['stream'];
}

const inSkyline = (e: AssetEntry) => (e.lods?.at(-1)?.max_distance_m ?? 0) >= 1500;
const bulbCode = (c?: number) => (c === undefined ? undefined : (c & 255) < 120 ? 1 : c >> 16 < 250 ? 2 : 3);
const paintCode = (paint?: string) => (paint === 'black' ? 1 : paint === 'green' ? 2 : undefined);

const inst = (x: number, y: number, z: number, yaw: number, more: Partial<Drawn>) => ({ x, y, z, c: Math.cos(yaw), s: Math.sin(yaw), sx: 1, sy: 1, ...more }) as Drawn;
const world = (o: Inst, x: number, y: number, z: number) => [o.x + x * o.c + z * o.s, o.y + y, o.z - x * o.s + z * o.c];

export function solidsOf(e: AssetEntry, exact: boolean): Solid[] {
  const col = e.collider as Col | undefined;
  if (col?.type === 'none') return [];
  let parts: Col[] = col ? col.parts ?? [col] : e.scale?.size_m ? [{ type: 'box', size: e.scale.size_m }] : [];
  if (e.extra?.gate_arm) parts = parts.slice(0, 1);
  const out = parts.flatMap((q): Solid[] => {
    const round = q.type === 'cylinder' && !!q.radius, h = (round ? q.height : q.size?.[1]) ?? 0;
    if (h < 0.1) return [];
    const [x, y, z] = q.center ?? [0, h / 2, 0];
    return round ? [{ x, y, z, w: q.radius!, h, d: q.radius!, round }] : [{ x, y, z, w: Math.max(q.size![0], 0.08), h, d: Math.max(q.size![2], 0.08) }];
  });
  if (exact) return out;
  const top = Math.max(0, ...out.map((q) => q.y + q.h / 2)), big = Math.max(0, ...out.map((q) => (q.round ? q.w * 2 : Math.max(q.w, q.d))));
  if (top < LOWEST || big < 0.45) return [];
  for (const q of out) if (!q.round && q.h < 1.2) { q.w = Math.max(q.w, 0.5); q.d = Math.max(q.d, 0.5); }
  if (out.length === 1 || big > 2.5) return out;
  const b = new THREE.Box3();
  for (const q of out) {
    const hw = q.round ? q.w : q.w / 2, hd = q.round ? q.w : q.d / 2;
    b.expandByPoint(new THREE.Vector3(q.x - hw, q.y - q.h / 2, q.z - hd)).expandByPoint(new THREE.Vector3(q.x + hw, q.y + q.h / 2, q.z + hd));
  }
  const c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
  return [{ x: c.x, y: c.y, z: c.z, w: s.x, h: s.y, d: s.z }];
}

type Spot = { kind: PropAnchor['kind']; at: Mark['at']; yaw: number };
const nodesOf = (p: Proto) => new Map([...p.anchors].map(([n, a]): [string, Mark] => [n, { at: [a[0], a[1], a[2]], yaw: p.yaws.get(n) || undefined }]));
function spotsOf(marks: Map<string, Mark>, solid: Solid[]): Spot[] {
  const out: Spot[] = [], inward = (x: number, z: number) => Math.atan2(x, z);
  for (const [n, { at, yaw }] of marks) {
    const kind = anchorKind(n), [x, y, z] = at;
    if (!kind) continue;
    let face = yaw;
    if (face === undefined && kind === 'seat') {
      const q = solid.filter((b) => !b.round && Math.abs(b.x - x) <= b.w / 2 + 0.1 && Math.abs(b.z - z) <= b.d / 2 + 0.1 && Math.abs(b.y - y) < b.h).sort((a, b) => a.w * a.d - b.w * b.d)[0];
      if (q && q.d > q.w * 1.5) face = inward(x, 0);
      else face = Math.abs(z) > 0.8 ? inward(0, z) : 0;
    } else if (face === undefined) face = kind === 'water' || Math.hypot(x, z) < 0.1 ? 0 : inward(x, z);
    out.push({ kind, at, yaw: face });
  }
  return out;
}

export class Library {
  catalog: Catalog;
  group = new THREE.Group();
  signs: SignQuad[] = [];
  hosts = new LabelHosts();
  drawn: number[] = [];
  wires?: number[][];
  lights: { x: number; y: number; z: number; color?: string; power?: number; range?: number }[] = [];
  private spray = new Spray();
  private described = new Map<Item, Partial<StreetProp>>();
  private anchored = new Grid<{ o: Drawn; spots: Spot[]; out?: PropAnchor[] }>(32);
  replaced: string[] = [];
  flowing = true;
  horizon = Infinity;
  models = 0;
  beacons = new Set<Beacon>();

  streamer?: Streamer<Drawn>;
  posts = new PostGlow<Drawn>();
  defer(stream: Stream, anisotropy?: number) { if (this.src.entries.size) (this.streamer = new Streamer<Drawn>(stream, anisotropy)).onShow = () => { this.loose.changed(); this.hosts.touch(); }; }
  private src: Assets;
  private protos = new Set<Proto>();
  private lampsOf = new Map<Item, NonNullable<Proto['light']>>();
  private solids = new Map<Item, Solid[]>();
  private sizes = new Map<Item, [number, number]>();
  sizeOf(it: Item) { return this.sizes.get(it); }
  private all: Drawn[] = [];
  private queued: { o: Drawn; q: SignQuad }[] = [];
  private grid = new Grid<Drawn>(32);
  private own = new Grid<Drawn>(32);
  private ownReach = 0;
  private glow = new Map<THREE.MeshStandardMaterial, { base: number; always: boolean }>();
  private far = new FarProps(this.group);
  private lamps = new Lamps();
  private soups: ShadowSoup[] = [];
  private reach = 0;
  private shadowReach = 0;
  private scale = 1;
  private last = { x: 1e9, z: 1e9, dx: 0, dz: 0 };
  private caster = { x: 1e9, z: 1e9 };
  private lazy = new Map<string, Drawn[]>();
  private skyline: Drawn[] = [];
  private jobs = new Set<Promise<void>>();
  private time = 0; private tick = 0; private night = -1;

  constructor(src: Assets) {
    this.src = src; this.catalog = new Catalog(src.entries.values());
    this.group.name = 'world.library'; this.group.matrixAutoUpdate = false;
  }

  private banner(): Proto {
    const part = (y: number, h: number, color: number): [Shape, THREE.MeshStandardMaterial] => [shapeOf(new THREE.BoxGeometry(0.03, h, 0.62), new THREE.Matrix4().makeTranslation(0, y + h / 2, 0.45)), new THREE.MeshStandardMaterial({ color, roughness: 0.9 })];
    const parts = [part(0, 0.25, 0xe84a27), part(0.25, 0.75, 0x16264a)], b: Batch = { until: 220 * this.scale, meshes: [], list: [], was: [] };
    const f = parts.map(([s, m]) => this.far.piece(s, m, 0));
    if (f.every(Boolean)) b.far = f as Piece[]; else b.meshes = parts.map(([s, m]) => this.mesh(geometryOf(s), m, 16, 'world.banner'));
    const p: Proto = { lods: [b], radius: b.until, size: 2, lamps: [], anchors: new Map(), yaws: new Map(), turn: false };
    this.protos.add(p); this.reach = Math.max(this.reach, p.radius);
    return p;
  }
  private deferred(e: AssetEntry, cut = 0, dressed = false): Proto[] {
    const info = (e.extra?.lights as LightInfo[] | undefined)?.[0] ?? (e.extra?.light as LightInfo | undefined);
    const make = (): Proto => ({ lods: [], radius: 0, size: Math.max(...(e.scale?.size_m ?? [1, 1, 1])), lamps: [], anchors: new Map(), yaws: new Map(), turn: ((e.extra?.arrow_direction as number[] | undefined)?.[0] ?? -1) > 0 });
    const out = cut ? [make(), make()] : [make()], st = this.streamer!;
    const m = st.add(e, out, { cut, dressed, tall: inSkyline(e), horizon: this.horizon });
    const light = () => {
      const a = [...out[0].anchors].find(([k]) => k.startsWith('anchor_light'));
      if (a) out[0].light = { ...info, at: new THREE.Vector3(...a[1]) };
    };
    light();
    if (!m.known) m.late.unshift([out[0], light]);
    for (const p of out) this.protos.add(p);
    if (!inSkyline(e)) this.reach = Math.max(this.reach, out[0].radius);
    this.models++;
    return out;
  }
  private known(p: Proto, f: (late: boolean) => void) {
    let now = true;
    if (this.streamer && p.stream) this.streamer.whenKnown(p, () => f(!now)); else f(false);
    now = false;
  }
  private async load(e: AssetEntry, batch: boolean, cut = 0, dressed = false): Promise<Proto[]> {
    if (this.streamer) {
      const out = this.deferred(e, cut, dressed);
      if (batch) this.loose.name(e, out);
      if (!e.extra?.wires && (e.nodes ?? []).some((n) => n.startsWith('anchor_wire') && !out[0].anchors.has(n))) { await this.streamer.probe(out[0]); out[0].stream?.late[0]?.[1](out[0]); }
      return out;
    }
    const want = levelsOf(e, this.scale);
    const gl = await Promise.all(want.map((w) => this.src.gltf(e.id, w.level)));
    const bad = gl.findIndex((g) => !g), n = bad < 0 ? gl.length : bad;
    if (!n) return [];
    const info = (e.extra?.lights as LightInfo[] | undefined)?.[0] ?? (e.extra?.light as LightInfo | undefined);
    const gate = e.extra?.gate_arm as { node: string; axis: [number, number, number]; open_angle_rad: number } | undefined;
    const size = e.scale?.size_m ?? [1, 1, 1], big = Math.max(...size), blank = blankFace(e) ?? [];
    const power = (e.extra?.signal as { on_intensity?: number } | undefined)?.on_intensity;
    const mats = new Map<string, THREE.Material>();
    const make = (): Proto => ({ lods: [], radius: want[n - 1].until, size: big, lamps: [], anchors: new Map(), yaws: new Map(), turn: ((e.extra?.arrow_direction as number[] | undefined)?.[0] ?? -1) > 0 });
    const out = cut ? [make(), make()] : [make()];
    for (const [k, [x, y, z, yaw]] of Object.entries(e.hifi?.anchors ?? {})) if (!gl[0]!.scene.getObjectByName(k)) { out[0].anchors.set(k, [x, y, z]); out[0].yaws.set(k, yaw); }
    const lamp = (m: THREE.MeshStandardMaterial) => {
      let g = this.glow.get(m);
      if (!g) this.glow.set(m, (g = { base: info?.on_intensity ?? (m.emissiveIntensity || 1), always: alwaysLit(e, m.name) }));
      return g.always ? 2 : 1;
    };
    for (let li = 0; li < n; li++) {
      const root = gl[li]!.scene, door = gate && root.getObjectByName(gate.node), last = li === n - 1;
      const rest = door?.quaternion.clone();
      if (door && gate) door.rotateOnAxis(new THREE.Vector3(...gate.axis), gate.open_angle_rad);
      root.updateMatrixWorld(true);
      const dry = !this.flowing && typeof e.extra?.water_node === 'string' ? root.getObjectByName(e.extra.water_node) : undefined;
      const meshes: THREE.Mesh[] = [];
      root.traverse((o) => {
        if (dry && (o === dry || dry.getObjectById(o.id))) return;
        if (o.name.startsWith('anchor_') && !out[0].anchors.has(o.name)) {
          out[0].anchors.set(o.name, o.getWorldPosition(new THREE.Vector3()).toArray());
          const f = new THREE.Vector3(0, 0, -1).transformDirection(o.matrixWorld);
          out[0].yaws.set(o.name, Math.atan2(-f.x, -f.z));
        }
        if ((o as THREE.Mesh).isMesh && !(o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.Mesh);
      });
      const hifi = e.extra?.hifi === true;
      if (hifi) for (const m of meshes) m.geometry.userData.keepColor = !!(m.material as THREE.MeshStandardMaterial).vertexColors;
      const matOf = (m: THREE.Mesh) => { const a = m.material as THREE.Material; if (!a.name || hifi) return a; if (!mats.has(a.name)) mats.set(a.name, a); return mats.get(a.name)!; };
      out.forEach((p, pi) => {
        const groups = new Map<THREE.Material, Shape[]>();
        for (const m of meshes) push(groups, matOf(m), shapeOf(m.geometry, m.matrixWorld, pi ? (_x, y) => y > cut : undefined));
        const b: Batch = { until: last ? p.radius : want[li].until, meshes: [], list: [], was: [] };
        const parts: [Shape, THREE.MeshStandardMaterial][] = [];
        for (const [m0, list] of groups) {
          const s = join(list), mat = m0 as THREE.MeshStandardMaterial;
          if (!s.idx.length) continue;
          if (blank.includes(mat.name)) {
            const q = new THREE.Box3().setFromArray(s.pos);
            p.face ??= { c: q.getCenter(new THREE.Vector3()), s: q.getSize(new THREE.Vector3()) };
            continue;
          }
          if (mat.name.startsWith('signal_')) {
            if (batch && /^signal_(red|yellow|green|walk|stop|rrfb_[lr])$/.test(mat.name)) {
              const l = last && this.lamps.piece(s, mat, power);
              if (l) p.lamps.push(l);
              continue;
            }
            mat.emissiveIntensity = 0;
          }
          if (mat.name.startsWith('emissive_')) lamp(mat);
          parts.push([s, mat]);
        }
        if (batch && last && n > 1 && p.radius > 60) {
          const f = parts.map(([s, m]) => this.far.piece(s, m, this.glow.has(m) ? lamp(m) : 0));
          if (f.every(Boolean)) b.far = f as Piece[];
        }
        if (!b.far) b.toned = dressed || undefined;
        if (!b.far) for (const [s, m] of parts) {
          const lens = dressed && this.glow.has(m) && lamp(m) === 1 ? this.far.piece(s, m, 1) : null;
          if (lens) (b.lens ??= []).push(lens); else b.meshes.push(this.mesh(geometryOf(s), m, 16, `world.${e.id}`, b.toned));
        }
        const body = parts.filter(([, m]) => !m.transparent).map(([s]) => s);
        if (last && body.length && this.soups.length && (size[1] >= 0.6 || (size[1] > 0.25 && big > 6))) {
          const all = join(body);
          p.near = simplify(all, Math.max(0.05, big / 45), 240);
          if (size[1] >= 6 || big >= 6) p.coarse = simplify(all, Math.max(0.2, big / 20), 60);
        }
        p.lods.push(b);
      });
      if (door && rest) { door.quaternion.copy(rest); root.updateMatrixWorld(true); }
    }
    const a = [...out[0].anchors].find(([k]) => k.startsWith('anchor_light'));
    if (a) out[0].light = { ...info, at: new THREE.Vector3(...a[1]) };
    if (batch) this.loose.name(e, out);
    for (const p of out) this.protos.add(p);
    if (inSkyline(e)) for (const p of out) { p.tall = true; p.radius = p.lods[n - 1].until = Math.min(p.radius, Math.max(this.horizon, want[Math.max(0, n - 2)].until + 1)); }
    else this.reach = Math.max(this.reach, out[0].radius);
    this.models++; this.night = -1;
    return out;
  }

  private mesh(geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], n: number, name: string, toned = false) {
    const im = new THREE.InstancedMesh(geo, mat, n);
    if (toned) im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    im.receiveShadow = true; im.visible = false; im.frustumCulled = false; im.count = 0; im.name = name; im.matrixAutoUpdate = false; im.userData.reorder = true;
    this.group.add(im);
    return im;
  }

  async init(M: Model, scale: number, shadows: number, setting: (x: number, z: number) => Setting, districts: ReadonlySet<string>) {
    this.scale = scale; this.catalog.variety = varietyFor(scale); this.shadowReach = shadows;
    if (shadows) {
      this.soups = [new ShadowSoup('world.shadow_near', (c) => !farCascade(c)), new ShadowSoup('world.shadow_far', farCascade)];
      for (const s of this.soups) this.group.add(s.mesh);
    }
    this.streamer?.open({ far: this.far, lamps: this.lamps, group: this.group, shadows: !!shadows, mesh: (...a) => this.mesh(...a) }, scale);
    const C = this.catalog, F = M.F, items = F.items, G = (x: number, z: number) => M.ground(x, z, -1e9).y, T = (x: number, z: number) => M.t.at(x, z);
    const ids = items.map((it) => (it.fixed || it.kind === 'street_sign' ? undefined : C.pick(it, setting(it.x, it.z), districts)));
    const blades = items.map((it) => (it.kind === 'street_sign' ? C.streetSign(it.text) : [])), cuts = new Map<string, number>();
    for (const b of blades) if (b[0] && b[1]) cuts.set(b[1].id, b[1].top - 0.08);
    const tiles = F.barriers.map((b) => {
      if (terraceWall(M, b)) return undefined;
      const e = (b.asset && C.get(b.asset)) || (takesBarrier(M, b) ? undefined : C.segment(b.kind, b.h, b.tags, b.pts[0]));
      if (e?.extra?.local_use && /height/.test(b.tags?.inferred ?? '')) b.h = e.scale!.size_m![1];
      return e;
    });
    const kit = C.signals();
    const twins = items.map((it, i) => (ids[i] && it.kind === 'bin' ? C.twin(it, ids[i]!, setting(it.x, it.z)) : undefined));
    const dress = items.map((it, i) => (ids[i] ? C.dress(it, ids[i]!) : undefined)), dressed = new Set(ids.filter((id, i) => id && dress[i]));
    const poles = F.poles.map(({ arm, more }) => {
      if (more?.model) return more.model;
      if (more?.mount) return kit.lone;
      if (more?.post && kit.post) return C.hardware(more, kit.post);
      const reach = (a: { len: number }) => a.len >= arm - 3, lit = more?.lamp && kit.arms.find((a) => a.lit && a.len >= arm - 5);
      const pick = more && !kit.arms.length ? undefined : !more && kit.post && (arm < 4.6 || !kit.arms.length) ? kit.post : ((lit || kit.arms.find(reach)) ?? kit.arms[kit.arms.length - 1])?.id;
      return C.hardware(more, pick);
    });
    const posts = F.peds.map((q) => q.more?.model);
    const need = [...new Set([...ids, ...twins, ...blades.flatMap((b) => b.map((q) => q?.id)), ...tiles.map((t) => t?.id), ...poles, ...(F.peds.length && kit.head ? [kit.head, kit.button] : []), ...posts])];
    const loaded = new Map<string, Proto[]>();
    const sky = [...new Set(items.filter((it) => it.fixed && inSkyline(C.get(it.asset!)!)).map((it) => it.asset!))];
    await Promise.all([
      ...need.filter((id): id is string => !!id).sort().map(async (id) => loaded.set(id, await this.load(C.get(id)!, true, cuts.get(id), dressed.has(id)))),
      ...sky.map((id) => { const j = this.load(C.get(id)!, true); this.early.set(id, j); return j; }),
    ]);
    this.sky = new Set(sky);
    const flag = dress.some((q) => q?.banner) ? this.banner() : undefined;
    if (flag) this.loose.hang(flag, new THREE.Box3(new THREE.Vector3(-0.02, 0, 0.14), new THREE.Vector3(0.02, 1, 0.76)));
    this.far.seal(scale); this.lamps.seal(this.group);
    const P = (id?: string, k = 0): Proto | undefined => (id ? loaded.get(id)?.[k] : undefined);
    const put = (p: Proto, x: number, y: number, z: number, yaw: number, more: Partial<Drawn> = {}) => { const o = inst(x, y, z, p.turn ? yaw + Math.PI : yaw, { p, ...more }); this.all.push(o); return o; };
    for (const it of items) if (it.fixed) {
      const e = C.get(it.asset!)!, marks = marksOf(e), swap = replacedBy(e);
      if (swap.length || e.nodes?.some((n) => unlisted(marks, n) && (anchorKind(n) || n.startsWith('anchor_light')))) {
        const [p] = await this.once(e);
        if (p) this.replaced.push(...swap);
        if (p?.stream && !p.stream.known) { this.known(p, () => this.describe(it, e, new Map([...marks, ...[...nodesOf(p)].filter(([q]) => unlisted(marks, q))]), marks)); }
        for (const [n, m] of p ? [...nodesOf(p)].filter(([q]) => unlisted(marks, q)) : []) marks.set(n, m);
      }
      this.describe(it, e, marks);
    }
    const label = (o: Drawn, key: string) => this.known(o.p, (late) => {
      if (!o.p.face) return;
      const from = this.queued.length;
      const { c, s } = o.p.face;
      for (const k of s.z > 0.004 ? [-1, 1] : [-1]) {
        const q = (u: number, v: number) => world(o, c.x + (k * u * s.x) / 2, c.y + (v * s.y) / 2, c.z + k * (s.z / 2 + 0.008));
        this.queued.push({ o, q: this.hosts.tie({ key, c: [...q(-1, -1), ...q(1, -1), ...q(1, 1), ...q(-1, 1)] }, o) });
      }
      if (late && this.group.parent) { const q = this.queued.splice(from).filter((v) => !v.o.owner?.off).map((v) => { this.loose.label(v.o, v.q); return v.q; }); this.streamer?.onSigns?.(q); }
    });
    const shine = (l: Library['lights'][number], late: boolean, o: Drawn) => { this.posts.carry(l, o); this.lights.push(l); if (late) this.streamer?.onLight?.(l); };
    const spots = new Map<string, Spot[]>();
    const text = (kind: string, id: string, t: string) => `${kind}:${faceColors(C.get(id)!)}${t}`;
    const open = ([x, z]: XZ) => !F.inBuilding(x, z, 0.2) && !M.L.onRoad(x, z, 0.3);
    const aside = (x: number, z: number) => open([x, z]) && M.ground(x, z, -1e9).st === undefined;

    items.forEach((it, i) => {
      if (it.fixed) {
        const e = C.get(it.asset!)!;
        const o = inst(it.x, it.y, it.z, it.yaw, { owner: it });
        push(this.lazy, e.id, o); this.sited.push(o);
        this.solids.set(it, solidsOf(e, true));
        this.drawn.push(i);
        return;
      }
      const [one, two] = blades[i];
      if (it.kind === 'street_sign') {
        const a = P(one?.id), b = P(two?.id, 1);
        if (!one || !a || (it.text?.[1] && !b)) return;
        const o = put(a, it.x, it.y - 0.05, it.z, it.yaw, { owner: it });
        if (one.text) label(o, text('blade', one.id, one.text));
        if (b && two) {
          const up = put(b, it.x, it.y + one.h + 0.02, it.z, it.yaw2 ?? it.yaw + Math.PI / 2, { owner: it });
          if (two.text) label(up, text('blade', two.id, two.text));
        }
        this.drawn.push(i);
        return;
      }
      const id = ids[i], p = P(id);
      if (!id || !p) return;
      const e = C.get(id)!, copies = C.copies(it, id), w = e.scale?.size_m?.[0] ?? 1, pitch = Math.max(1.6, w + 0.4);
      let foot: Foot | undefined;
      if (it.kind === 'bike_rack') {
        const b = solidsOf(e, false)[0];
        foot = b ? footOf(b.w, b.d, b.x, b.z) : w > 2 ? undefined : footOf((it.size ?? 4) * 0.9, 0.7);
        if (foot) F.racks.fit(it, foot); else F.racks.keep(it);
      }
      const c = Math.cos(it.yaw), s = Math.sin(it.yaw), shape = solidsOf(e, it.kind === 'asset'), along = (u: number): XZ => [it.x + u * c, it.z - u * s];
      const [k, ky] = C.scaleOf(it, id), q = dress[i], sig = e.extra?.signal as { rest_state?: string; flash_hz?: number } | undefined;
      const rest = sig?.rest_state?.startsWith('flash_') ? { flash: sig.rest_state.slice(6), hz: Number(sig.flash_hz) || 1 } : undefined;
      const sol = k === 1 ? [...shape] : shape.map((b) => ({ ...b, x: b.x * k, y: b.y * ky, z: b.z * k, w: b.w * k, h: b.h * ky, d: b.d * k }));
      if (k === 1 && q && it.kind === 'floodlight') for (let n = 0; n < sol.length; n++) sol[n] = { ...sol[n], y: sol[n].y * q.sy, h: sol[n].h * q.sy };
      if (e.scale?.size_m) this.sizes.set(it, [e.scale.size_m[0] * k, e.scale.size_m[2] * k]);
      if (it.kind === 'fountain') this.described.set(it, { radius: (Number(e.extra?.radius_m) || w / 2) * k, height: height(e) * ky });
      const o = put(p, it.x, it.y, it.z, it.yaw, { owner: it, live: rest ?? it.beacon, ...(k === 1 ? { sy: q?.sy ?? 1 } : { sx: k, sy: ky, sz: k }), paint: paintCode(q?.paint), bulb: bulbCode(q?.bulb) });
      note(o, it, e);
      if (flag && q?.banner) { const [y, h] = bannerAt(height(e) * q.sy); put(flag, it.x, it.y + y, it.z, it.yaw, { owner: it, sy: h }); }
      this.known(p, () => {
        let own = spots.get(id);
        if (!own) { const k = marksOf(e); spots.set(id, (own = spotsOf(new Map([...k, ...[...nodesOf(p)].filter(([q]) => unlisted(k, q))]), shape))); }
        this.anchor(o, own);
      });
      if (it.beacon) this.beacons.add(it.beacon);
      if (it.kind === 'building_sign') label(o, text(plateKind(C.get(id)!), id, it.text?.[0] ?? ''));
      const fits = (u: number) => (!foot || F.racks.room(it, { ...foot, ...(u < 0 ? { u0: u } : { u1: u }) })) && (it.room ? Math.abs(u) <= it.room[u < 0 ? 0 : 1] + 0.5 : true) && open(along(u));
      let lo = 0, hi = 0;
      const row: number[] = [0];
      for (let n = 1; n < copies; n++) {
        const u = [hi + 1, lo - 1].sort((a, b) => Math.abs(a) - Math.abs(b)).find((k) => open(along(k * pitch)) && fits(k * pitch + (Math.sign(k) * w) / 2));
        if (!u) break;
        lo = Math.min(lo, u); hi = Math.max(hi, u); row.push(u);
        const [x, z] = along(u * pitch);
        note(put(p, x, G(x, z), z, it.yaw, { owner: it }), it, e);
        for (const q of shape) sol.push({ ...q, x: q.x + u * pitch, y: q.y + lift(M, it, shape, x, G(x, z), z) });
      }
      if (it.room) for (const u of row.slice(0, copies - row.length)) {
        const [ax, az] = along(u * pitch), x = ax + s * 2.4, z = az + c * 2.4;
        if (![-1, 1].every((k) => aside(x + k * (w / 2) * c, z - k * (w / 2) * s))) continue;
        note(put(p, x, G(x, z), z, it.yaw, { owner: it }), it, e);
        for (const q of shape) sol.push({ ...q, x: q.x + u * pitch, y: q.y + lift(M, it, shape, x, G(x, z), z), z: q.z + 2.4 });
      }
      const twin = P(twins[i]);
      if (twin) {
        const u = [0.75, -0.75].find((k) => open(along(k)));
        if (u) { const [x, z] = along(u); put(twin, x, G(x, z), z, it.yaw, { owner: it }); const q = { x: 0, y: 0.5, z: 0, w: 0.32, h: 1, d: 0.32, round: true }; sol.push({ ...q, x: u, y: q.y + lift(M, it, [q], x, G(x, z), z) }); }
      }
      this.known(p, (late) => {
        if (!p.light) return;
        this.lampsOf.set(it, q ? { ...p.light, at: p.light.at.clone().setY(p.light.at.y * q.sy), own: q.own } : p.light);
        if (late) this.streamer?.relight?.(it);
      });
      const fit = sol.length ? undefined : fitted(it, e, k === 1 ? q?.sy ?? 1 : ky);
      if (fit) this.solids.set(it, fit);
      else if (sol.length || it.kind === 'asset' || it.kind === 'manhole' || (it.kind === 'bike_rack' && w > 2)) this.solids.set(it, sol);
      if (it.kind === 'utility_pole') this.wires ??= [...p.anchors].filter(([k]) => k.startsWith('anchor_wire')).map(([, v]) => v);
      this.drawn.push(i);
    });

    let base = items.length;
    F.barriers.forEach((b, i) => {
      const e = tiles[i], p = P(e?.id);
      if (!e || !p) return;
      const len = pitchOf(e), sy = lerp(1, b.h / e.scale!.size_m![1], isPlanter(b) ? 1 : b.kind === 'wall' ? 0.5 : 0.75);
      for (let k = 1; k < b.pts.length; k++) {
        const A = b.pts[k - 1], B = b.pts[k], l = dist(A, B);
        if (l < 0.05) continue;
        let yaw = Math.atan2(A[1] - B[1], B[0] - A[0]);
        if (b.kind === 'guard') {
          const mx = (A[0] + B[0]) / 2, mz = (A[1] + B[1]) / 2, h = M.g.near(mx, mz, 20, (q) => q.cls === 'drive')[0];
          if (h && (h.x - mx) * -Math.sin(yaw) - (h.z - mz) * Math.cos(yaw) < 0) yaw += Math.PI;
        }
        const n = Math.max(1, Math.round(l / len));
        for (let q = 0; q < n; q++) {
          const t = (q + 0.5) / n, x = lerp(A[0], B[0], t), z = lerp(A[1], B[1], t);
          rake(put(p, x, G(x, z), z, yaw, { sx: l / n / len, sy, owner: b }), l / n / 2, T, G);
        }
      }
      this.drawn.push(base + i);
    });
    base += F.barriers.length;
    F.poles.forEach((q, i) => {
      const p = P(poles[i]);
      if (!p) return;
      const mount = q.more?.mount, o = mount ? put(p, q.x - Math.sin(q.yaw) * (mount + 0.22), q.y + 3.4, q.z - Math.cos(q.yaw) * (mount + 0.22), q.yaw, { live: q }) : put(p, q.x, q.y - 0.05, q.z, q.yaw, { live: q });
      this.known(p, (late) => {
        const a = p.anchors.get('anchor_street_sign'), from = this.signs.length;
        if (a && q.name) {
          const v = (u: number, h: number, k: number) => world(o, a[0] + 0.5 - u * k * 1.0, a[1] + 0.3 + h * 0.2, a[2] - 0.2 - k * 0.012);
          for (const k of [1, -1]) this.signs.push(this.hosts.tie({ key: `name:${q.name}`, c: [...v(-1, -1, k), ...v(1, -1, k), ...v(1, 1, k), ...v(-1, 1, k)] }, o));
        }
        if (late && this.signs.length > from) this.streamer?.onSigns?.(this.signs.slice(from));
        const bulb = q.more?.model ? undefined : bulbOf(q.more?.lamp?.tags), color = bulb ? `#${bulb.toString(16).padStart(6, '0')}` : p.light?.color;
        if (p.light) { const [x, y, z] = world(o, p.light.at.x, p.light.at.y - 0.2, p.light.at.z); shine({ x, y, z, color }, late, o); }
        else if (q.more?.lamp) shine({ x: q.x, y: q.y + 8, z: q.z, color }, late, o);
      });
      this.drawn.push(base + i);
    });
    base += F.poles.length;
    const head = P(kit.head), button = P(kit.button);
    F.peds.forEach((q, i) => {
      const whole = P(posts[i]);
      if (whole) {
        const w = put(whole, q.x, q.y - 0.05, q.z, q.yaw, { live: q });
        this.known(whole, (late) => { if (whole.light) { const [x, y, z] = world(w, whole.light.at.x, whole.light.at.y - 0.2, whole.light.at.z); shine({ x, y, z, color: whole.light.color }, late, w); } });
        this.drawn.push(base + i); return;
      }
      if (!head) return;
      const [x, , z] = world(inst(q.x, q.y, q.z, q.yaw, {}), 0, 0, -(q.more?.mount ?? 0.06)), mount = (id: string, d: number) => q.y + (Number(C.get(id)!.extra?.mount_height_m) || d);
      if (q.more?.button && !button) return;
      if (!q.more?.button) put(head, x, Math.min(mount(kit.head!, 2.4), q.more?.mount ? q.y + 2.3 : Infinity), z, q.yaw, { live: q });
      if (button && (q.more?.button || !q.more?.mount)) put(button, x, mount(kit.button!, 1), z, q.yaw);
      this.drawn.push(base + i);
    });
    F.racks.close();
    this.gather = () => { const r = new RackSlots().collect(M, this.all, loaded, (id) => C.get(id), this.solidsOf, solidsOf); r.racks.push(...readingPads(M, this.solidsOf)); return r; };
  }
  private gather?: () => RackSlots;
  racks() { const r = this.gather?.() ?? new RackSlots(); this.gather = undefined; return r; }

  private early = new Map<string, Promise<Proto[]>>();
  private once(e: AssetEntry) {
    let j = this.early.get(e.id);
    if (!j) this.early.set(e.id, (j = this.load(e, false)));
    return j;
  }

  private describe(it: Item, e: AssetEntry, marks: Map<string, Mark>, had?: Map<string, Mark>) {
    const from = this.lights.length;
    const o = inst(it.x, it.y, it.z, it.yaw, {}), solid = solidsOf(e, true);
    let radius = 0;
    for (const q of solid) if (q.y - q.h / 2 < 2) radius = Math.max(radius, q.round ? Math.hypot(q.x, q.z) + q.w : Math.max(Math.abs(q.x) + q.w / 2, Math.abs(q.z) + q.d / 2));
    for (const l of lightsOf(e)) {
      const m = marks.get(l.anchor ?? '') ?? (l.anchor ? undefined : [...marks].find(([n]) => n.startsWith('anchor_light'))?.[1]);
      if (!m || (had && [...had.values()].includes(m))) continue;
      const [x, y, z] = world(o, ...m.at), range = l.range_m ?? 12;
      this.lights.push({ x, y, z, color: l.color, power: clamp((l.intensity_cd ?? range * 3.3) / 16, 0.5, 12), range });
    }
    for (let i = from; i < this.lights.length; i++) this.posts.carry(this.lights[i], it);
    if (had) for (const l of this.lights.slice(from)) this.streamer?.onLight?.(l);
    const spots = spotsOf(had ? new Map([...marks].filter(([n]) => !had.has(n))) : marks, solid);
    for (const m of spots) if (m.kind === 'water') {
      const [x, y, z] = world(o, ...m.at);
      if (!e.extra?.water_node) this.spray.add(this.group, x, y, z, Math.max(0.2, m.at[1] - 0.4), clamp(radius * 0.42, 0.5, 3));
    }
    this.anchor(inst(it.x, it.y, it.z, it.yaw, { owner: it }), spots);
    if (solid.length) this.described.set(it, { kind: siteKind(e, it.src?.kind), radius, height: height(e) });
  }

  private anchor(o: Drawn, spots: Spot[]) {
    if (!spots.length) return;
    const q = { o, spots, out: undefined as PropAnchor[] | undefined };
    const far = Math.max(...spots.map((m) => Math.hypot(m.at[0], m.at[2]))) * o.sx;
    this.anchored.add(q, o.x - far, o.z - far, o.x + far, o.z + far);
  }
  anchorsNear(x: number, z: number, r: number, kind?: PropAnchor['kind']) {
    const out: PropAnchor[] = [];
    for (const q of this.anchored.near(x, z, r)) {
      const o = q.o, it = o.owner as Item;
      if (it.off || o.away || this.gone.left.has(it.id)) continue;
      q.out ??= q.spots.map((m) => { const [ax, ay, az] = world(o, m.at[0] * o.sx, m.at[1] * o.sy, m.at[2] * (o.sz ?? 1)); return { kind: m.kind, x: ax, y: ay, z: az, yaw: Math.atan2(o.s, o.c) + m.yaw, prop: it.id }; });
      for (const a of q.out) if ((!kind || a.kind === kind) && (a.kind !== 'water' || this.flowing) && Math.hypot(a.x - x, a.z - z) <= r) out.push(a);
    }
    return out;
  }
  infoOf(it: Item) { return this.described.get(it); }

  loose = new Loosened<Drawn>((pieces, paint) => this.far.alone(pieces, paint));
  copiesOf(owner: object) { return this.loose.of(owner, !!this.shadowReach); }
  modelOf(owner: object) { return this.loose.model(owner); }
  hide(c: Copy, away: boolean) { c.o.away = away; this.last.x = this.caster.x = 1e9; }

  private sited: Drawn[] = [];
  private gone = new Away<Drawn>();
  vacate(v: Free | null, left: Gone) {
    const near = (x: number, z: number, r: number) => [...this.grid.near(x, z, r).filter((o) => !(o.owner as Item | undefined)?.fixed), ...this.sited];
    const size = (o: Drawn) => { const it = o.owner as Item; return it.fixed ? this.catalog.get(it.asset!)?.scale?.size_m ?? 1 : o.p.size; };
    if (this.gone.set(v, near, (o) => o.owner as Owner | undefined, size, left)) this.last.x = this.caster.x = 1e9;
  }

  placedNear(x: number, z: number, r: number) { return this.grid.near(x, z, r); }

  light(it: Item) { return this.lampsOf.get(it); }
  solidsOf = (it: Item) => this.solids.get(it);

  clear(M: Model, moves: readonly Move[]) { return applyMoves(M, moves, { copies: this.all, solids: this.solids, labels: this.queued, anchored: this.anchored }); }

  settle(M: Model) { settle(M, this.all); }

  laid() { return { copies: this.all, labels: this.queued, anchored: this.anchored }; }

  async scatter(kind: string, at: { x: number; y: number; z: number; yaw: number }[]) {
    const e = this.catalog.get(kind) ?? this.catalog.variants(kind)[0];
    if (!e || !at.length) return;
    const [p] = await this.load(e, false);
    if (p) for (const a of at) this.all.push(inst(a.x, a.y, a.z, a.yaw, { p }));
  }

  private index(o: Drawn) { if (o.p.stream) this.streamer!.place(o); if (o.p.tall) this.skyline.push(o); else { this.grid.add(o, o.x, o.z); if (!o.p.stream) { this.own.add(o, o.x, o.z); this.ownReach = Math.max(this.ownReach, o.p.radius); } } }
  attach(scene: THREE.Scene) {
    for (const [id, list] of this.lazy) if (list.some((o) => o.owner?.off)) { const l = list.filter((o) => !o.owner?.off); if (l.length) this.lazy.set(id, l); else this.lazy.delete(id); this.sited = this.sited.filter((o) => !o.owner?.off); }
    this.posts.place(this.all, this.sited);
    for (const o of this.all) if (!o.owner?.off) { this.index(o); this.loose.add(o); this.loose.note(o); }
    if (this.streamer) {
      this.streamer.flowing = this.flowing;
      for (const [id, list] of this.lazy) void this.once(this.catalog.get(id)!).then(([p]) => { for (const o of list) { o.p = p; this.index(o); } this.streamer!.attach(); });
      this.lazy.clear(); this.streamer.attach();
    }
    void this.wake((_, id) => this.sky.has(id));
    for (const { o, q } of this.queued) if (!o.owner?.off) { this.signs.push(q); this.loose.label(o, q); }
    this.all = []; this.queued = [];
    scene.add(this.group);
  }

  stream(i: number, j: number) { return this.wake((list) => list.some((o) => Math.floor(o.x / CHUNK) === i && Math.floor(o.z / CHUNK) === j)); }
  private sky = new Set<string>();
  private wake(due: (list: Drawn[], id: string) => boolean) {
    for (const [id, list] of this.lazy) {
      if (!due(list, id)) continue;
      this.lazy.delete(id);
      const job: Promise<void> = this.once(this.catalog.get(id)!).then(([p]) => {
        if (!p) return;
        for (const o of list) { o.p = p; this.index(o); }
        this.last.x = this.caster.x = 1e9;
      }).finally(() => this.jobs.delete(job));
      this.jobs.add(job);
    }
    return Promise.all(this.jobs);
  }

  private walls: Walls | null = null;
  private seenProps = new SeenProps();
  behind(walls: Walls | null) {
    this.walls = walls;
    const l = walls ? this.seenProps.again(walls) : this.seenProps.drop();
    if (l) this.far.fill(l);
  }

  update(x: number, z: number, dx = 0, dz = 0, half = Math.PI) {
    if (this.described.size) this.spray.update(x, z, this.time, this.flowing);
    if (!this.protos.size) return;
    const st = this.streamer, step = st?.tight ? 1.5 : 3;
    if (Math.hypot(x - this.caster.x, z - this.caster.z) > (st?.tight ? 5 : 8) || (st?.dirty && st.arrived())) { this.caster = { x, z }; this.cast(x, z); }
    const L = this.last, cull = half < 2.8 && (dx !== 0 || dz !== 0);
    if (!st?.dirty && Math.hypot(x - L.x, z - L.z) < step && (cull ? dx * L.dx + dz * L.dz > (step < 3 ? 0.998 : 0.98) : !L.dx && !L.dz)) return;
    this.last = { x, z, dx: cull ? dx : 0, dz: cull ? dz : 0 };
    const cosA = Math.cos(half + 0.25), sinA = Math.sin(half + 0.25);
    for (const p of this.protos) for (const b of p.lods) { const w = b.was; w.length = 0; b.was = b.list; b.list = w; }
    const live: { pieces: Piece[]; o: Inst; of: Live }[] = [];
    const around: Drawn[] = this.own.cells.size ? this.own.near(x, z, this.ownReach) : [];
    for (const o of this.skyline) around.push(o);
    st?.survey(x, z, (o, ox, oz) => !cull || Math.abs(ox * dz - oz * dx) * cosA - (ox * dx + oz * dz) * sinA <= o.p.size + 5, (o) => { if (o.live && o.p.lamps.length) live.push({ pieces: o.p.lamps, o, of: o.live }); });
    for (const o of around) {
      const p = o.p, ox = o.x - x, oz = o.z - z, d2 = ox * ox + oz * oz;
      if (p.stream || d2 > p.radius * p.radius || o.away) continue;
      if (cull && Math.abs(ox * dz - oz * dx) * cosA - (ox * dx + oz * dz) * sinA > p.size + 5) continue;
      const d = Math.sqrt(d2);
      p.lods.find((b) => d <= b.until)!.list.push(o);
      if (o.live && p.lamps.length) live.push({ pieces: p.lamps, o, of: o.live });
    }
    const far: { pieces: Piece[]; list: Drawn[] }[] = [];
    for (const p of this.protos) for (const b of p.lods) {
      const n = b.list.length;
      if (b.far) { if (n) far.push({ pieces: b.far, list: b.list }); continue; }
      if (b.lens && n) far.push({ pieces: b.lens, list: b.list });
      if (n === b.was.length && b.list.every((o, i) => o === b.was[i])) continue;
      for (let k = 0; k < b.meshes.length; k++) {
        let im = b.meshes[k];
        if (n > im.instanceMatrix.count) { im.removeFromParent(); im.dispose(); im = b.meshes[k] = this.mesh(im.geometry, im.material, n * 2, im.name, b.toned); }
        im.visible = n > 0; im.count = n;
        if (!n) continue;
        for (let i = 0; i < n; i++) putMatrix(im.instanceMatrix.array as Float32Array, i, b.list[i]);
        im.instanceMatrix.clearUpdateRanges(); im.instanceMatrix.addUpdateRange(0, n * 16); im.instanceMatrix.needsUpdate = true;
        if (im.instanceColor) {
          for (let i = 0; i < n; i++) im.instanceColor.array.set(PAINTS[b.list[i].paint ?? 0], i * 3);
          im.instanceColor.clearUpdateRanges(); im.instanceColor.addUpdateRange(0, n * 3); im.instanceColor.needsUpdate = true;
        }
      }
    }
    const lit = this.posts.lenses(far);
    this.far.fill(this.walls ? this.seenProps.take(lit, this.walls) : lit);
    this.lamps.fill(this.posts.lamps(live), this.time);
  }

  private cast(x: number, z: number) {
    const [near, coarse] = this.soups;
    if (!near) return;
    const r = Math.min(this.shadowReach, this.reach);
    near.reset(); coarse.reset(); this.streamer?.cast(x, z);
    for (const o of this.skyline.length ? this.grid.near(x, z, r).concat(this.skyline) : this.grid.near(x, z, r)) {
      const d = Math.hypot(o.x - x, o.z - z);
      if (d > r || d > o.p.radius || o.away) continue;
      if (o.p.near && d < 100 && !this.streamer?.exact.has(o)) near.add(o.p.near, o);
      if (o.p.coarse) coarse.add(o.p.coarse, o);
    }
    near.commit(); coarse.commit();
  }

  setTime(t: number) {
    this.time = t;
    if (Math.abs(t - this.tick) > 0.15) { this.tick = t; this.lamps.update(t); }
  }
  setNight(n: number) {
    if (n === this.night) return;
    this.night = n; this.far.night.value = n; this.streamer?.setNight(n);
    for (const [m, g] of this.glow) m.emissiveIntensity = g.base * (g.always ? 1 + n : n);
  }
}
