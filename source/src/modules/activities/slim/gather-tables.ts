
export const grouped: (n: number) => string = new Intl.NumberFormat('en-US').format;

const rings = new Map<number, Float64Array>();
export function ring(seg: number): Float64Array {
  let r = rings.get(seg);
  if (!r) {
    r = new Float64Array((seg + 1) * 2);
    for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI * 2; r[i * 2] = Math.cos(a); r[i * 2 + 1] = Math.sin(a); }
    rings.set(seg, r);
  }
  return r;
}

export function corners(out: Float32Array, o: number, px: number, py: number, pz: number, ex: number, ey: number, ez: number, fx: number, fy: number, fz: number) {
  out[o] = px; out[o + 1] = py; out[o + 2] = pz;
  out[o + 3] = px + ex; out[o + 4] = py + ey; out[o + 5] = pz + ez;
  out[o + 6] = px + ex + fx; out[o + 7] = py + ey + fy; out[o + 8] = pz + ez + fz;
  out[o + 9] = px + fx; out[o + 10] = py + fy; out[o + 11] = pz + fz;
}

export function cornerUvs(out: Float32Array, o: number, u0: number, v0: number, u1: number, v1: number) {
  out[o] = u0; out[o + 1] = v0; out[o + 2] = u1; out[o + 3] = v0;
  out[o + 4] = u1; out[o + 5] = v1; out[o + 6] = u0; out[o + 7] = v1;
}
