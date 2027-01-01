
import * as THREE from 'three/webgpu';
import { outlook } from '../../../core/outlook.ts';
import { SparedSkins } from '../hillclimb/green-skins.ts';
import { scenery } from '../../../core/hillclimb/walkin-street.ts';
import { CullSlack } from '../popin/cull-slack.ts';
import { fitInside } from './prop-outlook.ts';
import type { AssetEntry } from '../../../core/assets.ts';
import { estimate, isHifi, textureBytes, type Chain, type Derived, type Level as Link, type Stream } from '../../../core/stream.ts';
import { ShadowSoup, farCascade, join, simplify, type Inst, type Piece, type Proxy, type Shape } from '../bake.ts';
import type { SignQuad } from '../build-props.ts';
import type { FarProps, Lamps } from '../merged.ts';
import { alwaysLit, blankFace, marksOf, unlisted } from '../models.ts';
import { sheetLevel } from '../rendering/sheeting.ts';
import { ReachGrid } from '../reach-grid.ts';
import { Grid, clamp } from '../util.ts';
import { KNOWN } from './proprender-known.ts';
import { frozenSpray, placeFountain } from './water-pool-spray.ts';
import { Holding, boundsOf, collect, geometryFor, mapsOf, proxyOf, swatched, type Found, type Mat, type Part } from './proprender-mesh.ts';
import { BUDGETS, MERGE_TRIS, fitView, planLevels, soonOf, startupOf, texBytes, type Budget, type Choice, type Level, type Rung } from './proprender-plan.ts';

type Marks = Found['marks'];
type Gate = { node: string; axis: [number, number, number]; open_angle_rad: number };
type Light = { x: number; y: number; z: number; color?: string; power?: number; range?: number };
export interface Slots<O extends Inst> { until: number; meshes: THREE.InstancedMesh[]; far?: Piece[]; lens?: Piece[]; toned?: boolean; list: O[]; was: O[] }
export interface Shell<O extends Inst> {
  lods: Slots<O>[]; radius: number; size: number; near?: Proxy; coarse?: Proxy; lamps: Piece[]; tall?: boolean;
  face?: { c: THREE.Vector3; s: THREE.Vector3 }; anchors: Map<string, number[]>; yaws: Map<string, number>;
  stream?: Streamed<O>; part?: number;
}
export interface Host {
  far: FarProps; lamps: Lamps; group: THREE.Object3D; shadows: boolean;
  mesh(g: THREE.BufferGeometry, m: THREE.Material, n: number, name: string, toned?: boolean): THREE.InstancedMesh;
}
type Copy = { was?: number; away?: boolean };
type Batch<O extends Inst> = Pick<Slots<O>, 'meshes' | 'far' | 'lens' | 'toned'> & { lamps: Piece[]; own: Mat[] };

interface Made<O extends Inst> { held: Holding; bytes: number; glow: { m: Mat; base: number; always: boolean }[]; batches: Batch<O>[] }
interface Step<O extends Inst> extends Rung { i: number; plan: Level; made?: Made<O> }

const merges = (m: { lone: boolean; radius: number; steps: unknown[] }, i: number, tris: number) => !m.lone && m.steps.length > 1 && i === m.steps.length - 1 && m.radius > 60 && tris <= MERGE_TRIS;
const LIVE = /^signal_(red|yellow|green|walk|stop|rrfb_[lr])$/;
const DENSE = 30_000;
const MARGIN = 2, SPREAD = 0.08;

export class Streamed<O extends Inst> {
  steps: Step<O>[] = [];
  shells: Shell<O>[] = [];
  copies: O[] = [];
  chain?: Chain;
  e: AssetEntry;
  known: boolean;
  told = false;
  late: [Shell<O>, (p: Shell<O>) => void][] = [];
  cut: number; dressed: boolean;
  shared: boolean;
  lone: boolean;
  worn: Mat[] = [];
  cx = 0; cy: number; cz = 0; r: number;
  exact?: Proxy; shaded = -1;
  constructor(e: AssetEntry, cut: number, dressed: boolean, known: boolean) {
    const s = e.scale?.size_m ?? [1, 1, 1];
    this.e = e; this.cut = cut; this.dressed = dressed; this.known = known; this.shared = !isHifi(e);
    const spots = e.extra?.placements as unknown[] | undefined;
    this.lone = Array.isArray(spots) && spots.length < 4 && (e.lods?.at(-1)?.max_distance_m ?? 0) < 1500;
    this.r = Math.max(0.2, Math.hypot(...s) / 2); this.cy = s[1] / 2;
  }
  get radius() { return this.shells[0].radius; }
}

const USED = /^anchor_(seat|use|view|water|light|wire|street_sign)/;

export function describeEarly(e: AssetEntry): { known: boolean; marks: Marks; face?: { c: THREE.Vector3; s: THREE.Vector3 } } {
  const k = KNOWN[e.id], marks: Marks = new Map(), listed = marksOf(e), given = e.hifi as { anchors?: Record<string, [number, number, number, number]> } | undefined;
  const box = (f: number[]) => ({ c: new THREE.Vector3(f[0], f[1], f[2]), s: new THREE.Vector3(f[3], f[4], f[5]) });
  const valid = !!k && !isHifi(e) && k.t === (e.lods?.[0]?.triangles ?? 0);
  if (valid) for (const [n, v] of Object.entries(k.a ?? {})) marks.set(n, [v[0], v[1], v[2], v[3] ?? 0]);
  for (const [n, v] of Object.entries(given?.anchors ?? {})) marks.set(n, v);
  for (const [n, m] of listed) if (!marks.has(n)) marks.set(n, [...m.at, m.yaw ?? 0]);
  const sf = e.extra?.sign_face as { center?: number[]; size_m?: number[] } | undefined;
  const face = valid && k.f ? box(k.f) : sf?.center?.length === 3 && (sf.size_m?.length ?? 0) >= 2 ? box([...sf.center, sf.size_m![0], sf.size_m![1], sf.size_m![2] ?? 0]) : undefined;
  const whole = !!given || (!!e.nodes?.length && !e.nodes.some((n) => USED.test(n) && unlisted(listed, n)));
  return { known: valid || (whole && (!blankFace(e) || !!face)), marks, face };
}

function fillMarks<O extends Inst>(p: Shell<O>, marks: Marks, face?: Shell<O>['face']) {
  for (const [n, [x, y, z, yaw]] of marks) if (!p.anchors.has(n)) { p.anchors.set(n, [x, y, z]); p.yaws.set(n, yaw); }
  p.face ??= face;
}

export class Streamer<O extends Inst & Copy & { p: Shell<O> }> {
  B: Budget;
  models: Streamed<O>[] = [];
  onSigns?: (q: SignQuad[]) => void;
  onLight?: (l: Light) => void;
  relight?: (it: object) => void;
  onShow?: () => void;
  dirty = false;
  flowing = true;
  exact = new Set<O>();
  stats = { models: 0, levels: 0, loading: 0, textureMB: 0, geometryMB: 0, triangles: 0, draws: 0, factor: 1, loaded: 0, released: 0 };

  private stream: Stream;
  private host!: Host;
  private scale = 1;
  private grid = new Grid<O>(48);
  private sky: O[] = [];
  private reach = 0;
  private banded: ReachGrid<O> | null = null;
  private factor = 1; private night = 0; private recast = false;
  private picks: (Choice & { o: O })[] = [];
  private cam = new THREE.Vector3(); private seen = false;
  private frustum = new THREE.Frustum(); private ball = new THREE.Sphere();
  private zoom = 1;
  private slack = new CullSlack(MARGIN, SPREAD); private eye?: THREE.Camera;
  private soup?: ShadowSoup;
  private swatches?: Swatches;
  private spared = new SparedSkins();
  private holds: ((on: boolean) => void)[] = [];

  constructor(stream: Stream, anisotropy = 16) {
    this.stream = stream; this.B = { ...(BUDGETS[stream.quality] ?? BUDGETS.high) };
    this.B.anisotropy = Math.min(this.B.anisotropy, anisotropy);
    const plan = stream.planner, settle = plan.settle.bind(plan);
    plan.settle = async (x, z, ms, mode) => {
      if (mode !== 'coarse') return settle(x, z, ms, mode);
      for (const h of this.holds) h(true);
      await settle(x, z, ms, mode);
      for (const h of this.holds) h(false);
    };
    outlook.follow.add(scenery('props', () => { this.dirty = true; }));
  }
  get tight() { return this.seen; }
  arrived() { const a = this.recast; this.recast = false; return a; }

  open(host: Host, scale: number) {
    this.host = host; this.scale = scale;
    host.far.open(scale); host.lamps.open(host.group);
    host.group.userData.props = this;
    if (host.shadows && this.B.shadow) {
      this.soup = new ShadowSoup('world.shadow_exact', (c) => !farCascade(c));
      host.group.add(this.soup.mesh);
    }
  }

  add(e: AssetEntry, shells: Shell<O>[], o: { cut: number; dressed: boolean; tall: boolean; horizon: number }) {
    const early = describeEarly(e), m = new Streamed<O>(e, o.cut, o.dressed, early.known);
    const plan = planLevels(e, this.scale, this.B), end = plan[plan.length - 1];
    if (o.tall) end.until = Math.min(end.until, Math.max(o.horizon, (plan[plan.length - 2]?.until ?? 0) + 1));
    m.shells = shells;
    m.steps = plan.map((l, i) => ({ i, plan: l, until: l.until, tris: l.tris, draws: 1 }));
    shells.forEach((p, k) => {
      p.stream = m; p.part = k; p.radius = end.until; p.tall = o.tall || undefined;
      p.lods = plan.map((l) => ({ until: l.until, meshes: [], list: [], was: [] }));
    });
    for (const s of m.steps) if (merges(m, s.i, s.tris)) s.draws = 0;
    fillMarks(shells[0], early.marks, early.face);
    if (shells[1]) shells[1].face = early.face;
    this.models.push(m);
    return m;
  }

  whenKnown(p: Shell<O>, f: (p: Shell<O>) => void) {
    const m = p.stream;
    if (!m || m.known || m.told) f(p); else m.late.push([p, f]);
  }

  async probe(p: Shell<O>) {
    const m = p.stream!;
    if (m.known) return;
    const l = await this.stream.model(m.e.id, m.steps[m.steps.length - 1].plan.level);
    if (!l) return;
    fillMarks(m.shells[0], collect(l.value!.scene).marks);
    l.release();
  }

  place(o: O) {
    o.p.stream!.copies.push(o);
    if (this.flowing) placeFountain(this, o, o.p.stream!);
    if (o.p.tall) this.sky.push(o); else { this.grid.add(o, o.x, o.z); this.banded = null; this.reach = Math.max(this.reach, o.p.radius); }
  }

  attach() {
    this.models.forEach((m, n) => {
      if (!m.copies.length || m.chain) return;
      const e = m.e, tag = `world:${e.id}:${n}`, count = m.steps.length, site = Array.isArray(e.extra?.placements);
      const start = startupOf(m.steps.map((s) => s.plan), site, isHifi(e));
      const stretch = Math.max(...m.copies.slice(0, 50).map((o) => clamp(Math.max(o.sx, o.sy), 1, 2)));
      const together = m.copies.length > 1 || !!e.extra?.signal || m.steps[0].tris > DENSE;
      const hifi = !m.shared && !!e.hifi;
      let reach = 0;
      const levels: Link<Made<O>>[] = m.steps.map((s, i) => {
        const guess = estimate(e, s.plan.level, hifi ? (site ? 2048 : 1024) : 512);
        const est = { geometry: guess.geometry, texture: s.draws === 0 ? 0 : Math.min(guess.texture, this.limit(i), 6 * texBytes(s.plan.cap, s.plan.cap)) };
        reach = Math.max(reach + 1, i === count - 1 ? s.until + 16 : s.until * 1.08 * stretch + 4);
        const resource = this.stream.content.derive<Made<O>>(`${tag}:${i}`, e.id, s.plan.level, (g) => this.build(m, s, g.scene), {
          group: 'props', estimate: est, stack: m.shared ? { key: tag, rank: i } : undefined, onGpu: true,
        });
        return { reach, resource, startup: i === start && i < count - 1 };
      });
      const common = { at: m.copies.map((o) => [o.x, o.z] as const), radius: m.r * 0.5, together, weight: Math.min(2, 0.8 + m.shells[0].size / 8) };
      const show = (shown: ReadonlyMap<number, Made<O>>) => this.show(m, shown);
      const soon = soonOf(e.scale?.size_m ?? [1, 1, 1], this.scale);
      if (this.stream.memory.immediate || m.shells[0].tall || soon > reach * 0.8) m.chain = this.stream.add<Made<O>>({ ...common, levels, show });
      else {
        let main: ReadonlyMap<number, Made<O>> = new Map(), first: ReadonlyMap<number, Made<O>> = new Map(), hold: Chain | undefined;
        const early = (together ? levels.slice(start) : [levels[start]]).map((l, j, all) => ({ reach: soon - (all.length - 1 - j), resource: l.resource, startup: j === 0 }));
        const both = () => show(first.size ? new Map([...first, ...main]) : main);
        this.holds.push((on) => {
          if (on && !hold && !main.size) hold = this.stream.add<Made<O>>({ ...common, levels: early, show: (v) => { first = new Map([...v].map(([i, q]) => [i + start, q])); both(); } });
          else if (!on && hold?.target === -1) { hold.remove(); hold = undefined; }
        });
        m.chain = this.stream.add<Made<O>>({
          ...common, levels: [...levels, { reach: reach + 1, resource: null }],
          show: (v) => {
            main = v;
            const done = main.size ? hold : undefined;
            if (done) { hold = undefined; first = new Map(); }
            both();
            done?.remove();
          },
        });
      }
      m.copies = [];
    });
  }
  private limit(i: number) { return this.B.perLevel / (i ? 2 : 1); }

  private show(m: Streamed<O>, shown: ReadonlyMap<number, Made<O>>) {
    for (const s of m.steps) {
      const made = shown.get(s.i);
      if (made === s.made) continue;
      m.shells.forEach((p, k) => {
        const b = p.lods[s.i], old = s.made?.batches[k], now = made?.batches[k];
        if (old) {
          old.meshes = b.meshes;
          for (const im of b.meshes) { im.removeFromParent(); im.visible = false; im.count = 0; }
          if (old.lamps.length) p.lamps = [];
        }
        Object.assign(b, { meshes: now?.meshes ?? [], far: now?.far, lens: now?.lens, toned: now?.toned, list: [], was: [] });
        if (now) {
          for (const im of now.meshes) this.host.group.add(im);
          if (now.lamps.length) p.lamps = now.lamps;
        }
      });
      s.made = made;
      if (made) { s.draws = made.batches[0].meshes.length; this.light(made); }
    }
    if (m.shared) this.reskin(m);
    this.dirty = this.recast = true;
    this.onShow?.();
  }

  private reskin(m: Streamed<O>) {
    const skin = new Map<string, Mat>(), on = new Set<Mat>();
    for (const s of m.steps) s.made?.batches.forEach((b, k) => b.own.forEach((own, j) => {
      if (own.name && !skin.has(own.name)) skin.set(own.name, own);
      const mat = skin.get(own.name) ?? own;
      m.shells[k].lods[s.i].meshes[j].material = mat;
      on.add(mat);
    }));
    for (const q of on) this.spared.wear(q);
    for (const q of m.worn) if (!on.has(q)) this.spared.drop(q);
    m.worn = [...on];
  }

  private async build(m: Streamed<O>, s: Step<O>, root: THREE.Object3D): Promise<Derived<Made<O>>> {
    const e = m.e, H = this.host, end = m.steps.length - 1, last = s.i === end;
    const look = (cut: number) => collect(root, { gate: e.extra?.gate_arm as Gate | undefined, cut, flat: m.shared, hide: !this.flowing && typeof e.extra?.water_node === 'string' ? e.extra.water_node : undefined });
    const info = ((e.extra?.lights as unknown[] | undefined)?.[0] ?? e.extra?.light) as { on_intensity?: number } | undefined;
    const power = (e.extra?.signal as { on_intensity?: number } | undefined)?.on_intensity, blank = blankFace(e) ?? [];
    const glowOf = (q: Mat) => (!q.name?.startsWith('emissive_') || !q.emissive ? 0 : alwaysLit(e, q.name) ? 2 : 1);
    const whole = look(0), held = new Holding(), layered = new Map<Mat, Mat>(), lamps: Piece[] = [];
    const made: Made<O> = { held, bytes: 0, glow: [], batches: [] };
    let face: Shell<O>['face'], merge = merges(m, s.i, whole.tris);
    const layer = (q: Mat, p: Part, glow: number) => this.layer(layered, q, p, glow);
    for (let k = 0; k < m.shells.length; k++) {
      const found = k ? look(m.cut) : whole, parts: [Mat, Part][] = [], b: Batch<O> = { meshes: [], lamps: [], own: [] };
      for (const [q, p] of found.parts) {
        if (blank.includes(q.name)) {
          const box = boundsOf([p]);
          face ??= { c: box.getCenter(new THREE.Vector3()), s: box.getSize(new THREE.Vector3()) };
        } else if (LIVE.test(q.name)) {
          const l = last ? H.lamps.piece(p, q, power) : null;
          if (l) { b.lamps.push(l); lamps.push(l); }
        } else if (!frozenSpray(e.id, q.name)) parts.push([q, p]);
      }
      if (!k) s.tris = found.tris;
      if (merge) {
        const f = parts.map(([q, p]) => layer(q, p, glowOf(q)));
        if (f.every(Boolean)) b.far = f as Piece[];
        else { merge = false; for (const key of layered.values()) H.far.drop(key); layered.clear(); }
      }
      if (!b.far) {
        b.toned = m.dressed || undefined;
        const own = new Map<Mat, Part>();
        for (const [q, p] of parts) {
          const lens = m.dressed && glowOf(q) === 1 ? layer(q, p, 1) : null;
          if (lens) (b.lens ??= []).push(lens); else own.set(q, p);
        }
        b.own = await held.dress([...own.keys()], (q) => own.get(q)!, { cap: s.plan.cap, limit: this.limit(s.i), anisotropy: this.B.anisotropy });
        [...own.values()].forEach((p, j) => {
          const mat = b.own[j], gl = glowOf(mat);
          if (mat.name.startsWith('signal_')) mat.emissiveIntensity = 0;
          if (gl) made.glow.push({ m: mat, base: info?.on_intensity ?? (mat.emissiveIntensity || 1), always: gl === 2 });
          const geo = geometryFor(p, mat);
          held.geos.push(geo);
          const im = H.mesh(geo, mat, 8, `world.${e.id}`, b.toned);
          im.removeFromParent();
          b.meshes.push(im);
        });
      }
      sheetLevel(e, b);
      made.batches.push(b);
      if (!k && s.i > m.shaded && (whole.tris <= DENSE || last)) this.shade(m, s.i, parts.filter(([q]) => !q.transparent && !(q.transmission > 0)).map(([, p]) => p), whole);
    }
    if (!m.known && !m.told) {
      fillMarks(m.shells[0], whole.marks, face);
      if (m.shells[1]) m.shells[1].face ??= face;
      m.told = true;
      for (const [q, f] of m.late.splice(0)) f(q);
    }
    made.bytes = [...held.images.values()].reduce((a, t) => a + textureBytes(t), 0);
    this.stats.loaded++;
    return {
      value: made, cost: { geometry: held.geometry + keptBytes(made.batches) }, keepSource: false, onGpu: held.images.values(),
      parts: [...held.images].map(([name, t]) => ({ id: t.source, name, cost: { texture: textureBytes(t), geometry: 0 } })),
      uploads: this.stream.content.parts(held.images.values(), true).uploads,
      free: () => {
        if (s.made === made) this.show(m, new Map(m.steps.filter((q) => q.made && q !== s).map((q) => [q.i, q.made!])));
        for (const b of made.batches) for (const im of b.meshes) im.dispose();
        for (const b of made.batches) for (const q of b.own) this.spared.free(q);
        for (const key of layered.values()) H.far.drop(key);
        for (const l of lamps) H.lamps.drop(l);
        held.dispose();
        this.stats.released++;
      },
    };
  }

  private layer(made: Map<Mat, Mat>, q: Mat, s: Part, glow: number): Piece | null {
    if (q.transmission > 0) return null;
    const far = this.host.far;
    if (s.col && q.vertexColors) {
      if (q.map || q.transparent || glow || !far.live) return null;
      this.swatches ??= new Swatches(far.live);
      return this.swatches.full ? null : this.swatches.piece(s, q);
    }
    let key = made.get(q);
    const fresh = !key;
    key ??= q.clone();
    const p = far.piece(s, key, glow);
    if (p && fresh) {
      for (const [k] of mapsOf(key)) (key as unknown as Record<string, null>)[k] = null;
      made.set(q, key);
    }
    return p;
  }

  private shade(m: Streamed<O>, i: number, body: Shape[], whole: Found) {
    const size = m.e.scale?.size_m ?? [1, 1, 1], big = Math.max(...size), b = boundsOf(whole.parts.values()), p = m.shells[0];
    if (!b.isEmpty()) {
      const c = b.getCenter(new THREE.Vector3());
      m.r = Math.max(0.2, b.getSize(c).length() / 2);
      b.getCenter(c); m.cx = c.x; m.cy = c.y; m.cz = c.z;
    }
    m.shaded = i; this.recast = true;
    if (!this.host.shadows || !body.length || !(size[1] >= 0.6 || (size[1] > 0.25 && big > 6))) return;
    const all = join(body), tris = all.idx.length / 3;
    p.near = simplify(all, Math.max(0.05, big / 45), 240);
    if (size[1] >= 6 || big >= 6) p.coarse = simplify(all, Math.max(0.2, big / 20), 60);
    if (this.soup && tris <= DENSE) m.exact = tris <= 3000 ? proxyOf(body) : simplify(all, Math.max(0.015, big / 120), 3000);
  }

  view(cam: THREE.PerspectiveCamera, f: THREE.Frustum) {
    this.cam.setFromMatrixPosition(cam.matrixWorld); this.frustum.copy(f); this.seen = true;
    this.eye = cam; if (this.slack.spent(cam)) this.dirty = true;
    const z = Math.tan((cam.fov * Math.PI) / 360) / Math.tan(Math.PI / 6), next = z < 0.75 ? Math.max(0.3, z) : 1;
    if (Math.abs(next - this.zoom) > 0.1) { this.zoom = next; this.dirty = true; }
  }

  survey(x: number, z: number, inside: (o: O, ox: number, oz: number) => boolean, lit: (o: O) => void) {
    const picks = this.picks, y = this.cam.y, B = this.B;
    this.dirty = false;
    if (this.eye) this.slack.keep(this.eye, this.frustum);
    let n = 0;
    const consider = (o: O) => {
      const m = o.p.stream!, ox = o.x - x, oz = o.z - z, d = Math.sqrt(ox * ox + oz * oz);
      if (d > m.radius || o.away || !inside(o, ox, oz)) return;
      const k = Math.max(o.sx, o.sy, o.sz ?? 1), lx = m.cx * o.sx, lz = m.cz * (o.sz ?? 1);
      const cx = o.x + lx * o.c + lz * o.s, cy = o.y + m.cy * o.sy, cz = o.z - lx * o.s + lz * o.c;
      if (this.seen) {
        this.ball.center.set(cx, cy, cz);
        this.ball.radius = m.r * k + MARGIN + d * SPREAD;
        if (!this.frustum.intersectsSphere(this.ball) || m.r * k < d * 0.0008) return;
      }
      const p = (picks[n] ??= {} as Choice & { o: O });
      p.d = (Math.max(0, Math.hypot(cx - x, this.seen ? cy - y : 0, cz - z) - m.r * k * 0.5) / clamp(k, 0.6, 2)) * this.zoom;
      p.o = o; p.rungs = m.steps; p.was = o.was ?? -1; p.at = 0;
      n++;
    };
    (this.banded ??= new ReachGrid(this.grid, (o) => o.p.stream!.radius)).each(x, z, this.reach, consider);
    for (const o of this.sky) consider(o);
    picks.length = n;
    if (!fitInside(picks)) this.factor = fitView(picks, B.tris, B.draws, this.factor);
    let tris = 0, draws = 0;
    for (const p of picks) {
      const o = p.o, m = o.p.stream!;
      o.was = p.at;
      const i = stand(m.steps, p.at);
      if (i < 0) continue;
      const b = o.p.lods[i];
      if (!b.list.length) draws += b.meshes.length;
      b.list.push(o); tris += m.steps[i].tris;
      lit(o);
    }
    Object.assign(this.stats, { triangles: tris, draws, factor: this.factor });
  }

  cast(x: number, z: number) {
    this.exact.clear();
    if (!this.soup) return;
    this.soup.reset();
    const near = this.grid.near(x, z, this.B.shadow + 10).concat(this.sky).filter((o) => o.p.stream!.exact && !o.p.part && !o.away)
      .map((o) => ({ o, d: Math.hypot(o.x - x, o.z - z) - o.p.stream!.r })).filter((q) => q.d < this.B.shadow).sort((a, b) => a.d - b.d);
    let left = this.B.shadowTris;
    for (const { o } of near) {
      const px = o.p.stream!.exact!, t = px.idx.length / 3;
      if (t > left) continue;
      left -= t; this.soup.add(px, o); this.exact.add(o);
    }
    this.soup.commit();
  }

  private light(v: Made<O>) { for (const g of v.glow) g.m.emissiveIntensity = g.base * (g.always ? 1 + this.night : this.night); }
  setNight(n: number) { this.night = n; for (const m of this.models) for (const s of m.steps) if (s.made) this.light(s.made); }

  async idle() { await this.stream.memory.settle(); }

  report() {
    let models = 0, levels = 0, tex = 0, geo = 0;
    const seen = new Set<string>();
    for (const m of this.models) {
      let worn = false;
      for (const s of m.steps) if (s.made) {
        if (!worn) models++;
        levels++; geo += s.made.held.geometry;
        if (!m.shared || !worn) for (const [k, t] of s.made.held.images) if (!seen.has(k)) { seen.add(k); tex += textureBytes(t); }
        worn = true;
      }
    }
    return Object.assign(this.stats, { models, levels, loading: this.stream.memory.pending, textureMB: +(tex / 1048576).toFixed(1), geometryMB: +(geo / 1048576).toFixed(1) });
  }
}

const keptBytes = <O extends Inst>(list: Batch<O>[]) => list.reduce((a, b) => a + [...(b.far ?? []), ...b.lamps].reduce((n, p) => n + p.pos.byteLength * 3 + p.idx.byteLength, 0), 0);

function stand(steps: readonly { made?: unknown }[], i: number) {
  for (let k = i; k < steps.length; k++) if (steps[k].made) return k;
  for (let k = i - 1; k >= 0; k--) if (steps[k].made) return k;
  return -1;
}

class Swatches {
  private L: NonNullable<FarProps['live']>;
  private data: Uint8ClampedArray; private n: number; private cells: number; private px: number;
  private of = new Map<number, [number, number]>();
  private i: number;
  full = false;
  constructor(L: NonNullable<FarProps['live']>) {
    this.L = L; this.n = L.tex.image.width; this.px = 8; this.cells = this.n / this.px;
    this.data = new Uint8ClampedArray(this.n * this.n * 4).fill(255);
    this.i = L.take(this.data);
    this.full = this.i < 0;
  }
  piece(s: Part, q: Mat): Piece {
    const before = this.of.size, c = new THREE.Color().copy(q.color).convertLinearToSRGB();
    const shape = swatched(s, (r, g, b) => {
      r *= c.r; g *= c.g; b *= c.b;
      const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
      let uv = this.of.get(key);
      if (uv) return uv;
      const j = Math.min(this.of.size, this.cells * this.cells - 1), cx = j % this.cells, cy = Math.floor(j / this.cells);
      if (j < this.cells * this.cells - 1 || this.of.size <= j) for (let y = 0; y < this.px; y++) for (let x = 0; x < this.px; x++) this.data.set([r, g, b, 255], ((cy * this.px + y) * this.n + cx * this.px + x) * 4);
      if (j >= this.cells * this.cells - 1) this.full = true;
      this.of.set(key, (uv = [(cx + 0.5) / this.cells, (cy + 0.5) / this.cells]));
      return uv;
    });
    if (this.of.size !== before) this.L.set(this.i, this.data);
    return { ...shape, aux: [this.i, q.roughness ?? 0.7, q.metalness ?? 0, 0] };
  }
}
