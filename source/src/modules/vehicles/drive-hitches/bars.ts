

const S = 19, COLS = 128, BANDS = 12;
const B0 = 4, B1 = BANDS - 1;

export interface Screen { x: number; y: number; z: number; by: number; bz: number; hw: number; hh: number }

export function nearScreen(p: Screen, box: { min: { y: number; z: number }; max: { y: number; z: number } } | null) {
  if (!box) return true;
  const reach = Math.abs(p.bz) + 0.4 + 1e-3, low = p.y - Math.abs(p.by) - 0.3 - 1e-3, high = p.y + Math.abs(p.by) + 0.3 + 1e-3;
  return !(box.max.z < p.z - reach || box.min.z > p.z + reach || box.max.y < low || box.min.y > high);
}

let l = 0, r = 0;
function cross(y: number, px: number, py: number, qx: number, qy: number) {
  if ((py - y) * (qy - y) > 0 || py === qy) return;
  const x = px + ((qx - px) * (y - py)) / (qy - py);
  if (x < l) l = x; if (x > r) r = x;
}

export function markBars(solid: Uint8Array, depth: Float32Array, p: Screen, b: Float32Array, I: ArrayLike<number>, t: number, end: number) {
  const px = p.x, py = p.y, pz = p.z, hw = p.hw, hh = p.hh, uy = p.by / hh, uz = p.bz / hh;
  const reach = Math.abs(p.bz) + 0.4, low = py - Math.abs(p.by) - 0.3, high = py + Math.abs(p.by) + 0.3;
  for (let i = t; i + 2 < end; i += 3) {
    const A = I[i] * S, az = b[A + 2];
    if (Math.abs(az - pz) > reach) continue;
    const ay = b[A + 1];
    if (ay < low || ay > high) continue;
    const B = I[i + 1] * S, C = I[i + 2] * S, ax = b[A], bx = b[B], cx = b[C];
    const x = Math.round(((((ax + bx + cx) / 3 - px) / hw + 1) / 2) * COLS - 0.5);
    if (x < 4 || x >= COLS - 4) continue;
    const by = b[B + 1], bz = b[B + 2], cy = b[C + 1], cz = b[C + 2];
    const gap = ((az - pz) * uy * -1 + (ay - py) * uz + ((bz - pz) * uy * -1 + (by - py) * uz) + ((cz - pz) * uy * -1 + (cy - py) * uz)) / 3 - depth[x];
    if (gap < -0.05 || gap > 0.1) continue;
    const av = ((((ay - py) * uy + (az - pz) * uz) / hh + 1) / 2) * BANDS - 0.5;
    const bv = ((((by - py) * uy + (bz - pz) * uz) / hh + 1) / 2) * BANDS - 0.5;
    const cv = ((((cy - py) * uy + (cz - pz) * uz) / hh + 1) / 2) * BANDS - 0.5;
    const y0 = Math.max(B0, Math.ceil(Math.min(av, bv, cv))), y1 = Math.min(B1 - 1, Math.floor(Math.max(av, bv, cv)));
    if (y0 > y1) continue;
    const au = (((ax - px) / hw + 1) / 2) * COLS - 0.5, bu = (((bx - px) / hw + 1) / 2) * COLS - 0.5, cu = (((cx - px) / hw + 1) / 2) * COLS - 0.5;
    for (let y = y0; y <= y1; y++) {
      l = Infinity; r = -Infinity;
      cross(y, au, av, bu, bv); cross(y, bu, bv, cu, cv); cross(y, cu, cv, au, av);
      if (l > r) continue;
      let x0 = Math.ceil(l), x1 = Math.floor(r);
      if (x0 > x1) x0 = x1 = Math.round((l + r) / 2);
      const e = Math.min(COLS - 1, x1);
      for (let k = Math.max(0, x0); k <= e; k++) solid[y * COLS + k] = 1;
    }
  }
}
