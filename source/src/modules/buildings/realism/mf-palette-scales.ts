
export const SCALE_COLS = 4, SCALE_ROWS = 8, SCALE_TILE = 2.16;
const W = SCALE_TILE / SCALE_COLS, H = SCALE_TILE / SCALE_ROWS;
const FOOT = 0.06, SLOPE = H / (W / 2 - FOOT);
const LAP = 0.016;

const wrap = (i: number, n: number) => ((i % n) + n) % n;
const lower = (dx: number) => Math.max(0, Math.abs(dx) - FOOT) * SLOPE;
const off = (dx: number, dy: number) => (Math.abs(dx) <= FOOT ? dy : (dy - lower(dx)) / Math.hypot(1, SLOPE));

export interface ScalePoint {
  col: number; row: number;
  h: number;
  above: number; below: number;
}

export function scaleField() {
  const p: ScalePoint = { col: 0, row: 0, h: 0, above: 0, below: 0 };
  const dxIn = (x: number, r: number) => { const q = x / W - (r & 1) * 0.5; return (q - Math.round(q)) * W; };
  return (u: number, v: number): ScalePoint => {
    const x = u * SCALE_TILE, y = v * SCALE_TILE;
    let r = Math.floor(y / H), dx = dxIn(x, r), dy = y - r * H;
    if (dy < lower(dx)) { r--; dx = dxIn(x, r); dy += H; }
    const ux = dxIn(x, r + 1), uy = r * H + H - y;
    p.col = wrap(Math.round(x / W - (r & 1) * 0.5), SCALE_COLS); p.row = wrap(r, SCALE_ROWS);
    p.above = off(dx, dy); p.below = -off(ux, -uy);
    const t = Math.min(1, Math.max(0, 1 - dy / (2 * H)));
    p.h = LAP * t;
    return p;
  };
}
