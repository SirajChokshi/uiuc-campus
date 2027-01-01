// Layout of baked sign halos, shared by bake/r-night-halo-bake.mjs and rt/ultra/r-night-halo.js.
//
// halo.json: { version, tile, count, most, hours: [[[open, close], ...], ...], keys: [owner, ...],
//              file, at: { "i,j": [offset, length] } }
// A tile is one deflate-raw stream of REC-byte records, stored as byte planes (all first bytes, then all second...):
//   0  u16 x, u16 z in 1/65536 of the tile, i16 y in cm
//   6  u8 half length, u8 half breadth, log coded
//   8  u8 yaw of the normal from +x toward +z, i8 pitch of the normal, i8 roll of the long axis
//   11 u8 r g b hue (sqrt), u8 mean radiance of the brightest channel, log coded
//   15 u8 curve (low 3 bits) | flags
//   16 u8 share kept by day
//   17 u8 depth in front of the plane, in 2 cm
//   18 u16 schedule (1 + index into hours, 0 = always)
//   20 u8 × 4: eight 4-bit weights of the light along the long axis
//   24 u16 owner (1 + index into keys, 0 = none)
//   26 u8 radiance of the lit strokes themselves, log coded

export const VERSION = 1, TILE = 128, REC = 27, BINS = 8;
/** omni: seen from every side. both: seen from either side of its plane. blend: the shop state scales the day share too.
 * neon: neon tubing, which throws more glow for its size. */
export const FLAG = { omni: 8, both: 16, blend: 32, neon: 64 };
/** Switch-on curves over `night`, in the order of r-night-windows-data.js. Always-lit surfaces come up as landmarks do. */
export const CURVES = [[0.15, 0.6], [0.15, 0.8], [0.05, 0.6], [0.15, 0.75], [0, 1], [0.15, 0.8]];

export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const SIZE = [0.02, 16], LEVEL = [0.01, 16];
const logq = (v, [a, b]) => Math.max(0, Math.min(255, Math.round((255 * Math.log(Math.max(v, a) / a)) / Math.log(b / a))));
const unlog = (q, [a, b]) => a * (b / a) ** (q / 255);
const clamp = (v, a, b) => Math.max(a, Math.min(b, Math.round(v)));

/** How strongly a source shines at dusk level `dusk` with its shop `open` (0..1), as the windows part lights the sign. */
export function level(curve, day, blend, scheduled, dusk, open) {
  const C = CURVES[curve] ?? CURVES[1], n = curve === 4 ? dusk : smooth(C[0], C[1], dusk);
  const s = scheduled ? 0.4 + 0.6 * open : 1;
  const k = blend || curve === 5 ? (day + (1 - day) * n) * s : day + (1 - day) * n * s;
  return k * smooth(0, 0.08, dusk);
}

/** Frame of a source: normal n, long axis u, short axis v. */
export function frame(yaw, pitch, roll) {
  const cp = Math.cos(pitch), n = [cp * Math.cos(yaw), Math.sin(pitch), cp * Math.sin(yaw)];
  const t = [Math.sin(yaw), 0, -Math.cos(yaw)];
  const b = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]];
  const c = Math.cos(roll), s = Math.sin(roll);
  return { n, u: t.map((v, i) => v * c + b[i] * s), v: t.map((v, i) => b[i] * c - v * s) };
}

/** Encodes sources of the tile whose corner is (x0, z0) into byte planes. */
export function encode(list, x0, z0) {
  const n = list.length, buf = new ArrayBuffer(n * REC), V = new DataView(buf);
  list.forEach((s, i) => {
    const o = i * REC, top = Math.max(...s.c, 1e-4);
    V.setUint16(o, clamp(((s.p[0] - x0) / TILE) * 65536, 0, 65535), true);
    V.setUint16(o + 2, clamp(((s.p[2] - z0) / TILE) * 65536, 0, 65535), true);
    V.setInt16(o + 4, clamp(s.p[1] * 100, -32768, 32767), true);
    V.setUint8(o + 6, logq(s.hu, SIZE)); V.setUint8(o + 7, logq(s.hv, SIZE));
    V.setUint8(o + 8, Math.round(((((s.yaw / (2 * Math.PI)) % 1) + 1) % 1) * 256) & 255);
    V.setInt8(o + 9, clamp((s.pitch / (Math.PI / 2)) * 127, -127, 127));
    V.setInt8(o + 10, clamp((s.roll / Math.PI) * 127, -127, 127));
    for (let k = 0; k < 3; k++) V.setUint8(o + 11 + k, clamp(Math.sqrt(s.c[k] / top) * 255, 0, 255));
    V.setUint8(o + 14, logq(top, LEVEL));
    V.setUint8(o + 15, (s.curve & 7) | s.flags);
    V.setUint8(o + 16, clamp(s.day * 255, 0, 255));
    V.setUint8(o + 17, clamp(s.depth / 0.02, 0, 255));
    V.setUint16(o + 18, s.hours, true);
    for (let k = 0; k < 4; k++) V.setUint8(o + 20 + k, clamp(s.bins[2 * k] * 15, 0, 15) | (clamp(s.bins[2 * k + 1] * 15, 0, 15) << 4));
    V.setUint16(o + 24, s.key ?? 0, true);
    V.setUint8(o + 26, logq(s.lit ?? top, LEVEL));
  });
  const a = new Uint8Array(buf), out = new Uint8Array(a.length);
  for (let i = 0; i < n; i++) for (let k = 0; k < REC; k++) out[k * n + i] = a[i * REC + k];
  return out;
}

/** Floats per decoded source: p3, hu | u3, hv | n3, depth | c3, code | day, hours, key, lit | 8 bins. */
export const ROW = 28;

export function decode(planes, x0, z0) {
  const n = Math.floor(planes.length / REC), a = new Uint8Array(n * REC);
  for (let k = 0; k < REC; k++) for (let i = 0; i < n; i++) a[i * REC + k] = planes[k * n + i];
  const V = new DataView(a.buffer), F = new Float32Array(n * ROW);
  for (let i = 0; i < n; i++) {
    const o = i * REC, q = i * ROW;
    F[q] = x0 + (V.getUint16(o, true) / 65536) * TILE; F[q + 2] = z0 + (V.getUint16(o + 2, true) / 65536) * TILE; F[q + 1] = V.getInt16(o + 4, true) / 100;
    F[q + 3] = unlog(a[o + 6], SIZE); F[q + 7] = unlog(a[o + 7], SIZE);
    const { n: N, u } = frame((a[o + 8] / 256) * 2 * Math.PI, (V.getInt8(o + 9) / 127) * (Math.PI / 2), (V.getInt8(o + 10) / 127) * Math.PI);
    F.set(u, q + 4); F.set(N, q + 8); F[q + 11] = a[o + 17] * 0.02;
    const top = unlog(a[o + 14], LEVEL);
    for (let k = 0; k < 3; k++) F[q + 12 + k] = (a[o + 11 + k] / 255) ** 2 * top;
    F[q + 15] = a[o + 15]; F[q + 16] = a[o + 16] / 255; F[q + 17] = V.getUint16(o + 18, true); F[q + 18] = V.getUint16(o + 24, true); F[q + 19] = unlog(a[o + 26], LEVEL);
    let sum = 0;
    for (let k = 0; k < BINS; k++) sum += F[q + 20 + k] = (a[o + 20 + (k >> 1)] >> ((k & 1) * 4)) & 15;
    // Weights average 1, so the stored radiance stays the mean over the rectangle.
    for (let k = 0; k < BINS; k++) F[q + 20 + k] = sum > 0 ? (F[q + 20 + k] * BINS) / sum : 1;
  }
  return F;
}
