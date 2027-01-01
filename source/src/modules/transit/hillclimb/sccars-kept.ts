
import * as THREE from 'three/webgpu';
import { Batch, type Shape } from '../realism/kit.ts';
import { Pads, type Fit, type Foot } from '../realism/pad.ts';

type Arr = Float32Array | Uint8Array;
interface Col { name: string; size: number; normalized: boolean; data: Arr }
interface Piece { key: number[]; cols: Col[]; idx: Uint32Array; verts: number; bytes: number; used: number }

const ROOM = 4 << 20;

class Kept {
  private by = new WeakMap<object, Piece[]>();
  private all = new Set<{ list: Piece[]; p: Piece }>();
  private bytes = 0;
  private turn = 0;

  get(owner: object, key: number[], make: () => THREE.BufferGeometry): Piece {
    let list = this.by.get(owner);
    if (!list) this.by.set(owner, (list = []));
    for (const p of list) if (same(p.key, key)) { p.used = ++this.turn; return p; }
    const g = make(), cols: Col[] = [];
    let bytes = 0;
    for (const name in g.attributes) {
      const a = g.attributes[name] as THREE.BufferAttribute;
      cols.push({ name, size: a.itemSize, normalized: a.normalized, data: a.array as Arr });
      bytes += a.array.byteLength;
    }
    const idx = Uint32Array.from(g.index!.array);
    const p: Piece = { key, cols, idx, verts: cols[0].data.length / cols[0].size, bytes: bytes + idx.byteLength, used: ++this.turn };
    list.push(p); this.all.add({ list, p }); this.bytes += p.bytes;
    return p;
  }

  trim() {
    if (this.bytes <= ROOM) return;
    for (const e of [...this.all].sort((a, b) => a.p.used - b.p.used)) {
      if (this.bytes <= ROOM * 0.75) break;
      e.list.splice(e.list.indexOf(e.p), 1); this.all.delete(e); this.bytes -= e.p.bytes;
    }
  }
}

function same(a: number[], b: number[]) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return false;
  return true;
}

function merge(pieces: Piece[], narrow: boolean) {
  let verts = 0, n = 0;
  for (const p of pieces) { verts += p.verts; n += p.idx.length; }
  const g = new THREE.BufferGeometry();
  pieces[0].cols.forEach((c, i) => {
    const data = c.data instanceof Uint8Array ? new Uint8Array(verts * c.size) : new Float32Array(verts * c.size);
    let o = 0;
    for (const p of pieces) { const d = p.cols[i].data; data.set(d, o); o += d.length; }
    g.setAttribute(c.name, narrow ? new THREE.Float32BufferAttribute(data, c.size) : new THREE.BufferAttribute(data, c.size, c.normalized));
  });
  let wide = !narrow;
  if (narrow && verts > 65535) {
    let o = 0;
    for (const p of pieces) { if (!wide && o + p.verts > 65535) wide = p.idx.some((i) => o + i >= 65535); o += p.verts; }
  }
  const I = wide ? new Uint32Array(n) : new Uint16Array(n);
  for (let k = 0, o = 0, j = 0; j < pieces.length; j++) {
    const { idx, verts: v } = pieces[j];
    for (let i = 0; i < idx.length; i++) I[k++] = idx[i] + o;
    o += v;
  }
  g.setIndex(narrow ? (wide ? new THREE.Uint32BufferAttribute(I, 1) : new THREE.Uint16BufferAttribute(I, 1)) : new THREE.BufferAttribute(I, 1));
  g.computeBoundingSphere();
  return g;
}

const shapes = new Kept(), pads = new Kept();

export class KeptBatch extends Batch {
  private pieces: Piece[] = [];
  override get empty() { return !this.pieces.some((p) => p.idx.length); }
  override put(s: Shape, x: number, y: number, z: number, dx: number, dz: number, seed = 0, gx = 0, gz = 0) {
    this.pieces.push(shapes.get(s, [x, y, z, dx, dz, seed, gx, gz], () => { const b = new Batch(); b.put(s, x, y, z, dx, dz, seed, gx, gz); return b.build(); }));
  }
  override build() {
    if (!this.pieces.length) return super.build();
    const g = merge(this.pieces, false);
    shapes.trim();
    return g;
  }
}

export class KeptPads extends Pads {
  private pieces: Piece[] = [];
  override get empty() { return !this.pieces.some((p) => p.idx.length); }
  override add(fit: Fit, feet: Foot[], fine: boolean, seed: number, strip = 0) {
    const key = [fine ? 1 : 0, seed, strip];
    if (fine) for (const f of feet) key.push(f.x, f.z, f.hx, f.hz, f.k, f.soft);
    this.pieces.push(pads.get(fit, key, () => { const p = new Pads(); p.add(fit, feet, fine, seed, strip); return p.build(); }));
  }
  override build() {
    if (!this.pieces.length) return super.build();
    const g = merge(this.pieces, true);
    pads.trim();
    return g;
  }
}
