import type { BufferGeometry } from 'three/webgpu';
import { NECK, type Rig } from '../rig.ts';
import { SURF } from '../surface.ts';

const JEANS = /^(jeans|denim)$/;
const NOT_JEANS = /^(uniform|scrubs|suit|skirt|dress|sundress|apron|shorts|sweatpants|leggings|chinos|cargo|trousers)$/;

export const noJeans = (tags: readonly string[]) => !tags.some((t) => JEANS.test(t)) && tags.some((t) => NOT_JEANS.test(t));

export function relabel(geos: BufferGeometry[], tags: readonly string[], rig: Rig): number {
  const plain = noJeans(tags);
  let moved = 0;
  for (const g of geos) {
    const A = g.attributes;
    if (!g.index || !A.aSurf || g.userData.surf !== 'body' || g.userData.surfAuthored) continue;
    const P = A.position.array as Float32Array, S = A.aSurf.array as Float32Array, I = g.index.array, n = P.length / 3;
    const up = new Int32Array(n), seen = new Map<number, number>();
    for (let i = 0; i < n; i++) {
      const k = ((Math.round(P[i * 3] * 5e3) + 32768) * 65536 + Math.round(P[i * 3 + 1] * 5e3) + 32768) * 65536 + Math.round(P[i * 3 + 2] * 5e3) + 32768;
      const o = seen.get(k);
      if (o === undefined) { seen.set(k, i); up[i] = i; } else up[i] = o;
    }
    const root = (i: number) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
    for (let t = 0; t + 2 < I.length; t += 3) { const a = root(I[t]); up[root(I[t + 1])] = a; up[root(I[t + 2])] = a; }
    const count = new Int32Array(n), skin = new Int32Array(n), nylon = new Int32Array(n), top = new Float32Array(n).fill(-9), used = new Uint8Array(n);
    for (let t = 0; t < I.length; t++) {
      const i = I[t];
      if (used[i]) continue;
      used[i] = 1;
      const r = root(i), k = Math.round(S[i * 4]);
      count[r]++;
      if (k === SURF.skin) skin[r]++; else if (k === SURF.nylon) nylon[r]++;
      top[r] = Math.max(top[r], P[i * 3 + 1]);
    }
    for (let i = 0; i < n; i++) {
      if (!used[i]) continue;
      const r = root(i), k = Math.round(S[i * 4]);
      if (k === SURF.skin && top[r] < 0.3) { S[i * 4] = SURF.leather; S[i * 4 + 1] = 0; moved++; }
      else if (k === SURF.nylon && skin[r] > count[r] * 0.3 && skin[r] + nylon[r] > count[r] * 0.95 && top[r] >= 0.3 && P[i * 3 + 1] < rig.rest[NECK].y + 0.03) { S[i * 4] = SURF.skin; S[i * 4 + 1] = 0.1; moved++; }
      else if (k === SURF.denim && plain) { S[i * 4] = SURF.cloth; moved++; }
    }
  }
  return moved;
}
