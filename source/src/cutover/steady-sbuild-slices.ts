
import * as THREE from 'three/webgpu';
import { covered } from '../core/warmup.ts';
import type { Any } from './api.ts';

export const SLICE = 4;
const EASE = 3;
const STALE = 5000;
const RESTARTS = 4;

export const slicesOn = (search = globalThis.location?.search ?? '') => new URLSearchParams(search).get('steadysbuild') !== '0';

const STAGES = ['setup', 'analyze', 'generate'];
const ORDER = ['fragment', 'vertex', 'compute'];

function* pieces(b: Any): Generator<void, void, void> {
  b.prebuild();
  yield;
  for (const stage of STAGES) {
    b.setBuildStage(stage);
    if (b.context.position?.isNode) { b.flowNodeFromShaderStage('vertex', b.context.position); yield; }
    for (const shader of ORDER) {
      b.setBuildStage(stage); b.setShaderStage(shader);
      const nodes = b.flowNodes[shader];
      for (const n of nodes) {
        if (stage === 'generate') b.flowNode(n); else n.build(b);
        yield;
      }
    }
  }
  b.setBuildStage(null); b.setShaderStage(null);
  b.buildCode(); b.buildUpdateNodes();
}

let inner: Any = null, step: (() => void) | null = null;
const P = (THREE as Any).NodeBuilder?.prototype;
const dispatch = function (this: Any, ...a: Any[]) {
  if (this !== inner || !step) return whole.apply(this, a);
  const f = step;
  step = null;
  f();
  return this;
};
const whole = P?.build;
const hooked = typeof whole === 'function' && /prebuild/.test(String(whole));
if (hooked) P.build = dispatch;

const stageable = (N: Any, b: Any) => hooked && !!b?.flowNodes && !!b.context && typeof N._createNodeBuilderState === 'function' &&
  ['prebuild', 'setBuildStage', 'setShaderStage', 'flowNode', 'flowNodeFromShaderStage', 'buildCode', 'buildUpdateNodes'].every((k) => typeof b[k] === 'function');

interface Half { b: Any; it: Generator<void, void, void>; ms: number; at: number; o: Any }

export class Slices {
  readonly stats = { built: 0, ms: 0, worst: 0, turns: 0, dropped: 0 };
  spent = 0;
  private N: Any;
  private now: () => number;
  private halves = new Map<unknown, Half>();
  private restarts = new WeakMap<object, number>();
  private frame = -1;
  private since = 0;
  private used = 0;
  private rest = 0;
  private gave = false;
  private live: () => boolean;
  private sweep: ReturnType<typeof setTimeout> | undefined;

  constructor(nodes: Any, now = () => performance.now(), live = () => (globalThis as Any).game?.ready === true && !covered()) { this.N = nodes; this.now = now; this.live = live; }

  room() {
    const f = this.N.nodeFrame?.frameId ?? 0, t = this.now();
    if (f !== this.frame || t - this.since > 100) { this.frame = f; this.since = t; this.used = 0; this.gave = false; }
    return this.used < SLICE && t >= this.rest;
  }

  drop(gone: (o: Any) => boolean) { for (const [k, x] of this.halves) if (gone(x.o)) { this.halves.delete(k); this.stats.dropped++; } }

  private later() {
    if (this.sweep !== undefined || !this.halves.size) return;
    this.sweep = setTimeout(() => {
      this.sweep = undefined;
      const t = this.now();
      for (const [k, x] of this.halves) if (t - x.at > STALE) { this.halves.delete(k); this.stats.dropped++; }
      this.later();
    }, STALE + 1);
    (this.sweep as { unref?(): void }).unref?.();
  }

  private run(h: Half) {
    let done = false, ran = false;
    inner = h.b;
    step = () => { ran = true; done = !!h.it.next().done; };
    try { h.b.build(); } finally { inner = step = null; }
    if (!ran) throw new Error('builder did not run');
    return done;
  }

  advance(ro: Any, key: unknown): 'wait' | 'done' | 'whole' {
    const N = this.N, o = ro.object, t0 = this.now();
    if (!this.live()) { this.halves.delete(key); return 'whole'; }
    if (!hooked || typeof N._createNodeBuilder !== 'function' || ro._sourceMaterial || ro.clippingContext?.popfade) return 'whole';
    let h = this.halves.get(key);
    for (const [k, x] of this.halves) if (k !== key && t0 - x.at > STALE) { this.halves.delete(k); this.stats.dropped++; }
    if (!h) {
      const n = this.restarts.get(o) ?? 0;
      if (n >= RESTARTS) return 'whole';
      if (!this.room()) return 'wait';
      try {
        const b = N._createNodeBuilder(ro, ro.material);
        if (!stageable(N, b)) return 'whole';
        this.restarts.set(o, n + 1);
        h = { b, it: pieces(b), ms: 0, at: t0, o };
        this.halves.set(key, h);
      } catch { return 'whole'; }
    } else if (!this.room()) return 'wait';
    let done = false;
    try {
      do {
        done = this.run(h);
        if (h.b.objectSpecific !== false) throw new Error('object specific');
      } while (!done && this.used + this.now() - t0 < SLICE);
      if (done) {
        const st = N._createNodeBuilderState(h.b);
        st.usedTimes++; st.inlight = true;
        N.nodeBuilderCache.set(key, st);
        this.halves.delete(key);
        this.restarts.set(o, 0);
        this.stats.built++;
      }
    } catch {
      this.halves.delete(key);
      this.restarts.set(o, RESTARTS);
      this.stats.dropped++;
      this.charge(h, t0);
      return 'whole';
    }
    this.charge(h, t0);
    if (!done) { this.later(); return 'wait'; }
    this.spent = h.ms;
    return 'done';
  }

  private charge(h: Half, t0: number) {
    const t = this.now(), ms = t - t0, S = this.stats;
    h.ms += ms; h.at = t; this.used += ms;
    S.ms += ms; S.worst = Math.max(S.worst, this.used);
    if (!this.gave) { S.turns++; this.gave = true; }
    if (this.used > SLICE * 2) this.rest = t + (this.used - SLICE) * EASE;
  }
}

export function release(r: Any, ro: Any) {
  const g = r._geometries, drop = g?.deleteNodeAttributes;
  if (typeof drop === 'function') g.deleteNodeAttributes = () => {};
  try { ro.dispose(); } finally { if (typeof drop === 'function') g.deleteNodeAttributes = drop; }
}
