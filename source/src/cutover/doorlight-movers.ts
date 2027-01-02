import type * as THREE from 'three/webgpu';
import type { Any } from './api.ts';
import { along } from './door-geom.ts';
import type { Side, ViewSpec } from './door-view.ts';
import { wrap } from './doorlight-hooks.ts';



const PEOPLE = /^(character|crowd)([.:]|$)/;
export const TRAFFIC = /^vehicles([.:]|$)/;
const FAR = 1, NONE = 4;

export interface Around {
  spec: ViewSpec;
  body: Any;
  holds?: (x: number, y: number, z: number) => boolean;
  side(root: Any): Side;
  interior(root: Any): boolean;
}

export function outdoorMover(root: Any, A: Around): boolean {
  const u = root.userData ?? {}, name: string = root.name ?? '';
  if (root === A.body || u.walkinInside === true || u.walkinShared || u.walkinLeaf || name === 'crowd:inside') return false;
  const told = u.walkinOutside === true;
  if (!told && !PEOPLE.test(name)) return false;
  if (name === 'crowd' && root.isMesh && root.geometry?.attributes?.aPlace?.count === 2) return false;
  if (A.interior(root)) return false;
  const given = A.spec.side?.(root, root, false);
  if (given === 'inside' || given === 'none' || given === 'twice') return false;
  if (told) return true;
  const k = A.side(root);
  if (k === 'outside') return true;
  if (k !== 'both' || name !== 'character') return false;
  const e = root.matrixWorld.elements, x = e[12], y = e[13], z = e[14], o = A.spec.openings?.[0];
  if (A.holds) return !A.holds(x, y + 1, z);
  return !o || along(o, x, z) >= -(o.deep ?? 0);
}

const rootOf = (o: Any, scene: Any) => { while (o.parent && o.parent !== scene) o = o.parent; return o; };

function shows(root: Any) {
  if (!root.visible) return false;
  if (root.isMesh) return true;
  for (const c of root.children) if (c.visible) return true;
  return false;
}

export class Movers {
  readonly stats = { frames: 0, roots: 0, first: 0, skipped: 0, spared: 0 };
  private spared = new Set<Any>();
  private r: Any;
  private scene: Any;
  private camera: Any;
  private known = new Map<Any, boolean>();
  private A: Around | null = null;
  private early: Any[] = [];
  private all: Any[] = [];

  constructor(r: Any, scene: THREE.Scene, camera: THREE.Camera) { this.r = r; this.scene = scene; this.camera = camera; }

  begin(A: Around | null) {
    this.A = A; this.known.clear(); this.spared.clear();
    let n = 0;
    if (A) for (const o of this.scene.children as Any[]) if (!o.isLight && shows(o) && this.has(o)) n++;
    this.stats.roots = n;
    return n;
  }
  end() { this.A = null; this.known.clear(); this.spared.clear(); this.held.length = 0; }

  spare(needs: (root: Any) => boolean) {
    let n = 0;
    for (const [o, k] of this.known) {
      if (!k) continue;
      if (needs(o)) n++; else this.spared.add(o);
    }
    this.stats.spared += this.spared.size;
    return n;
  }
  hold(ready: (root: Any) => boolean, ahead: (root: Any) => void) {
    let n = 0;
    const later: Any[] = [];
    this.held.length = 0;
    for (const [o, k] of this.known) {
      if (!k) continue;
      if (this.spared.has(o)) later.push(o);
      else if (ready(o)) n++;
      else { this.spared.add(o); this.held.push(o); }
    }
    for (const o of later) ahead(o);
    return n;
  }
  private held: Any[] = [];
  withdraw(root: Any) { this.spared.add(root); }
  admit(ready: (root: Any) => boolean) {
    let n = 0;
    for (const o of this.held) if (ready(o)) { this.spared.delete(o); n++; }
    this.held.length = 0;
    return n;
  }
  twice = (root: Any): boolean => this.has(root) && !this.spared.has(root);

  has = (root: Any): boolean => {
    if (!this.A) return false;
    let k = this.known.get(root);
    if (k === undefined) this.known.set(root, (k = outdoorMover(root, this.A)));
    return k;
  };
  private owns(it: Any) { return this.twice(rootOf(it.object, this.scene)); }

  first(of: { renderTarget: Any }, laid: (enc: GPUCommandEncoder) => void): () => void {
    const r = this.r, { scene, camera } = this;
    if (typeof r._renderObjects !== 'function' || typeof r.backend?._resetRenderContextData !== 'function') return () => {};
    let done = false;
    return wrap(r, '_renderObjects', (was) => (items: Any[], cam: Any, s: Any, lights: Any, pass: Any = null) => {
      if (done || pass !== null || s !== scene || cam !== camera || s.overrideMaterial || r._precompilationState != null || r._renderTarget !== of.renderTarget || !items.length) return was.call(r, items, cam, s, lights, pass);
      done = true;
      const L = r._renderLists?.get?.(s, cam, r.lighting);
      if (L && (items === L.transparent || !L.opaque?.length)) return was.call(r, items, cam, s, lights, pass);
      const rc = r._currentRenderContext, be = r.backend, d = rc && be.get(rc);
      if (r._currentRenderObjectFunction !== r.renderObject || r._currentRenderBundle || !d?.currentPass || !d.encoder || !d.descriptor?.depthStencilAttachment) {
        this.stats.skipped++;
        return was.call(r, items, cam, s, lights, pass);
      }
      const { early, all } = this;
      early.length = all.length = 0;
      for (const it of items) if (this.owns(it)) early.push(it);
      if (!early.length) return was.call(r, items, cam, s, lights, pass);
      this.stats.first += early.length;
      try {
        was.call(r, early, cam, s, lights, pass);
        between(r, d, laid);
        for (const it of items) all.push(it);
        let n = 0;
        for (const it of all) if (!this.owns(it)) items[n++] = it;
        items.length = n;
        return was.call(r, items, cam, s, lights, pass);
      } finally {
        if (all.length) { items.length = all.length; for (let i = 0; i < all.length; i++) items[i] = all[i]; }
        early.length = all.length = 0;
      }
    });
  }

  last(S: Any, uncover: (enc: GPUCommandEncoder, z: GPUTexture, before: GPUTexture, mask: GPUTextureView) => void): () => void {
    if (typeof S?.draw !== 'function' || typeof S.between !== 'function') return () => {};
    return wrap(S, 'draw', (was) => (plan: Any, L: Any, draw: (l: Any[], p?: Any) => void) => {
      if (!(plan.count > 0) || !plan.mask || !Array.isArray(S.both)) return was.call(S, plan, L, draw);
      const late = this.early, where = plan.where, all: Any[] = L.opaque;
      late.length = 0;
      try {
        plan.where = (o: Any, clear: boolean) => {
          const k = where(o, clear);
          return !clear && k !== NONE && k !== FAR && this.has(rootOf(o, this.scene)) ? (plan.inside ? FAR : NONE) : k;
        };
        if (!plan.inside) for (const it of all) if (this.owns(it) && where(it.object, false) !== NONE) late.push(it);
        was.call(S, plan, L, (l: Any[], p?: Any) => {
          if (l === S.both) {
            const rest = this.all;
            rest.length = 0;
            for (const it of l) if (!this.owns(it)) rest.push(it); else if (!late.includes(it)) late.push(it);
            if (rest.length) draw(rest, p);
            return;
          }
          draw(l, p);
        });
        const K = S.K, M = K?.M;
        if (!late.length) return;
        if (!M || S.covered !== M.out) { draw(late); return; }
        this.stats.first += late.length;
        S.between((e: GPUCommandEncoder) => e.copyTextureToTexture({ texture: K.z }, { texture: M.mid }, [K.w, K.h]));
        draw(late);
        S.between((e: GPUCommandEncoder) => uncover(e, K.z, M.mid, M.out.view));
      } finally { plan.where = where; late.length = this.all.length = 0; }
    });
  }
}

function between(r: Any, d: Any, f: (enc: GPUCommandEncoder) => void) {
  const be = r.backend, desc = d.descriptor;
  d.currentPass.end();
  try { f(d.encoder); } finally {
    for (const a of desc.colorAttachments) if (a) a.loadOp = 'load';
    desc.depthStencilAttachment.depthLoadOp = 'load';
    be._continueTimestampQuery?.(desc);
    d.currentPass = d.encoder.beginRenderPass(desc);
    be._resetRenderContextData(d);
  }
}
