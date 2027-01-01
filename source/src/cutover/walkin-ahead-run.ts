
import { doorFix } from '../core/hillclimb/inbind-door.ts';
import { closed, readsClosed, unsent } from '../core/doorrest-ahead.ts';
import type { AheadOrder, AheadRun, AheadView, Haste } from '../core/hillclimb/walkin-ahead-host.ts';
import { asking } from './stall-limit.ts';
import { expect } from '../core/reclaim.ts';
import type { Any } from './api.ts';
import type { Binder } from './walkin-ahead-bind.ts';
import type { DoorShadow } from './walkin-ahead-door.ts';

const MB = 1 << 20;
export const SLICE: Record<Haste, { ms: number; bytes: number; flight: number }> = {
  later: { ms: 2.5, bytes: 4 * MB, flight: 2 },
  soon: { ms: 5, bytes: 12 * MB, flight: 6 },
  now: { ms: 14, bytes: 32 * MB, flight: 12 },
};
const OWED = 24;
const SETTLE = 8000;

interface Item { o: Any; mat: Any; group: Any; own: boolean; waited: boolean;   scout?: boolean }
type Steps = Generator<void, void, void>;

export interface Stage {
  r: Any; scene: Any; camera: Any;
  binder: Binder;
  flight: Set<Promise<unknown>>;
  stats: { draws: number; pipes: number; shadows: number; ms: number; worst: number; failed: number };
  pass?(o: object): void;
}

const under = (o: Any, root: Any) => { while (o && o !== root) o = o.parent; return o === root; };

export class Run implements AheadRun {
  ready = false;
  due = Infinity;
  paused = false;
  sent = 0;
  readonly finished: Promise<void>;
  private end!: () => void;
  private S: Stage;
  readonly root: Any;
  readonly indoors: boolean;
  private todo: Item[] = [];
  private scouts: Item[] = [];
  private scouting = 0;
  private looked = 0;
  private scouted = false;
  private kinds = new Set<string>();
  private casters: Any[] = [];
  private cast = new Set<string>();
  private tail: Item[] = [];
  private steps: Steps | null = null;
  private cur: Item | null = null;
  private pending = new Map<object, number>();
  private listed = new WeakSet<object>();
  private only: Set<string> | null;
  private owing = new Set<Promise<unknown>>();
  private free: () => void;
  private h: Haste = 'soon';
  private debt = 0;
  private spent = 0;
  private done = 0;
  private total = 0;
  private began = performance.now();
  private settling = 0;
  private stopped = false;
  private v!: AheadView;
  private turn = 0;

  constructor(S: Stage, root: Any, o: AheadOrder) {
    this.S = S; this.root = root; this.indoors = !!o.indoors;
    this.only = o.kinds ? new Set() : null;
    this.finished = new Promise((ok) => { this.end = ok; });
    this.free = expect(root);
    for (const m of o.own ?? []) this.add(m, true, true);
    for (const m of o.first) this.add(m, false, true);
    for (const m of o.later ?? []) this.add(m, false, false);
    this.total = this.todo.length;

    if (!this.only && this.todo.length) this.scouted = true;
    if (this.scouted) this.scouts = [...this.todo, ...this.tail].map((it) => ({ ...it, scout: true }));
    if (o.shadows) this.casters = [...o.first, ...(o.later ?? [])].filter((m) => m?.geometry?.attributes?.position && m.material && !Array.isArray(m.material));
  }

  get haste() { return this.h; }
  set haste(h: Haste) { if (h !== this.h) { this.h = h; this.S.binder.hurry(this, h); this.S.binder.hurry(this.rest, h === 'now' ? 'soon' : h); } }
  private rest = {};
  get gone() { return this.stopped; }
  get over() { return this.ready && !this.tail.length && !this.steps; }
  get casts() { return this.casters.length > 0 && !this.stopped; }
  get idle() { return this.stopped || (this.over && !this.owing.size) || (this.paused && (this.h !== 'now' || this.ready)); }
  waive() { if (this.ready) return; if (this.cur?.waited) { this.cur.waited = false; } this.tail = [...this.todo.map((it) => ({ ...it, waited: false })), ...this.tail]; this.todo = []; this.scouts = []; this.S.binder.defer(this); this.finish(); }
  waits(m: object) { return this.pending.has(m); }

  more(meshes: readonly Any[], waited = false) {
    if (this.stopped) return;
    const w = waited && !this.ready;
    for (const m of meshes) if (!this.listed.has(m)) this.add(m, false, w);
    this.total = this.done + this.todo.length + (this.cur?.waited ? 1 : 0);
  }

  private add(o: Any, own: boolean, waited: boolean) {
    const g = o?.geometry;
    if (!g?.attributes?.position || o.count === 0 || (g.isInstancedBufferGeometry && !(g.instanceCount > 0)) || o.isBatchedMesh || !o.layers.test(this.S.camera.layers)) return;
    this.listed.add(o);
    const put = (mat: Any, group: Any) => {
      if (!mat?.visible) return;
      (waited ? this.todo : this.tail).push({ o, mat, group, own, waited });
      this.pending.set(o, (this.pending.get(o) ?? 0) + 1);
    };
    if (Array.isArray(o.material)) for (const gr of g.groups) put(o.material[gr.materialIndex ?? 0], gr);
    else put(o.material, null);
  }

  get costly() { return !this.ready && (this.scouts.length > 0 || this.S.flight.size > 0 || this.S.binder.seconds(this) > 0.05 || this.cur?.scout === true); }
  get left(): number | null {
    if (this.ready) return 0;
    const binds = this.S.binder.seconds(this);
    if (!this.todo.length && !this.cur?.waited) return binds;
    const t = (performance.now() - this.began) / 1000;
    if (doorFix.on) {
      const per = SLICE.now.ms * 30, rest = this.spent - this.scouting;
      if (this.scouts.length) return this.looked < this.scouts.length / 3 ? (binds > 0 ? binds : null) : Math.max(binds, ((this.scouting / this.looked) * this.scouts.length * 0.5) / per);
      if (t < 1 || !this.done || this.done < this.total * 0.2) return binds > 0 ? binds : null;
      return Math.max(binds, ((rest / this.done) * this.todo.length) / per);
    }
    if (t < 1 || this.done < this.total * 0.2) return binds > 0 ? binds : null;
    const cpu = ((this.spent / this.done) * this.todo.length) / (SLICE.now.ms * 30);
    return Math.max(binds, cpu);
  }

  private budget(h: Haste) {
    const base = SLICE[h].ms;
    if (h === 'now' || !Number.isFinite(this.due)) return base;
    if (!this.done) return this.due < 4 ? base * 1.6 : base;
    const owed = (this.spent / this.done) * (this.todo.length + (h === 'later' ? this.tail.length : 0));
    return Math.min(SLICE.now.ms, Math.max(base, owed / Math.max(1, this.due * 30)));
  }

  private ended(it: Item) {
    if (it.scout) { this.looked++; return; }
    if (it.waited) this.done++;
    const n = (this.pending.get(it.o) ?? 1) - 1;
    if (n > 0) this.pending.set(it.o, n); else this.pending.delete(it.o);
  }

  private owe(p: Promise<unknown> | null, it: Item) {
    if (!p) return;
    this.pending.set(it.o, (this.pending.get(it.o) ?? 0) + 1);
    const q: Promise<unknown> = p.then(() => {
      this.owing.delete(q);
      const n = (this.pending.get(it.o) ?? 0) - 1;
      if (n > 0) this.pending.set(it.o, n); else this.pending.delete(it.o);
    });
    if (it.waited) this.owing.add(q);
  }

  step(v: AheadView) {
    if (this.idle) return;
    if (!this.ready && !this.todo.length && !this.steps) { this.settle(); return; }
    if (this.over) return;
    const h: Haste = this.ready ? 'later' : this.h, L = SLICE[h], budget = this.budget(h);
    if (this.debt > 0 && h !== 'now' && (h === 'later' || this.due > 4)) { this.debt -= budget; return; }
    const { r, flight } = this.S;
    if (flight.size >= L.flight) return;
    const t0 = performance.now(), mem = r.info?.memory, was = mem?.total ?? 0, lit = v.lights.getLights().slice();
    this.v = v; this.turn++;
    v.lights.setLights(v.lamps);
    r._beginPreCompile({ ...v.state, item: null });
    asking.room = h !== 'later';
    r._nodes.nodeFrame.renderId = ++r.info.calls;
    try {
      do {
        if (!this.steps) {
          const it = (this.ready ? this.tail : this.scouts.length ? this.scouts : this.todo).shift();
          if (!it) break;
          this.cur = it; this.steps = this.one(it);
        }
        let over = true;
        const t1 = this.cur!.scout ? performance.now() : 0;
        try { over = !!this.steps.next().done; } catch (e) {
          if (!this.S.stats.failed++) console.warn('[walkin] skipped a mesh', e);
        }
        if (t1) this.scouting += performance.now() - t1;
        if (over) { this.ended(this.cur!); this.steps = this.cur = null; }
      } while (performance.now() - t0 < budget && flight.size < L.flight && (mem?.total ?? 0) - was < L.bytes);
    } finally {
      asking.room = false;
      r._finishPreCompile();
      v.lights.setLights(lit);
      const took = performance.now() - t0, st = this.S.stats;
      this.sent += Math.max(0, (mem?.total ?? 0) - was);
      this.spent += took; st.ms += took; st.worst = Math.max(st.worst, took);
      this.debt = Math.min(OWED, Math.max(0, took - budget));
    }
    if (!this.ready && !this.todo.length && !this.steps) this.settle();
  }

  settle() {
    if (this.ready || this.todo.length || this.steps) return;
    if (this.owing.size) {
      this.settling ||= performance.now();
      if (performance.now() - this.settling < SETTLE) return;
    }
    this.finish();
  }
  private finish() {
    if (this.ready) return;
    this.ready = true; this.debt = 0; this.end();
  }

  private alive(it: Item) { return (it.own || under(it.o, this.root)) && !!it.o.geometry?.attributes?.position; }

  private *one(it: Item): Steps {
    const { r, scene, camera } = this.S, o = it.o;
    if (!this.alive(it)) return;
    if (!it.group && o.material !== it.mat) it.mat = o.material;
    const mat = it.mat;
    if (!mat?.visible || Array.isArray(mat)) return;
    const passes: { side: Any; pass: Any }[] = [];
    r._handleObjectFunction = (_o: Any, x: Any, _s: Any, _c: Any, _l: Any, _g: Any, _cl: Any, pass: Any) => { passes.push({ side: x.side, pass }); };
    r.renderObject(o, scene, camera, o.geometry, mat, it.group, this.v.lights, this.v.clip, null);
    if (!it.scout) this.S.stats.draws++;
    let whole = passes.length > 0;
    for (const { side, pass } of passes) if (!(yield* this.draw(it, mat, side, pass))) whole = false;
    if (whole && !this.stopped) this.S.pass?.(o);
  }

  private *draw(it: Item, mat: Any, side: Any, pass: Any): Generator<void, boolean, void> {
    const { r, scene, camera, flight, binder } = this.S, o = it.o;
    const sided = <T>(f: () => T): T => { const was = mat.side; mat.side = side; try { return f(); } finally { mat.side = was; } };
    const v = this.v, ro = sided(() => r._objects.get(o, mat, scene, camera, v.lights, v.state.renderContext, v.clip, pass));
    const haste = (): Haste => (it.waited ? this.h : it.scout && this.h !== 'later' ? 'soon' : 'later');
    const bind = () => { if (!this.stopped) this.owe(binder.want(ro, haste(), it.waited ? this : this.rest), it); };
    if (r._bindings.get(ro).initialized && r._pipelines.has(ro)) { if (r._pipelines.isReady(ro)) { bind(); return true; } this.await(ro, it, bind); return false; }
    const only = this.only ?? (it.scout ? this.kinds : null);
    if (only) {
      const kind = `${ro.initialCacheKey}|${side}|${mat.transparent}|${mat.blending}|${mat.blendSrc}|${mat.blendDst}|${mat.depthWrite}|${mat.depthTest}|${mat.colorWrite}|${mat.alphaToCoverage}|${o.matrixWorld.determinant() < 0}`;
      if (only.has(kind)) return false;
      only.add(kind);
    }
    const alive = () => this.alive(it) && (o.material === mat || (Array.isArray(o.material) && o.material.includes(mat))) && (r._objects._renderObjects?.has(ro) ?? true);
    ro.drawRange = o.geometry.drawRange; ro.group = it.group;
    sided(() => r._nodes.updateBefore(ro));
    yield;
    if (!alive()) return false;

    const T = r._textures;
    const turn = this.turn;
    const send = sided(() => { r._geometries.updateForRender(ro); r._nodes.updateForRender(ro); return unsent(T, ro); });
    if (send.some(closed)) return false;
    yield;
    if (!alive()) return false;
    for (const t of send) {
      if (T.has(t)) continue;
      if (closed(t)) return false;
      T.updateTexture(t);
      yield;
      if (!alive()) return false;
    }
    const list: Promise<unknown>[] = [];
    const bound = sided(() => {
      r._nodes.updateBefore(ro);
      if (turn !== this.turn) {
        r._nodes.updateForRender(ro);
        if (readsClosed(T, ro)) return false;
      }
      r._bindings.updateForRender(ro);
      r._pipelines.getForRender(ro, list);
      r._nodes.updateAfter(ro);
      return true;
    });
    if (!bound) return false;
    if (list.length) {
      this.S.stats.pipes += list.length;
      const f: Promise<unknown> = Promise.allSettled(list).finally(() => flight.delete(f));
      flight.add(f);
      this.owe(f.then(bind), it);
      return false;
    }
    if (r._pipelines.isReady(ro)) { bind(); return true; }
    this.await(ro, it, bind);
    return false;
  }

  private await(ro: Any, it: Item, bind: () => void) {
    const { r, flight } = this.S;
    if (!flight.size) return;
    this.owe(Promise.allSettled([...flight]).then(() => { if (r._pipelines.has(ro) && r._pipelines.isReady(ro)) bind(); }), it);
  }

  shade(v: DoorShadow) {
    const { r, scene, flight, binder } = this.S, t0 = performance.now(), lit = v.lights.getLights().slice(), over = scene.overrideMaterial;
    const haste: Haste = this.ready ? 'later' : this.h;
    v.lights.setLights(v.lamps); scene.overrideMaterial = v.override;
    r._beginPreCompile({ ...v.state, item: null });
    r._nodes.nodeFrame.renderId = ++r.info.calls;
    r._handleObjectFunction = (o: Any, mat: Any, s: Any, cam: Any, l: Any, group: Any, clip: Any, pass: Any) => {
      const ro = r._objects.get(o, mat, s, cam, l, r._currentRenderContext, clip, pass);
      const kind = `${ro.initialCacheKey}|${mat.side}|${o.matrixWorld.determinant() < 0}`;
      if (this.cast.has(kind)) return;
      this.cast.add(kind);
      const bind = () => { if (!this.stopped && r._pipelines.has(ro) && r._pipelines.isReady(ro)) binder.want(ro, haste, this); };
      if (r._bindings.get(ro).initialized && r._pipelines.has(ro)) { bind(); return; }
      ro.drawRange = o.geometry.drawRange; ro.group = group;
      const list: Promise<unknown>[] = [];
      r._nodes.updateBefore(ro); r._geometries.updateForRender(ro); r._nodes.updateForRender(ro); r._bindings.updateForRender(ro);
      r._pipelines.getForRender(ro, list);
      r._nodes.updateAfter(ro);
      this.S.stats.shadows++;
      if (!list.length) { bind(); return; }
      const f: Promise<unknown> = Promise.allSettled(list).finally(() => flight.delete(f));
      flight.add(f); void f.then(bind);
    };
    asking.room = haste !== 'later';
    try {
      while (this.casters.length && performance.now() - t0 < 2 && flight.size < SLICE.now.flight) {
        const m = this.casters.shift();
        if (!m.castShadow || !m.material?.visible || !under(m, this.root)) continue;
        try {
          m.onBeforeShadow(r, m, v.camera, v.camera, m.geometry, v.override, null);
          try { r.renderObject(m, scene, v.camera, m.geometry, m.material, null, v.lights, v.clip, null); } finally { m.onAfterShadow(r, m, v.camera, v.camera, m.geometry, v.override, null); }
        } catch (e) { if (!this.S.stats.failed++) console.warn('[walkin] skipped a shadow caster', e); }
      }
    } finally {
      asking.room = false;
      r._finishPreCompile();
      scene.overrideMaterial = over; v.lights.setLights(lit);
    }
  }

  stop() {
    this.stopped = true; this.todo = []; this.scouts = []; this.casters = []; this.tail = []; this.steps = this.cur = null;
    this.S.binder.drop(this); this.S.binder.drop(this.rest); this.pending.clear(); this.owing.clear();
    this.finish();
  }
  release() { this.stop(); this.free(); }
}
