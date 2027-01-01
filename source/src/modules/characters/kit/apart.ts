import * as THREE from 'three/webgpu';
import { layoutOf, pick, type Layout, type Range } from './layout.ts';

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

export function crowded(g: THREE.BufferGeometry): Layout | null {
  const l = layoutOf(g);
  return l && l.layers.length > 1 ? l : null;
}

export function onDefault<T>(geos: THREE.BufferGeometry[], f: () => T): T {
  const was = geos.map((g) => g.index);
  geos.forEach((g) => { const l = crowded(g); if (l && g.index) g.index = new THREE.BufferAttribute(pick(g.index.array, l, l.layers[0]), 1); });
  try { return f(); } finally { geos.forEach((g, i) => { g.index = was[i]; }); }
}

export function inDefault(g: THREE.BufferGeometry): (i: number) => boolean {
  const l = crowded(g);
  if (!l) return () => true;
  const on = new Uint8Array(g.attributes.position.count);
  for (const r of l.layers[0]) { const { v, vn } = l.ranges[r]; on.fill(1, v, v + vn); }
  return (i) => on[i] === 1;
}

export function slice(g: THREE.BufferGeometry, l: Layout, which: number[], extra?: Attr) {
  const ranges = which.map((r) => l.ranges[r]), n = ranges.reduce((s, r) => s + r.vn, 0);
  const copy = (a: Attr) => {
    const k = a.itemSize, out = new Float32Array(n * k);
    let o = 0;
    for (const r of ranges) for (let i = 0; i < r.vn; i++, o++) for (let c = 0; c < k; c++) out[o * k + c] = a.getComponent(r.v + i, c);
    return new THREE.BufferAttribute(out, k);
  };
  const sub = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) sub.setAttribute(name, copy(a));
  const all = g.index!.array, idx: number[] = [];
  let o = 0;
  for (const r of ranges) { for (let t = 0; t < r.n; t++) idx.push(all[r.i + t] - r.v + o); o += r.vn; }
  sub.setIndex(new THREE.BufferAttribute(Uint32Array.from(idx), 1));
  sub.userData = { ...g.userData };
  const back = (name: string) => {
    const from = sub.attributes[name], to = g.attributes[name] as THREE.BufferAttribute, k = to.itemSize;
    let at = 0;
    for (const r of ranges) { (to.array as Float32Array).set((from.array as Float32Array).subarray(at * k, (at + r.vn) * k), r.v * k); at += r.vn; }
  };
  return { sub, extra: extra && copy(extra), back };
}

export function partsIn(l: Layout): number[][] {
  const by = new Map<string, number[]>();
  l.ranges.forEach((r, i) => { const k = `${r.slot}/${r.name}`; by.set(k, [...(by.get(k) ?? []), i]); });
  return [...by.values()];
}

export interface Placed { range: Range; at: number;   own: boolean }
export interface Layered { of: THREE.BufferGeometry; sub: THREE.BufferGeometry; parts: Placed[] }

export function perLayer(geos: THREE.BufferGeometry[], names: readonly string[], f: (layer: Layered[]) => void): boolean {
  const layouts = geos.map((g) => (g.index ? layoutOf(g) : null));
  if (!layouts.some((l) => l)) return false;
  const count = Math.max(...layouts.map((l) => l?.layers.length ?? 1)), seen = geos.map((g, i) => new Uint8Array(layouts[i]?.ranges.length ?? 1));
  const done: Layered[] = [];
  for (let k = 0; k < count; k++) {
    const layer: Layered[] = [];
    geos.forEach((g, i) => {
      if (!g.index) return;
      const l = layouts[i], all = g.index.array;
      const ranges: Range[] = l ? l.ranges : [{ slot: 'body', name: '', v: 0, vn: g.attributes.position.count, i: 0, n: all.length }];
      const which = l ? l.layers[k] ?? l.layers[0] : [0];
      if (!which.length) return;
      const parts: Placed[] = [];
      let n = 0, t = 0;
      for (const r of which) { parts.push({ range: ranges[r], at: n, own: !seen[i][r] }); seen[i][r] = 1; n += ranges[r].vn; t += ranges[r].n; }
      const sub = new THREE.BufferGeometry();
      for (const name of names) {
        const a = g.attributes[name];
        if (!a) continue;
        const s = a.itemSize, from = a.array as Float32Array, to = new Float32Array(n * s);
        for (const { range, at } of parts) to.set(from.subarray(range.v * s, (range.v + range.vn) * s), at * s);
        sub.setAttribute(name, new THREE.BufferAttribute(to, s));
      }
      const idx = new Uint32Array(t);
      let o = 0;
      for (const { range, at } of parts) for (let j = 0; j < range.n; j++) idx[o++] = all[range.i + j] - range.v + at;
      sub.setIndex(new THREE.BufferAttribute(idx, 1));
      layer.push({ of: g, sub, parts });
    });
    if (layer.some((x) => x.parts.some((p) => p.own))) { f(layer); done.push(...layer); }
  }
  for (const { of, sub, parts } of done) for (const [name, a] of Object.entries(sub.attributes)) {
    const s = a.itemSize;
    if (!of.attributes[name]) of.setAttribute(name, new THREE.BufferAttribute(new Float32Array(of.attributes.position.count * s), s));
    const to = of.attributes[name].array as Float32Array, from = a.array as Float32Array;
    for (const { range, at, own } of parts) if (own) to.set(from.subarray(at * s, (at + range.vn) * s), range.v * s);
  }
  return true;
}
