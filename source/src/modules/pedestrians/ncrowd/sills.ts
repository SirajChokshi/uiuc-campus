const STEP = 0.55, MOST = 16;

export function sills(cells: number[], low: Float32Array, W: number, cell: number, x0: number, z0: number, ledge: number,
  around: (k: number) => number, shut: (k: number) => boolean): number[] {
  const walls: number[] = [], seen = new Uint8Array(low.length), N = [1, -1, W, -W];
  for (const start of cells) {
    if (seen[start]) continue;
    const patch = [start];
    seen[start] = 1;
    let big = false;
    for (let n = 0; n < patch.length && !big; n++) for (const o of N) {
      const k = patch[n] + o;
      if (low[k] === Infinity) continue;
      if (seen[k] === 2 || patch.length > MOST) { big = true; break; }
      if (!seen[k]) { seen[k] = 1; patch.push(k); }
    }
    if (big) { for (const k of patch) seen[k] = 2; continue; }
    let open = 0, fits = true;
    const edges: number[] = [];
    for (const k of patch) {
      for (const o of N) {
        const q = k + o;
        if (low[q] !== Infinity || shut(q)) continue;
        const rise = low[k] - around(q);
        if (rise < STEP || rise > ledge) { fits = false; break; }
        open++;
        const i = k % W, j = (k - i) / W, x = x0 + (i + (o === 1 ? 1 : 0)) * cell, z = z0 + (j + (o === W ? 1 : 0)) * cell;
        if (o === 1 || o === -1) edges.push(x, z, x, z + cell); else edges.push(x, z, x + cell, z);
      }
      if (!fits) break;
    }
    if (!fits || !open) continue;
    for (const k of patch) low[k] = Infinity;
    for (const e of edges) walls.push(e);
  }
  return walls;
}
