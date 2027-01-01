// Layout of baked road sign faces, shared by bake/r-night-retro-bake.mjs and rt/ultra/r-night-retro.js.
//
// retro.json: { version, tile, count, keys: [owner, ...], file, at: { "i,j": [first, count] } }
// retro.bin: one deflate-raw stream of REC-byte records, stored as byte planes:
//   0 u16 x, u16 z in 1/65536 of the tile, i16 y in cm
//   6 u16 yaw of the normal from +x toward +z, u8 half width and u8 half height in cm
//   10 u8 shape (SHAPE) | 16 when the face shows from both sides
//   11 u16 owner (1 + index into keys, 0 = none)

export const VERSION = 1, TILE = 128, REC = 13;
export const SHAPE = { rect: 0, octagon: 1, diamond: 2, down: 3 };
export const BOTH = 16;
/** Floats per decoded face: x y z yaw | half width, half height, shape, owner. */
export const ROW = 8;

const q = (v, a, b) => Math.max(a, Math.min(b, Math.round(v)));

export function encode(list) {
  const n = list.length, buf = new ArrayBuffer(n * REC), V = new DataView(buf);
  list.forEach((s, i) => {
    const o = i * REC, x0 = Math.floor(s.x / TILE) * TILE, z0 = Math.floor(s.z / TILE) * TILE;
    V.setUint16(o, q(((s.x - x0) / TILE) * 65536, 0, 65535), true);
    V.setUint16(o + 2, q(((s.z - z0) / TILE) * 65536, 0, 65535), true);
    V.setInt16(o + 4, q(s.y * 100, -32768, 32767), true);
    V.setUint16(o + 6, Math.round(((((s.yaw / (2 * Math.PI)) % 1) + 1) % 1) * 65536) & 65535, true);
    V.setUint8(o + 8, q(s.hw * 100, 1, 255)); V.setUint8(o + 9, q(s.hh * 100, 1, 255));
    V.setUint8(o + 10, s.shape); V.setUint16(o + 11, s.key ?? 0, true);
  });
  const a = new Uint8Array(buf), out = new Uint8Array(a.length);
  for (let i = 0; i < n; i++) for (let k = 0; k < REC; k++) out[k * n + i] = a[i * REC + k];
  return out;
}

/** `at` is retro.json's index. Returns every face in file order. */
export function decode(planes, at) {
  const n = Math.floor(planes.length / REC), a = new Uint8Array(n * REC);
  for (let k = 0; k < REC; k++) for (let i = 0; i < n; i++) a[i * REC + k] = planes[k * n + i];
  const V = new DataView(a.buffer), F = new Float32Array(n * ROW);
  for (const [key, [first, count]] of Object.entries(at)) {
    const [ti, tj] = key.split(',').map(Number);
    for (let i = first; i < Math.min(n, first + count); i++) {
      const o = i * REC, f = i * ROW;
      F[f] = (ti + V.getUint16(o, true) / 65536) * TILE; F[f + 2] = (tj + V.getUint16(o + 2, true) / 65536) * TILE;
      F[f + 1] = V.getInt16(o + 4, true) / 100; F[f + 3] = (V.getUint16(o + 6, true) / 65536) * 2 * Math.PI;
      F[f + 4] = a[o + 8] / 100; F[f + 5] = a[o + 9] / 100; F[f + 6] = a[o + 10]; F[f + 7] = V.getUint16(o + 11, true);
    }
  }
  return F;
}

// ---- the return of sheeting, after the game's render/sheeting.ts
export const NEAR = 0.875, FAR = 1.4, REACH = 200;
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * Radiance white sheeting at (x, y, z) facing (nx, nz) returns from beam B to the eye E.
 * B: { x, y, z, fx, fz } with the level heading of the car.
 */
export function returned(B, E, x, y, z, nx, nz) {
  const vx = x - B.x, vy = y - B.y, vz = z - B.z, d = Math.max(Math.hypot(vx, vy, vz), 0.01);
  const along = Math.max(vx * B.fx + vz * B.fz, 0.01);
  const side = Math.sqrt(Math.max(d * d - along * along - vy * vy, 0)) / along;
  const spread = (1 - smooth(0.22, 0.75, side)) * (1 - smooth(0.3, 0.7, Math.abs(vy) / along));
  if (spread <= 0) return 0;
  const carry = (NEAR + (FAR - NEAR) * smooth(25, 90, d)) * (1 - smooth(130, REACH, d)) * smooth(2, 6, along);
  const enter = smooth(0.35, 0.8, -(nx * vx + nz * vz) / d);
  let ex = E[0] - x, ey = E[1] - y, ez = E[2] - z;
  const el = Math.hypot(ex, ey, ez) || 1; ex /= el; ey /= el; ez /= el;
  if (-(vx * ex + vy * ey + vz * ez) < 0) return 0;
  const bx = B.x - E[0], by = B.y - E[1], bz = B.z - E[2];
  const aside = Math.hypot(by * ez - bz * ey, bz * ex - bx * ez, bx * ey - by * ex);
  return spread * carry * enter * (1 - smooth(3, 8, aside));
}
