import * as THREE from 'three/webgpu';
import { pacingOf } from '../../../core/pipelines.ts';
import type { N } from '../tsl.ts';
import { foretold } from './walkin-quick-foretold.ts';

const carrier: N = new (THREE as N).Node('float');
carrier.updateBeforeType = THREE.NodeUpdateType.FRAME;
carrier.updateBefore = () => false;

export function markResolved(b: N) {
  b.lcResolved = true;
  b.sequentialNodes?.add(carrier);
}

export const recorded = (m: N): boolean => !!m.isMeshStandardMaterial && m.lights !== false && !m.fragmentNode && !m.lightMap && !m.lightMapNode && m.userData?.ownLight !== true && !(m.transmission > 0);

interface Seen { m: N; lights: N; rc: N; ro: N; st: N; late: boolean; root: N; next: Seen | null }
interface Kin { foreign: N; usual: boolean; at: number }
const FRESH = 30;

function rootOf(o: N): N {
  while (o.parent && o.parent.parent) o = o.parent;
  return o;
}

export class LateDraws {
  closed = false;
  private one: N[] = [null];
  private scene: N = null;
  private cam: N = null;
  readonly after: N[] = [];
  missed = 0;
  unseen = 0;
  private r: N;
  private known = new WeakMap<object, boolean>();
  private guess = new WeakMap<object, boolean>();
  private kin = new WeakMap<object, Kin>();
  private usual: N = null;
  private tick = 0;
  private seen = new WeakMap<object, Seen>();
  private keys: N[] = [null, null, null, null];
  private rc: N = null;
  private lights: N = null;
  private late = false;

  static usable(r: N) { return typeof r._renderObjectDirect === 'function' && typeof r._nodes?._createNodeBuilderState === 'function' && typeof r._objects?.get === 'function'; }

  constructor(r: N) {
    this.r = r;
    const nodes = r._nodes, make = nodes._createNodeBuilderState, draw = r._renderObjectDirect, self = this;
    nodes._createNodeBuilderState = function (b: N) {
      const st = make.call(this, b), before: N[] | undefined = st.updateBeforeNodes, i = before ? before.indexOf(carrier) : -1;
      if (i >= 0) before!.splice(i, 1);
      st.lcResolved = b.lcResolved === true || i >= 0;
      if (b.material && r.getMRT?.() && (!self.usual || b.lightsNode === self.usual)) self.guess.set(b.material, !st.lcResolved);
      return st;
    };
    const hook = function (o: N, m: N, s: N, cam: N, lights: N, group: N, clip: N, pass: N) {
      const out = draw.call(r, o, m, s, cam, lights, group, clip, pass);
      if (self.rc !== null && r._currentRenderContext === self.rc) self.learn(o, m, lights, pass);
      return out;
    };
    if (r._handleObjectFunction === draw) r._handleObjectFunction = hook;
    r._renderObjectDirect = hook;
  }

  private takes(m: N): boolean {
    let k = this.known.get(m);
    if (k === undefined) this.known.set(m, (k = recorded(m)));
    return k;
  }

  private find(o: N, m: N): Seen | null {
    for (let e = this.seen.get(o) ?? null; e; e = e.next) if (e.m === m) return e;
    return null;
  }

  private peek(o: N, m: N, rc: N, lights: N, pass: N = null): N {
    const map = this.r._objects.getChainMap?.(pass);
    if (!map) return null;
    const k = this.keys;
    k[0] = o; k[1] = m; k[2] = rc; k[3] = lights;
    const ro = map.get(k) ?? null;
    k.fill(null);
    return ro;
  }

  private verdict(ro: N, lights: N, usual: N): boolean {
    const st = ro._nodeBuilderState;
    let v = st.lcResolved;
    if (v === undefined) {
      const plain = this.plainOf(ro);
      if (plain?.lcResolved === undefined) return lights !== usual || !!this.guess.get(ro.material);
      v = st.lcResolved = plain.lcResolved;
    }
    return !v;
  }

  private plainOf(ro: N): N {
    const own = ro.clippingContextCacheKey, cache = this.r._nodes.nodeBuilderCache;
    if (!cache) return null;
    if (!own) return cache.get(ro.initialCacheKey) ?? null;
    if (typeof ro.getCacheKey !== 'function') return null;
    ro.clippingContextCacheKey = '';
    try { return cache.get(ro.getCacheKey()) ?? null; } finally { ro.clippingContextCacheKey = own; }
  }

  private learn(o: N, m: N, lights: N, pass: N) {
    if (!this.takes(m)) return;
    const rc = this.rc;
    let e = this.find(o, m);
    if (e && e.lights === lights && e.rc === rc && e.ro._nodeBuilderState === e.st && e.ro.version === m.version && e.ro.object === o) {
      if (e.late !== this.late) this.miss(e.ro);
      if (this.mixed) this.note(e.root, lights);
      return;
    }
    let ro = this.peek(o, m, rc, lights);
    if (!ro?._nodeBuilderState && pass !== null) ro = this.peek(o, m, rc, lights, pass);
    if (!ro?._nodeBuilderState) return;
    e = this.keep(e, o, m, lights, rc, ro, this.lights);
    if (lights !== this.lights) this.mixed = true;
    if (this.mixed) this.note(e.root, lights);
    if (e.late !== this.late) this.miss(ro);
  }

  private keep(e: Seen | null, o: N, m: N, lights: N, rc: N, ro: N, usual: N): Seen {
    const late = this.verdict(ro, lights, usual);
    if (!e) this.seen.set(o, (e = { m, lights, rc, ro, st: null, late, root: rootOf(o), next: this.seen.get(o) ?? null }));
    e.lights = lights; e.rc = rc; e.ro = ro; e.st = ro._nodeBuilderState; e.late = late;
    if (lights === usual) this.guess.set(m, late);
    return e;
  }

  private miss(ro: N) {
    const P = this.r._pipelines;
    if (P?.isReady && !P.isReady(ro)) this.unseen++; else this.missed++;
  }

  private ahead(it: N, rc: N, lights: N): N {
    const r = this.r, pace = pacingOf(r);
    if (!pace?.shader) {
      const ro = this.peek(it.object, it.material, rc, lights);
      return ro?._nodeBuilderState ? ro : null;
    }
    const ro = r._objects.get(it.object, it.material, this.scene, this.cam, lights, rc, it.clippingContext, null);
    if (!ro._nodeBuilderState) { ro.drawRange = it.object.geometry.drawRange; ro.group = it.group; }
    return pace.shader(ro) ? ro : null;
  }

  private mixed = false;

  private note(root: N, lights: N) {
    let k = this.kin.get(root);
    if (!k) { if (lights === this.lights) return; this.kin.set(root, (k = { foreign: null, usual: false, at: this.tick })); }
    if (k.at !== this.tick) { k.foreign = null; k.usual = false; k.at = this.tick; }
    if (lights === this.lights) k.usual = true; else k.foreign = lights;
  }

  private place(it: N, rc: N, lights: N): boolean {
    const m = it.material, o = it.object;
    if (!this.takes(m)) return false;
    const e = this.find(o, m);
    if (e && e.rc === rc && e.ro._nodeBuilderState === e.st && e.ro.version === m.version && e.ro.object === o) return e.late;
    let use = e ? e.lights : lights;
    if (!e && foretold.lights) use = foretold.lights(o, m, lights);
    else if (!e && this.mixed) {
      const k = this.kin.get(rootOf(o));
      if (k && k.foreign && !k.usual && this.tick - k.at <= FRESH) use = k.foreign;
    }
    const ro = this.ahead(it, rc, use);
    if (ro) return this.keep(e, o, m, use, rc, ro, lights).late;
    if (e) return e.late;
    return use !== lights || !!this.guess.get(m);
  }

  draw(items: N[], rc: N, cam: N, scene: N, lights: N, draw: (items: N[]) => void) {
    const B = this.after, one = this.one;
    B.length = 0;
    this.usual = lights; this.tick++; this.cam = cam; this.scene = scene;
    this.watch(rc, lights, false, () => {
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (this.closed) { one[0] = it; draw(one); continue; }
        if (this.place(it, rc, lights)) { B.push(it); continue; }
        one[0] = it; draw(one);
      }
    });
  }

  watch(rc: N, lights: N, late: boolean, draw: () => void) {
    const r0 = this.rc, l0 = this.lights, w0 = this.late;
    this.rc = rc; this.lights = lights; this.late = late;
    try { draw(); } finally { this.rc = r0; this.lights = l0; this.late = w0; }
  }

  clear() { this.after.length = 0; this.one[0] = null; this.closed = false; }
}
