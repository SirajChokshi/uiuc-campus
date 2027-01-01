

export const MOST = 12;
export const MASK_W = 256, MASK_H = 96;
export const CUT = 0.1;

export interface Opening {
  x: number; y: number; z: number;
  nx: number; nz: number;
  hw: number; hh: number;
  deep?: number;
  cut?: number;
  show?: number;
  gain?: number;
  mask?: Uint8Array;
  lining?: ArrayLike<number> | null;
  clip?: number;
}

export type Eye = 'outside' | 'inside';
export type Cover = [number, number, number, number];

export function openingOf(d: { at: { x: number; y: number; z: number }; nx: number; nz: number; width: number; height: number }, more: Partial<Opening> = {}): Opening {
  const l = Math.hypot(d.nx, d.nz) || 1;
  return { x: d.at.x, y: d.at.y + d.height / 2, z: d.at.z, nx: d.nx / l, nz: d.nz / l, hw: d.width / 2, hh: d.height / 2, ...more };
}

export const along = (o: Opening, x: number, z: number) => (x - o.x) * o.nx + (z - o.z) * o.nz;
export const aside = (o: Opening, x: number, z: number) => (z - o.z) * o.nx - (x - o.x) * o.nz;

export function facing(o: Opening, eye: Eye, out: Opening = { x: 0, y: 0, z: 0, nx: 0, nz: 1, hw: 0, hh: 0 }): Opening {
  const deep = Math.max(0, o.deep ?? 0), flip = eye === 'inside';
  out.x = flip ? o.x - o.nx * deep : o.x; out.y = o.y; out.z = flip ? o.z - o.nz * deep : o.z;
  out.nx = flip ? -o.nx : o.nx; out.nz = flip ? -o.nz : o.nz;
  out.hw = o.hw; out.hh = o.hh; out.deep = deep;
  out.cut = o.cut ?? CUT; out.show = o.show ?? 1; out.gain = o.gain ?? 1; out.mask = o.mask;
  out.lining = o.lining; out.clip = o.clip;
  return out;
}

export function within(g: Opening, x: number, y: number, z: number) {
  const a = along(g, x, z);
  return a <= 0 && a > -(g.deep ?? 0) - 0.02 && Math.abs(aside(g, x, z)) < g.hw + 0.05 && Math.abs(y - g.y) < g.hh + 0.05;
}

export function eyeAt(o: Opening | undefined, x: number, y: number, z: number, playerInside: boolean, holds?: (x: number, y: number, z: number) => boolean): Eye {
  const side = (i: boolean): Eye => (i ? 'inside' : 'outside');
  if (!o) return side(holds ? holds(x, y, z) : playerInside);
  const a = along(o, x, z) + Math.max(0, o.deep ?? 0), beside = Math.max(Math.abs(aside(o, x, z)) - o.hw, 0), up = y - (o.y - o.hh);
  if (beside < 1.5 && Math.abs(a) < 6 && up > -1 && up < 2 * o.hh + 2.5) return side(a < 0);
  if (holds) return side(holds(x, y, z) && (a < 0 || beside > 1.5));
  return side(playerInside);
}

const corners = new Float64Array(12), ORDER = [0, 1, 3, 2];

export function coverOf(g: Opening, V: ArrayLike<number>, P: ArrayLike<number>, near: number, out: Cover): boolean {
  for (let i = 0; i < 4; i++) {
    const k = ORDER[i], u = k & 1 ? g.hw : -g.hw, px = g.x - g.nz * u, py = g.y + (k & 2 ? g.hh : -g.hh), pz = g.z + g.nx * u;
    corners[i * 3] = V[0] * px + V[4] * py + V[8] * pz + V[12];
    corners[i * 3 + 1] = V[1] * px + V[5] * py + V[9] * pz + V[13];
    corners[i * 3 + 2] = V[2] * px + V[6] * py + V[10] * pz + V[14];
  }
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (vx: number, vy: number, vz: number) => {
    const cx = (P[0] * vx + P[8] * vz) / -vz, cy = (P[5] * vy + P[9] * vz) / -vz;
    if (cx < x0) x0 = cx; if (cx > x1) x1 = cx; if (cy < y0) y0 = cy; if (cy > y1) y1 = cy;
  };
  for (let i = 0; i < 4; i++) {
    const a = i * 3, b = ((i + 1) & 3) * 3, za = corners[a + 2], zb = corners[b + 2], ia = za <= -near, ib = zb <= -near;
    if (ia) add(corners[a], corners[a + 1], za);
    if (ia !== ib) { const t = (-near - za) / (zb - za); add(corners[a] + (corners[b] - corners[a]) * t, corners[a + 1] + (corners[b + 1] - corners[a + 1]) * t, -near); }
  }
  out[0] = x0; out[1] = y0; out[2] = x1; out[3] = y1;
  return x0 <= x1;
}

export interface Slab { x: number; y: number; z: number; ux: number; uz: number; w: number; h: number; half: number }
export const SLABS = 4;

export const ROW = 16;
export const PLANES = 3;

export interface Batch {
  first: number; count: number;
  cover: Cover;
  plane: [number, number, number, number] | null;
}

const scratch: Opening = { x: 0, y: 0, z: 0, nx: 0, nz: 1, hw: 0, hh: 0 };
const cell: Cover = [0, 0, 0, 0];
const LINING = [0.2, 0.19, 0.18];
interface Seen { o: Opening; box: Cover; plane: Batch['plane'] }
const found: Seen[] = [];

const samePlane = (a: Batch['plane'], b: Batch['plane']) => (!a || !b ? a === b : a[0] * b[0] + a[2] * b[2] > 0.9995 && Math.abs(a[3] - b[3]) < 0.03);

export function gather(list: readonly Opening[], eye: Eye, W: ArrayLike<number>, V: ArrayLike<number>, P: ArrayLike<number>, near: number,
  table: Float32Array, cover: Cover, masks: (Uint8Array | undefined)[] = [], gain = 1, batches: Batch[] = [], lining: ArrayLike<number> = LINING): number {
  const ex = W[12], ey = W[13], ez = W[14], g = scratch;
  let n = 0;
  batches.length = 0;
  for (const o of list) {
    if (n >= MOST) break;
    if ((o.show ?? 1) <= 0 || !(o.hw > 0.005) || !(o.hh > 0.005)) continue;
    facing(o, eye, g);
    const a = along(g, ex, ez), inn = within(g, ex, ey, ez);
    if (a <= 0 && !inn) continue;
    cell[0] = cell[1] = -1; cell[2] = cell[3] = 1;
    if (!inn && a >= near * 3 && !coverOf(g, V, P, near, cell)) continue;
    if (cell[2] < -1 || cell[0] > 1 || cell[3] < -1 || cell[1] > 1) continue;
    const f = (found[n] ??= { o, box: [0, 0, 0, 0], plane: null });
    f.o = o; f.plane = null;
    f.box[0] = cell[0]; f.box[1] = cell[1]; f.box[2] = cell[2]; f.box[3] = cell[3];
    if (eye === 'outside' && o.clip !== undefined && Number.isFinite(o.clip)) {
      const back = g.deep! + o.clip;
      if (a + back > near) f.plane = [-o.nx, 0, -o.nz, o.nx * o.x + o.nz * o.z - back];
    }
    n++;
  }
  if (!n) return 0;
  const order: Seen[][] = [];
  for (let i = 0; i < n; i++) {
    const f = found[i];
    let k = order.findIndex((q) => samePlane(q[0].plane, f.plane));
    if (k < 0 && f.plane && order.filter((q) => q[0].plane).length >= PLANES) { f.plane = null; k = order.findIndex((q) => !q[0].plane); }
    if (k < 0) order.push([f]); else order[k].push(f);
  }
  const pad = 0.01, clampBox = (b: Cover): Cover => [Math.max(-1, b[0] - pad), Math.max(-1, b[1] - pad), Math.min(1, b[2] + pad), Math.min(1, b[3] + pad)];
  const all: Cover = [1, 1, -1, -1];
  let row = 0;
  for (const q of order) {
    const b: Cover = [1, 1, -1, -1], first = row;
    for (const f of q) {
      facing(f.o, eye, g);
      for (const t of [b, all]) { t[0] = Math.min(t[0], f.box[0]); t[1] = Math.min(t[1], f.box[1]); t[2] = Math.max(t[2], f.box[2]); t[3] = Math.max(t[3], f.box[3]); }
      const k = row * ROW, show = g.show!, L = eye === 'outside' && g.deep! > 0.01 && g.lining !== null ? g.lining ?? lining : null;
      table[k] = ex - g.x; table[k + 1] = ey - g.y; table[k + 2] = ez - g.z; table[k + 3] = g.hw;
      table[k + 4] = g.nx; table[k + 5] = g.nz; table[k + 6] = g.hh; table[k + 7] = g.deep!;
      table[k + 8] = g.cut!; table[k + 9] = show >= 1 ? 2 : show; table[k + 10] = gain * g.gain!;
      table[k + 11] = g.mask ? (eye === 'inside' ? -1 : 1) : 0;
      table[k + 12] = L ? L[0] : 0; table[k + 13] = L ? L[1] : 0; table[k + 14] = L ? L[2] : 0; table[k + 15] = L ? 1 : 0;
      masks[row++] = g.mask;
    }
    batches.push({ first, count: q.length, cover: clampBox(b), plane: q[0].plane });
  }
  const c = clampBox(all);
  cover[0] = c[0]; cover[1] = c[1]; cover[2] = c[2]; cover[3] = c[3];
  return n;
}

export function pixels(c: Cover, w: number, h: number): [number, number, number, number] {
  const x0 = Math.max(0, Math.floor((c[0] * 0.5 + 0.5) * w)), x1 = Math.min(w, Math.ceil((c[2] * 0.5 + 0.5) * w));
  const y0 = Math.max(0, Math.floor((0.5 - c[3] * 0.5) * h)), y1 = Math.min(h, Math.ceil((0.5 - c[1] * 0.5) * h));
  return [x0, y0, Math.max(1, x1 - x0), Math.max(1, y1 - y0)];
}

export function passes(t: ArrayLike<number>, k: number, dx: number, dy: number, dz: number, seen: number): boolean {
  const nx = t[k + 4], nz = t[k + 5], hw = t[k + 3], hh = t[k + 6], deep = t[k + 7], cut = t[k + 8];
  const ea = t[k] * nx + t[k + 2] * nz, es = t[k + 2] * nx - t[k] * nz, ey = t[k + 1];
  const da = dx * nx + dz * nz, ds = dz * nx - dx * nz;
  if (da >= -1e-5) return false;
  if (ea <= 0 && ea > -deep - 0.02 && Math.abs(es) < hw + 0.05 && Math.abs(ey) < hh + 0.05) return true;
  if (ea <= 0) return false;
  const tf = -ea / da;
  return Math.abs(es + ds * tf) < hw && Math.abs(ey + dy * tf) < hh && seen >= (cut - ea) / da;
}

export function oblique(P: ArrayLike<number>, c: ArrayLike<number>): [number, number, number, number] | null {
  if (c[3] >= 0) return null;
  const qx = (Math.sign(c[0]) + P[8]) / P[0], qy = (Math.sign(c[1]) + P[9]) / P[5], qz = -1, qw = (1 + P[10]) / P[14];
  const d = c[0] * qx + c[1] * qy + c[2] * qz + c[3] * qw;
  if (!(d > 1e-6)) return null;
  const s = 1 / d;
  return [c[0] * s, c[1] * s, c[2] * s, c[3] * s];
}

export const unoblique = (r: ArrayLike<number>, rx: number, ry: number, d: number) => r[3] / (d - (r[0] * rx + r[1] * ry - r[2]));

export function frontOf(samples: ArrayLike<number>, tried: number): number | null {
  const a = Array.from(samples).filter(Number.isFinite).sort((x, y) => y - x);
  if (a.length < Math.max(4, tried * 0.15)) return null;
  return a[Math.floor(a.length * 0.2)];
}
