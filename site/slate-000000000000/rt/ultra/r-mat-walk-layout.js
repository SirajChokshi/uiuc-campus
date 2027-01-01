// Layout shared by bake/r-mat-walk.mjs and r-mat-walk.js.
export const LAYOUT = {
  slabs: [[1.524, 1.524], [2.4, 2.4], [4.4, 3.7]], // slab size per walk kind, as road lays them; a tile holds 4 x 4
  walkK: 2.0,                                       // tone = 1 + (texel - 0.5) / walkK
  curbLen: 9.0, curbSpan: 1.5, curbK: 1.0,
  tactK: 0.8,
  emis: (64 / 255) ** 2 * 16,                       // emissive factor the data in that slot arrives scaled by
  grid: 5, maxPits: 255, pitReach: 1.2, line: 2,
};
