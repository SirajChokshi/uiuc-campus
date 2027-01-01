// Layout of baked lamp tiles, shared by bake/r-night-lamps-gen.mjs and rt/ultra/r-night-lamps.js.
//
// Version 4. Other bakers read the lamps and rings at its front, so those stay where they are.
// A tile is one deflate-raw stream:
//   u32 lamps, u32 entries, u32 shaded (lamps with a visibility ring), u32 bulbs
//   lamps × LAMP bytes: f32 x y z range, f32 r g b (colour × intensity), f32 knee2, f32 height over ground,
//                       f32 height of the cover above (0 = none); a downlight keeps its softening in place of knee2,
//                       u8 seed, u8 kind, u8 flags (1 = owns the next ring, 2 = stands in this tile, 4 = has a lit lens, 8 = head only,
//                       16 = downlight),
//                       u8 head size (cm), u16 owner (1 + index, 0 = none), i8 x 3 offset of the head from the lamp (4 cm), 3 spare
//   shaded × RING bytes: how far light travels in each of RING directions from +x toward +z, 255 = the full range
//   N × N u8: entries per cell, x fastest
//   N × N u8: how many of them matter
//   N × N u8 × 2: gain that makes up for lighting with only the first MID and FAR entries, (gain - 1) * 255
//   entries × u16: lamp index in this tile (low 12 bits), strongest first; 0x1000 = a wall may shade part of the cell;
//                  in a cell's first entry the top 3 bits hold the gain that makes up for dropped lamps, (gain - 1) * 20
//   bulbs × BULB bytes: u16 x, z in 1/512 of the tile, i16 y in cm, u8 r g b (sqrt), u8 radius (mm), u8 curve, u8 0
//   rest: owner keys, one per line, UTF-8

export const CELL = 4, N = 32, TILE = CELL * N, LAMP = 52, RING = 64, MOST = 12;
/** Lamps a cell keeps, and those left at middle and far distance. */
export const KEEP = 3, MID = 2, FAR = 1, SHADED = 0x1000, INDEX = 0xfff;
/** Irradiance below which a lamp's light fades out, so that entries can be dropped without seams. */
export const FAINT = [0.03, 0.07];
export const BULB = 12, BULBS = 512;
/** Switch-on curves of glowing materials over `night`. */
export const CURVES = { facade: [0.15, 0.6], hero: [0.15, 0.8], shop: [0.05, 0.6], dress: [0.15, 0.75], linear: [0, 1], always: [-1, 0] };
/** Looks of lamp heads. */
export const KIND = { street: 0, walk: 1, flood: 2, wall: 3, low: 4, beacon: 5, canopy: 6, lantern: 7 };
/** Per look: strength of head and glow, metres a fixture may stand in front of its head, share of white in the core. */
export const HEADS = [[1, 0.7, 0.2], [0.85, 0.6, 0.2], [1.3, 1.5, 0.3], [0.5, 0.6, 0.1], [0.4, 0.5, 0.1], [0.35, 0.5, 0], [0.35, 0.8, 0.2], [0.9, 0.6, 0.1]];

export function decode(b) {
  const buf = b.byteOffset % 4 ? b.slice().buffer : b.buffer, o = b.byteOffset % 4 ? 0 : b.byteOffset;
  const h = new Uint32Array(buf, o, 4), [n, e, s, nb] = h;
  let at = o + 16;
  const f = new Float32Array(buf, at, (n * LAMP) / 4), u = new Uint8Array(buf, at, n * LAMP), w = new Uint16Array(buf, at, n * LAMP / 2), i8 = new Int8Array(buf, at, n * LAMP); at += n * LAMP;
  const rings = new Uint8Array(buf, at, s * RING); at += s * RING;
  const counts = new Uint8Array(buf, at, N * N), keep = new Uint8Array(buf, at + N * N, N * N), gains = new Uint8Array(buf, at + 2 * N * N, 2 * N * N); at += 4 * N * N;
  const list = new Uint16Array(buf, at, e); at += e * 2;
  const bulbs = new DataView(buf, at, nb * BULB); at += nb * BULB;
  const end = o + b.byteLength, keys = end > at ? new TextDecoder().decode(new Uint8Array(buf, at, end - at)).split('\n') : [];
  return { n, e, s, nb, bulbs, f, u, w, i8, rings, counts, keep, gains, list, keys };
}

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export { smooth };
/** The game's outdoor falloff (render/lamps.ts, nearfalloff.ts). */
export function falloff(d2, range, k2) {
  if (d2 >= range * range) return 0;
  const q = d2 / (range * range), w = 1 - q * q, under = Math.max(k2 - d2, 0);
  return (w * w) / Math.max(d2 + (under * under) / Math.max(2 * k2, 0.01), 0.6);
}
/** 0..1 from summed lamp power within `r` metres, as LampPool.crowding. */
export const crowding = (sum, r = 35) => smooth(0.15, 0.45, sum / (0.6 * r * r));
export const crowdWeight = (d, r = 35) => (d < r ? 1 - smooth(r / 2, r, d) : 0);

/** Downward weighting of pole lamps: share of light at cosine `c` from straight down. Mirrored in the shader. */
export const POOL = { spill: 0.3, core: 1.45, from: 0.45, to: 0.8 };
/** Low walkway lamps throw a gentler pool. */
export const WALK = { spill: 0.4, core: 0.85, from: 0.45, to: 0.88 };
export const POOLS = [1, 1, 0.5, 0, 0, 0, 0.6, 0];
/** Recessed downlights (render/downlight.ts): gain over registered power, softening as a share of the squared
 * working distance, cosines off straight down between which light fades in, and the vertical share given up. */
export const DOWN = { gain: 3.6, spread: 1, cut: 0.02, full: 0.3, lean: 0.55, flag: 16 };
export const downSoft = (range) => DOWN.spread * Math.max(1, range / 3) ** 2;
/** Falloff of a downlight without its gain; `drop` is how far the surface lies below it. */
export function downFalloff(d2, drop, range, soft) {
  if (d2 >= range * range) return 0;
  const q = d2 / (range * range), w = 1 - q * q;
  return (w * w * smooth(DOWN.cut, DOWN.full, drop / Math.sqrt(Math.max(d2, 1e-6)))) / (Math.max(d2, 0.6) + soft);
}
export const poolAt = (c, kind) => { const P = kind === KIND.walk ? WALK : POOL; return 1 + (P.spill + (P.core - P.spill) * smooth(P.from, P.to, c) - 1) * POOLS[kind]; };
