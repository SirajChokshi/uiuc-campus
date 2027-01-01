import * as THREE from 'three/webgpu';
import { foretold } from '../../hillclimb/walkin-quick-foretold.ts';
import type { N } from '../../tsl.ts';


const PLAIN = 3;
const RECHECK = 12;
const LOOSE = 10;
const OUTSIDE = /^(env|world|buildings|crowd|dressing|decals)([.:]|$)/;

interface Seen { floor: number; at: number; inside: boolean; own: boolean; set: N }

export interface Enclosed {
  roots: THREE.Object3D[];
  holds(x: number, y: number, z: number): boolean;
}

export class Variants {
  readonly stats = { bridged: 0 };
  private r: N;
  private scene: THREE.Scene;
  private camera: THREE.Camera;
  private live: boolean;
  private gpu: boolean;
  private takes: (m: N, own: boolean) => boolean;
  private lists: { outside: N; inside: N } | null = null;
  private floor: Enclosed | null = null;
  private era = 0;
  private frame = 0;
  private shown = false;
  private covered = false;
  private spent = 0;
  private ball = new THREE.Sphere();
  private plain = new WeakSet<object>();
  private unborn: THREE.Object3D | null = null;
  private born = 0;

  constructor(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.Camera, live: boolean, gpu: boolean, takes: (m: N, own: boolean) => boolean) {
    this.r = renderer; this.scene = scene; this.camera = camera; this.live = live; this.gpu = gpu; this.takes = takes;
  }

  attach(lists: { outside: N; inside: N } | null | undefined) {
    if (this.lists) return true;
    const r = this.r, direct = r._renderObjectDirect;
    if (!lists || typeof direct !== 'function' || !r._objects?.get || !r._pipelines?.isReady || !r._nodes?.updateForRender) return false;
    this.lists = lists;
    const self = this;
    foretold.lights = (o, m, lights) => (self.floor !== null && lights === lists.outside && (self.shown || self.covered) && self.willTake(o, m) ? lists.inside : lights);
    r._renderObjectDirect = function (o: N, m: N, s: N, cam: N, lights: N, group: N, clip: N, pass: N) {
      if (self.unborn !== null && cam === self.camera && s.overrideMaterial === null && self.waits(o)) return;
      if (self.floor !== null && lights === lists.outside && cam === self.camera && s === self.scene && s.overrideMaterial === null) {
        if (self.shown || self.covered) {
          const k: Seen = o._room ?? (o._room = { floor: 0, at: 0, inside: false, own: false, set: null });
          if (k.floor !== self.era || (!k.own && self.frame - k.at > RECHECK)) {
            k.set = null;
            self.place(o, k);
          }
          if (k.inside) {
            if (pass === null && k.set === m) lights = lists.inside;
            else if (self.takes(m, k.own) && (!self.live || self.covered || !self.plain.has(o) || self.ready(o, m, group, clip, pass))) {
              lights = lists.inside;
              if (pass === null) k.set = m;
            }
          }
        }
        if (lights === lists.outside && self.live) self.plain.add(o);
      }
      return direct.call(r, o, m, s, cam, lights, group, clip, pass);
    };
    return true;
  }

  withhold(root: THREE.Object3D | null) { this.unborn = root; this.born = performance.now(); }
  private waits(o: N) {
    let top = o;
    while (top.parent && top.parent !== this.scene) top = top.parent;
    return top === this.unborn;
  }
  tick(loading = false) {
    if (this.unborn === null) return;
    if (loading) this.born = performance.now();
    if (!this.unborn.parent || performance.now() - this.born > 3000) this.unborn = null;
  }

  enter(floor: Enclosed | null, covered = false) {
    if (floor) this.unborn = null;
    this.floor = floor; this.era++;
    this.shown = false; this.covered = covered && !!floor;
    if (!floor || !this.live) return;
    this.plain = new WeakSet();
    for (const ro of this.r._objects._renderObjects ?? []) if (ro.lightsNode === this.lists!.outside && this.r._pipelines.isReady(ro)) this.plain.add(ro.object);
  }

  private willTake(o: N, m: N) {
    const k: Seen = o._room ?? (o._room = { floor: 0, at: 0, inside: false, own: false, set: null });
    if (k.floor !== this.era || (!k.own && this.frame - k.at > RECHECK)) { k.set = null; this.place(o, k); }
    return k.inside && this.takes(m, k.own) && (!this.live || this.covered || !this.plain.has(o));
  }

  show(on: boolean) { this.shown = on && !!this.floor; }

  uncover() { this.covered = false; }

  begin() { this.frame++; this.spent = 0; }

  private done(ro: N) {
    const p = this.r._pipelines;
    return p.isReady(ro) || !this.r._objects._renderObjects?.has(ro) || (p.has?.(ro) && !!this.r.backend.get(p.get(ro).pipeline ?? ro).error);
  }

  private place(o: N, s: Seen) {
    const f = this.floor!;
    let root = o;
    s.floor = this.era; s.at = this.frame + (o.id % 4); s.own = s.inside = false;
    for (; root.parent && root.parent !== this.scene; root = root.parent) if (f.roots.includes(root)) s.own = true;
    if (s.own || f.roots.includes(root)) { s.own = s.inside = true; return; }
    if (root._outdoor || root.parent !== this.scene) return;
    if (root.name === 'character') {
      const e = root.matrixWorld.elements;
      s.inside = f.holds(e[12], e[13] + 1, e[14]);
      return;
    }
    const g = o.geometry;
    if (!g || OUTSIDE.test(root.name) || o.isInstancedMesh || g.isInstancedBufferGeometry) return;
    if (o.boundingSphere === null) o.computeBoundingSphere?.();
    else if (!o.boundingSphere && !g.boundingSphere) g.computeBoundingSphere();
    const b: THREE.Sphere | null = o.boundingSphere ?? g.boundingSphere;
    if (!b) return;
    const { center: c, radius } = this.ball.copy(b).applyMatrix4(o.matrixWorld);
    s.inside = radius < LOOSE && f.holds(c.x, c.y, c.z);
  }

  private ready(o: N, m: N, group: N, clip: N, pass: N) {
    const r = this.r, L = this.lists!, at = r._currentRenderContext;
    const ro = r._objects.get(o, m, this.scene, this.camera, L.inside, at, clip, pass);
    if (this.done(ro)) return true;
    if (ro.bridged === undefined) {
      ro.bridged = r._pipelines.isReady(r._objects.get(o, m, this.scene, this.camera, L.outside, at, clip, pass));
      if (ro.bridged) this.stats.bridged++;
    }
    if (!ro.bridged) return true;
    if (!r._pipelines.get(ro).pipeline && this.spent < PLAIN) {
      this.build(ro, o, group);
      if (this.done(ro)) return true;
    }
    return false;
  }

  private build(ro: N, o: N, group: N) {
    const r = this.r, t = performance.now();
    ro.drawRange = o.geometry.drawRange; ro.group = group;
    r._nodes.updateBefore(ro);
    r._geometries.updateForRender(ro);
    r._nodes.updateForRender(ro);
    r._bindings.updateForRender(ro);
    r._pipelines.getForRender(ro, this.gpu ? [] : null);
    r._nodes.updateAfter(ro);
    this.spent += Math.max(performance.now() - t, 0.05);
  }
}
