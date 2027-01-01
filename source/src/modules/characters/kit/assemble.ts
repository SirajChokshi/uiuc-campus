import * as THREE from 'three/webgpu';
import type { Piece } from '../authored.ts';
import { Covers } from './cover.ts';
import type { Mask } from './mask.ts';
import { SLOTS, wornParts, type CrowdKit, type KitCost, type Parts } from './format.ts';
import { layoutOf, pick, setLayout, type Layout, type Range } from './layout.ts';

const KEPT = 96;

export interface Shared {
  piece: Piece;
  layout: Layout;
  all: Uint16Array | Uint32Array;
  of: Map<string, number[]>;
  covers?: Covers;
}

export interface Assembly {
  key: string;
  parts: Parts;
  pieces: Piece[];
  from: number[];
}

export class KitLevel {
  readonly kit: CrowdKit;
  readonly level: number;
  readonly shared: Shared[];
  readonly cost: KitCost | null;
  mask: THREE.Texture | null = null;
  texels: Mask | null = null;
  hair: (Uint8Array | null)[] = [];
  facial: { data: Uint8Array; n: number } | null = null;
  readonly base: Assembly;
  private made = new Map<string, Assembly>();
  private asked = new WeakMap<Parts, Assembly>();

  constructor(kit: CrowdKit, level: number, pieces: Piece[]) {
    this.kit = kit; this.level = level;
    this.cost = kit.cost.find((c) => c.level === level) ?? null;
    this.shared = pieces.map((piece) => {
      const g = piece.geometry, layout = layoutOf(g);
      if (!layout || !g.index) throw new Error('crowd kit lost its parts');
      const all = g.index.array as Uint16Array | Uint32Array, of = new Map<string, number[]>();
      layout.ranges.forEach((r: Range, i) => { const k = `${r.slot}/${r.name}`; of.set(k, [...(of.get(k) ?? []), i]); });
      return { piece, layout, all, of };
    });
    const parts = wornParts(kit), drawn: Piece[] = [], from: number[] = [];
    this.shared.forEach((s, i) => {
      const idx = this.indices(s, parts);
      if (!idx.length) return;
      s.piece.geometry.setIndex(new THREE.BufferAttribute(idx, 1));
      drawn.push(s.piece); from.push(i);
    });
    if (!drawn.length) throw new Error('crowd kit default draws nothing');
    this.base = { key: keyOf(parts), parts, pieces: drawn, from };
    levels.set(drawn, this);
    for (const s of this.shared) s.piece.geometry.addEventListener('dispose', () => this.release());
  }

  get all(): Piece[] { return this.shared.map((s) => s.piece); }

  top() {
    let top = 0;
    for (const { geometry: g } of this.base.pieces) {
      const P = g.attributes.position.array, I = g.index!.array;
      for (let i = 0; i < I.length; i++) if (P[I[i] * 3 + 1] > top) top = P[I[i] * 3 + 1];
    }
    return top;
  }

  wear(chosen?: Parts | null): Assembly {
    if (!chosen) return this.base;
    const seen = this.asked.get(chosen);
    if (seen) return seen;
    const a = this.make(chosen);
    this.asked.set(chosen, a);
    return a;
  }

  private make(chosen: Parts): Assembly {
    const parts = wornParts(this.kit, chosen), key = keyOf(parts);
    if (key === this.base.key) return this.base;
    let a = this.made.get(key);
    if (a) { this.made.delete(key); this.made.set(key, a); return a; }
    const pieces: Piece[] = [], from: number[] = [];
    this.shared.forEach((s, i) => {
      const idx = this.indices(s, parts);
      if (!idx.length) return;
      pieces.push({ ...s.piece, geometry: lend(s.piece.geometry, idx, s.layout) }); from.push(i);
    });
    if (!pieces.length) return this.base;
    a = { key, parts, pieces, from };
    this.made.set(key, a);
    if (this.made.size > KEPT) {
      const [k, old] = this.made.entries().next().value!;
      this.made.delete(k);
      for (const p of old.pieces) free(p.geometry);
    }
    return a;
  }

  whole(chosen: Parts): Assembly {
    const parts = wornParts(this.kit, chosen), pieces: Piece[] = [], from: number[] = [];
    this.shared.forEach((s, i) => {
      const idx = this.indices(s, parts, false);
      if (idx.length) { pieces.push({ ...s.piece, geometry: lend(s.piece.geometry, idx, s.layout) }); from.push(i); }
    });
    return pieces.length ? { key: keyOf(parts), parts, pieces, from } : this.base;
  }

  private indices(s: Shared, parts: Parts, cover = true) {
    const which = SLOTS.flatMap((slot) => (parts[slot] ? s.of.get(`${slot}/${parts[slot]}`) ?? [] : []));
    const outer = cover && parts.outer && parts.top ? s.of.get(`outer/${parts.outer}`) : undefined, A = s.piece.geometry.attributes;
    let idx: Uint32Array;
    if (outer && A.normal && !(s.piece.material.alphaTest > 0 || s.piece.material.transparent)) {
      const C = (s.covers ??= new Covers(A.position.array, A.normal.array, s.all, s.layout));
      const runs = which.map((r) => { const q = s.layout.ranges[r]; return q.slot === 'top' ? C.under(r, outer) : s.all.subarray(q.i, q.i + q.n); });
      idx = new Uint32Array(runs.reduce((n, r) => n + r.length, 0));
      let o = 0;
      for (const r of runs) { idx.set(r, o); o += r.length; }
    } else idx = pick(s.all, s.layout, which);
    return s.all instanceof Uint16Array ? Uint16Array.from(idx) : idx;
  }

  private release() {
    for (const a of this.made.values()) for (const p of a.pieces) { p.geometry.dispose(); p.geometry.index?.dispose(); }
    this.mask?.dispose();
  }
}

const keyOf = (p: Parts) => SLOTS.map((s) => p[s] ?? '').join('|');

const levels = new WeakMap<readonly Piece[], KitLevel>();
export const kitLevel = (pieces: readonly Piece[] | null | undefined) => (pieces && levels.get(pieces)) || null;

function lend(g: THREE.BufferGeometry, index: Uint16Array | Uint32Array, layout: Layout) {
  const c = new THREE.BufferGeometry();
  c.attributes = g.attributes; c.userData = g.userData;
  c.setIndex(new THREE.BufferAttribute(index, 1));
  c.boundingSphere = g.boundingSphere; c.boundingBox = g.boundingBox; c.name = g.name;
  setLayout(c, layout);
  return c;
}

function free(c: THREE.BufferGeometry) {
  const lent = c.attributes;
  c.attributes = {};
  c.dispose();
  c.index?.dispose();
  c.attributes = lent;
}
