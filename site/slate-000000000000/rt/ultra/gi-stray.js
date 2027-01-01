// Drops the stray wall barrier in the baked light of the porch before Grainger's west door (x1), as its tile arrives.
// The shader is left as it is.
//
// giSide (gi-core.js) snaps each lookup to one side of the barriers stored in its 3 m cell. Along a straight wall
// the same barrier runs through cell after cell, beside and above, and the snap is even over the whole wall.
// On the curved wall of this porch the bake also left a barrier in one cell alone, with nothing of that wall
// beside, above or below it. Snapping there cuts a dark block with hard edges out of the wall. That lone barrier
// is dropped, and the lookup blends as it does in the cells around it. Other lone barriers on the map stay,
// since some of them keep outdoor light out of rooms.

/** How far, in 254ths of a cell, a barrier may shift from one cell to the next and still be the same wall. */
export const SHIFT = 60;
/** The cell at the porch, by its corner in metres, and the layer it lies in. */
export const PORCH = { x: -12, z: -561, y: 0 };

/**
 * Clears lone barriers across x and z in cell (x, y, z) of `wall`, rgba8 texels of n by n cells in ny layers.
 * Returns how many. A neighbour beyond the edge is unknown and counts as carrying the wall on.
 */
export function dropAt(wall, n, ny, x, y, z) {
  const row = n * 4, slab = row * n;
  if (!wall || wall.length < slab * ny || x < 0 || z < 0 || x >= n || z >= n || y < 0 || y >= ny) return 0;
  const o = y * slab + z * row + x * 4;
  let gone = 0;
  for (let c = 0; c <= 2; c += 2) {
    const w = wall[o + c];
    if (!w) continue;
    const same = (k) => wall[k] > 0 && Math.abs(wall[k] - w) <= SHIFT;
    // A barrier across x runs along z, and the other way round.
    const at = c ? x : z, s = c ? 4 : row, k = o + c;
    if (at === 0 || at === n - 1 || same(k - s) || same(k + s)) continue;
    if ((y > 0 && same(k - slab)) || (y < ny - 1 && same(k + slab))) continue;
    wall[k] = 0; gone++;
  }
  return gone;
}

/** Clears the porch's lone barrier when tile (i, j) of tier `t` holds it. */
export function dropStrays(wall, t, i, j) {
  if (!wall) return 0;
  const n = t.tiles.n, x = (PORCH.x - t.x0) / t.step - i * n, z = (PORCH.z - t.z0) / t.step - j * n;
  return Number.isInteger(x) && Number.isInteger(z) ? dropAt(wall, n, t.n[1], x, PORCH.y, z) : 0;
}
