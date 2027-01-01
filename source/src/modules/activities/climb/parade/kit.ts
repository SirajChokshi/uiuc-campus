import * as THREE from 'three/webgpu';
import type { AssetEntry, Assets } from '../../../../core/assets.ts';
import { levelWithin } from '../../../../core/hifi.ts';
import { compressTexture } from '../../../../core/slim/compress.ts';
import type { Quality } from '../../../../core/types.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { cloak } from '../../../vehicles/climb/parade/cloak.ts';
import { fitOn, infoOf, type Fit, type Limit, type ParadeInfo, type Placement, type V3 } from './info.ts';

export type { ParadeInfo, Placement, V3 } from './info.ts';

export type KitAssets = Pick<Assets, 'get' | 'find' | 'gltf' | 'release'>;
export interface MakeOpts {
  spare?: THREE.Object3D | (() => THREE.Object3D | null | undefined);
  level?: number;
}
export interface MountOpts extends MakeOpts {
  at?: Fit;
  side?: 'left' | 'right';
}
export interface Anchor { name: string; position: THREE.Vector3; yaw: number }
export interface TopperPose { offset?: V3; tilt?: V3; hidden?: boolean }

const CAP: Record<Quality, number> = { low: 3e3, medium: 12e3, high: 30e3, ultra: 60e3 };
const SLACK = 0.1, LEAN_PIVOT = 0.4;
const IDLE = 5;
const HANDS = new Set(['kazoo', 'snare', 'drumstick', 'megaphone', 'pompom', 'score_paddle', 'water_balloon', 'hand_flag'].map((n) => `prop_parade_${n}`));
const Q = new THREE.Quaternion(), P = new THREE.Vector3(), A = new THREE.Vector3(), E = new THREE.Euler();
const bare = (s: string) => s.replace(/^state_/, '');
const yawOf = (m: THREE.Matrix4) => Math.atan2(m.elements[8], m.elements[10]);

interface Level { root: THREE.Object3D; anchors: Map<string, Anchor> }
interface Slot { level: number; far: number; load?: Promise<Level | null>; got?: Level | null; topper?: boolean; until: number }
interface Entry { id: string; info: ParadeInfo; chain: Slot[]; anchors?: Map<string, Anchor> }

const users = new WeakMap<object, Map<string, number>>();

function read(root: THREE.Object3D): Level {
  root.updateMatrixWorld(true);
  const anchors = new Map<string, Anchor>();
  root.traverse((o) => { if (o !== root && o.name && !anchors.has(o.name)) anchors.set(o.name, { name: o.name, position: new THREE.Vector3().setFromMatrixPosition(o.matrixWorld), yaw: yawOf(o.matrixWorld) }); });
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (m) for (const one of Array.isArray(m) ? m : [m]) for (const t of Object.values(one)) if ((t as THREE.Texture | null)?.isTexture) compressTexture(t as THREE.Texture, { fixed: true });
  });
  return { root, anchors };
}
function hasTopper(root: THREE.Object3D) {
  let found = false;
  root.getObjectByName('topper')?.traverse((o) => { if ((o as THREE.Mesh).isMesh) found = true; });
  return found;
}

export class ParadeModel {
  readonly object = new THREE.Group();
  readonly id: string;
  readonly info: ParadeInfo | null;
  readonly ready: Promise<boolean>;
    readonly holder = new THREE.Group();
  private kit: ParadeKit; private e: Entry | null;
  private done!: (ok: boolean) => void;
  private spare: MakeOpts['spare']; private fixed: number | undefined;
  private want = -1; private at = -1; private next = -1; private shown: THREE.Object3D | null = null; private far = false;
  private nodes = new Map<string, { o: THREE.Object3D; p: THREE.Vector3; q: THREE.Quaternion }>();
  private hurt = false; private now: string | undefined;
  private turns = new Map<string, number>();
  private pose: TopperPose | null = null;
  private phase = Math.random() * Math.PI * 2;
  private car: Vehicle | null = null; private mode: 'carry' | 'mount' | null = null;
  private how: MountOpts = {}; private fitted: string | undefined;
  private spin = 0;
    gone = false;

  constructor(kit: ParadeKit, id: string, e: Entry | null, o: MakeOpts) {
    this.kit = kit; this.id = id; this.e = e; this.info = e?.info ?? null; this.spare = o.spare; this.fixed = o.level;
    this.object.name = id; this.object.add(this.holder);
    this.now = this.info?.states?.[0] && bare(this.info.states[0]);
    this.ready = new Promise((r) => { this.done = r; });
    if (!e) this.fall();
    else queueMicrotask(() => { if (!this.gone && this.want < 0) this.step(0, 0); });
  }

  get level() { return this.shown && this.e ? this.e.chain[this.at].level : -1; }

  pranked(on = true) { this.hurt = on; this.apply(); }
  state(name: string) { this.now = bare(name); this.apply(); }
  turn(node: string, rad: number) {
    const l = this.limit(node);
    const a = l.max - l.min >= Math.PI * 2 - 1e-3 ? rad : Math.min(l.max, Math.max(l.min, rad));
    this.turns.set(node, a); this.twist(node, a);
    return a;
  }
  topper(pose: TopperPose | null) {
    const moved = !!pose && (!!pose.hidden || [...(pose.offset ?? []), ...(pose.tilt ?? [])].some((v) => v !== 0));
    this.pose = moved ? pose : null;
    this.apply();
    if (!this.gone && this.want >= 0) this.pick();
  }
  node(name: string): THREE.Object3D | null { return this.nodes.get(name)?.o ?? null; }
  anchor(name: string): Anchor | null {
    const a = this.e?.anchors?.get(name);
    if (a) return a;
    const h = this.kit.listed(this.id)?.[name];
    return h ? { name, position: new THREE.Vector3(h[0], h[1], h[2]), yaw: h[3] } : null;
  }
  crew(): Anchor[] {
    return [...(this.e?.anchors?.values() ?? [])].filter((a) => /^(anchor_)?crew_\d+$/.test(a.name)).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
  }
  spot(name: string, out = new THREE.Vector3()): THREE.Vector3 | null {
    const o = this.node(name);
    if (o) return o.getWorldPosition(out);
    const a = this.anchor(name);
    return a ? this.holder.localToWorld(out.copy(a.position)) : null;
  }
  lay(x: number, z: number, yaw: number, ground: (x: number, z: number) => number) {
    const [w, , l] = this.info?.size ?? [2, 1, 2], c = Math.cos(yaw), s = Math.sin(yaw), hw = w * 0.35, hl = l * 0.35;
    const at = (u: number, v: number) => ground(x + u * c + v * s, z - u * s + v * c);
    const r = at(hw, 0), lf = at(-hw, 0), b = at(0, hl), f = at(0, -hl);
    const mid = (r + lf + b + f) / 4;
    this.object.position.set(x, Math.max(mid, ground(x, z)), z);
    this.object.rotation.set(-Math.atan2(b - f, 2 * hl), yaw, Math.atan2(r - lf, 2 * hw), 'YXZ');
  }
  remove() { this.kit.drop(this); }

    ride(v: Vehicle, mode: 'carry' | 'mount', how: MountOpts = {}) {
    this.car = v; this.mode = mode; this.how = how;
    v.object.add(this.object);
    if (mode === 'mount') this.place();
    else if (this.holder.children.length) cloak(v);
  }
    end() {
    this.gone = true;
    if (this.car && this.mode === 'carry') cloak(this.car, false);
    this.object.removeFromParent(); this.holder.clear(); this.shown = null; this.nodes.clear();
    this.done(false);
  }

  private fall() {
    const s = typeof this.spare === 'function' ? this.spare() : this.spare;
    if (s) { this.holder.add(s); if (this.car && this.mode === 'carry') cloak(this.car); }
    this.done(false);
  }

  private limit(node: string): Limit {
    return this.info?.limits?.[node] ?? { axis: node === 'turret' || node === 'steer' ? 'y' : 'x', min: -Infinity, max: Infinity };
  }
  private twist(node: string, a: number) {
    const n = this.nodes.get(node);
    if (!n) return;
    const ax = this.limit(node).axis;
    A.set(+(ax === 'x'), +(ax === 'y'), +(ax === 'z'));
    n.o.quaternion.copy(n.q).multiply(Q.setFromAxisAngle(A, a));
  }
  private apply() {
    for (const [name, n] of this.nodes) {
      if (name.startsWith('pranked')) n.o.visible = this.hurt;
      else if (name.startsWith('state_')) { this.now ??= bare(name); n.o.visible = bare(name) === this.now; }
    }
    for (const [name, a] of this.turns) this.twist(name, a);
    const t = this.nodes.get('topper');
    if (t) {
      const { offset = [0, 0, 0], tilt = [0, 0, 0], hidden = false } = this.pose ?? {};
      t.o.position.copy(t.p).add(P.fromArray(offset));
      t.o.quaternion.copy(t.q).multiply(Q.setFromEuler(E.set(tilt[0], tilt[1], tilt[2])));
      t.o.visible = !hidden;
    }
  }

  private place() {
    const v = this.car!, fits = this.info?.fits, f = fitOn(fits, v, this.how.at, this.how.side === 'right'), h = this.holder;
    this.fitted = v.modelId;
    const a = this.anchor(fits?.anchor ?? 'anchor_mount');
    if (typeof f.scale === 'object') h.scale.fromArray(f.scale); else h.scale.setScalar(f.scale ?? 1);
    h.rotation.set(0, (f.yaw ?? 0) - (a?.yaw ?? 0), 0);
    h.position.fromArray(f.at);
    if (a) h.position.sub(P.copy(a.position).multiply(h.scale).applyQuaternion(h.quaternion));
  }

  step(dt: number, time: number) {
    const v = this.car;
    if (v && (v as { alive?: boolean }).alive === false) { this.remove(); return; }
    const e = this.e;
    if (!e) return;
    const c = e.chain, eye = this.kit.eye, last = c.length - 1;
    let i = this.want;
    if (this.fixed !== undefined) { i = c.findIndex((s) => s.level >= this.fixed!); if (i < 0) i = last; }
    else if (!eye) i = Math.max(i, 0);
    else {
      const d = this.object.getWorldPosition(P).distanceTo(eye);
      if (i < 0) { i = 0; while (i < last && d > c[i].far) i++; this.far = d > c[last].far; }
      else {
        while (i < last && d > c[i].far * (1 + SLACK)) i++;
        while (i > 0 && d < c[i - 1].far * (1 - SLACK)) i--;
        this.far = d > c[last].far * (this.far ? 1 - SLACK : 1 + SLACK);
      }
    }
    this.holder.visible = !this.far;
    if (this.shown) this.kit.touch(c[this.at]);
    if (this.next >= 0) this.kit.touch(c[this.next]);
    if (this.far && this.want >= 0) return;
    if (i !== this.want) { this.want = i; this.pick(); }
    if (!this.shown) return;

    for (const name in this.info!.sway) {
      const s = this.info!.sway[name], n = this.nodes.get(name);
      if (n) n.o.quaternion.copy(n.q).multiply(Q.setFromAxisAngle(A.fromArray(s.axis).normalize(), Math.sin(time * s.hz * Math.PI * 2 + this.phase) * s.deg * Math.PI / 180));
    }
    if (!v) return;
    const { pitch = 0, roll = 0, heave = 0 } = v as { pitch?: number; roll?: number; heave?: number };
    this.object.rotation.set(pitch, 0, roll, 'YXZ');
    const two = v.kind === 'bike' || v.kind === 'scooter';
    this.object.position.y = two ? 0 : heave + LEAN_PIVOT * (1 - Math.cos(pitch) * Math.cos(roll));
    if (this.mode === 'mount') { if (v.modelId !== this.fitted) this.place(); return; }
    const r = this.info!.wheel_radius_m, steer = v.steer ?? 0;
    if (r) this.spin = (this.spin - v.speed * dt / r) % (Math.PI * 2);
    const fork = this.nodes.has('steer');
    if (fork) this.turn('steer', steer);
    if (r) for (const [name, n] of this.nodes) if (name.startsWith('wheel_')) {
      n.o.quaternion.copy(n.q).multiply(Q.setFromEuler(E.set(this.spin, !fork && name.startsWith('wheel_f') ? steer : 0, 0, 'YXZ')));
    }
  }

  private pick() {
    const c = this.e!.chain;
    let i = this.want;
    if (this.pose) while (i > 0 && (c[i].topper === false || c[i].got === null)) i--;
    this.next = -1;
    if (i === this.at && this.shown) return;
    const got = c[i].got;
    if (got) { this.show(i, got); return; }
    if (got === null) { if (!this.shown && !this.holder.children.length) this.fall(); return; }
    this.next = i;
    void this.kit.load(this.e!, c[i]).then(() => { if (!this.gone) this.pick(); });
  }

  private show(i: number, l: Level) {
    this.holder.clear(); this.nodes.clear();
    this.at = i; this.shown = l.root.clone();
    for (const s of this.e!.chain) if (s.until === Infinity) s.until = 0;
    this.kit.touch(this.e!.chain[i]);
    this.shown.traverse((o) => {
      if (o !== this.shown && o.name && !this.nodes.has(o.name)) this.nodes.set(o.name, { o, p: o.position.clone(), q: o.quaternion.clone() });
      if ((this.kit.low || this.info?.flat) && (o as THREE.Mesh).isMesh) o.castShadow = false;
    });
    this.holder.add(this.shown);
    this.apply();
    if (this.mode === 'mount') this.place();
    if (this.mode === 'carry') cloak(this.car!);
    this.done(true);
  }
}

export class ParadeKit {
    eye: THREE.Vector3 | null = null;
    readonly low: boolean;
  private assets: KitAssets | null | undefined; private cap: number;
  private entries = new Map<string, Entry | null>();
  private live = new Set<ParadeModel>();
  private held = new Map<Slot, Entry>();
  private time = 0; private over = false;

  constructor(assets: KitAssets | null | undefined, o: { quality?: Quality } = {}) {
    this.assets = assets; this.cap = CAP[o.quality ?? 'high'] ?? CAP.high; this.low = o.quality === 'low';
  }

  private entry(id: string): Entry | null {
    let e = this.entries.get(id);
    if (e !== undefined) return e;
    const a: AssetEntry | undefined = this.assets?.get?.(id), info = infoOf(a);
    e = null;
    if (a && info) {
      const within = levelWithin(a, this.cap);
      const first = info.kind === 'float' || info.kind === 'vehicle' ? Math.min(within, 1) : within;
      const chain = (a.lods ?? []).filter((l) => l.path && l.level >= first).sort((x, y) => x.level - y.level).map((l) => ({ level: l.level, far: l.max_distance_m ?? Infinity, until: 0 }));
      e = { id, info, chain: chain.length ? chain : [{ level: 0, far: Infinity, until: 0 }] };
    }
    this.entries.set(id, e);
    return e;
  }
  private all() { return (this.assets?.find?.('props', 'parade_kit') ?? []).map((a) => this.entry(a.id)).filter((e): e is Entry => !!e && e.info.kind !== 'held' && !HANDS.has(e.id)); }

  has(id: string) { return !!this.entry(id); }
  info(id: string): ParadeInfo | null { return this.entry(id)?.info ?? null; }
  private line(rival: boolean) { return this.all().filter((e) => e.info.kind === 'float' && !!e.info.rival === rival).sort((a, b) => (a.info.order ?? 1e9) - (b.info.order ?? 1e9) || a.id.localeCompare(b.id)).map((e) => e.id); }
  floats(): string[] { return this.line(false); }
  rivals(): string[] { return this.line(true); }
  replacing(old: string): string | null { return this.all().find((e) => e.info.replaces === old)?.id ?? null; }

  async prepare(ids: Iterable<string>) {
    await Promise.all([...ids].map((id) => {
      const e = this.entry(id), s = e?.chain[0];
      if (!e || !s) return null;
      s.until = Infinity;
      return this.load(e, s);
    }));
  }
  make(id: string, o: MakeOpts = {}): ParadeModel {
    const m = new ParadeModel(this, id, this.over ? null : this.entry(id), o);
    if (this.over) m.end(); else this.live.add(m);
    return m;
  }
  carry(v: Vehicle, id: string, o: MakeOpts = {}): ParadeModel { const m = this.make(id, o); if (!m.gone) m.ride(v, 'carry'); return m; }
  mount(v: Vehicle, id: string, o: MountOpts = {}): ParadeModel { const m = this.make(id, o); if (!m.gone) m.ride(v, 'mount', o); return m; }

  update(dt: number, eye: { x: number; y: number; z: number }) {
    (this.eye ??= new THREE.Vector3()).set(eye.x, eye.y, eye.z);
    this.time += dt;
    for (const m of this.live) m.step(dt, this.time);
    for (const [s, e] of this.held) if (s.got && this.time > s.until) { this.free(e, s); s.load = s.got = undefined; }
  }
  dispose() {
    this.over = true;
    for (const m of [...this.live]) this.drop(m);
    for (const [s, e] of this.held) this.free(e, s);
  }

  private free(e: Entry, s: Slot) {
    this.held.delete(s);
    const use = users.get(this.assets!)!, k = `${e.id}@${s.level}`, n = (use.get(k) ?? 1) - 1;
    if (n > 0) use.set(k, n); else { use.delete(k); void this.assets!.release(e.id, s.level); }
  }
    touch(s: Slot) { s.until = Math.max(s.until, this.time + IDLE); }

    listed(id: string) { return this.assets?.get?.(id)?.hifi?.anchors; }
    drop(m: ParadeModel) { if (this.live.delete(m)) m.end(); }
    load(e: Entry, s: Slot): Promise<Level | null> {
    this.touch(s);
    if (s.load) return s.load;
    if (this.over) return Promise.resolve(null);
    if (!HANDS.has(e.id)) {
      let use = users.get(this.assets!);
      if (!use) users.set(this.assets!, (use = new Map()));
      const k = `${e.id}@${s.level}`;
      use.set(k, (use.get(k) ?? 0) + 1); this.held.set(s, e);
    }
    return (s.load = this.assets!.gltf(e.id, s.level).then((g) => {
      s.got = g && !this.over ? read(g.scene) : null;
      if (s.got) { e.anchors ??= s.got.anchors; s.topper = hasTopper(s.got.root); this.touch(s); }
      return s.got;
    }, () => (s.got = null)));
  }
}

export const paradeKit = (assets: KitAssets | null | undefined, o?: { quality?: Quality }) => new ParadeKit(assets, o);
