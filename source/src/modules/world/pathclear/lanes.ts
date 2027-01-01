import type { Walkways } from '../api.ts';
import { Grid } from '../util.ts';

export const STRIDE = 7;
const LEAN = 0.15;

export function packLanes(v: ArrayLike<number>) {
  const b: number[] = [];
  let px = 0, pz = 0;
  const put = (n: number) => { let u = n < 0 ? -2 * n - 1 : 2 * n; while (u > 127) { b.push((u % 128) | 128); u = Math.floor(u / 128); } b.push(u); };
  for (let i = 0; i + STRIDE <= v.length; i += STRIDE) {
    put(v[i] - px); put(v[i + 1] - pz); put(v[i + 2] - v[i]); put(v[i + 3] - v[i + 1]);
    px = v[i + 2]; pz = v[i + 3];
    for (let k = 4; k < STRIDE; k++) put(v[i + k]);
  }
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.slice(i, i + 0x8000));
  return btoa(s);
}
function unpack(s: string) {
  const t = atob(s), v: number[] = [];
  let i = 0, px = 0, pz = 0;
  const get = () => { let u = 0, k = 1, c: number; do { c = t.charCodeAt(i++); u += (c & 127) * k; k *= 128; } while (c & 128); return u % 2 ? -(u + 1) / 2 : u / 2; };
  while (i < t.length) {
    const ax = px + get(), az = pz + get();
    px = ax + get(); pz = az + get();
    v.push(ax, az, px, pz);
    for (let k = 4; k < STRIDE; k++) v.push(get());
  }
  return v;
}

interface Lane { ax: number; az: number; dx: number; dz: number; len: number; hw: number; sl: number; sr: number }

export class Lanes implements Walkways {
  private grid = new Grid<Lane>(16);
  constructor(packed: string | ArrayLike<number>) {
    const v = typeof packed === 'string' ? unpack(packed) : packed;
    for (let i = 0; i + STRIDE <= v.length; i += STRIDE) {
      const ax = v[i] / 10, az = v[i + 1] / 10, bx = v[i + 2] / 10, bz = v[i + 3] / 10, len = Math.hypot(bx - ax, bz - az), hw = v[i + 4] / 10;
      if (len < 0.05) continue;
      const w: Lane = { ax, az, dx: (bx - ax) / len, dz: (bz - az) / len, len, hw, sl: v[i + 5] / 10, sr: v[i + 6] / 10 };
      const r = hw + Math.max(w.sl, w.sr);
      this.grid.add(w, Math.min(ax, bx) - r, Math.min(az, bz) - r, Math.max(ax, bx) + r, Math.max(az, bz) + r);
    }
  }

  private hit(x: number, z: number, ux: number, uz: number, hu: number, hv: number) {
    let found: Lane | undefined;
    this.grid.some(x, z, Math.hypot(hu, hv), (w) => {
      const rx = x - w.ax, rz = z - w.az, c = Math.abs(ux * w.dx + uz * w.dz), s = Math.abs(uz * w.dx - ux * w.dz);
      const along = hu * c + hv * s, side = hu * s + hv * c, t = rx * w.dx + rz * w.dz, l = rz * w.dx - rx * w.dz;
      if (t + along <= LEAN || t - along >= w.len - LEAN) return false;
      const lo = -w.hw - w.sl, hi = w.hw + w.sr;
      if (w.sl || w.sr) { if (Math.max(l - side - lo, hi - l - side) >= w.hw * 2 - LEAN) return false; }
      else {
        if (Math.abs(l) - side >= w.hw - LEAN) return false;
        const cx = w.ax + (w.dx * w.len) / 2 - x, cz = w.az + (w.dz * w.len) / 2 - z, h = w.len / 2;
        if (Math.abs(cx * ux + cz * uz) >= hu + h * c + w.hw * s - LEAN || Math.abs(cz * ux - cx * uz) >= hv + h * s + w.hw * c - LEAN) return false;
      }
      found = w;
      return true;
    });
    return found;
  }

  blocks(x: number, z: number, ux: number, uz: number, hu: number, hv: number) { return !!this.hit(x, z, ux, uz, hu, hv); }
}
