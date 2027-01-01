import * as THREE from 'three/webgpu';
import type { Any } from './api.ts';



type Steps = Generator<void, void, void>;

const STAGES: [string, string[]][] = [['setup', ['fragment', 'vertex', 'compute']], ['analyze', ['fragment', 'vertex', 'compute']], ['generate', ['fragment', 'vertex', 'compute']]];

function* staged(b: Any): Steps {
  b.prebuild();
  for (const [stage, order] of STAGES) {
    b.setBuildStage(stage);
    if (b.context.position?.isNode) b.flowNodeFromShaderStage('vertex', b.context.position);
    for (const sh of order) {
      b.setBuildStage(stage); b.setShaderStage(sh);
      for (const n of b.flowNodes[sh]) { if (stage === 'generate') b.flowNode(n); else n.build(b); }
    }
    yield;
  }
  b.setBuildStage(null); b.setShaderStage(null);
  b.buildCode(); b.buildUpdateNodes();
}

const stageable = (N: Any, b: Any) => !Object.hasOwn(b, 'build') && !!b.flowNodes?.compute && typeof N._createNodeBuilderState === 'function' &&
  ['prebuild', 'setBuildStage', 'setShaderStage', 'flowNodeFromShaderStage', 'flowNode', 'buildCode', 'buildUpdateNodes'].every((k) => typeof b[k] === 'function');

export class Paced {
  private A: Any;
  private rig: Any;
  private r: Any;
  private job: Steps | null = null;
  private walking = false;
  private flight: Promise<unknown>[] = [];

  static of(rig: Any): Paced | null {
    const A = rig.ahead;
    const ok = A && Array.isArray(A.todo) && A.seen instanceof Set && typeof A.dry === 'function' && 'walked' in A && A.r?._nodes?.nodeFrame && typeof A.r._nodes.getNodeFrameForRender === 'function' && A.binds && 'dry' in rig;
    return ok ? new Paced(rig) : null;
  }

  private constructor(rig: Any) {
    this.rig = rig; this.A = rig.ahead; this.r = rig.ahead.r;
    const A = this.A;
    A.step = (still = false, slice?: number) => {
      if (A.over) return true;
      if (slice === undefined && A.owed > 0) { A.owed -= 3; return false; }
      const t0 = performance.now(), done = this.run(t0 + (slice ?? 3)), took = performance.now() - t0;
      A.owed = still ? Math.min(took, 30) : Math.min(took * 4, 120);
      return done;
    };
  }

  run(until: number): boolean {
    const A = this.A, r = this.r, t0 = performance.now();
    if (A.over) return true;
    const tone = r.toneMapping, space = r.outputColorSpace, dither = r.dithering, rank = A.binds.rank, dry = this.rig.dry;
    this.rig.dry = true;
    try {
      this.rig.rest.watch(() => {
        A.binds.on = true; A.binds.rank = 0;
        try {
          do {
            if (!A.walked) { A.walked = true; this.walking = true; this.job = this.walk(); }
            else this.job ??= A.todo.length ? this.one(A.todo.pop()) : null;
            if (!this.job) break;
            if (!this.walking) { r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.ColorManagement.workingColorSpace; r.dithering = false; }
            try { if (this.job.next().done) this.job = null; } finally { r.toneMapping = tone; r.outputColorSpace = space; r.dithering = dither; }
          } while (performance.now() < until);
        } finally { A.binds.on = false; A.binds.rank = rank; }
      });
    } catch (e) {
      console.warn('[door] could not prepare shaders ahead', e);
      A.todo = []; this.job = null; this.walking = false;
    } finally { this.rig.dry = dry; }
    for (const p of this.flight.splice(0)) Promise.resolve(p).catch(() => {});
    const took = performance.now() - t0, S = A.stats;
    S.ms += took; S.worst = Math.max(S.worst, took); S.turns++;
    if (!this.job && !A.todo.length) { A.over = true; A.seen.clear(); }
    return A.over;
  }

  private *walk(): Steps {
    const A = this.A;
    if (A.extra) { A.dry(() => A.extra({ dt: 0, index: 0, width: 64, height: 64, snap: true, groundY: 0, prevViewProj: new THREE.Matrix4() })); yield; }
    A.dry(() => A.post.pipeline.render());
    this.walking = false;
  }

  private *one(q: Any): Steps {
    const A = this.A, r = this.r, N = r._nodes;
    const inside = <T>(f: () => T): T => {
      const v = q.m.vertexNode;
      q.m.vertexNode = q.v;
      r._beginPreCompile({ ...q.state, item: null });
      N.nodeFrame.renderId = ++r.info.calls;
      try { return f(); } finally { r._finishPreCompile(); q.m.vertexNode = v; }
    };
    const ro = inside(() => {
      const o = r._objects.get(q.o, q.m, q.s, q.cam, q.lights, q.state.renderContext, q.clip, q.pass);
      o.drawRange = q.o.geometry.drawRange; o.group = q.group;
      return o;
    });
    yield* this.build(ro, inside);
    const state = inside(() => ro.getNodeBuilderState());
    yield;
    for (const n of (state.updateBeforeNodes ?? []) as Any[]) {
      inside(() => A.dry(() => N.getNodeFrameForRender(ro).updateBeforeNode(n)));
      yield;
    }
    inside(() => { r._geometries.updateForRender(ro); N.updateForRender(ro); r._bindings.updateForRender(ro); });
    yield;
    inside(() => { r._pipelines.getForRender(ro, this.flight); });
    A.stats.passes++;
  }

  private *build(ro: Any, inside: <T>(f: () => T) => T): Steps {
    const N = this.r._nodes;
    if (ro._nodeBuilderState || typeof N._createNodeBuilder !== 'function' || !N.nodeBuilderCache) return;
    try {
      const key = inside(() => N.getForRenderCacheKey(ro));
      if (N.get(ro).nodeBuilderState || N.nodeBuilderCache.has(key)) return;
      const b = inside(() => N._createNodeBuilder(ro, ro.material));
      if (!stageable(N, b)) return;
      const it = staged(b);
      while (!inside(() => it.next().done)) yield;
      if (b.objectSpecific !== false || N.nodeBuilderCache.has(key)) return;
      const st = inside(() => N._createNodeBuilderState(b));
      N.nodeBuilderCache.set(key, st);
    } catch {   }
  }
}
