// Layout of the room atlas baked by bake/r-refl-glass.mjs.
// Tiles of TILE texels, COLS across. Rooms 0..ROOMS-1 hold the shell (rgb daylight response, a lamplight)
// and the next ROOMS the furniture standing MID metres inside (rgb premultiplied daylight response, a coverage).
export const ATLAS = {
  TILE: 256, COLS: 8, ROWS: 6, ROOMS: 24,
  /** First room and count of each use. */
  home: [0, 12], office: [12, 8], shop: [20, 4],
  /** Room width, height and depth in metres, camera distance in front of the opening, depth of the furniture layer. */
  W: 4.0, H: 2.8, D: 4.6, F: 3.2, MID: 1.9,
  /** Window the daylight was baked through, as a share of the front wall. */
  OPEN: 0.42,
  /** Stored value 1 means this much outgoing radiance per unit of E/pi outside, and this much lamplight. */
  DAY: 0.6, LAMP: 6.0,
  MIPS: 6,
};
