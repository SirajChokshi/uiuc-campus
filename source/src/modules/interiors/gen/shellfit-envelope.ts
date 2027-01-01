import { Frame2, Grid } from '../geom.ts';

export interface PackedEnvelope { at: [number, number, number]; g: [number, number, number, number, number]; h: string }

export interface Envelope { frame: Frame2; grid: Grid; top: Float32Array; peak: number; at(x: number, z: number): number }

const NONE = -1000;

function put(out: number[], v: number) {
  while (v > 127) { out.push((v & 127) | 128); v = Math.floor(v / 128); }
  out.push(v);
}

export function packEnvelope(F: Frame2, g: Grid, top: ArrayLike<number>): PackedEnvelope {
  const out: number[] = [], q = (k: number) => (Number.isFinite(top[k]) ? Math.max(NONE + 1, Math.round(top[k] * 10)) : NONE);
  let last = 0;
  for (let k = 0; k < g.n;) {
    const v = q(k), d = v - last;
    let e = k + 1;
    while (e < g.n && q(e) === v) e++;
    put(out, (d < 0 ? -2 * d - 1 : 2 * d) * 2 + (e - k > 1 ? 1 : 0));
    if (e - k > 1) put(out, e - k - 2);
    last = v; k = e;
  }
  let bin = '';
  for (const c of out) bin += String.fromCharCode(c);
  const r = (v: number) => Math.round(v * 1000) / 1000;
  return { at: [F.ox, F.oz, F.angle], g: [r(g.x0), r(g.z0), g.cell, g.w, g.h], h: btoa(bin) };
}

export function unpackEnvelope(p: PackedEnvelope): Envelope | null {
  const [x0, z0, cell, w, h] = p.g ?? [];
  if (!(cell > 0 && w > 0 && h > 0 && w * h < 1e6) || typeof p.h !== 'string') return null;
  const frame = new Frame2(...p.at), grid = Object.assign(new Grid({ x0, z0, x1: x0, z1: z0 }, cell, 0), { w, h });
  const top = new Float32Array(grid.n).fill(-Infinity), bin = atob(p.h);
  let i = 0, k = 0, v = 0, peak = -Infinity;
  const get = () => {
    let n = 0;
    for (let m = 1; i < bin.length; m *= 128) { const c = bin.charCodeAt(i++); n += (c & 127) * m; if (c < 128) break; }
    return n;
  };
  while (i < bin.length && k < grid.n) {
    const c = get(), d = Math.floor(c / 2), e = Math.min(grid.n, k + (c % 2 ? get() + 2 : 1));
    v += d % 2 ? -(d + 1) / 2 : d / 2;
    if (v !== NONE) { top.fill(v / 10, k, e); peak = Math.max(peak, v / 10); }
    k = e;
  }
  if (k !== grid.n || peak === -Infinity) return null;
  return { frame, grid, top, peak, at(x, z) { const i = grid.idx(...frame.toLocal(x, z)); return i < 0 ? -Infinity : top[i]; } };
}
