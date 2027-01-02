

import * as THREE from 'three/webgpu';
import { pacingOf, type Pacing } from '../../../core/pipelines.ts';
import type { Ctx } from '../../../core/types.ts';
import { FADE_S, fadeFor, type Fader, type Mix } from './swap-fade.ts';
import { swapProbe, type SwapEvent } from './swap-probe.ts';
import { FirstBind, SETTLE_S } from './swap-warm.ts';

type Any = any;
type World = Pick<Ctx, 'renderer' | 'scene' | 'camera' | 'time'>;

export const PATIENCE_S = 4, STALL_S = 2.5, LIMIT_S = 10, MIX_WAIT_S = 0.6;
const LONGEST_S = 1;
const UNSEEN = 3;
const JUMP = 60;

interface Run {
  home: string; from: THREE.Object3D; to: THREE.Object3D; side: Map<Any, 1 | 2>;
  t: number; waited: number; mixWait: number; settle: number; fading: boolean; seen: number; at: number; real: number; moved: number; fewest: number;
  ok: Set<Any>;
  plain: boolean;
  storey: Any; rooms: Set<Any> | null;
  due: boolean; lent: boolean;
}
type List = (items: Any[], cam: Any, s: Any, lights: Any, pass?: Any) => void;

function without(items: Any[], drop: (i: Any) => boolean, draw: (l: Any[]) => void) {
  const all = items.slice();
  let n = 0;
  for (const i of all) if (!drop(i)) items[n++] = i;
  items.length = n;
  try { draw(items); } finally { items.length = all.length; for (let k = 0; k < all.length; k++) items[k] = all[k]; }
}

const sizeOf = (o: Any) => {
  const g = o.geometry;
  if (!g.boundingSphere) g.computeBoundingSphere();
  return g.boundingSphere?.radius ?? 0;
};
const bySize = (a: Any, b: Any) => sizeOf(b.object) - sizeOf(a.object);

export class Swaps {
  private ctx: World;
  private r: Any; private pace: Pacing; private mix: Mix | null; private fader: Fader | null;
  private run: Run | null = null;
  private queue = new Map<string, { from: THREE.Object3D; to: THREE.Object3D }>();
  private unhook: (() => void) | null = null;
  private eye = new THREE.Vector3();
  private old: Any[] = []; private next: Any[] = [];
  private oldClear: Any[] = []; private nextClear: Any[] = [];
  private taken: Set<Any> | null = null;
  private bind: FirstBind; private left = 0;
  clock = () => performance.now();
  readonly stats = { begun: 0, faded: 0, cut: 0, gaveUp: 0 };

  constructor(ctx: World, pace: Pacing, fade: { fader?: Fader; mix?: Mix | null } = {}) {
    this.ctx = ctx; this.r = ctx.renderer; this.pace = pace; this.fader = fade.fader ?? null; this.mix = fade.mix ?? null; this.bind = new FirstBind(this.r.backend);
    pace.follow(() => this.after());
  }

  get now() { const q = this.run; return q && { home: q.home, fading: q.fading, t: q.t, waited: q.waited }; }

  swap(home: string, from: THREE.Object3D, to: THREE.Object3D, plain = false) {
    const w = this.queue.get(home);
    if (w) { this.queue.delete(home); from = w.from; if (from === to) return; }
    const q = this.run;
    if (q && q.home === home) {
      if (!q.fading) {
        q.to.visible = false; this.run = null; from = q.from;
        this.tell(q, 'end', from === to ? 'back' : 'again');
        if (from === to) { this.release(); return; }
      } else { this.run = null; if (q.lent) this.fader!.finish(q.to); q.from.visible = false; this.stats.cut++; this.tell(q, 'end', 'again'); }
    } else if (q && plain) this.finish('yield');
    else if (q && this.pace.pacing && swapProbe.on) {
      this.queue.set(home, { from, to });
      return;
    }
    if (!swapProbe.on || !this.pace.pacing) { from.visible = false; to.visible = true; this.release(); return; }
    const side = new Map<Any, 1 | 2>();
    from.traverse((o) => { if ((o as THREE.Mesh).isMesh) side.set(o, 1); });
    to.traverse((o) => { if ((o as THREE.Mesh).isMesh) side.set(o, 2); });
    from.visible = to.visible = true;
    this.run = { home, from, to, side, t: 0, waited: 0, mixWait: 0, settle: 0, fading: false, seen: this.pace.frames, at: this.ctx.time, real: this.clock(), moved: 0, fewest: Infinity, ok: new Set(), plain, storey: null, rooms: null, due: false, lent: false };
    this.eye.setFromMatrixPosition(this.ctx.camera.matrixWorld);
    this.stats.begun++;
    this.hook();
    this.tell(this.run, 'begin');
  }

  hurry(home: string) {
    const w = this.queue.get(home);
    if (w) { this.queue.delete(home); this.swap(home, w.from, w.to, true); }
    const q = this.run;
    if (q?.home !== home) return;
    if (q.fading) this.finish('cut'); else q.plain = true;
  }
  indoors(home: string, storey: THREE.Object3D | null) {
    if (storey) this.hurry(home);
    const q = this.run;
    if (q?.home !== home || q.fading || q.storey === storey) return;
    q.storey = storey;
    const set = new Set<Any>();
    storey?.traverse((m) => { if (q.side.get(m) === 2) set.add(m); });
    q.rooms = set.size ? set : null;
  }
  end(home: string, why = 'cut') {
    const w = this.queue.get(home);
    if (w) { this.queue.delete(home); w.from.visible = false; w.to.visible = true; }
    if (this.run?.home === home) this.finish(why);
  }
  unseen(o: THREE.Object3D) {
    if (this.run?.to === o) return !this.run.fading;
    for (const w of this.queue.values()) if (w.to === o) return true;
    return false;
  }

  holds(o: THREE.Object3D) {
    if (this.run && (this.run.from === o || this.run.to === o)) return true;
    for (const w of this.queue.values()) if (w.from === o || w.to === o) return true;
    return false;
  }

  private tell(q: Run, step: SwapEvent['step'], why?: string, on?: string) {
    swapProbe.watch?.({ home: q.home, step, t: q.t, from: q.from, to: q.to, why, old: this.old.length, next: this.next.length + this.nextClear.length, ...(on && { on, left: this.left }) });
  }

  private finish(why: string) {
    const q = this.run;
    if (!q) return;
    this.run = null;
    if (q.lent) this.fader!.finish(q.to);
    q.from.visible = false; q.to.visible = true;
    if (why === 'done') this.stats.faded++; else if (why === 'late') this.stats.gaveUp++; else this.stats.cut++;
    this.tell(q, 'end', why);
    this.release();
  }

  private release() {
    if (this.run) return;
    if (!this.taken) { this.unhook?.(); this.unhook = null; }
    this.mix?.free(); this.bind.reset();
    this.old.length = this.next.length = this.oldClear.length = this.nextClear.length = 0;
    const n = this.queue.entries().next().value;
    if (n) { this.queue.delete(n[0]); this.swap(n[0], n[1].from, n[1].to); }
  }

  private after() {
    this.taken = null;
    const q = this.run;
    if (!q) { if (this.unhook) { this.unhook(); this.unhook = null; } return; }
    const e = this.ctx.camera.matrixWorld.elements;
    if (Math.hypot(e[12] - this.eye.x, e[13] - this.eye.y, e[14] - this.eye.z) > JUMP) { this.finish('jump'); return; }
    this.eye.set(e[12], e[13], e[14]);
    if (q.lent) { q.t = Math.min(1, q.t + this.tick(q) / (FADE_S * swapProbe.slow)); this.tell(q, 'fade'); return; }
    if (q.due) { this.lend(q); return; }
    if (this.pace.frames - q.seen > UNSEEN) this.finish('unseen');
  }

  private spent(q: Run, dt: number) {
    const now = this.clock(), s = Math.min(LONGEST_S, Math.max(0, (now - q.real) / 1000));
    q.real = now;
    return Math.max(dt, s);
  }

  private tick(q: Run) { const now = this.ctx.time, dt = Math.min(0.1, Math.max(0, now - q.at)); q.at = now; return dt; }

  private lend(q: Run) {
    if (q.plain || !this.fader!.on) { this.finish('plain'); return; }
    this.unhook?.(); this.unhook = null;
    q.fading = q.lent = true; q.at = this.ctx.time;
    let begun = false;
    this.fader!.swap(q.from, q.to, { seconds: FADE_S * swapProbe.slow, always: true, done: () => { if (this.run === q) { q.lent = false; this.finish(begun ? 'done' : 'plain'); } } });
    begun = true;
    if (this.run === q) this.tell(q, 'fade');
  }

  private hook() {
    if (this.unhook) return;
    const r = this.r, list: List = r._renderObjects, { scene, camera } = this.ctx;
    let on = true;
    const hook: List = (items, cam, s, lights, pass = null) => {
      if (!on || s !== scene || r._precompilationState != null || r._currentRenderBundle) return list.call(r, items, cam, s, lights, pass);
      const draw = (l: Any[], p: Any = pass) => list.call(r, l, cam, s, lights, p);
      const main = cam === camera && !s.overrideMaterial, T = this.taken;
      if (T && main && (pass !== null || items === r._renderLists.get(s, cam, r.lighting).transparent)) return without(items, (i) => T.has(i), draw);
      const q = this.run;
      if (!q) return draw(items);
      if (!main) { const off = q.fading ? 1 : 2; return draw(items.filter((i) => q.side.get(i.object) !== off)); }
      if (pass !== null || r._currentRenderObjectFunction !== r.renderObject) return draw(items);
      const L = r._renderLists.get(s, cam, r.lighting);
      return items === L.opaque ? this.draw(q, L, draw, cam, s, lights) : draw(items);
    };
    r._renderObjects = hook;
    this.unhook = () => { on = false; if (r._renderObjects === hook) r._renderObjects = list; };
  }

  private split(q: Run, items: Any[], a: Any[], b: Any[]) {
    a.length = b.length = 0;
    for (let i = 0; i < items.length; i++) {
      const it = items[i], k = q.side.get(it.object);
      if (k === 1) a.push(it); else if (k === 2) b.push(it);
    }
  }

  private draw(q: Run, L: Any, list: (l: Any[], pass?: Any) => void, cam: Any, s: Any, lights: Any) {
    const { old, next, oldClear, nextClear } = this;
    this.taken = null;
    this.split(q, L.opaque, old, next);
    if (!old.length && !next.length) { list(L.opaque); return; }
    this.split(q, L.transparent, oldClear, nextClear);
    const dt = this.tick(q);
    q.seen = this.pace.frames;
    const fades = !q.plain && swapProbe.fade, outside = fades && !!this.fader?.on;
    const rc = this.r._currentRenderContext, state = fades && !outside && this.mix ? this.mix.state(rc) : 'no';
    const taken = (this.taken = new Set<Any>([...oldClear, ...nextClear]));
    const twice: Any[] = L.transparentDoublePass.length ? L.transparentDoublePass.filter((i: Any) => taken.has(i)) : [];
    const side = (solid: Any[], clear: Any[]) => {
      list(solid);
      if (!clear.length) return;
      const back = twice.length ? twice.filter((i) => clear.includes(i)) : twice;
      if (!back.length) { list(clear); return; }
      for (const i of back) i.material.side = THREE.BackSide;
      list(back, 'backSide');
      for (const i of back) i.material.side = THREE.FrontSide;
      list(clear);
      for (const i of back) i.material.side = THREE.DoubleSide;
    };
    const drawOld = () => side(old, oldClear), drawNext = () => side(next, nextClear);
    const over = (why: string) => { drawNext(); this.finish(why); };
    let whole = true;
    if (!q.fading) {
      this.left = 0;
      const rooms = q.rooms;
      if (rooms && next.some((i) => rooms.has(i.object))) {
        const inside = next.filter((i) => rooms.has(i.object)).sort(bySize);
        const solid = this.prepare(q, inside, cam, s, lights), rest = this.prepare(q, next.filter((i) => !rooms.has(i.object)), cam, s, lights);
        const clear = this.prepare(q, nextClear, cam, s, lights);
        whole = solid && rest && clear;
      } else {
        const solid = this.prepare(q, next, cam, s, lights), clear = this.prepare(q, nextClear, cam, s, lights);
        whole = solid && clear;
      }
    }
    without(L.opaque, (i) => q.side.has(i.object), list);
    if (!q.fading) {
      const real = this.spent(q, dt);
      q.waited += real;
      let on = '';
      if (!whole) {
        if (this.left < q.fewest) { q.fewest = this.left; q.moved = q.waited; }
        if (q.waited < PATIENCE_S || (q.waited < LIMIT_S && q.waited - q.moved < STALL_S)) on = 'shaders';
      }
      else if (state === 'soon' && (q.mixWait += real) < MIX_WAIT_S) on = 'mix';
      else if (state === 'ready' && q.settle < SETTLE_S && !this.bind.settled()) { q.settle += Math.max(real, 1 / 120); on = 'gpu'; }
      if (on) {
        const rooms = q.rooms;
        const ready = rooms ? next.filter((i) => rooms.has(i.object) && q.ok.has(i.object)) : [];
        if (ready.length) side([...ready, ...old], oldClear); else drawOld();
        this.tell(q, 'wait', undefined, on);
        return;
      }
      if (whole && outside) { q.due = true; drawOld(); return; }
      if (!whole || state !== 'ready') return over(whole ? 'plain' : 'late');
      q.fading = true;
    } else if (state !== 'ready') return over('plain');
    q.t = Math.min(1, q.t + dt / (FADE_S * swapProbe.slow));
    if (q.t >= 1) return over('done');
    this.mix!.draw(rc, cam, q.t, { old, next, oldClear, nextClear, drawOld, drawNext });
    this.tell(q, 'fade');
  }

  private prepare(q: Run, items: Any[], cam: Any, s: Any, lights: Any) {
    const r = this.r, be = r.backend, pipes = r._pipelines, rc = r._currentRenderContext;
    let whole = true;
    for (const it of items) {
      const o = it.object;
      if (q.ok.has(o) || o.count === 0) continue;
      const draw = be.draw;
      let drew = false, asked = false;
      const handle = r._handleObjectFunction;
      let fine = true;
      be.draw = (ro: Any, info: Any) => { if (ro.object === o && ro.context === rc) { drew = true; this.bind.bind(ro); } else draw.call(be, ro, info); };
      r._handleObjectFunction = (obj: Any, m: Any, sc: Any, c: Any, l: Any, g: Any, clip: Any, pass: Any) => {
        asked = true; drew = false;
        handle.call(r, obj, m, sc, c, l, g, clip, pass);
        if (drew) return;
        const ro = r._objects.get(obj, m, sc, c, l, rc, clip, pass), p = pipes.has(ro) ? pipes.get(ro).pipeline : undefined;
        if (p && (be.get(p).error || (pipes.isReady(ro) && this.pace.drew(obj)))) { if (!be.get(p).error) this.bind.bind(ro); return; }
        fine = false;
      };
      try { r.renderObject(o, s, cam, it.geometry, it.material, it.group, lights, it.clippingContext, null); }
      finally { be.draw = draw; r._handleObjectFunction = handle; }
      if (fine && asked) { if (!it.group) q.ok.add(o); } else if (!fine) { whole = false; this.left++; }
    }
    return whole;
  }
}


const worlds = new WeakMap<object, Swaps | null>();
export function swapsOf(ctx: Ctx): Swaps | null {
  const r: Any = ctx.renderer;
  if (!r || ctx.config?.capture) return null;
  let w = worlds.get(r);
  if (w !== undefined) return w;
  const pace = pacingOf(r);
  if (!pace) return null;
  w = typeof r._renderLists?.get === 'function' && typeof r.backend?.draw === 'function' && typeof r._renderObjects === 'function' ? new Swaps(ctx, pace, fadeFor(ctx)) : null;
  worlds.set(r, w);
  return w;
}
