import type * as THREE from 'three/webgpu';
import type { Run } from '../../core/insets.ts';
import { partsOf, Ranges, touch, type Part } from '../../core/ranges.ts';
import { boundsInto, followCuts, trim, type Owned, type Packed } from './scene.ts';

export interface Piece { id: string; f: Float32Array; c: Uint8Array; idx: Uint32Array; wear?: Int16Array;   runs?: Run[] }

export interface ArenaHost<P extends Piece> {
  finish?(p: Packed): void;
  raw(p: Packed): THREE.Mesh;
  track(o: Owned): () => void;
  place(p: P): number;
}

const SPARE = 1.5, LEAST = 8192;
const grow = (need: number, had = 0) => Math.ceil(Math.max(need * SPARE, Math.min(had, need * 2)));
const NO_F = new Float32Array(0), NO_C = new Uint8Array(0);
const none = () => [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
const join = (o: number[], q: ArrayLike<number>) => { for (let i = 0; i < 3; i++) { o[i] = Math.min(o[i], q[i]); o[i + 3] = Math.max(o[i + 3], q[i + 3]); } };

interface Held<P> extends Part { s: P; v: number; nv: number; off: () => void }
interface Store<P> { mesh: THREE.Mesh; f: Float32Array; c: Uint8Array; idx: Uint32Array; wear: Int16Array | undefined; ws: number; lanes: THREE.InterleavedBuffer; tint: THREE.BufferAttribute; worn: THREE.InterleavedBuffer | undefined; verts: Ranges; index: Ranges;   held: Held<P>[] }

export class PieceArena<P extends Piece> {
  private host: ArenaHost<P>;
  private root: THREE.Object3D;
  private S?: Store<P>;
  constructor(host: ArenaHost<P>, root: THREE.Object3D) { this.host = host; this.root = root; }

  dispose() { if (this.S) this.free(this.S); this.S = undefined; }
  private free(S: Store<P>) { for (const h of S.held) h.off(); this.root.remove(S.mesh); S.mesh.geometry.dispose(); }

  sync(pieces: Iterable<P>) {
    const want = new Set(pieces), S = this.S, inside = new Set<P>(), place = this.host.place, byPlace = (a: P, b: P) => place(a) - place(b);
    if (!want.size) { this.dispose(); return; }
    if (S) {
      S.held = S.held.filter((h) => {
        if (want.has(h.s)) { inside.add(h.s); return true; }
        h.off();
        S.idx.fill(0, h.start, h.end); touch(S.mesh.geometry.index!, h.start, h.end - h.start);
        S.index.give(h.start, h.end - h.start); S.verts.give(h.v, h.nv);
        return false;
      });
    }
    const fresh = [...want].filter((s) => !inside.has(s)).sort(byPlace);
    let nv = S ? S.verts.used : 0, ni = S ? S.index.used : 0;
    for (const s of fresh) {
      this.host.finish?.({ f: s.f, c: s.c, idx: s.idx, spans: [[s.id, 0, s.idx.length]] });
      nv += s.c.length / 4; ni += s.idx.length;
    }
    if (S && nv <= S.verts.size && ni <= S.index.size && (S.verts.size <= 4 * LEAST || nv * 3 > S.verts.size)) {
      fresh.sort((a, b) => b.idx.length - a.idx.length);
      const V = S.verts.clone(), I = S.index.clone();
      if (fresh.every((s) => V.take(s.c.length / 4) >= 0 && I.take(s.idx.length) >= 0)) { for (const s of fresh) this.add(S, s, true); this.retrim(S); return; }
      fresh.sort(byPlace);
    }
    const cv = Math.max(LEAST, grow(nv, S?.verts.size)), ci = 3 * Math.ceil(Math.max(LEAST * 1.5, grow(ni, S?.index.size)) / 3);
    const f = new Float32Array(cv * 10), c = new Uint8Array(cv * 4), idx = new Uint32Array(ci);
    const mesh = this.host.raw({ f, c, idx, spans: [] }), g = mesh.geometry;
    const worn = (g.attributes.aWear as THREE.InterleavedBufferAttribute | undefined)?.data;
    const N: Store<P> = {
      mesh, f, c, idx, wear: worn?.array as Int16Array | undefined, ws: worn?.stride ?? 0, worn,
      lanes: (g.attributes.position as THREE.InterleavedBufferAttribute).data, tint: g.attributes.aTint as THREE.BufferAttribute,
      verts: new Ranges(cv), index: new Ranges(ci), held: [],
    };
    const all = fresh.filter((s) => s.f !== NO_F);
    for (const { s, v, nv: n } of S?.held ?? []) {
      s.f = S!.f.subarray(v * 10, (v + n) * 10); s.c = S!.c.subarray(v * 4, (v + n) * 4); s.wear = S!.wear?.subarray(v * S!.ws, (v + n) * S!.ws);
      all.push(s);
    }
    for (const s of all.sort(byPlace)) this.add(N, s, false);
    this.S = N; this.retrim(N);
    if (S) this.free(S);
    this.root.add(mesh);
  }

  private add(S: Store<P>, s: P, live: boolean) {
    const nv = s.c.length / 4, ni = s.idx.length, H = S.held;
    if (S.verts.find(nv) < 0 || S.index.find(ni) < 0) return false;
    const v = S.verts.take(nv), start = S.index.take(ni), end = start + ni;
    S.f.set(s.f, v * 10); S.c.set(s.c, v * 4);
    if (S.wear && s.wear) S.wear.set(s.wear, v * S.ws);
    const from = s.idx, to = S.idx;
    for (let i = 0; i < ni; i++) to[start + i] = from[i] + v;
    s.f = NO_F; s.c = NO_C; s.wear = undefined;
    const g = S.mesh.geometry, list: Owned = [[s.id, { attr: g.index!, start, end }]];
    if (live) {
      touch(S.lanes, v * 10, nv * 10); touch(S.tint, v * 4, nv * 4); touch(g.index!, start, ni);
      if (S.worn) touch(S.worn, v * S.ws, nv * S.ws);
    }
    const stop = s.runs && followCuts(g, list, s.runs.map((r) => ({ ...r, start: start + r.start, end: start + r.end })));
    const drop = this.host.track(list), off = stop ? () => { stop(); drop(); } : drop, box = new Float64Array(6);
    boundsInto(S.f, v, v + nv, box, 0);
    let at = H.length;
    while (at > 0 && H[at - 1].start > start) at--;
    H.splice(at, 0, { s, v, nv, start, end, box, off });
    return true;
  }

  private retrim(S: Store<P>) {
    const H = S.held, g = S.mesh.geometry, B = g.boundingBox!, last = H[H.length - 1];
    partsOf.set(g, H);
    const cuts = [H[0].start], groups: number[][] = [], all = none();
    let b = none();
    for (let i = 0; i < H.length; i++) {
      const h = H[i];
      join(b, h.box); join(all, h.box);
      if (h.end - cuts[cuts.length - 1] >= 900 && last.end - h.end >= 450) { groups.push(b); cuts.push(H[i + 1].start); b = none(); }
    }
    groups.push(b); cuts.push(last.end);
    B.min.set(all[0], all[1], all[2]); B.max.set(all[3], all[4], all[5]);
    B.getBoundingSphere(g.boundingSphere!);
    trim(S.mesh, Uint32Array.from(cuts), Float64Array.from(groups.flat()), last.end);
  }
}
