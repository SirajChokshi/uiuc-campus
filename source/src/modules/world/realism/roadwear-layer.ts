import * as THREE from 'three/webgpu';
import type { Piece } from './roadwear-plan.ts';

const LAYOUT = [['position', 3, 0], ['rwUv', 2, 3], ['rwA', 4, 5], ['rwB', 4, 9], ['rwC', 4, 13]] as const;
const SPARE = 1.5;

const boxes = new WeakMap<Piece, Float64Array>();
function boxOf(p: Piece, stride: number) {
  let b = boxes.get(p);
  if (b) return b;
  b = Float64Array.of(Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity);
  for (let i = 0; i < p.v.length; i += stride) for (let k = 0; k < 3; k++) { const v = p.v[i + k]; if (v < b[k]) b[k] = v; if (v > b[k + 3]) b[k + 3] = v; }
  boxes.set(p, b);
  return b;
}
const BRIDGE = 2048;
function joined(r: [number, number][]) {
  r.sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const [at, n] of r) {
    if (!n) continue;
    const last = out[out.length - 1];
    if (last && at - (last[0] + last[1]) <= BRIDGE) last[1] = at + n - last[0]; else out.push([at, n]);
  }
  return out;
}
const both = new THREE.Box3(), one = new THREE.Box3();

export class Layer {
  mesh: THREE.Mesh;
  private v = new Float32Array(0);
  private idx = new Uint32Array(0);
  private buf: THREE.InterleavedBuffer | null = null;
  private at = new Map<Piece, number>();
  private end = 0;
  private gaps: { at: number; n: number }[] = [];
  private shown: Piece[] = [];
  private stride: number;

  constructor(name: string, mat: THREE.Material, order: number, stride: number) {
    this.stride = stride;
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    Object.assign(this.mesh, { name, receiveShadow: true, renderOrder: order, matrixAutoUpdate: false, frustumCulled: false, visible: false });
  }

  fill(list: Piece[]) {
    if (this.buf && list.length === this.shown.length && list.every((p, i) => p === this.shown[i])) return;
    let nv = 0, ni = 0;
    for (const p of list) { nv += p.v.length; ni += p.i.length; }
    this.shown = list;
    this.mesh.visible = ni > 0;
    if (!ni) { this.drop(); return; }
    const want = new Set(list);
    for (const [p, at] of this.at) if (!want.has(p)) { this.at.delete(p); this.free(at, p.v.length); }
    let fresh = nv > this.v.length || ni > this.idx.length || !this.buf;
    const added: Piece[] = [];
    if (!fresh) for (const p of list) {
      if (this.at.has(p)) continue;
      const at = this.take(p.v.length);
      if (at < 0) { fresh = true; break; }
      this.at.set(p, at); added.push(p);
    }
    const grown = nv > this.v.length || ni > this.idx.length || !this.buf;
    if (fresh) {
      if (grown) this.make(Math.ceil((nv * SPARE) / this.stride) * this.stride + this.stride * 256, Math.ceil(ni * SPARE) + 512);
      this.at.clear(); this.gaps = []; this.end = 0; added.length = list.length;
      list.forEach((p, k) => { this.at.set(p, this.end); this.end += p.v.length; added[k] = p; });
    }
    const buf = this.buf!, g = this.mesh.geometry, ix = g.index!;
    for (const p of added) this.v.set(p.v, this.at.get(p)!);
    if (added.length && !grown) {
      if (fresh) { buf.clearUpdateRanges(); buf.addUpdateRange(0, this.end); }
      else for (const [at, n] of joined(added.map((p) => [this.at.get(p)!, p.v.length]))) buf.addUpdateRange(at, n);
      buf.needsUpdate = true;
    }
    let o = 0;
    both.makeEmpty();
    for (const p of list) {
      const b = boxOf(p, this.stride);
      if (p.v.length) both.union(one.set(one.min.fromArray(b), one.max.fromArray(b, 3)));
      const base = this.at.get(p)! / this.stride, I = p.i, out = this.idx;
      for (let k = 0; k < I.length; k++) out[o + k] = I[k] + base;
      o += I.length;
    }
    ix.clearUpdateRanges(); ix.addUpdateRange(0, ni); ix.needsUpdate = true;
    g.setDrawRange(0, ni);
    g.boundingSphere = both.getBoundingSphere(g.boundingSphere ?? new THREE.Sphere());
  }

  private drop() { this.at.clear(); this.gaps = []; this.end = 0; this.mesh.geometry.setDrawRange(0, 0); }

  private make(nv: number, ni: number) {
    this.mesh.geometry.dispose();
    this.v = new Float32Array(Math.max(nv, this.v.length)); this.idx = new Uint32Array(Math.max(ni, this.idx.length));
    const buf = (this.buf = new THREE.InterleavedBuffer(this.v, this.stride)), g = new THREE.BufferGeometry();
    for (const [n, s, o] of LAYOUT) g.setAttribute(n, new THREE.InterleavedBufferAttribute(buf, s, o));
    g.setIndex(new THREE.BufferAttribute(this.idx, 1));
    this.mesh.geometry = g;
  }

  private take(n: number) {
    for (let i = 0; i < this.gaps.length; i++) {
      const q = this.gaps[i];
      if (q.n < n) continue;
      const at = q.at;
      q.at += n; q.n -= n;
      if (!q.n) this.gaps.splice(i, 1);
      return at;
    }
    if (this.end + n > this.v.length) return -1;
    this.end += n;
    return this.end - n;
  }
  private free(at: number, n: number) {
    if (!n) return;
    const G = this.gaps;
    let i = 0;
    while (i < G.length && G[i].at < at) i++;
    if (i < G.length && G[i].at === at + n) { n += G[i].n; G.splice(i, 1); }
    if (i > 0 && G[i - 1].at + G[i - 1].n === at) { i--; at = G[i].at; n += G[i].n; G.splice(i, 1); }
    if (at + n === this.end) this.end = at; else G.splice(i, 0, { at, n });
  }
}
