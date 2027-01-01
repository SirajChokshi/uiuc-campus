
import * as THREE from 'three/webgpu';
import { sides, type ShadeView, type SideHost, type SideView } from '../../../core/hillclimb/walkin-cam-sides.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Model, Piece } from '../authored.ts';
import { kitLevel } from '../kit/assemble.ts';
import { wide, type Drawable, type Member, type Roster } from '../roster.ts';
import { shadeKind } from './fzdrive-pipes.ts';
import { crowdsOf } from './walkin-cam-crowd.ts';
import { staged, stages } from './walkin-cam-stages.ts';

type Any = any;

const SLICE = 4, EASE = 2, EASE_NEAR = 0.5;
const MOST = 160;
const LOOK = 0.3;
const SAMPLES = 3;

interface Body { object: THREE.Object3D; member?: Member; height: number; R?: Roster; group?(l: Drawable[]): THREE.Group; groups?: Map<number, THREE.Group>; bands?: THREE.Group[]; level?(l: number, p: Piece[]): THREE.Group }
interface Close { B: { close: [number, number, number][] }; res: { get(m: Model, l: number, now: number): Piece[] | 'loading' | null; held(m: Model, l: number, now: number): Piece[] | null }; now: number; levelFor(m: Model, tris: number): number }

const can = (r: Any) => r?.backend?.isWebGPUBackend === true && r._objects?._renderObjects instanceof Set && typeof r._pipelines?.getForRender === 'function' &&
  typeof r._beginPreCompile === 'function' && typeof r._nodes?.getForRenderCacheKey === 'function' && !!r._nodes.nodeBuilderCache &&
  typeof r._bindings?.deleteForRender === 'function' && typeof r.backend.bindingUtils?.createBindingsLayout === 'function' && typeof r.backend.bindingUtils.deleteBindGroupData === 'function';

type Pass = 'in' | 'shade';
interface Job { m: THREE.Mesh; pass: Pass }
interface Half { job: Job; ro: Any; key: unknown; b: Any; steps: Generator<void, void, void> }

const single = (d: Drawable) => { const m = new THREE.Mesh(d.geometry, d.material); m.userData.slot = 0; m.receiveShadow = true; return m; };
function many(d: Drawable) {
  const g = new THREE.InstancedBufferGeometry();
  for (const k in d.geometry.attributes) g.setAttribute(k, d.geometry.attributes[k]);
  g.setIndex(d.geometry.index); g.setAttribute('aSlot', new THREE.InstancedBufferAttribute(new Float32Array(1), 1));
  g.instanceCount = 1; wide(g);
  const m = new THREE.Mesh(g, d.material); m.frustumCulled = false; m.receiveShadow = true;
  return m;
}

export class Prep {
  readonly stats = { in: 0, shade: 0, known: 0, ms: 0, worst: 0, flying: 0 };
  private ctx: Ctx;
  private r: Any;
  private host: SideHost;
  private kinds = new Set<string>();
  private done = new WeakMap<object, object>();
  private queue: Job[] = [];
  private ready: THREE.Mesh[] = [];
  private half: Half | null = null;
  private samples: { m: Model; level: number; mesh?: THREE.Mesh[] }[] | null = null;
  private extra: THREE.Mesh[] = [];
  private queued = new Set<object>();
  private next = 0;
  private look = 0;
  private off = false;
  private items = new Map<string, THREE.Group>();
  private stand = new THREE.Group();

  static of(ctx: Ctx) {
    return sides.host && !ctx.config?.capture && can(ctx.renderer) ? new Prep(ctx, sides.host) : null;
  }

  constructor(ctx: Ctx, host: SideHost) {
    this.ctx = ctx; this.r = ctx.renderer; this.host = host;
    this.stand.name = 'character';
  }

  get housed() { return this.host.housed(); }
  get busy() { return this.queue.length > 0 || !!this.half || this.stats.flying > 0; }

  view(): SideView | null {
    const own = sides.view?.(this.r);
    return own !== undefined ? own : this.host.view();
  }

  private caster(m: THREE.Mesh) {
    const mat = m.material as THREE.MeshStandardNodeMaterial;
    if (!m.isMesh || !mat || Array.isArray(mat) || mat.transparent || this.queued.has(m) || !this.host.shadow()) return;
    const k = shadeKind(mat, m.geometry);
    if (this.kinds.has(k)) return;
    this.kinds.add(k); this.queued.add(m);
    this.queue.push({ m, pass: 'shade' });
  }

  private add(m: THREE.Mesh) {
    const mat = m.material as THREE.Material;
    if (!m.isMesh || !mat || Array.isArray(mat)) return;
    this.caster(m);
    if (!mat.visible || (m.castShadow && !m.receiveShadow) || !m.layers.test(this.ctx.camera.layers)) return;
    if (this.done.get(m) === mat || this.queued.has(mat) || this.half?.job.m === m) return;
    this.queued.add(mat);
    this.queue.push({ m, pass: 'in' });
  }

  private under(root: THREE.Object3D | null | undefined, hidden = false) {
    if (!root) return;
    const each = (o: THREE.Object3D) => this.add(o as THREE.Mesh);
    if (hidden) root.traverse(each); else root.traverseVisible(each);
  }

  private body(b: Body, d: number, used: number[]) {
    void b.height;
    const C = crowdsOf(this.ctx), K = C?.close as unknown as Close | undefined, M = b.member, m = M?.model;
    const item = M && b.R?.held?.(M, false);
    if (item && b.group) {
      let g = this.items.get(item.key);
      if (!g) this.items.set(item.key, (g = b.group(item.list)));
      this.under(g);
    }
    if (!m) { this.under(b.bands?.[0]); return; }
    if (!C?.mass?.has(m)) { this.under(b.groups?.values().next().value); return; }
    if (!K?.B || !b.level) return;
    for (let i = 0; i < K.B.close.length; i++) {
      const [range, cap, tris] = K.B.close[i];
      if (d > range || (used[i] ?? 0) >= cap) continue;
      const l = K.levelFor(m, tris), p = l >= 0 ? K.res.get(m, l, K.now) : null;
      if (!p) continue;
      used[i] = (used[i] ?? 0) + 1;
      if (p !== 'loading') { this.under(b.level(l, p)); return; }
      for (const q of m.levels) { const have = q > l && q < m.far ? K.res.held(m, q, K.now) : null; if (have) { this.under(b.level(q, have)); break; } }
      return;
    }
  }

  private usual() {
    const C = crowdsOf(this.ctx), K = C?.close as unknown as Close | undefined;
    const R = (this.ctx.services.player?.character as unknown as Body | undefined)?.R ?? (C?.mass as unknown as { R?: Roster } | null)?.R;
    if (!C || !K?.B?.close.length || !R?.wardrobe?.models) return;
    if (!this.samples) {
      const all = R.wardrobe.models.filter((m) => m.role !== 'player' && !m.retired);
      const kits = all.filter((m) => m.kit), picks = kits.length ? kits : all.filter((m) => m.common);
      this.samples = picks.slice(0, SAMPLES).map((m) => ({ m, level: K.levelFor(m, K.B.close[0][2]) })).filter((q) => q.level >= 0);
      const held = [...((R as Any).clips?.clips?.values?.() ?? [])].map((c: Any) => c.clip?.held).find(Boolean);
      if (held) {
        const who = { anim: { held } } as Member, one = R.held(who, false)?.list[0], crowd = R.held(who, true)?.list[0];
        if (one) this.extra.push(single(one));
        const plain = (R as Any).cache?.get?.('c:2')?.[0] ?? (C.budget.bands.some((b) => b[2] === 2) ? R.batch(2, null)[0] : null);
        if (plain) this.extra.push(many(plain));
        if (crowd) this.extra.push(many(crowd));
      }
    }
    for (const q of this.samples) {
      if (!q.mesh) {
        const p = K.res.get(q.m, q.level, K.now);
        if (p === 'loading') continue;
        q.mesh = p ? R.singleModel(q.m, q.level, kitLevel(p)?.all ?? p).map(single) : [];
      }
      for (const m of q.mesh) this.add(m);
    }
    this.under(C.root, true);
    for (const m of this.extra) this.add(m);
  }

  early(dt: number) {
    if (this.off || (this.look -= dt) > 0) return;
    this.look = LOOK;
    if (!this.view() || this.stats.in >= MOST) return;
    try { this.usual(); } catch (e) { this.fail(e); }
  }

  want(dt: number, people: () => readonly { object: THREE.Object3D }[], eye: { x: number; z: number }) {
    if (this.off || (this.look -= dt) > 0) return;
    this.look = LOOK;
    if (!this.view() || this.stats.in >= MOST) return;
    try {
      const me = this.ctx.services.player?.character as unknown as Body | undefined;
      this.usual();
      this.under(crowdsOf(this.ctx)?.root, true);
      for (const o of this.ctx.scene.children) if (o.name === 'crowd' && (o as THREE.Mesh).isMesh) this.caster(o as THREE.Mesh);
      const far = (b: { object: THREE.Object3D }) => Math.hypot(b.object.position.x - eye.x, b.object.position.z - eye.z);
      const used: number[] = [];
      for (const [d, b] of people().map((b) => [far(b), b] as const).sort((a, c) => a[0] - c[0]).slice(0, 24)) {
        this.body(b as Body, d, used);
        if (b.object.visible) this.under(b.object);
      }
      if (me?.object) { this.under(me.object); for (const g of me.groups?.values() ?? []) this.under(g); }
    } catch (e) { this.fail(e); }
  }

  private fail(e: unknown) { this.off = true; this.drop(); console.warn('[walkin] could not prepare people ahead', e); }

  drop() {
    for (const t of this.queue) if (t.pass === 'shade') this.kinds.delete(shadeKind(t.m.material as THREE.MeshStandardNodeMaterial, t.m.geometry));
    this.queue = []; this.queued.clear(); this.look = 0;
    if (this.half) { this.done.delete(this.half.job.m); this.end(); }
  }

  private end() { this.half?.ro.dispose(); this.half = null; }

  private within(v: SideView & Partial<ShadeView>, f: () => void) {
    const r = this.r, scene = this.ctx.scene, lit = v.lights.getLights().slice(), over = scene.overrideMaterial;
    v.lights.setLights(v.lamps);
    if (v.override) scene.overrideMaterial = v.override;
    r._beginPreCompile({ ...v.state, item: null });
    r._nodes.nodeFrame.renderId = ++r.info.calls;
    this.host.noting(true);
    try { f(); } finally {
      this.host.noting(false);
      r._finishPreCompile(); v.lights.setLights(lit); scene.overrideMaterial = over;
    }
  }

  private lone<T>(m: THREE.Object3D, f: () => T): T {
    let top = m;
    while (top.parent) top = top.parent;
    const lone = top !== this.ctx.scene && top.name !== 'character';
    if (lone) top.parent = this.stand;
    try { return f(); } finally { if (lone) top.parent = null; }
  }

  private carry(now: number) {
    const h = this.half!, N = this.r._nodes;
    try {
      let over = N.nodeBuilderCache.has(h.key);
      while (!over) {
        over = !!this.lone(h.job.m, () => h.steps.next()).done;
        if (over && h.b.objectSpecific === false) {
          const st = N._createNodeBuilderState(h.b);
          st.usedTimes++; st.inlight = true;
          N.nodeBuilderCache.set(h.key, st);
        }
        if (!over && performance.now() - now >= SLICE) return false;
      }
    } catch {   }
    this.end();
    return true;
  }

  work(near = false) {
    if (this.off || (!this.queue.length && !this.half)) return;
    const r = this.r, now = performance.now();
    if (now < this.next || r._precompilationState || r._isDeviceLost) return;
    const S = this.stats, flight: Promise<unknown>[] = [];
    let built = false;
    try {
      if (this.half) {
        const h = this.half, v = this.view();
        if (!v) { this.drop(); return; }
        built = true;
        this.within(v, () => { if (this.carry(now)) this.one(h.job, v, flight, near, false); });
      } else {
        const i = Math.max(0, this.queue.findIndex((t) => t.pass !== 'shade'));
        const pass = this.queue[i].pass, v: (SideView & Partial<ShadeView>) | null = pass === 'shade' ? this.host.shadow() : this.view();
        if (!v) { this.drop(); return; }
        this.within(v, () => {
          while (this.queue[i]?.pass === pass && !this.half && performance.now() - now < SLICE) {
            const job = this.queue.splice(i, 1)[0], mat = job.m.material as THREE.Material;
            if (pass === 'shade') this.queued.delete(job.m); else { this.queued.delete(mat); this.done.set(job.m, mat); }
            this.one(job, v, flight, near, pass === 'in');
          }
          if (this.half) built = true;
        });
      }
    } catch (e) { this.fail(e); }
    if (this.ready.length) this.host.people?.(this.ready.splice(0));
    for (const p of flight) { S.flying++; const end = () => { S.flying--; }; Promise.resolve(p).then(end, end); }
    const took = performance.now() - now;
    S.ms += took; S.worst = Math.max(S.worst, took);
    this.next = performance.now() + (built || flight.length ? took * (near ? EASE_NEAR : EASE) : 0);
  }

  private one(job: Job, v: SideView & Partial<ShadeView>, flight: Promise<unknown>[], near: boolean, apart: boolean) {
    const r = this.r, N = r._nodes, S = this.stats, all: Set<Any> = r._objects._renderObjects, B = r._bindings, L = r.backend.bindingUtils, m = job.m;
    r._handleObjectFunction = (o: Any, mat: Any, s: Any, cam: Any, lights: Any, group: Any, clip: Any, pass: Any) => {
      if (this.half) return;
      const n = all.size, ro = r._objects.get(o, mat, s, cam, lights, r._currentRenderContext, clip, pass);
      if (all.size === n) { S.known++; if (job.pass === 'in') this.ready.push(m); return; }
      const key = N.getForRenderCacheKey(ro), known = N.nodeBuilderCache.has(key);
      if (job.pass !== 'shade' && known && apart) { ro.dispose(); S.known++; this.ready.push(m); return; }
      ro.drawRange = o.geometry.drawRange; ro.group = group;
      if (apart && typeof N._createNodeBuilder === 'function' && typeof N._createNodeBuilderState === 'function') {
        const b = N._createNodeBuilder(ro, ro.material);
        if (staged(b)) {
          this.half = { job, ro, key, b, steps: stages(b) };
          return;
        }
      }
      try {
        const st = ro.getNodeBuilderState();
        if (N.nodeBuilderCache.get(key) === st && !st.inlight) { st.inlight = true; st.usedTimes++; }
        const lent = (ro.getBindings() as Any[]).filter((g) => !r.backend.get(g).layout);
        let p: Any;
        const k = flight.length;
        try { for (const g of lent) L.createBindingsLayout(g); p = r._pipelines.getForRender(ro, flight); } finally { for (const g of lent) L.deleteBindGroupData(g); }
        if (p && !p.inlight) { p.inlight = true; p.usedTimes++; p.vertexProgram.usedTimes++; if (p.fragmentProgram) p.fragmentProgram.usedTimes++; }
        if (p && flight.length > k) { S[job.pass]++; this.host.bind?.(ro, Promise.all(flight.slice(k)), near); } else { S.known++; if (job.pass === 'in') this.ready.push(m); }
      } finally {
        const unbind = B.deleteForRender;
        B.deleteForRender = (x: Any) => B.delete(x);
        try { ro.dispose(); } finally { B.deleteForRender = unbind; }
      }
    };
    this.lone(m, () => r.renderObject(m, this.ctx.scene, v.camera ?? this.ctx.camera, m.geometry, m.material, null, v.lights, v.clip, null));
  }
}
