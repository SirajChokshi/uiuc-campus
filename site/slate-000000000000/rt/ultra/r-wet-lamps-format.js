// Layout of the lamp tiles bake/r-wet-lamps.mjs writes and r-wet-lamps.js reads.
//
// lamps.json: { version: 2, count, tile, ring, reach, file, at: { i_j: [off, len] } }
// Tile (i, j) spans [i * tile, (i + 1) * tile) in x and likewise in z. Each is one deflate-raw stream:
//   u16 lamps, u16 rings
//   lamps × REC bytes: u16 x, u16 z (1/256 m in the tile), i16 y (cm), u8 r g b (linear colour), u8 strength
//                      (16 × sqrt(power)), u8 range (m), u8 height over ground (0.25 m), u8 flags (1 = owns the next
//                      ring, 2 = walls were tested, upper six bits: 32 × brightness at working distance before
//                      crowded lamps share their output, 0 = unknown), u8 look, u16 owner (1 + index, 0 = none)
//   rings × RING bytes: how far light reaches in each direction from +x toward +z, 255 = `reach` metres or more
//   rest: owner keys, one per line, UTF-8

export const VERSION = 2, TILE = 256, REC = 16, RING = 32, REACH = 64;
/** Share of a lamp's strength that shows as a streak, by look: pole, walkway, flood, wall. */
export const LOOKS = [1, 0.8, 1.1, 0.55];

export function decode(b) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), n = v.getUint16(0, true), r = v.getUint16(2, true);
  const end = 4 + n * REC + r * RING;
  const keys = b.byteLength > end ? new TextDecoder().decode(b.subarray(end)).split('\n') : [];
  return { n, v, rings: b.subarray(4 + n * REC, end), keys };
}
