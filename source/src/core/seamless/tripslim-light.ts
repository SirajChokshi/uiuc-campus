

export const FLOATS = 0, SHORTS = 1, PADDED = 2;
export const FLOOR = 1 / 2048;

export const lightAt = (q: number, steps: number) => (q <= 0 ? 0 : FLOOR * (2 ** (q / steps) - 1));
const unzig = (v: number) => (v & 1 ? -((v + 1) >> 1) : v >> 1);

let table: Float32Array | null = null, tableOf = 0;
function tableFor(steps: number) {
  if (!table || tableOf !== steps) {
    table = new Float32Array(Math.ceil(steps * 24));
    for (let i = 0; i < table.length; i++) table[i] = lightAt(i, steps);
    tableOf = steps;
  }
  return table;
}

export function readLight(q: Uint16Array, count: number, form: number, steps: number, out: Uint8Array, at: number): number {
  if (!(steps > 0) || form > PADDED) throw new Error('bad light segment');
  const T = tableFor(steps), top = T.length - 1, of = (i: number) => T[i < 0 ? 0 : i > top ? top : i];
  const w = form === FLOATS ? 12 : form === SHORTS ? 6 : 8;
  if (at + count * w > out.length) throw new Error('size mismatch');
  const v = new DataView(out.buffer, out.byteOffset + at, count * w);
  for (let i = 0, p = 0, o = 0; i < count; i++, p += 4, o += w) {
    const g = q[p], r = of(g + unzig(q[p + 1])), G = of(g), b = of(g + unzig(q[p + 2]));
    if (form === FLOATS) { v.setFloat32(o, r, true); v.setFloat32(o + 4, G, true); v.setFloat32(o + 8, b, true); }
    else {
      v.setUint16(o, Math.min(65535, Math.round(r * 65535)), true);
      v.setUint16(o + 2, Math.min(65535, Math.round(G * 65535)), true);
      v.setUint16(o + 4, Math.min(65535, Math.round(b * 65535)), true);
    }
  }
  return count * w;
}
