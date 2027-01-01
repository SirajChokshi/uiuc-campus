import type { MeshData } from '../mesh.ts';
import { Field, type Disc } from '../realism/ground-field.ts';

export type FieldMesh = Pick<MeshData, 'pos' | 'nor' | 'col' | 'idx'>;
export interface FieldAsk {
  ticket: number; cx: number; cz: number;
  base: Float32Array;
  discs: Float64Array;
}
export type FieldMsg = { kind: 'init'; n: number; cell: number } | { kind: 'add'; id: number; mesh: FieldMesh } | { kind: 'drop'; id: number } | ({ kind: 'ask' } & FieldAsk);
export interface FieldPage { ticket: number; x0: number; z0: number; data: Uint8Array }
export type FieldReply = FieldPage | { err: string };

export const cornerOf = (c: number, span: number) => Math.round((c - span / 2) / 4) * 4;

export function serveField() {
  let field: Field, base: Float32Array = new Float32Array(0), discs: Disc[] = [], x0 = 0, z0 = 0;
  const drops = new Map<number, () => void>();
  return (m: FieldMsg): FieldPage | null => {
    switch (m.kind) {
      case 'init': {
        const G = (m.n * m.cell) / 2 + 1;
        field = new Field(m.n, m.cell, (x, z) => base[((z - z0) / 2) * G + (x - x0) / 2], () => discs);
        return null;
      }
      case 'add': drops.set(m.id, field.add(m.mesh as MeshData)); return null;
      case 'drop': drops.get(m.id)?.(); drops.delete(m.id); return null;
      case 'ask': {
        x0 = cornerOf(m.cx, field.span); z0 = cornerOf(m.cz, field.span);
        base = m.base; discs = [];
        for (let i = 0; i < m.discs.length; i += 4) discs.push({ x: m.discs[i], z: m.discs[i + 1], r: m.discs[i + 2], k: m.discs[i + 3] });
        field.build(m.cx, m.cz);
        return { ticket: m.ticket, x0: field.x0, z0: field.z0, data: field.data };
      }
      default: { const never: never = m; throw new Error(`unknown field message ${JSON.stringify(never)}`); }
    }
  };
}
