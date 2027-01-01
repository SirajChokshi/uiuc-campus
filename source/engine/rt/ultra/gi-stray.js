




export const SHIFT = 60;
export const PORCH = { x: -12, z: -561, y: 0 };

export function dropAt(wall, n, ny, x, y, z) {
  const row = n * 4, slab = row * n;
  if (!wall || wall.length < slab * ny || x < 0 || z < 0 || x >= n || z >= n || y < 0 || y >= ny) return 0;
  const o = y * slab + z * row + x * 4;
  let gone = 0;
  for (let c = 0; c <= 2; c += 2) {
    const w = wall[o + c];
    if (!w) continue;
    const same = (k) => wall[k] > 0 && Math.abs(wall[k] - w) <= SHIFT;
    const at = c ? x : z, s = c ? 4 : row, k = o + c;
    if (at === 0 || at === n - 1 || same(k - s) || same(k + s)) continue;
    if ((y > 0 && same(k - slab)) || (y < ny - 1 && same(k + slab))) continue;
    wall[k] = 0; gone++;
  }
  return gone;
}

export function dropStrays(wall, t, i, j) {
  if (!wall) return 0;
  const n = t.tiles.n, x = (PORCH.x - t.x0) / t.step - i * n, z = (PORCH.z - t.z0) / t.step - j * n;
  return Number.isInteger(x) && Number.isInteger(z) ? dropAt(wall, n, t.n[1], x, PORCH.y, z) : 0;
}
