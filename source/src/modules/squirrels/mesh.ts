
export const K = { fur: 0, card: 1, gloss: 2, matte: 3 } as const;

export interface SquirrelMesh {
  count: number;
  pos: Float32Array; nrm: Float32Array;
  coat: Float32Array; tex: Float32Array;
  bones: Float32Array; weights: Float32Array;
  index: Uint16Array;
}

export const LAYOUT = { stride: 22, position: 0, normal: 3, aCoat: 6, aTex: 10, aBones: 14, aWeights: 18 };

export function interleave(m: SquirrelMesh) {
  const d = new Float32Array(m.count * LAYOUT.stride);
  for (let i = 0; i < m.count; i++) {
    const o = i * LAYOUT.stride;
    for (let k = 0; k < 3; k++) { d[o + k] = m.pos[i * 3 + k]; d[o + 3 + k] = m.nrm[i * 3 + k]; }
    for (let k = 0; k < 4; k++) { d[o + 6 + k] = m.coat[i * 4 + k]; d[o + 10 + k] = m.tex[i * 4 + k]; d[o + 14 + k] = m.bones[i * 4 + k]; d[o + 18 + k] = m.weights[i * 4 + k]; }
  }
  return d;
}

export const CELLS = { clump: 0, clump2: 1, wisp: 2, tail: 3, tail2: 4, fine: 5, tail3: 6, solid: 7 };
export function cellUv(cell: number, u: number, v: number): [number, number] {
  const cx = cell % 4, cy = Math.floor(cell / 4), pad = 0.05;
  return [(cx + pad + u * (1 - 2 * pad)) / 4, (cy + pad + v * (1 - 2 * pad)) / 2];
}
