

interface V3 { x: number; y: number; z: number }
export interface Distant<A> { n: number; list: Int32Array; x: ArrayLike<number>; y: ArrayLike<number>; z: ArrayLike<number>; who: (A | null)[]; promote(a: A, keep?: number): A }

const STAY = 6;

export function bringIn<A extends { position: V3 }>(F: Distant<A> | undefined, x: number, y: number, z: number, reach: number, room: number, sees: (x: number, z: number, r: number) => boolean) {
  if (!F?.n || room <= 0 || typeof F.promote !== 'function') return 0;
  const near: { a: A; d: number }[] = [];
  for (let k = 0; k < F.n; k++) {
    const i = F.list[k], dx = F.x[i] - x, dz = F.z[i] - z, d = dx * dx + dz * dz;
    if (d > reach * reach || Math.abs(F.y[i] - y) > 10 || !sees(F.x[i], F.z[i], 1.5)) continue;
    near.push({ a: F.who[i]!, d });
  }
  near.sort((a, b) => a.d - b.d);
  const n = Math.min(room, near.length);
  for (let i = 0; i < n; i++) F.promote(near[i].a, STAY);
  return n;
}
