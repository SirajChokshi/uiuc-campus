

import { SURF, type MeshBuf, type P3, type Surf } from '../../../mesh.ts';
import { BASE, BITS, LAID, OPEN, SIZES } from './finish-tag.ts';

export interface CladOptions {
    from: number;
    to?: number;
    only?: Surf;
    width?: number; height?: number;
    joint?: number;
    vary?: number;
    sheen?: number;
    stagger?: boolean;
    anchor?: P3;
    uv?: boolean;
}

const level = (v: number | undefined, d: number) => Math.round(Math.min(1, Math.max(0, Number.isFinite(v) ? v! : d)) * 7);
const sizeOf = (m: number) => {
  let best = 0;
  for (let i = 1; i < SIZES.length; i++) if (Math.abs(Math.log(m / SIZES[i])) < Math.abs(Math.log(m / SIZES[best]))) best = i;
  return best;
};
const span = (m: number | undefined, d: number) => (m === 0 ? 0 : Number.isFinite(m) && m! > 0 ? Math.max(0.1, m!) : d);

const NEVER = new Set<number>([SURF.glass, SURF.glass_grid, SURF.lamp, SURF.foliage]);

export function cladPanels(m: MeshBuf, o: CladOptions): number {
  if (!Number.isFinite(o.from)) return 0;
  const w = span(o.width, 1.8), h = span(o.height, 1.2);
  const laid = w && h ? LAID.grid : w ? LAID.upright : h ? LAID.level : LAID.none;
  let code = level(o.sheen, 0.5) << BITS.sheen;
  if (laid) code |= (level(o.joint, 0.5) << BITS.joint) | (level(o.vary, 0.3) << BITS.vary) | (laid << BITS.laid)
    | ((o.stagger && laid === LAID.grid ? 1 : 0) << BITS.stagger) | (sizeOf(w || 1) << BITS.width) | (sizeOf(h || 1) << BITS.height);
  const tag = -(BASE + code);
  const { f, c } = m, to = Math.min(o.to ?? m.nv, m.nv), only = o.only, [ax, ay, az] = o.anchor ?? [0, 0, 0];
  const along = (x: number, len: number) => (len ? x / len : 0.5 + x / OPEN);
  let n = 0;
  for (let v = Math.max(0, Math.floor(o.from)); v < to; v++) {
    const i = v * 10, j = v * 4, s = c[j + 3];
    if (f[i + 9] !== 0 || NEVER.has(s)) continue;
    if (only && (s !== only.s || ((c[j] << 16) | (c[j + 1] << 8) | c[j + 2]) !== (only.c & 0xffffff))) continue;
    f[i + 9] = tag; c[j + 3] = SURF.plain; n++;
    if (!laid) continue;
    let u = f[i + 6], t = f[i + 7];
    if (!o.uv) {
      const l = Math.hypot(f[i + 3], f[i + 4], f[i + 5]) || 1, nx = f[i + 3] / l, ny = f[i + 4] / l, nz = f[i + 5] / l, hz = Math.hypot(nx, nz);
      const tx = hz > 0.05 ? nz / hz : 1, tz = hz > 0.05 ? -nx / hz : 0;
      const x = f[i] - ax, y = f[i + 1] - ay, z = f[i + 2] - az;
      u = x * tx + z * tz; t = x * ny * tz + y * (nz * tx - nx * tz) - z * ny * tx;
    }
    f[i + 6] = along(u, w); f[i + 7] = along(t, h);
  }
  return n;
}
