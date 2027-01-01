import * as THREE from 'three/webgpu';
import type { Fading, Held } from './popfade-gpu.ts';
import { FADE_SECONDS } from './popfade-shader.ts';

const MOST = 256;

export interface FadePart {
  indices: ArrayLike<number>;
  offset?: number;
  first?: number;
  count?: number;
  stamp: number;
  way: 'in' | 'out';
  done?: () => void;
}

interface Live { idx: Uint32Array; end: number; done?: () => void }

const tell = (done?: () => void) => { if (done) try { done(); } catch (e) { console.error('[popfade]', e); } };

function send(a: THREE.BufferAttribute, at: number, n: number) {
  if (a.updateRanges.length > 32) { a.clearUpdateRanges(); a.addUpdateRange(0, a.array.length); } else a.addUpdateRange(at, n);
  a.needsUpdate = true;
}

export function borrow(src: THREE.BufferGeometry, index: THREE.BufferAttribute) {
  const g = new THREE.BufferGeometry(), names = Object.keys(src.attributes);
  for (const k of names) g.setAttribute(k, src.attributes[k]);
  g.setIndex(index);
  g.userData = src.userData;
  return { g, free: () => { for (const k of names) g.deleteAttribute(k); g.dispose(); } };
}

export function beside(src: THREE.Mesh, g: THREE.BufferGeometry) {
  const m = new THREE.Mesh(g, src.material);
  m.name = `${src.name}:fade`;
  m.receiveShadow = src.receiveShadow; m.renderOrder = src.renderOrder; m.layers.mask = src.layers.mask;
  m.matrixAutoUpdate = false; m.matrix.copy(src.matrix); m.matrixWorld.copy(src.matrixWorld);
  m.raycast = () => {};
  m.userData = { ...src.userData, popcount: false, popFade: FADE_SECONDS };
  return m;
}

export class FadeLayer {
  readonly mesh: THREE.Mesh;
  readonly held: Held = { code: 1, copies: true, waiting: false, arriving: true, ready: false };
  private src: THREE.Mesh;
  private from: THREE.BufferGeometry;
  private stamps: THREE.BufferAttribute;
  private index: THREE.BufferAttribute;
  private free: () => void;
  private parts: Live[] = [];
  private used = 0;
  private gone = false;
  private host: { on: boolean; forget(l: FadeLayer): void; release(o: Fading): void };
  private readonly lost = () => this.dispose();

  constructor(src: THREE.Mesh, host: FadeLayer['host']) {
    this.src = src; this.from = src.geometry; this.host = host;
    this.stamps = new THREE.BufferAttribute(new Float32Array(src.geometry.attributes.position.count), 1);
    this.index = new THREE.BufferAttribute(new Uint32Array(3 * 4096), 1);
    const { g, free } = borrow(src.geometry, this.index);
    this.free = free;
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
    g.setDrawRange(0, 0);
    const m = (this.mesh = beside(src, g));
    m.frustumCulled = false;
    (m as Fading)._fadeCopies = this.stamps as THREE.InstancedBufferAttribute;
    (m as Fading)._fade = this.held;
    src.geometry.addEventListener('dispose', this.lost);
    src.parent!.add(m);
  }

  get ready() { return !this.gone && this.held.ready === true && this.host.on && this.src.geometry === this.from; }
  get size() { return this.parts.length; }

  add(p: FadePart): boolean {
    const n = p.indices.length, off = p.offset ?? 0;
    if (!this.ready || !n || !(p.stamp > 0) || this.parts.length >= MOST) return false;
    const idx = new Uint32Array(n);
    let lo = Infinity, hi = -1;
    for (let i = 0; i < n; i++) { const v = (idx[i] = p.indices[i] + off); if (v < lo) lo = v; if (v > hi) hi = v; }
    if (hi >= this.stamps.count) return false;
    const a = p.first ?? lo, len = p.count ?? hi - lo + 1;
    (this.stamps.array as Float32Array).fill(p.way === 'in' ? p.stamp : -p.stamp, a, a + len);
    send(this.stamps, a, len);
    this.parts.push({ idx, end: p.stamp + FADE_SECONDS, done: p.done });
    if (this.used + n > this.index.count) this.grow(this.used + n);
    (this.index.array as Uint32Array).set(idx, this.used);
    send(this.index, this.used, n);
    this.used += n;
    this.mesh.geometry.setDrawRange(0, this.used);
    this.mesh.visible = true;
    return true;
  }

  private grow(need: number) {
    const old = this.free, next = new THREE.BufferAttribute(new Uint32Array(Math.ceil(need * 1.5)), 1);
    (next.array as Uint32Array).set((this.index.array as Uint32Array).subarray(0, this.used));
    this.host.release(this.mesh);
    const { g, free } = borrow(this.from, next);
    g.boundingSphere = this.mesh.geometry.boundingSphere;
    this.mesh.geometry = g; this.index = next; this.free = free;
    old();
  }

  step(now: number) {
    if (this.src.geometry !== this.from) { this.dispose(); return; }
    this.held.code = now;
    this.mesh.visible = this.used > 0 || (!this.held.ready && (this.mesh as Fading)._fadeRoom !== false);
    if (!this.mesh.parent && this.src.parent) this.src.parent.add(this.mesh);
    if (!this.parts.length) return;
    this.mesh.material = this.src.material;
    let over: Live[] | null = null;
    for (const p of this.parts) if (now >= p.end) (over ??= []).push(p);
    if (!over) return;
    this.parts = this.parts.filter((p) => now < p.end);
    this.relay();
    for (const p of over) tell(p.done);
  }

  private relay() {
    const A = this.index.array as Uint32Array;
    this.used = 0;
    for (const p of this.parts) { A.set(p.idx, this.used); this.used += p.idx.length; }
    if (this.used) send(this.index, 0, this.used);
    this.mesh.geometry.setDrawRange(0, this.used);
    this.mesh.visible = this.used > 0;
  }

  finish() {
    const P = this.parts;
    if (!P.length) return;
    this.parts = []; this.relay();
    for (const p of P) tell(p.done);
  }

  dispose() {
    if (this.gone) return;
    this.gone = true;
    this.from.removeEventListener('dispose', this.lost);
    this.finish();
    this.mesh.removeFromParent();
    (this.mesh as Fading)._fade = null;
    this.host.release(this.mesh);
    this.host.forget(this);
    this.free(); this.stamps.dispose();
  }
}
