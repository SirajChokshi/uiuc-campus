import { chain, type Mip } from '../../../../core/bc7.ts';
import { encodeFast } from '../../../../core/blocks-fast.ts';
import { drawMottle, drawRelief, roughSpread, shadeDepth } from './relief.ts';

export type Kind = 'color' | 'normal' | 'orm';
export interface Job { id: number; kind: Kind; image: ImageBitmap; size: number; blocks: boolean;   probe: Float32Array; nails: boolean }
export interface Done { id: number; levels: Mip[] | null; blocks: boolean;   stat: number[] }

const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });

export function prepare(kind: Kind, d: Uint8Array, S: number, probe: Float32Array, nails: boolean): number[] {
  const at = (i: number) => (Math.min(S - 1, Math.max(0, Math.floor(probe[i + 1] * S))) * S + Math.min(S - 1, Math.max(0, Math.floor(probe[i] * S)))) * 4;
  const n = probe.length / 2;
  if (kind === 'color') {
    const s = [0, 0, 0];
    let q = 0;
    for (let i = 0; i < n; i++) { const o = at(i * 2); for (let c = 0; c < 3; c++) s[c] += LIN[d[o + c]]; q += LIN[d[o + 1]] ** 2; }
    for (let i = 3; i < d.length; i += 4) d[i] = 255;
    const m = s.map((v) => v / Math.max(n, 1));
    drawMottle(d, S, probe);
    return [...m, Math.sqrt(Math.max(0, q / Math.max(n, 1) - m[1] * m[1])) / Math.max(m[1], 1e-3)];
  }
  if (kind === 'normal') return drawRelief(d, S, probe);
  const hist = new Uint32Array(256);
  for (let i = 0; i < n; i++) hist[d[at(i * 2) + 1]]++;
  let mid = 128;
  for (let v = 0, c = 0; v < 256; v++) { c += hist[v]; if (c >= n / 2) { mid = v; break; } }
  const edge = mid - 40;
  let glossy = 0;
  for (let i = 1; i < d.length; i += 4) if (d[i] < edge) glossy++;
  const share = glossy / (S * S), found = nails && share > 0.0005 && share < 0.05;
  for (let i = 0; i < d.length; i += 4) {
    d[i + 2] = found ? Math.max(0, Math.min(255, ((edge + 10 - d[i + 1]) / 20) * 255)) : 0;
    d[i + 3] = 255;
  }
  return [mid / 255, found ? 1 : 0, roughSpread(d, S, probe), shadeDepth(d, S, probe)];
}

export function finish(j: Omit<Job, 'image'>, d: Uint8Array): Done {
  const stat = prepare(j.kind, d, j.size, j.probe, j.nails);
  const levels = chain(d, j.size, j.size, j.kind === 'color');
  if (j.blocks) return { id: j.id, levels: encodeFast(levels, j.kind !== 'color'), blocks: true, stat };
  return { id: j.id, levels: [levels[0]], blocks: false, stat };
}
