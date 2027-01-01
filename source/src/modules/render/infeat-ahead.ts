import type * as THREE from 'three/webgpu';
import type { IndoorView } from '../../core/seamless/indoor-view.ts';
import type { Ctx } from '../../core/types.ts';
import type { N } from './tsl.ts';



const MOST = 8, EASE = 6;
const LATER = 3;

const rootOf = (o: THREE.Object3D, scene: THREE.Object3D) => { while (o.parent && o.parent !== scene) o = o.parent; return o; };
interface Binds { on: boolean; rank: number }

export class EnclosedPeople {
  readonly stats = { built: 0, ms: 0, worst: 0 };
  private ctx: Ctx;
  private r: N;
  private lists: { outside: N; inside: N };
  private takes: (m: N) => boolean;
  private done = new WeakSet<object>();
  private queue: THREE.Mesh[] = [];
  private next = 0;
  private off = false;

  constructor(ctx: Ctx, lists: { outside: N; inside: N }, takes: (m: N) => boolean) {
    this.ctx = ctx; this.r = ctx.renderer; this.lists = lists; this.takes = takes;
  }

  private gather() {
    const { scene, camera } = this.ctx, me = this.ctx.services.player?.character?.object as THREE.Object3D | undefined;
    const roots = scene.children.filter((o) => o.visible && o.name === 'character');
    const far = (o: THREE.Object3D) => (o === me ? -1 : o.position.distanceTo(camera.position));
    roots.sort((a, b) => far(a) - far(b));
    const mats = new Set<object>();
    for (const root of roots.slice(0, 8)) root.traverseVisible((o) => {
      const m = o as THREE.Mesh, mat = m.material as THREE.Material;
      if (!m.isMesh || !mat || Array.isArray(mat) || !mat.visible || !m.geometry?.attributes.position || mats.has(mat) || this.done.has(mat) || !m.layers.test(camera.layers)) return;
      mats.add(mat);
      if (this.takes(mat)) this.queue.push(m); else this.done.add(mat);
    });
  }

  tick(v: IndoorView | null, binds: Binds, still: boolean) {
    const now = performance.now(), S = this.stats;
    if (this.off || !still || !v || v.lights !== this.lists.outside || S.built >= MOST || now < this.next) return;
    if (!this.queue.length) { this.gather(); if (!this.queue.length) { this.next = now + 4000; return; } }
    const r = this.r, M = r._nodes, { scene, camera } = this.ctx, all: Set<N> = r._objects._renderObjects;
    const lit = v.lights.getLights().slice(), flight: Promise<unknown>[] = [], rank = binds.rank;
    let built = false;
    try {
      v.lights.setLights(v.lamps);
      r._beginPreCompile({ ...v.state, item: null });
      M.nodeFrame.renderId = ++r.info.calls;
      binds.on = true; binds.rank = LATER;
      r._handleObjectFunction = (o: N, mat: N, s: N, cam: N, lights: N, group: N, clip: N, pass: N) => {
        const n = all.size, ro = r._objects.get(o, mat, s, cam, lights, r._currentRenderContext, clip, pass);
        if (all.size === n) return;
        const key = M.getForRenderCacheKey(ro);
        if (M.nodeBuilderCache.has(key)) { ro.dispose(); return; }
        ro.drawRange = o.geometry.drawRange; ro.group = group;
        const st = ro.getNodeBuilderState();
        if (M.nodeBuilderCache.get(key) === st && !st.inlight) { st.inlight = true; st.usedTimes++; }
        const p = this.compile(ro, flight);
        if (p && !p.inlight) { p.inlight = true; p.usedTimes++; p.vertexProgram.usedTimes++; if (p.fragmentProgram) p.fragmentProgram.usedTimes++; }
        S.built++; built = true;
      };
      for (let i = 0; i < 8 && !built && this.queue.length; i++) {
        const m = this.queue.shift()!, mat = m.material as THREE.Material;
        if (rootOf(m, scene).parent !== scene || Array.isArray(mat)) continue;
        this.done.add(mat);
        r.renderObject(m, scene, camera, m.geometry, mat, null, this.lists.inside, v.clip, null);
      }
    } catch (e) {
      console.warn('[infeat] could not prepare shaders ahead', e);
      this.off = true;
    } finally { binds.on = false; binds.rank = rank; r._finishPreCompile(); v.lights.setLights(lit); }
    for (const p of flight) Promise.resolve(p).catch(() => {});
    const took = performance.now() - now;
    S.ms += took; S.worst = Math.max(S.worst, took);
    this.next = performance.now() + (built ? Math.max(150, took * EASE) : 50);
  }

  private compile(ro: N, flight: Promise<unknown>[]) {
    const r = this.r, L = r.backend.bindingUtils, binds = r._bindings;
    if (typeof L?.createBindingsLayout !== 'function' || typeof L.deleteBindGroupData !== 'function' || typeof binds.deleteForRender !== 'function') {
      r._geometries.updateForRender(ro); r._nodes.updateForRender(ro); binds.updateForRender(ro);
      return r._pipelines.getForRender(ro, flight);
    }
    const lent = (ro.getBindings() as N[]).filter((g) => !r.backend.get(g).layout);
    try {
      for (const g of lent) L.createBindingsLayout(g);
      return r._pipelines.getForRender(ro, flight);
    } finally {
      for (const g of lent) L.deleteBindGroupData(g);
      const unbind = binds.deleteForRender;
      binds.deleteForRender = (x: N) => binds.delete(x);
      try { ro.dispose(); } finally { binds.deleteForRender = unbind; }
    }
  }
}
