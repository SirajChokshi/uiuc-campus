

import type * as THREE from 'three/webgpu';
import type { Pacing } from '../core/pipelines.ts';
import { hushMesh, unhush } from '../core/popin/cost-ready.ts';
import { layoutOf } from '../modules/vehicles/popin/kin.ts';
import type { Any } from './api.ts';

export const PATIENCE = 60;
export const PATIENCE_ALONE = 20;
export const UNSEEN = 3;
export const FIRST = 8;
const FLIGHT = 32;

interface Wait { next: THREE.Object3D; was: THREE.Object3D | null; alive: () => boolean; born: number; met: number; asked: number; meshes: THREE.Mesh[]; done: number; began: boolean }

const meshesOf = (g: THREE.Object3D) => g.children.filter((o): o is THREE.Mesh => !!(o as THREE.Mesh).isMesh);
const draws = (m: THREE.Mesh) => m.visible && (m.material as THREE.Material).visible !== false;
const seen = (m: THREE.Mesh) => draws(m) && (m.material as THREE.Material).colorWrite !== false && !(m.castShadow && !m.receiveShadow);

const soft = (m: THREE.Mesh) => m.geometry.userData.surf === 'hair' && (m.material as THREE.Material).transparent && !m.geometry.userData.fringe;

export class WholeBody {
  readonly stats = { held: 0, frames: 0, swapped: 0, gaveUp: 0, ahead: 0, inherited: 0 };
  private pace: Pacing & Any;
  private waits = new Map<object, Wait>();
  private show: (this: Any, g: THREE.Object3D | undefined) => void;
  private mine = new WeakSet<object>();
  private tried = new WeakSet<object>();
  private known = new WeakMap<object, Set<string>>();
  private learning = new Map<THREE.Object3D, object>();
  private learnt = new WeakMap<object, number>();
  private warming = new Map<THREE.Mesh, number>();
  private warmed = new WeakSet<object>();
  private frame = -1;
  private sent = 0;
  private owed = false;
  private owedNext = false;
  readied: (o: THREE.Object3D) => boolean = () => false;

  constructor(pace: Pacing, proto: Any) {
    this.pace = pace;
    const self = this, show = (this.show = proto.show), hide = proto.hide, clear = proto.clear, dispose = proto.dispose;
    proto.show = function (g: THREE.Object3D | undefined) {
      if (!g) return show.call(this, g);
      if (!self.pace.pacing) {
        self.drop(this);
        if (this.hero) self.learning.set(g, this);
        return show.call(this, g);
      }
      if (this.hero) {
        if (this.shown) self.inherit(this, this.shown);
        if (g !== this.shown) self.inherit(this, g);
      }
      if (!self.waits.has(this) && g === this.shown && (!this.hero || self.tried.has(g))) return show.call(this, g);
      const pick = self.pick(this, g);
      show.call(this, pick);
      self.alone(this, pick);
    };
    const sync = proto.sync;
    if (typeof sync === 'function') proto.sync = function (...a: unknown[]) {
      if (!this.hero || !self.pace.pacing) return sync.apply(this, a);
      if (self.warming.size) for (const m of self.warming.keys()) if (m.parent === this.shown) m.visible = false;
      const r = sync.apply(this, a);
      if (self.warming.size) for (const m of self.warming.keys()) {
        if (m.parent !== this.shown && self.owns(this, m)) m.visible = true;
      }
      if (this.shown) self.warmEdge(this, this.shown);
      return r;
    };
    proto.hide = function () { if (self.waits.size) self.drop(this); return hide.call(this); };
    proto.clear = function () {
      if (self.waits.size) self.drop(this);
      if (self.warming.size) for (const m of self.warming.keys()) if (self.owns(this, m)) { self.cool(m); m.visible = false; }
      if (self.learning.size) for (const [g, c] of self.learning) if (c === this) {
        if (self.pace.pacing && self.ready(g)) self.learn(g);
        self.learning.delete(g);
      }
      return clear.call(this);
    };
    proto.dispose = function () { if (self.waits.size) self.drop(this); return dispose.call(this); };
    pace.follow(() => this.follow());
    const P = Object.getPrototypeOf(pace), wait = P?.wait;
    if (typeof wait === 'function') P.wait = function (ro: Any) { return this === pace ? self.order(ro, wait) : wait.call(this, ro); };
  }

  private ready(g: THREE.Object3D) {
    for (const o of g.children) if ((o as THREE.Mesh).isMesh && draws(o as THREE.Mesh) && !this.pace.drew(o)) return false;
    return true;
  }

  private learn(g: THREE.Object3D) {
    for (const o of g.children) {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !this.pace.drew(m)) continue;
      let k = this.known.get(m.material);
      if (!k) this.known.set(m.material, (k = new Set()));
      k.add(layoutOf(m.geometry));
    }
  }

  private kin(m: THREE.Mesh) { return !!this.known.get(m.material)?.has(layoutOf(m.geometry)); }

  private teach() {
    for (const [g, c] of this.learning) {
      if (this.waits.get(c)?.next === g || !this.ready(g)) continue;
      this.learn(g);
      if (g.children.every((o) => !(o as THREE.Mesh).isMesh || this.pace.drew(o))) {
        this.learnt.set(g, g.children.length);
        this.learning.delete(g);
      }
    }
  }

  private inherit(c: Any, g: THREE.Object3D) {
    if (this.learnt.get(g) === g.children.length) return;
    this.learning.set(g, c);
    this.teach();
    if (!this.learning.has(g)) return;
    const meshes = meshesOf(g);
    let all = true;
    for (const m of meshes) {
      if (this.pace.drew(m) || this.kin(m)) continue;
      if (draws(m)) return;
      all = false;
    }
    for (const m of meshes) {
      if (this.pace.drew(m) || !this.kin(m)) continue;
      this.pace.pass(m);
      this.stats.inherited++;
    }
    this.learn(g);
    if (all) {
      this.learnt.set(g, g.children.length);
      this.learning.delete(g);
    }
    const w = this.waits.get(c);
    if (w && !w.was && w.next === g) { this.stats.swapped++; this.drop(c); }
  }

  private warmEdge(c: Any, g: THREE.Object3D) {
    const w = this.waits.get(c);
    for (const o of g.children) {
      const m = o as THREE.Mesh;
      if (!m.isMesh || !soft(m)) continue;
      const n = this.warming.get(m);
      if (n !== undefined) {
        if (m.visible) this.cool(m);
        else m.visible = true;
        continue;
      }
      if (m.visible || this.warmed.has(m) || this.pace.drew(m) || this.kin(m)) continue;
      if (w) {
        if (!w.was && w.next === g) m.visible = true;
        continue;
      }
      this.warmed.add(m);
      this.warming.set(m, 0);
      this.mine.add(m);
      hushMesh(m);
      m.castShadow = false;
      m.visible = true;
    }
  }

  private owns(c: Any, m: THREE.Mesh) {
    for (const g of c.groups.values()) if (m.parent === g) return true;
    return false;
  }

  private cool(m: THREE.Mesh) {
    this.warming.delete(m);
    unhush(m);
  }

  private pick(c: Any, g: THREE.Object3D): THREE.Object3D {
    const was: THREE.Object3D | undefined = c.shown;
    if (c.hero && !this.ready(g)) for (const o of g.children) this.mine.add(o);
    const w = this.waits.get(c);
    if (w) {
      if (w.was === null && g === w.next) { w.asked = this.pace.frames; return g; }
      if (g === w.was || w.was !== was || c.full || !c.holder.visible || !w.alive()) { this.drop(c); return g; }
      if (g !== w.next) this.drop(c);
      else {
        w.asked = this.pace.frames;
        if (this.ready(g)) { this.stats.swapped++; this.tried.add(g); this.drop(c); return g; }
        if (w.asked - w.born > PATIENCE || w.asked - w.met > UNSEEN) { this.stats.gaveUp++; this.tried.add(g); this.drop(c); return g; }
        this.stats.frames++;
        return was!;
      }
    }
    if (!was || g === was || c.full || !c.holder.visible || this.ready(g) || !this.ready(was)) return g;
    const alive = this.alive(c, was);
    if (!alive()) return g;
    this.hold(c, g, was, alive);
    c.holder.add(g);
    g.updateMatrixWorld(true);
    return was;
  }

  private alone(c: Any, g: THREE.Object3D) {
    if (!c.hero || this.tried.has(g) || this.waits.has(c)) return;
    this.tried.add(g);
    const meshes = meshesOf(g).filter(seen);
    if (meshes.length < 2 || meshes.some((m) => this.pace.drew(m)) || meshes.every((m) => this.readied(m))) return;
    this.hold(c, g, null, () => true);
  }

  private hold(c: Any, g: THREE.Object3D, was: THREE.Object3D | null, alive: () => boolean) {
    const meshes = meshesOf(g), now = this.pace.frames;
    if (this.warming.size) for (const m of meshes) if (this.warming.has(m)) { this.cool(m); m.visible = false; this.warmed.delete(m); }
    for (const m of meshes) { hushMesh(m); m.castShadow = false; }
    this.waits.set(c, { next: g, was, alive, born: now, met: now, asked: now, meshes, done: 0, began: !!was });
    this.stats.held++;
  }

  private alive(c: Any, was: THREE.Object3D) {
    for (const [level, g] of c.groups as Map<number, THREE.Object3D>) {
      if (g !== was) continue;
      const model = c.m.model, pieces = model?.lods.get(level);
      return () => !!pieces && c.m.model === model && model.lods.get(level) === pieces && c.groups.get(level) === was;
    }
    return () => (c.bands as THREE.Object3D[]).includes(was);
  }

  private drop(c: Any) {
    const w = this.waits.get(c);
    if (!w) return;
    this.waits.delete(c);
    if (w.was) w.next.removeFromParent();
    for (const m of w.meshes) unhush(m);
  }

  private follow() {
    for (const [m, n] of this.warming) {
      if (this.pace.drew(m) || n >= PATIENCE_ALONE) { this.cool(m); m.visible = false; }
      else this.warming.set(m, n + 1);
    }
    if (!this.waits.size) { this.share(); return; }
    const now = this.pace.frames;
    for (const [c, w] of this.waits) {
      let done = 0, met = false;
      for (const m of w.meshes) if (this.pace.drew(m)) done++; else if (this.pace.waited(m)) met = true;
      if (met || done !== w.done) { w.done = done; w.met = now; w.began = true; }
      if (this.ready(w.next)) {
        this.stats.swapped++;
        this.take(c, w);
      } else if (!w.was) {
        if (!w.began) { w.born = now; if (w.meshes.every((m) => !seen(m) || this.readied(m))) this.drop(c); }
        else if (now - w.born > PATIENCE_ALONE || now - w.met > UNSEEN) { this.stats.gaveUp++; this.drop(c); }
      } else if (now - w.asked > UNSEEN || now - w.born > PATIENCE) {
        this.stats.gaveUp++;
        this.take(c, w);
      }
    }
    this.share();
  }

  private share() {
    if (!this.learning.size || !this.pace.pacing) return;
    this.teach();
    for (const [g, c] of this.learning) this.inherit(c, g);
  }

  private take(c: Any, w: Wait) {
    if (w.was && !w.was.visible) return;
    this.drop(c);
    if (w.was && c.shown === w.was) { this.tried.add(w.next); this.show.call(c, w.next); }
  }

  private order(ro: Any, wait: (ro: Any) => boolean): boolean {
    const p = this.pace;
    if (p.frames !== this.frame) { this.frame = p.frames; this.sent = 0; this.owed = this.owedNext; this.owedNext = false; }
    const pipes = p.r._pipelines;
    if (!this.mine.has(ro.object)) {
      if (this.owed && !this.sent && !(pipes.has(ro) && pipes.get(ro).pipeline)) { p.deferred++; return true; }
      return wait.call(p, ro);
    }
    if (pipes.has(ro) && pipes.get(ro).pipeline) return false;
    if (this.readied(ro.object)) return false;
    if (p.flight >= FLIGHT || (this.sent > 0 && p.spent > FIRST)) { this.owedNext = true; p.deferred++; return true; }
    this.sent++; this.owed = false;
    this.stats.ahead++;
    return false;
  }
}
