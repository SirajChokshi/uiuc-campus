import type * as THREE from 'three/webgpu';


interface Tris { pos: ArrayLike<number>; idx: ArrayLike<number> }

export interface MergeHost<S, O> {
  mesh: THREE.Mesh;
  room(vertices: number, indices: number): void;
  parts(s: S): readonly Tris[];
  put(s: S, o: O, at: number): void;
}

interface Slot<S, O> { s: S; o: O; v: number; nv: number; idx: Uint32Array; turn: number }
interface Kind<S, O> { nv: number; ni: number; slots: Map<O, Slot<S, O>>; free: Slot<S, O>[]; left: number }

export class KeptMerge<S extends object, O extends object> {
  count = 0;
  private live: Slot<S, O>[] = [];
  private host: MergeHost<S, O>;
  private kinds = new Map<S, Kind<S, O>>();
  private shapes: S[] = [];
  private of: Kind<S, O>[] = [];
  private places: O[] = [];
  private I = new Uint32Array(0);
  private n = 0; private top = 0; private turn = 0;

  constructor(host: MergeHost<S, O>) { this.host = host; }

  begin() { this.n = 0; }
  add(s: S, o: O) { this.shapes[this.n] = s; this.places[this.n++] = o; }

  private clear() {
    for (const k of this.kinds.values()) { k.slots.clear(); k.free.length = 0; }
    this.kinds.clear(); this.live = []; this.top = this.count = 0;
  }

  private kind(s: S) {
    let k = this.kinds.get(s);
    if (!k) {
      k = { nv: 0, ni: 0, slots: new Map(), free: [], left: 0 };
      for (const p of this.host.parts(s)) { k.nv += p.pos.length / 3; k.ni += p.idx.length; }
      this.kinds.set(s, k);
    }
    return k;
  }

  commit() {
    const { host, shapes, places, of, n } = this, mesh = host.mesh, turn = ++this.turn;
    let nv = 0, ni = 0, more = 0;
    for (let i = 0; i < n; i++) {
      const k = (of[i] = i && shapes[i - 1] === shapes[i] ? of[i - 1] : this.kind(shapes[i])), q = k.slots.get(places[i]);
      if (!k.ni) continue;
      nv += k.nv; ni += k.ni;
      if (q) q.turn = turn; else more += k.nv;
    }
    const cap = this.I.length ? mesh.geometry.attributes.position.count : 0;
    if (ni > this.I.length) this.grow(nv, ni);
    else if (this.top + more > cap) {
      for (const k of this.kinds.values()) {
        for (const [o, q] of k.slots) if (q.turn !== turn) { k.slots.delete(o); k.free.push(q); }
        k.left = k.free.length;
      }
      let need = 0;
      for (let i = 0; i < n; i++) { const k = of[i]; if (k.ni && !k.slots.has(places[i])) { if (k.left) k.left--; else need += k.nv; } }
      if (this.top + need > cap) { if (nv > cap * 0.8) this.grow(nv, ni); else this.clear(); }
    }
    if (shapes.length > n) shapes.length = places.length = of.length = n;
    if (!this.I.length) { mesh.visible = false; return; }

    const g = mesh.geometry, I = this.I, live = this.live;
    let m = 0, at = 0, same = 0, intact = true, lo = Infinity, hi = 0;
    for (let i = 0; i < n; i++) {
      const k = of[i], o = places[i];
      if (!k.ni) continue;
      let q = k.slots.get(o);
      if (!q) {
        intact = false;
        q = k.free.pop() ?? this.open(shapes[i], o, k);
        q.o = o; q.turn = turn; k.slots.set(o, q);
        host.put(q.s, o, q.v);
        if (q.v < lo) lo = q.v;
        if (q.v + q.nv > hi) hi = q.v + q.nv;
      }
      if (intact && live[m] === q) { at += k.ni; same = at; }
      else { intact = false; live[m] = q; I.set(q.idx, at); at += k.ni; }
      m++;
    }
    const changed = !intact || m !== live.length;
    live.length = m; this.count = at;
    mesh.visible = at > 0;
    if (hi > lo) for (const key in g.attributes) { const a = g.attributes[key] as THREE.BufferAttribute; mark(a, lo * a.itemSize, (hi - lo) * a.itemSize); }
    if (!at) return;
    g.setDrawRange(0, at);
    if (changed) {
      const from = Math.min(same, at - 3);
      mark(g.index!, from, at - from);
    }
  }

  private grow(nv: number, ni: number) {
    this.clear();
    this.host.room(Math.ceil(nv * 1.15), ni);
    this.I = this.host.mesh.geometry.index!.array as Uint32Array<ArrayBuffer>;
  }

  private open(s: S, o: O, k: Kind<S, O>): Slot<S, O> {
    this.kinds.set(s, k);
    const q: Slot<S, O> = { s, o, v: this.top, nv: k.nv, idx: new Uint32Array(k.ni), turn: 0 };
    for (let j = 0, b = q.v, w = 0, P = this.host.parts(s); j < P.length; j++) {
      const J = P[j].idx;
      for (let c = 0; c < J.length; c++) q.idx[w++] = J[c] + b;
      b += P[j].pos.length / 3;
    }
    this.top += k.nv;
    return q;
  }
}

function mark(a: THREE.BufferAttribute, start: number, count: number) {
  const R = a.updateRanges;
  if (R.length) {
    let end = start + count;
    for (const r of R) { start = Math.min(start, r.start); end = Math.max(end, r.start + r.count); }
    count = end - start; a.clearUpdateRanges();
  }
  a.addUpdateRange(start, count);
  a.needsUpdate = true;
}

const NONE = new Float32Array(0);
