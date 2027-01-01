import type { Buf, UV } from '../mesher.ts';

type V = [number, number, number];

function length(x: number, y: number, z: number) {
  if (x === 0) { if (y === 0) return Math.abs(z); if (z === 0) return Math.abs(y); }
  else if (y === 0 && z === 0) return Math.abs(x);
  return Math.hypot(x, y, z);
}

export function face(b: Buf, wood: boolean, col: V, ox: number, oy: number, oz: number, c: number, s: number,
  x: number, y: number, z: number, ax: number, ay: number, az: number, ex: number, ey: number, ez: number, uv: UV | undefined, k: number, k2: number) {
  let nx = ay * ez - az * ey, ny = az * ex - ax * ez, nz = ax * ey - ay * ex;
  const l = length(nx, ny, nz) || 1;
  nx /= l; ny /= l; nz /= l;
  let u0: number, v0: number, du: number, dv: number, turn = false;
  if (uv) { u0 = uv[0]; v0 = uv[1]; du = uv[2] - u0; dv = uv[3] - v0; }
  else {
    du = length(ax, ay, az); dv = length(ex, ey, ez);
    u0 = du ? (x * ax + y * ay + z * az) / du : 0; v0 = dv ? (x * ex + y * ey + z * ez) / dv : 0;
    turn = wood && du > dv;
  }
  const P = b.pos, N = b.nor, T = b.uv, C = b.col, i = P.length / 3;
  const x1 = x + ax, y1 = y + ay, z1 = z + az, x2 = x1 + ex, y2 = y1 + ey, z2 = z1 + ez, x3 = x + ex, y3 = y + ey, z3 = z + ez;
  P.push(ox + x * c + z * s, oy + y, oz - x * s + z * c, ox + x1 * c + z1 * s, oy + y1, oz - x1 * s + z1 * c,
    ox + x2 * c + z2 * s, oy + y2, oz - x2 * s + z2 * c, ox + x3 * c + z3 * s, oy + y3, oz - x3 * s + z3 * c);
  const mx = nx * c + nz * s, mz = -nx * s + nz * c;
  N.push(mx, ny, mz, mx, ny, mz, mx, ny, mz, mx, ny, mz);
  const u1 = u0 + du, v1 = v0 + dv;
  if (turn) T.push(v0, -u0, v0, -u1, v1, -u1, v1, -u0);
  else T.push(u0, v0, u1, v0, u1, v1, u0, v1);
  const r = col[0] * k, g = col[1] * k, bl = col[2] * k, r2 = col[0] * k2, g2 = col[1] * k2, b2 = col[2] * k2;
  C.push(r, g, bl, r, g, bl, r2, g2, b2, r2, g2, b2);
  b.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
}

export function block(b: Buf, wood: boolean, col: V, ox: number, oy: number, oz: number, c: number, s: number,
  x0: number, x1: number, y: number, z0: number, z1: number, w: number, h: number, d: number, skip: string) {
  if (!skip.includes('t')) face(b, wood, col, ox, oy, oz, c, s, x0, y + h, z1, w, 0, 0, 0, 0, -d, undefined, 1, 1);
  if (!skip.includes('b')) face(b, wood, col, ox, oy, oz, c, s, x0, y, z0, w, 0, 0, 0, 0, d, undefined, 1, 1);
  face(b, wood, col, ox, oy, oz, c, s, x0, y, z1, w, 0, 0, 0, h, 0, undefined, 1, 1);
  face(b, wood, col, ox, oy, oz, c, s, x1, y, z0, -w, 0, 0, 0, h, 0, undefined, 1, 1);
  face(b, wood, col, ox, oy, oz, c, s, x1, y, z1, 0, 0, -d, 0, h, 0, undefined, 1, 1);
  face(b, wood, col, ox, oy, oz, c, s, x0, y, z0, 0, 0, d, 0, h, 0, undefined, 1, 1);
}
