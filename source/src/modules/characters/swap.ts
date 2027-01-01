import { PARTS, bit, type Part } from './looks.ts';
import type { MeshData } from './mesh.ts';

export const SWAPS: Part[][] = [PARTS.filter((p) => p.startsWith('hair')), ['cap', 'beanie', 'policeCap'], ['skirt', 'coat']];
export const SWAP_W = 1024;
export const SWAP_TEXELS = 3;

export const swapCode = (parts: number) => SWAPS.reduce((c, g, i) => c + ((g.findIndex((p) => parts & bit(p)) + 1) << (i * 4)), 0);

export function swapMesh(d: MeshData) {
  const out: MeshData = { pos: [], nrm: [], skin: [], info: [], fem: [], heavy: [], cloth: [], musc: [], index: [], parts: [] };
  const tex: number[] = [], groupOf = new Map<number, number>(), done = new Set<number>();
  SWAPS.forEach((g, i) => g.forEach((p) => groupOf.set(PARTS.indexOf(p) + 1, i)));
  const map = new Map<number, number>();
  const copy = (v: number) => {
    let k = map.get(v);
    if (k !== undefined) return k;
    map.set(v, (k = out.pos.length / 3));
    for (const [key, n] of [['pos', 3], ['nrm', 3], ['skin', 4], ['info', 4], ['fem', 3], ['heavy', 3], ['cloth', 3], ['musc', 3]] as const) for (let c = 0; c < n; c++) out[key].push(d[key][v * n + c]);
    return k;
  };
  for (const r of d.parts) {
    if (!r.count) continue;
    const g = groupOf.get(r.part);
    if (g === undefined) { for (let i = r.start; i < r.start + r.count; i++) out.index.push(copy(d.index[i])); continue; }
    if (done.has(g)) continue;
    done.add(g);
    const span = (q: typeof r) => { let lo = Infinity, hi = -1; for (let i = q.start; i < q.start + q.count; i++) { lo = Math.min(lo, d.index[i]); hi = Math.max(hi, d.index[i]); } return [lo, hi - lo + 1]; };
    const [lo, count] = span(r), base = tex.length / 4;
    for (const p of SWAPS[g]) {
      const q = d.parts.find((q) => q.part === PARTS.indexOf(p) + 1)!, [l2, c2] = span(q);
      if (c2 !== count || q.count !== r.count) throw new Error(`${p} topology differs`);
      for (let i = 0; i < count; i++) {
        const v = l2 + i, a = v * 3, b = v * 4;
        tex.push(d.pos[a], d.pos[a + 1], d.pos[a + 2], d.skin[b + 3] % 16, d.nrm[a], d.nrm[a + 1], d.nrm[a + 2], d.skin[b + 2],
          d.info[b], d.info[b + 1], d.info[b + 2], d.skin[b] + 32 * d.skin[b + 1]);
      }
    }
    for (let i = r.start; i < r.start + r.count; i++) {
      const k = copy(d.index[i]);
      out.skin.splice(k * 4, 4, base + (d.index[i] - lo) * SWAP_TEXELS, count * SWAP_TEXELS, g, -1);
      out.index.push(k);
    }
  }
  const height = Math.max(1, Math.ceil(tex.length / 4 / SWAP_W)), table = new Float32Array(SWAP_W * height * 4);
  table.set(tex);
  return { mesh: out, table, height };
}
