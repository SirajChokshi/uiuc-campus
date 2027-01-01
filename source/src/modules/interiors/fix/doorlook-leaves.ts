import { shade, type Mat, type Mesher } from '../mesher.ts';

const CHROME = 0xb4b8bc;

export function buildLeaf(M: Mesher, steel: boolean, w: number, h: number, col: number, low: boolean) {
  const T = 0.046;
  const patch = (f: number, m: Mat, c: number, x: number, y: number, pw: number, ph: number, lift = 0.003) =>
    M.quad(m, c, [x - (f * pw) / 2, y, f * (T / 2 + lift)], [f * pw, 0, 0], [0, ph, 0]);
  const proud = (f: number, c: number, x: number, y: number, pw: number, ph: number, d: number, from = 0) =>
    low ? patch(f, 'metal', c, x, y, pw, ph, from + d) : M.box('metal', c, x, y, f * (T / 2 + from + d / 2), pw, ph, d);
  M.box(steel ? 'paint' : 'wood', col, 0, 0.01, 0, w, h, T, 'b');
  for (const f of [1, -1]) {
    const hx = -w / 2 + 0.09;
    if (steel) patch(f, 'metal', 0xa4a8ac, 0, 0.03, w - 0.05, 0.25);
    else if (!low) {
      const cols = w > 0.8 ? 2 : 1, gap = 0.13, pw = (w - gap * (cols + 1)) / cols;
      for (let i = 0; i < cols; i++) for (const [y, ph] of [[0.22, 0.66], [1.14, h - 1.3]]) {
        const x = -w / 2 + gap + pw / 2 + i * (pw + gap);
        patch(f, 'wood', shade(col, 0.78), x, y, pw, ph);
        patch(f, 'wood', col, x, y + 0.035, pw - 0.07, ph - 0.07, 0.006);
      }
    }
    patch(f, 'metal', 0x9a9ea2, hx, 0.965, 0.065, 0.065);
    proud(f, CHROME, hx, 0.985, 0.025, 0.025, 0.05);
    proud(f, CHROME, hx + 0.055, 0.985, 0.13, 0.025, 0.022, 0.045);
  }
}
