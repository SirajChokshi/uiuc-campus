import * as THREE from 'three/webgpu';

export type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

export function pieces(g: THREE.BufferGeometry, U?: Attr): number[][] {
  const P = g.attributes.position as Attr, n = P.count, ix = g.index, count = ix ? ix.count : n, at = (i: number) => (ix ? ix.getX(i) : i);
  const up = new Int32Array(n).map((_, i) => i);
  const root = (i: number) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  const join = (a: number, b: number) => { up[root(a)] = root(b); };
  if (!g.boundingSphere) g.computeBoundingSphere();
  const q = 1e5 / Math.max(g.boundingSphere!.radius, 1e-9), seen = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    let key = `${Math.round(P.getX(i) * q)},${Math.round(P.getY(i) * q)},${Math.round(P.getZ(i) * q)}`;
    if (U) key += `,${Math.round(U.getX(i) * 8192)},${Math.round(U.getY(i) * 8192)}`;
    const j = seen.get(key);
    if (j === undefined) seen.set(key, i); else join(i, j);
  }
  for (let i = 0; i + 2 < count; i += 3) { join(at(i + 1), at(i)); join(at(i + 2), at(i)); }
  const out = new Map<number, number[]>();
  for (let i = 0; i + 2 < count; i += 3) {
    const r = root(at(i)), l = out.get(r);
    if (l) l.push(at(i), at(i + 1), at(i + 2)); else out.set(r, [at(i), at(i + 1), at(i + 2)]);
  }
  return [...out.values()];
}
