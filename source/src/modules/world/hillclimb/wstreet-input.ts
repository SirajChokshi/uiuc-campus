
export const FAR_LOD = 3, FAR_SPAN = 4;
export const setName = (quality: string) => `frame.world.${quality}`;
const LEVEL: Record<number, string> = { 0: 'near', 1: 'mid', [FAR_LOD]: 'far' };
export const levelOf = (lod: number) => LEVEL[lod];
export const cellName = (i: number, j: number, lod: number) => `${LEVEL[lod]}/${i}_${j}`;
export const SHAPES = 'shapes';

export interface Given { input: Record<string, any>; skip: number[]; off: number[] }

export interface Variant {
  id: string;
  parts: Record<string, string>;
  prefix: string;
}
export interface CellsMeta { format: number; variants: Variant[] }

export function digest(value: unknown) {
  let a = 0x811c9dc5 | 0, b = 0x9747b28c | 0;
  const mix = (v: number) => { a = Math.imul(a ^ v, 0x01000193); b = Math.imul(b ^ v, 0x5bd1e995); b ^= b >>> 15; };
  const f = new Float64Array(1), w = new Int32Array(f.buffer);
  const str = (s: string) => { mix(s.length); for (let i = 0; i < s.length; i++) mix(s.charCodeAt(i)); };
  const bytes = (buf: ArrayBufferLike, off: number, n: number) => {
    const q = n >> 2; mix(n);
    const v = off & 3 ? new Int32Array(new Uint8Array(buf, off, q * 4).slice().buffer) : new Int32Array(buf, off, q);
    for (let i = 0; i < q; i++) mix(v[i]);
    const t = new Uint8Array(buf, off, n);
    for (let i = q * 4; i < n; i++) mix(t[i]);
  };
  const walk = (x: unknown): void => {
    switch (typeof x) {
      case 'number': if ((x | 0) === x) mix(x); else { f[0] = x; mix(w[0]); mix(w[1]); } return;
      case 'string': str(x); return;
      case 'boolean': mix(x ? 11 : 12); return;
      case 'undefined': mix(13); return;
      case 'object': break;
      default: mix(14); return;
    }
    if (x === null) { mix(15); return; }
    if (Array.isArray(x)) { mix(x.length); for (let i = 0; i < x.length; i++) walk(x[i]); return; }
    if (ArrayBuffer.isView(x)) { bytes(x.buffer, x.byteOffset, x.byteLength); return; }
    if (x instanceof ArrayBuffer) { bytes(x, 0, x.byteLength); return; }
    if (x instanceof Map) { mix(x.size); for (const [k, v] of x) { walk(k); walk(v); } return; }
    if (x instanceof Set) { mix(x.size); for (const v of x) walk(v); return; }
    const o = x as Record<string, unknown>;
    let sa = a, sb = b;
    for (const k in o) {
      const v = o[k];
      if (v === undefined) continue;
      a = 0x2545f491; b = 0x6a09e667; str(k); walk(v);
      sa = (sa + Math.imul(a ^ (a >>> 16), 0x85ebca6b)) | 0; sb = (sb + Math.imul(b ^ (b >>> 13), 0xc2b2ae35)) | 0;
    }
    a = sa; b = sb; mix(16);
  };
  walk(value);
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}

const asSet = (l: readonly number[] | undefined) => (l ? [...new Set(l)].sort((p, q) => p - q) : l);

export function identify({ input, skip, off }: Given): { id: string; parts: Record<string, string> } {
  const parts: Record<string, string> = { skip: digest(asSet(skip)), off: digest(asSet(off)) };
  for (const k of Object.keys(input)) {
    const v = input[k];
    if (v === undefined) continue;
    parts[k] = digest(k === 'infra' ? { ...v, drawn: asSet(v.drawn), lost: asSet(v.lost) } : v);
  }
  return { id: digest(parts), parts };
}

export const differing = (a: Record<string, string>, b: Record<string, string>) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]).sort();
