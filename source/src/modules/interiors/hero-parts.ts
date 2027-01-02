
import { raiseSoup, raised } from './hillclimb/walkin-dh-seat2-model.ts';
import * as THREE from 'three/webgpu';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type { AssetEntry, Assets } from '../../core/assets.ts';
import type { XZ } from '../../core/data.ts';
import { alias, inner, job as tracked, jobOf, type Steps } from '../../core/indoor-progress.ts';
import { refreshQueries, type RAPIER } from '../../core/physics.ts';
import type { Ctx } from '../../core/types.ts';
import type { HeroLightmap } from './api.ts';
import { drumSeen } from './climb/tall-core.ts';
import { drumHeld, type OpenDoor } from './climb/tall-keep.ts';
import { foldLaterLeaves } from './climb/staircore-escape.ts';
import { costOf, type Owned } from './climb/wing-plan.ts';
import { fitsWings, sumCost } from './climb/wing-spec.ts';
import { WingWalk } from './climb/wing-walk.ts';
import type { Load } from './hero.ts';
import { glazing } from './hero-glazing.ts';
import { lease } from './hero-lease.ts';
import { wake } from './hero-away.ts';
import { Pace } from './hero-pace.ts';
import { PooledLight } from './hero-parts-light.ts';
import { HELD_MB, WHOLE, choose, cutsFor, draws, keeperFor, type Cut, type Cuts } from './hero-parts-plan.ts';
import { LiveLight, isProxy, type Bake } from './hero-live.ts';
import { gap, home, levelOf, type HeroLevel, type HeroSpec, type Place } from './hero-spec.ts';
import type { HeroStair } from './hero-stairs.ts';
import { later, waitAfter } from './retry.ts';

type Soup = { v: Float32Array; i: Uint32Array };
type Covered = { m: THREE.Mesh; b: Bake; l: HeroLevel | null }[];
interface Builder { read(h?: Half): Promise<Load>; soup(root: THREE.Object3D, o: number[], limit?: number): Soup; known(): Promise<void>; ahead?: Pace }

export interface Half {
  ctx: Ctx; e: AssetEntry; spec: HeroSpec;
  mesh: Soup;
  proxy: boolean;
  image(key: string, path: string, decode: () => Promise<THREE.Texture>): Promise<THREE.Texture | null>;
  cover(over: Map<THREE.Object3D, Bake>): void;
  pace?: Pace;
  light(spec: HeroSpec, covered: Covered, env: number): LiveLight | Promise<LiveLight>;
}

interface Slot { cut: Cut; job: Promise<void> | null; got: Model | null; failed: number; fails?: number }
interface Model { load: Load; roots: THREE.Object3D[] }
interface Solid { boxes: Load['boxes']; mesh: Soup }

const NOTHING: Soup = { v: new Float32Array(0), i: new Uint32Array(0) };
const find = (o: THREE.Object3D, name: string) => o.getObjectByName(name) ?? o.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));
const meshesOf = (o: THREE.Object3D) => { const out: THREE.Mesh[] = []; o.traverse((c) => { if ((c as THREE.Mesh).isMesh) out.push(c as THREE.Mesh); }); return out; };
const close = (t: THREE.Texture) => { t.dispose(); (t.image as ImageBitmap | null)?.close?.(); };

function rerouted(A: Assets, own: Partial<Record<keyof Assets, unknown>>) {
  return new Proxy(A, { get: (t, k) => { if (Object.hasOwn(own, k)) return own[k as keyof Assets]; const v = Reflect.get(t, k, t); return typeof v === 'function' ? v.bind(t) : v; } });
}
function asEntry<T>(A: Assets, e: AssetEntry, call: () => T): T {
  A.entries.set(e.id, e);
  try { return call(); } finally { A.entries.delete(e.id); }
}

function guessBytes(root: THREE.Object3D, pics: Iterable<THREE.Texture>) {
  let geo = 0, px = 0;
  const seen = new Set<unknown>();
  const tex = (t: THREE.Texture | null | undefined) => { const im = t?.isTexture ? (t.image as { width?: number; height?: number } | null) : null; if (im && !seen.has(im)) { seen.add(im); px += (im.width ?? 0) * (im.height ?? 0); } };
  for (const m of meshesOf(root)) {
    const g = m.geometry;
    if (!seen.has(g)) { seen.add(g); for (const a of [g.index, ...Object.values(g.attributes)]) geo += (a as THREE.BufferAttribute | null)?.array?.byteLength ?? 0; }
    for (const s of [m.material].flat()) for (const v of Object.values(s)) tex(v as THREE.Texture);
  }
  for (const t of pics) tex(t);
  return Math.max(1, Math.round(geo * 0.3 + px * 0.6));
}

export const arriving = new WeakMap<HeroSpec, number>();
export const arrivingAt = new WeakMap<HeroSpec, XZ>();

const RETRY = 15000;

export class Parts {
  cap: number;
  private ctx: Ctx; private e: AssetEntry; private spec: HeroSpec; private cuts: Cuts; private B: Builder;
  private group = new THREE.Group();
  private nodes = new Map<number, THREE.Object3D>();
  private main: Slot; private slots: Slot[];
  private level: HeroLevel;
  private gone = false;
  private cols: RAPIER.Collider[] | null = null;
  private users = new Map<string, number>();
  private pics = new Map<string, { t: Promise<THREE.Texture>; n: number }>();
  private baked: boolean; private live: PooledLight | null;
  private proxy = false;
  private unclaimed = new Set<string>();
  private built = new Set<Cut>();
  private pumping = false;
  private turn = 0;
  private stood = -1;
  private seed: Bake;
  private solids = new Map<Cut, Solid>();
  private inside = false;
  here: THREE.Object3D[] = [];
  moved: (() => void) | null = null;
  private batch = jobOf<'batch' | 'pieces'>(this);
  private wings: WingWalk | null = null;
  private spot: XZ = [0, 0];

  static load(ctx: Ctx, e: AssetEntry, spec: HeroSpec, B: Builder): Promise<Load> {
    const cuts = spec.parts ? cutsFor(e, spec, ctx.config.quality) : null;
    return cuts ? new Parts(ctx, e, spec, cuts, B).start() : B.read();
  }

  private constructor(ctx: Ctx, e: AssetEntry, spec: HeroSpec, cuts: Cuts, B: Builder) {
    this.ctx = ctx; this.e = e; this.spec = spec; this.cuts = cuts; this.B = B;
    this.cap = (HELD_MB[ctx.config.quality] ?? HELD_MB.medium) * 1e6;
    const slot = (cut: Cut): Slot => ({ cut, job: null, got: null, failed: 0 });
    this.main = slot(cuts.main); this.slots = cuts.parts.map(slot);
    this.here = this.slots.map(() => { const o = new THREE.Object3D(); o.visible = false; return o; });
    this.group.name = `authored:${e.id}`; this.group.position.fromArray(spec.origin);
    for (const l of spec.levels) { const n = new THREE.Group(); n.name = `level:${l.level}`; this.group.add(n); this.nodes.set(l.level, n); }
    this.level = this.entry();
    if (cuts.wings) this.wings = new WingWalk(cuts.wings, this.level, this.spot);

    const has = (k: string | undefined) => !!k && !!cuts.files[k];
    const all = [cuts.main, ...cuts.parts].flatMap((c) => c.lightmaps).filter((m) => m.vertex || has(m.map));
    const sky = all.some((m) => m.daylight && (m.vertex || has(m.daylight.map)));
    this.baked = all.length > 0;
    this.live = all.some((m) => m.content === 'lamps') ? new PooledLight(spec, sky) : null;
    if (B.ahead && !B.ahead.urgent) { this.pace = B.ahead.follow(new Pace()); if (this.live) wake(); }
    this.seed = { lm: { vertex: true, nodes: [], scale: 1, ...(this.live && { content: 'lamps' as const }) }, t: null, sky: null, attr: this.live && sky ? 'skylight' : null };
    for (const m of cuts.main.lightmaps) for (const n of m.nodes) this.unclaimed.add(n);
  }

  private pace: Pace | undefined;
  private started = false; private spare = false;
  private paces = new Map<Slot, Pace>();

  private entry() {
    const p = this.ctx.services.player?.position, s = this.spec, told = arriving.get(s);
    let to: Place = s.spawn, best = 30;
    if (p) for (const x of s.exits) { const d = gap(x.door.at, [p.x, p.z]); if (d < best) { best = d; to = x.inside; } }
    if (told !== undefined) {
      const l = levelOf(s, told);
      if (l) { this.spot = arrivingAt.get(s) ?? (to.level === told ? to.at : home(s, l).at); return l; }
    }
    this.spot = to.at;
    return levelOf(s, to.level) ?? s.levels[0];
  }

  private async start(): Promise<Load> {
    const lost = this.cuts.parts.find((c) => !c.path);
    if (lost) throw new Error(`part ${lost.id} has no model in maps.${lost.key}`);
    const { need, seen } = this.plan(), first = [this.main, ...this.slots.filter((s) => need.has(s.cut) || (seen.has(s.cut) && s.cut.bytes > 0))];
    this.batch = inner(this.B.known, 'items', 'pieces');
    const fetched = first.map((s) => { const f = this.fetch(s.cut); this.batch.need('model', f.g, s.cut.path); return f; });
    try {
      const [g] = await Promise.all([fetched[0].g, this.B.known()]);
      if (!g) throw new Error('model did not load');
      const ms = meshesOf(g.scene);
      this.proxy = ms.some(isProxy);
      await this.openings(fetched.map((f) => f.g));
      await Promise.all(first.map((s, i) => this.batch.item('items', this.fetching(s, fetched[i]))));
      await this.fill();
      this.started = true;
    } catch (err) {
      first.forEach((s, i) => { if (!s.job && !s.got && !s.failed) fetched[i].drop(); });
      this.free();
      throw err;
    }
    const m = this.main.got!.load, models = () => this.models();
    const donor = m.i.length ? undefined : [...this.solids.values()].find((k) => k.mesh.i.length);
    if (!m.i.length && !donor) { this.free(); throw new Error('no collision'); }
    const whole = donor ? foldLaterLeaves(this.spec, donor.mesh, []) : { v: m.v, i: m.i }, { v, i } = whole;
    this.first = whole;
    const before = [whole];
    for (const k of this.solids.values()) if (k !== donor && k.mesh.i.length) before.push((k.mesh = foldLaterLeaves(this.spec, k.mesh, before)));
    if (donor) donor.mesh = NOTHING;
    const live = this.live;
    const light = live && ({
      get sun() { return live.first?.sun ?? false; }, get rig() { return live.first?.rig; }, get state() { return live.first?.state; },
      arrive: () => live.arrive(), update: (l: HeroLevel, at: { x: number; z: number }) => live.update(l, at), dispose: () => {},
    } as unknown as LiveLight);
    return {
      ...m,
      group: this.group, nodes: this.nodes, v, i, boxes: m.boxes, baked: this.baked, light, parts: this, free: () => this.free(),
      panes: { get any() { return models().some((q) => q.load.panes.any); }, update: () => { for (const q of models()) q.load.panes.update(); } },
    };
  }

  private async openings(gs: Promise<GLTF | null>[]) {
    const live = this.live;
    if (!live || live.sky || this.spec.windows.length) return;
    const root = new THREE.Group(), seeds = new Map([[new THREE.Object3D() as THREE.Object3D, this.seed]]);
    root.position.fromArray(this.spec.origin);
    for (const g of await Promise.all(gs)) if (g) { const c = g.scene.clone(true); for (const m of meshesOf(c)) if (isProxy(m)) m.removeFromParent(); root.add(raised(this.spec, c)); }
    live.windows = glazing(meshesOf(root), this.spec, seeds).windows;
  }

  get walls() { return this.models().flatMap((m) => m.load.walls); }
  private tell(s: Slot, on: boolean) {
    const i = this.slots.indexOf(s);
    if (i < 0 || this.here[i].visible === on) return;
    this.moves++;
    this.here[i].visible = on;
    if (!this.gone) this.moved?.();
  }
  private models() { return [this.main, ...this.slots].flatMap((s) => (s.got ? [s.got] : [])); }
  private plan(l = this.level, at?: XZ) {
    if (this.wings) {
      const held = this.heldWings();
      return l === this.level && !at ? this.wings.now(this.cap, held) : this.wings.there(l, at, this.cap, held);
    }
    return choose(this.spec, this.cuts, l, this.cap);
  }
  private heldWings() { return new Set(this.slots.filter((s) => s.got || s.job).map((s) => s.cut)); }

  private hold(key: string) { this.users.set(key, (this.users.get(key) ?? 0) + 1); }
  private let(key: string) { const n = (this.users.get(key) ?? 1) - 1; if (n > 0) this.users.set(key, n); else this.users.delete(key); return n <= 0; }

  private fetch(cut: Cut) {
    const A = this.ctx.assets, e: AssetEntry = { ...this.e, id: `${this.e.id}#${cut.id || 'main'}`, path: cut.path, lods: undefined };
    const drop = lease(A, cut.path, () => asEntry(A, e, () => A.release(e.id, 0)));
    return { g: asEntry(A, e, () => A.gltf(e.id, 0)), drop };
  }

  private fetching(s: Slot, f = this.fetch(s.cut)) {
    if (!s.job && this.spare && !this.ctx.config.capture) this.paces.set(s, new Pace());
    return (s.job ??= tracked('part', (J) => this.build(s.cut, f, J, this.started ? this.paces.get(s) : this.pace).then((m) => {
      this.paces.delete(s);
      s.job = null; s.failed = 0; s.fails = 0; s.got = m; this.built.add(s.cut);
      if (this.gone) { this.evict(s); return; }
      this.hang(s, m);
      if (this.wings && this.started) this.trim();
      if (this.unclaimed.size && this.built.size > this.slots.length) { console.warn(`[interiors] ${this.e.id}: no node ${[...this.unclaimed].join(', ')}`); this.unclaimed.clear(); }
    }, (err) => { this.paces.delete(s); s.job = null; s.failed = performance.now(); s.fails = (s.fails ?? 0) + 1; throw err; })));
  }

  private async build(cut: Cut, f: ReturnType<Parts['fetch']>, J: Steps<'part'>, pace?: Pace): Promise<Model> {
    const A = this.ctx.assets, { lod, files } = this.cuts, isMain = cut === this.cuts.main, undo: (() => void)[] = [f.drop];
    const free = () => { for (const u of undo.splice(0).reverse()) u(); };
    try {
      const g = await J.item('model', f.g, cut.path);
      if (!g) throw new Error(`part ${cut.id} did not load`);
      const scene = this.shape(cut, g.scene);
      const mine = (list: HeroLightmap[], o: THREE.Object3D) => list.flatMap((lm) => { const nodes = lm.nodes.filter((n) => find(o, n)); return nodes.length ? [{ ...lm, nodes }] : []; });
      const shared = mine(this.cuts.main.lightmaps, g.scene);
      if (!isMain && !this.built.has(cut)) for (const lm of cut.lightmaps) for (const n of lm.nodes) if (n !== WHOLE && !find(g.scene, n)) console.warn(`[interiors] ${this.e.id}: no node ${n} in part ${cut.id}`);
      for (const lm of shared) for (const n of lm.nodes) this.unclaimed.delete(n);
      const lightmaps = isMain ? shared : [...shared, ...mine(cut.lightmaps, scene)];
      const spec: HeroSpec = { ...this.spec, lightmaps, lightmapsLod: {}, furniture: this.spec.furniture.filter((q) => keeperFor(this.cuts, q) === cut) };
      if (this.wings) {
        const W = this.wings, mine = (q: Owned) => W.owner(q) === cut;
        spec.people = this.spec.people.filter(mine);
        spec.lamps = this.spec.lamps.filter(mine);
        spec.seats = this.spec.seats.filter(mine);
        if (this.spec.marks) spec.marks = this.spec.marks.filter(mine);
        if (this.spec.audience) spec.audience = this.spec.audience.map((g) => ({ ...g, seats: g.seats.filter(mine) })).filter((g) => g.seats.length);
        if (this.spec.afterDark) spec.afterDark = { ...this.spec.afterDark, lamps: this.spec.afterDark.lamps.filter(mine) };
      }
      const collider = isMain ? this.e.maps?.collider : undefined;
      const maps: Record<string, string> = { ...files };
      if (!collider) delete maps.collider; else maps.collider = collider;
      const mesh = this.e.maps?.collider || this.solids.has(cut) ? NOTHING : raiseSoup(this.spec, this.B.soup(g.scene, this.spec.origin, 300000));
      const at = isMain ? this.e.lods?.find((l) => l.level === lod) : undefined;
      const e: AssetEntry = { ...this.e, path: cut.path, lods: [{ ...at, level: lod, path: cut.path, maps: undefined }], maps, hifi: isMain ? this.e.hifi : undefined };
      const taken = new Set<string>(), own: THREE.Texture[] = [], bakes = new Set(lightmaps.flatMap((m) => [m.map && files[m.map], m.daylight?.map && files[m.daylight.map], m.night?.map && files[m.night.map]]));
      const lib = rerouted(A, {
        gltf: (id: string, l = 0) => {
          if (id === e.id) return Promise.resolve({ ...g, scene });
          const k = `${id}@${l}`;
          if (!taken.has(k)) { taken.add(k); this.hold(k); }
          return A.gltf(id, l);
        },
        release: async (id: string, l = 0) => {
          if (id === e.id) return;
          const k = `${id}@${l}`;
          if (taken.delete(k) && this.let(k)) await A.release(id, l);
        },
      });
      undo.push(() => { for (const k of taken) this.let(k); taken.clear(); });
      const share = this.live?.share();
      if (share) undo.push(share.drop);
      const half: Half = {
        ctx: Object.create(this.ctx, { assets: { value: lib, enumerable: true } }) as Ctx, e, spec, mesh, proxy: this.proxy, pace,
        cover: (over) => { if (this.baked) over.set(new THREE.Object3D(), this.seed); },
        image: (k, path, decode) => {
          let p = this.pics.get(k);
          if (!p) this.pics.set(k, (p = { t: decode(), n: 0 }));
          const one = p;
          one.n++;
          undo.push(() => { if (--one.n === 0) { if (this.pics.get(k) === one) this.pics.delete(k); one.t.then(close, () => {}); } });
          return one.t.then((t) => { const c = t.clone(); c.needsUpdate = true; if (bakes.has(path)) own.push(c); undo.push(() => c.dispose()); return c; },
            (err) => { if (this.pics.get(k) === one) this.pics.delete(k); console.warn(`[interiors] ${this.e.id}`, err); return null; });
        },
        light: (glazed, covered, env) => {
          const live = this.live!;
          const windows = this.spec.windows.length || live.sky ? glazed.windows : live.windows.length ? live.windows : (live.windows = glazed.windows);
          const lit = windows === glazed.windows ? glazed : { ...glazed, windows };
          const attach = (l: LiveLight) => { share!.attach(l); return l; };
          return pace && !pace.urgent ? LiveLight.prepare(this.ctx, lit, covered, env, pace, share!.joint).then(attach) : attach(new LiveLight(this.ctx, lit, covered, env, share!.joint));
        },
      };
      J.as(e);
      const load = await J.on('build', this.B.read(half));
      if (!cut.bytes) cut.bytes = guessBytes(g.scene, own);
      this.wings?.built(cut, [load.group], own);
      return { load: { ...load, free: () => { load.free(); free(); } }, roots: [] };
    } catch (err) { free(); throw err; }
  }

  private shape(cut: Cut, src: THREE.Object3D) {
    const scene = new THREE.Group(), inner = src.clone(true);
    scene.name = WHOLE;
    const named = this.spec.levels.filter((l) => find(inner, l.node));
    const only = cut.levels.length === 1 && !named.length ? levelOf(this.spec, cut.levels[0]) : undefined;
    if (only) { const n = new THREE.Group(); n.name = only.node; n.add(inner); scene.add(n); } else scene.add(inner);
    return scene as THREE.Group;
  }

  private hang(s: Slot, m: Model) {
    const { load } = m, root = load.group;
    root.updateMatrixWorld(true); this.group.updateMatrixWorld(true);
    for (const c of [...root.children]) if (c.name === 'casters') { this.group.add(c); m.roots.push(c); }
    const depth = (o: THREE.Object3D) => { let d = 0; for (; o.parent; o = o.parent) d++; return d; };
    for (const [lv, n] of [...load.nodes].sort((a, b) => depth(a[1]) - depth(b[1]))) { this.nodes.get(lv)!.attach(n); m.roots.push(n); }
    root.position.set(0, 0, 0); root.name = `part:${s.cut.id}`; root.matrixWorldNeedsUpdate = true;
    this.group.add(root); m.roots.push(root);
    this.group.updateMatrixWorld(true);
    if (s !== this.main && !this.solids.has(s.cut) && (load.boxes.length || load.i.length)) {
      const kept = { boxes: load.boxes, mesh: { v: load.v, i: load.i } };
      if (this.first) kept.mesh = foldLaterLeaves(this.spec, kept.mesh, [this.first, ...[...this.solids.values()].map((q) => q.mesh)]);
      this.solids.set(s.cut, kept);
      if (this.cols) { this.solidify(kept); this.settle(); }
    }
    if (this.cols) { load.light?.arrive(); load.panes.update(); if (load.light) load.light.update(this.level, this.ctx.services.player?.position ?? { x: 0, z: 0 }); }
    this.tell(s, true);
  }

  private evict(s: Slot) {
    const m = s.got;
    if (!m) return;
    s.got = null;
    for (const r of m.roots) {
      r.removeFromParent();
      r.traverse((o) => { if ((o as THREE.InstancedMesh).isInstancedMesh) (o as THREE.InstancedMesh).dispose(); });
    }
    m.roots = [];
    m.load.free();
    this.wings?.dropped(s.cut);
    this.live?.arrive();
    this.tell(s, false);
  }

  private first: Soup | null = null;
  private solidify(k: Solid) {
    const ph = this.ctx.physics, tag = { kind: 'interior', id: this.spec.b.id, ref: this.spec.b.id };
    this.cols!.push(...(k.mesh.i.length ? [ph.addTrimesh(k.mesh.v, k.mesh.i, tag)] : []), ...k.boxes.map((b) => ph.addBox(b.c, b.s, b.yaw, tag)));
  }
  private settle() { refreshQueries(this.ctx.physics); }

  show(cols: RAPIER.Collider[]) { this.cols = cols; for (const k of this.solids.values()) this.solidify(k); }
  hide() { this.cols = null; this.inside = false; this.moved = null; this.mending?.(); this.mending = null; this.walked = new Set(); this.walking = []; this.open = new Set(); this.more = []; this.fitted = null; }

   
  private choose(l: HeroLevel) {
    if (l !== this.level) { this.level = l; this.onto = null; this.turn++; }
    return this.trim();
  }
  private keeps(P: ReturnType<typeof choose>, c: Cut) { return !!this.held?.has(c) || (this.fitted ? this.fitted.has(c) : this.asked(P, c)); }
  private asked(P: ReturnType<typeof choose>, c: Cut) { return (this.open.has(c) && !this.unfit.has(c)) || this.walked.has(c) || P.need.has(c) || P.seen.has(c) || (!this.bare && P.ahead.has(c) && !this.squeezed?.has(c)); }
  private bare = false;
   
  moves = 0;
  pinned = false;
  private open = new Set<Cut>();
  keep(levels: readonly number[], more: readonly number[] = [], doors?: readonly OpenDoor[]) {
    const next = this.wings ? this.wings.opening(levels, doors, this.cap) : new Set(this.cuts.parts.filter((c) => c.levels.some((n) => levels.includes(n))));
    if (this.gone) return;
    const moved = more.length !== this.more.length || more.some((n, i) => n !== this.more[i]);
    if (moved || next.size !== this.open.size || [...next].some((c) => !this.open.has(c))) { this.open = next; this.more = more; this.trim(); }
    for (const s of this.slots) {
      if (s.got || s.job || !this.ripe(s)) continue;
      if (this.fitted ? !this.fitted.has(s.cut) || !(next.has(s.cut) || s.cut.levels.some((n) => more.includes(n))) : !next.has(s.cut) || this.unfit.has(s.cut)) continue;
      this.get(s).catch((err) => this.warn(err));
    }
  }
  private more: readonly number[] = [];
  private walking: readonly number[] = [];
  private hurried = false;
  private onto: number | null = null;
  private fitted: Set<Cut> | null = null;
  private fit(P: ReturnType<typeof choose>) {
    if (this.wings || !drumSeen(this.spec).length) return;
    const kept = [...this.more, ...this.spec.levels.filter((l) => this.cuts.parts.some((c) => c.levels.includes(l.level) && P.seen.has(c))).map((l) => l.level)];
    this.fittedOn = this.level;
    const onto = this.onto === null ? [] : this.cuts.parts.filter((c) => c.levels.includes(this.onto!));
    this.fitted = drumHeld(this.spec, this.cuts, this.level.level, this.cap, [...P.need, ...onto, ...this.open], this.walking, kept, [...P.seen, ...(this.bare ? [] : P.ahead)], this.hurried);
  }
  strip() {
    if (this.gone || this.pinned) return;
    if (this.wings && this.inside && this.stood === this.turn) this.stood++;
    this.bare = true; this.turn++; this.walked = new Set(); this.walking = [];
    this.trim();
  }
  private trim() {
    return this.live ? this.live.batch(() => this.trimNow()) : this.trimNow();
  }
  private trimNow() {
    const P = this.plan();
    this.squeezed = null;
    this.unfit = new Set();
    this.fit(P);
    for (const s of this.slots) if (s.got && !this.keeps(P, s.cut)) this.evict(s);
    if (this.wings && (this.held || this.open.size)) {
      if (this.wings.W.drum) this.fitOpen(P);
      const kept = this.slots.filter((s) => P.need.has(s.cut) || this.held?.has(s.cut) || (this.open.has(s.cut) && !this.unfit.has(s.cut))).map((s) => s.cut);
      const cost = sumCost([costOf(this.cuts.main), ...kept.map(costOf)]);
      let bytes = this.cuts.main.bytes + kept.reduce((n, c) => n + c.bytes, 0);
      this.squeezed = new Set();
      for (const c of P.ahead) {
        if (kept.includes(c)) continue;
        const sum = sumCost([cost, costOf(c)]);
        if (fitsWings(sum) && bytes + c.bytes <= this.cap) { Object.assign(cost, sum); bytes += c.bytes; continue; }
        this.squeezed.add(c);
        const s = this.slots.find((q) => q.cut === c);
        if (s) this.evict(s);
      }
    } else this.squeezed = null;
    return P;
  }
  private squeezed: Set<Cut> | null = null;
  private unfit = new Set<Cut>();
  private fitOpen(P: ReturnType<typeof choose>) {
    const kept = this.slots.filter((s) => P.need.has(s.cut) || this.held?.has(s.cut)).map((s) => s.cut);
    const cost = sumCost([costOf(this.cuts.main), ...kept.map(costOf)]);
    let bytes = this.cuts.main.bytes + kept.reduce((n, c) => n + c.bytes, 0);
    for (const c of [...this.open]) {
      if (kept.includes(c)) continue;
      const sum = sumCost([cost, costOf(c)]);
      if (fitsWings(sum) && bytes + c.bytes <= this.cap) { Object.assign(cost, sum); bytes += c.bytes; continue; }
      this.unfit.add(c);
      const s = this.slots.find((q) => q.cut === c);
      if (s) this.evict(s);
    }
  }
  private due(P: ReturnType<typeof choose>) { return { need: this.slots.filter((s) => P.need.has(s.cut)), seen: this.slots.filter((s) => P.seen.has(s.cut) && (!this.fitted || this.fitted.has(s.cut) || this.level !== this.fittedOn)) }; }
  private fittedOn: HeroLevel | null = null;

  ready(p: Place): Promise<void> | undefined {
    const l = levelOf(this.spec, p.level) ?? this.spec.levels[0];
    if (this.gone || (this.pinned && l !== this.level)) return undefined;
    const { need, seen } = this.due(this.plan(l, p.at));
    if (l !== this.level) { this.walked = new Set(); this.walking = []; }
    const was = this.level, back = this.wings?.at, again = !!this.wings;
    if (this.wings) { this.wings.arrive(l, p.at); this.turn++; }
    if ([...need, ...seen].every((s) => s.got)) { this.choose(l); return undefined; }
    return tracked('batch', (batch) => (async () => {
      this.batch = batch;
      this.choose(l);
      for (const s of this.slots) s.failed = 0;
      try { await this.fill(); }
      catch (err) {
        if (this.inside && this.level === l && (was !== l || again) && !this.gone) {
          if (back) { this.wings!.arrive(was, back); this.stood = ++this.turn; }
          this.choose(was);
          await this.fill(true).catch(() => {});
          void this.pump();
        }
        throw err;
      }
    })());
  }
  async ahead(n: number, at?: XZ): Promise<() => void> {
    const l = levelOf(this.spec, n);
    if (this.gone || !l) return () => {};
    const { need, seen } = this.due(this.plan(l, this.wings ? at ?? home(this.spec, l).at : undefined)), held = (this.held = new Set([...need, ...seen].map((s) => s.cut)));
    const done = () => { if (this.held === held) { this.held = null; if (!this.gone) this.trim(); } };
    if (this.wings) this.trim();
    for (const s of [...need, ...seen]) this.paces.get(s)?.hurry();
    try { await Promise.all([...need.map((s) => (s.got ? undefined : this.fetching(s))), ...seen.filter((s) => !s.got && s.cut.bytes).map((s) => this.fetching(s).catch((err) => this.warn(err)))]); }
    catch (err) { done(); throw err; }
    return done;
  }
  private held: Set<Cut> | null = null;
  holds(n: number, at?: XZ) {
    const l = this.wings && levelOf(this.spec, n);
    if (this.wings && l) {
      if (at) return this.has(this.wings.partAt(l, at));
      if (l !== this.level) return [...this.wings.needAt(l, home(this.spec, l).at, this.cap)].every((c) => this.has(c));
      return [...this.plan().need].every((c) => this.has(c));
    }
    return this.slots.every((s) => s.got || !s.cut.levels.includes(n));
  }
  private has(c: Cut) { return c === this.cuts.main || this.slots.some((s) => s.cut === c && s.got); }
  get winged() { return !!this.wings; }
  owns(q: Owned) { return !this.wings || this.has(this.wings.owner(q)); }
  ownsAt(n: number, at: XZ) { const l = this.wings && levelOf(this.spec, n); return !this.wings || !l || this.has(this.wings.partAt(l, at)); }
  countSitters(sitters: () => readonly Owned[]) { if (this.wings) this.wings.sitters = sitters; }
  shows(n: number) { return !!this.wings && this.wings.now(this.cap, this.heldWings()).levels.has(n); }
  bars(l: HeroLevel, a: { x: number; z: number }, b: { x: number; z: number }, to: HeroLevel) {
    if (!this.wings || !this.inside || this.stood !== this.turn) return false;
    const c = this.wings.partAt(to, [b.x, b.z]);
    if (this.has(c) || c === this.wings.partAt(l, [a.x, a.z]) && to === l) return false;
    const s = this.slots.find((q) => q.cut === c)!;
    if (s.failed && !s.job) return false;
    if (this.wings.ask(to, [b.x, b.z])) { this.replan(); this.moved?.(); }
    this.paces.get(s)?.hurry();
    return true;
  }
  follow(l: HeroLevel, p: { x: number; y: number; z: number }, stairs?: readonly HeroStair[]) {
    if (!this.wings || this.gone || !this.inside || this.pinned || this.stood !== this.turn) return false;
    if (!this.wings.follow(l, p, this.cap, this.heldWings(), stairs)) return false;
    this.replan();
    this.moved?.();
    return true;
  }
  private replan() {
    this.level = this.wings!.level;
    const turn = (this.stood = ++this.turn);
    this.trim();
    void this.fill(true).then(() => { if (!this.gone && turn === this.turn) { this.mend(); void this.pump(); } });
  }
  private walked = new Set<Cut>();
  walk(levels: readonly number[], hurry = false, on = this.level.level, both = 1, stairs?: readonly HeroStair[], p?: { x: number; y: number; z: number }) {
    if (this.gone || !this.inside) return;
    if (this.wings) {
      const l = levelOf(this.spec, on) ?? this.level;
      if (p) this.follow(l, p, stairs ?? []);
      if (hurry) for (const s of this.slots) if (this.plan().need.has(s.cut)) this.paces.get(s)?.hurry();
      return;
    }
    const P = this.plan(levelOf(this.spec, on) ?? this.level), next = new Set<Cut>(on === this.level.level ? [] : P.need);
    if (drumSeen(this.spec).length) {
      const onto = on === this.level.level ? null : on;
      const moved = onto !== this.onto || hurry !== this.hurried || levels.length !== this.walking.length || levels.some((n, i) => n !== this.walking[i]);
      this.walking = levels; this.hurried = hurry; this.onto = onto;
      if (moved || !this.fitted) this.trim();
      for (const s of this.slots) {
        if (s.got || !this.fitted?.has(s.cut) || !(s.cut.levels.some((n) => levels.includes(n)) || P.need.has(s.cut))) continue;
        const now = P.need.has(s.cut) || (hurry && s.cut.levels.includes(levels[0]));
        if (now) this.paces.get(s)?.hurry();
        if (s.job || (s.failed && performance.now() - s.failed < waitAfter(s.fails ?? 1) * 1000)) continue;
        this.spare = !now;
        const p = this.get(s); this.spare = false;
        p.catch((err) => this.warn(err));
      }
      if (moved) void this.pump();
      return;
    }
    let used = P.used;
    levels.forEach((n, i) => {
      const own = this.cuts.parts.filter((c) => c.levels.includes(n) && !next.has(c));
      const more = own.reduce((t, c) => t + (P.need.has(c) || P.seen.has(c) || P.ahead.has(c) ? 0 : c.bytes), 0);
      if (i >= both && more && used + more > this.cap) return;
      used += more;
      for (const c of own) next.add(c);
    });
    const lost = [...this.walked].some((c) => !next.has(c));
    this.walked = next;
    if (lost) this.trim();
    const first = levels[0];
    for (const s of this.slots) {
      if (s.got || !(next.has(s.cut) || P.need.has(s.cut))) continue;
      const now = P.need.has(s.cut) || (hurry && (s.cut.levels.includes(first) || levels.slice(0, both).some((n) => s.cut.levels.includes(n))));
      if (now) this.paces.get(s)?.hurry();
      if (s.job || (s.failed && performance.now() - s.failed < waitAfter(s.fails ?? 1) * 1000)) continue;
      this.spare = !now;
      const p = this.get(s); this.spare = false;
      p.catch((err) => this.warn(err));
    }
  }
  private async fill(lenient = false) {
    const l = this.level, { need, seen } = this.due(this.trim());
    if (this.wings) this.wings.warn(this.wings.now(this.cap, this.heldWings()));
    const get = (s: Slot) => (lenient || s.got ? this.get(s) : this.batch.item('items', this.get(s)));
    const soft = (s: Slot) => get(s).catch((err) => this.warn(err)), hard = (s: Slot) => (lenient ? soft(s) : get(s));
    await Promise.all([...need.map(hard), ...seen.filter((s) => s.cut.bytes).map(soft)]);
    while (!this.gone && this.level === l) {
      const s = this.due(this.trim()).seen.find((q) => !q.got && this.ripe(q));
      if (!s) break;
      await soft(s);
    }
    this.trim();
  }
  private warn(err: unknown) { console.warn(`[interiors] ${this.e.id}`, err); }

  private get(s: Slot) {
    if (s.got) return Promise.resolve();
    if (!this.spare) this.paces.get(s)?.hurry();
    const p = this.fetching(s);
    return alias(p, p.then(() => {
      if (s.got && !this.keeps(this.plan(), s.cut)) this.evict(s);
    }));
  }

  at(l: HeroLevel, p?: { x: number; y: number; z: number }) {
    if (this.wings && p && !this.gone && this.inside && this.stood === this.turn && !this.pinned) { this.follow(l, p); return; }
    if (this.wings && this.pinned && this.inside && this.stood === this.turn) return;
    if (this.wings && p && !this.gone && (l !== this.level || this.wings.partAt(l, [p.x, p.z]) !== this.wings.partAt(l, this.wings.at))) { this.wings.arrive(l, [p.x, p.z]); this.turn++; }
    if (this.gone || (this.inside && l === this.level && this.stood === this.turn)) return;
    if (!this.inside) { this.walked = new Set(); this.walking = []; }
    this.inside = true; this.bare = false;
    this.choose(l);
    const turn = (this.stood = this.turn);
    void this.fill(true).then(() => { if (!this.gone && turn === this.turn) { this.mend(); void this.pump(); } });
  }
  private mending: (() => void) | null = null;
  private mend() {
    this.mending?.(); this.mending = null;
    if (this.gone || !this.inside || this.stood !== this.turn) return;
    const { need, seen } = this.due(this.plan()), lost = [...need, ...seen].filter((s) => !s.got && !s.job && s.failed);
    if (!lost.length) return;
    const turn = this.turn;
    this.mending = later(Math.max(RETRY / 1000, waitAfter(Math.min(...lost.map((s) => s.fails ?? 1)))) + 0.1, () => {
      this.mending = null;
      if (this.gone || !this.inside || turn !== this.turn) return;
      void this.fill(true).then(() => this.mend());
    });
  }
  private ripe(s: Slot) { return !s.failed || performance.now() - s.failed > RETRY; }
  private async pump() {
    if (this.pumping) return;
    this.pumping = true;
    try {
      while (!this.gone && !this.bare) {
        const P = this.plan(), s = [...(this.fitted ? [...this.fitted] : P.ahead)].map((c) => this.slots.find((q) => q.cut === c)!).find((q) => !q.got && !q.job && this.ripe(q) && !this.squeezed?.has(q.cut) && (!this.fitted || this.fitted.has(q.cut)));
        if (!s) break;
        this.spare = true;
        const p = this.get(s); this.spare = false;
        await p.catch((err) => this.warn(err));
      }
    } finally { this.pumping = false; }
  }

  free() {
    if (this.gone) return;
    this.gone = true;
    this.mending?.(); this.mending = null;
    this.live?.close(); for (const s of [this.main, ...this.slots]) this.evict(s);
    this.solids.clear();
  }

  get state() {
    const held = [this.main, ...this.slots].filter((s) => s.got);
    return {
      level: this.level.level, cap: this.cap, held: held.filter((s) => s !== this.main).map((s) => s.cut.id), bytes: held.reduce((n, s) => n + s.cut.bytes, 0),
      loading: this.slots.filter((s) => s.job).map((s) => s.cut.id), drawn: this.spec.levels.filter((l) => draws(this.spec, this.level, l) || this.shows(l.level)).map((l) => l.level),
      sizes: Object.fromEntries(this.slots.map((s) => [s.cut.id, s.cut.bytes])), main: this.cuts.main.bytes, images: this.pics.size,
      ...(this.wings && { wings: this.wings.state(held.filter((s) => s !== this.main).map((s) => s.cut), this.wings.now(this.cap, this.heldWings())) }),
    };
  }
}
