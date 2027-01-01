import { SURF, type Builder, type P3, type Paint } from '../../mesh.ts';
import { mulberry } from '../../util.ts';

const MULCH: Paint = { c: '#4a3526', rough: 1, surf: SURF.plain };
const EDGE: Paint = { c: '#8a857b', rough: 0.9, surf: SURF.stone };
const LEAVES = ['#35582a', '#3f6a2e', '#2c4a24', '#4a7034'];
const BLOOMS = ['#c9a23a', '#b8473c', '#d8d2c0', '#9a5aa0'];

export function drawBed(b: Builder, hu: number, hv: number, gy: (u: number, d: number) => number, near: boolean, seed: number) {
  const n = near ? 28 : 12, r = mulberry(seed ^ 0x2f6b);
  const rim = (k: number, lift: number) => Array.from({ length: n }, (_, i): P3 => {
    const a = (i / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const u = Math.sign(c) * Math.abs(c) ** 0.55 * (hu - k), d = Math.sign(s) * Math.abs(s) ** 0.55 * (hv - k);
    return [u, gy(u, d) + lift, d];
  });
  const foot = rim(0, -0.15), lip = rim(0, 0.07), top = rim(0.1, 0.08), mid = rim(0.5, 0.12), c: P3 = [0, gy(0, 0) + 0.13, 0];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    b.face(EDGE, foot[j], foot[i], lip[i], lip[j]);
    b.face(EDGE, lip[j], lip[i], top[i], top[j]);
    b.face(MULCH, top[j], top[i], mid[i], mid[j]);
    b.tri(MULCH, mid[j], mid[i], c);
  }
  const leaf = (): Paint => ({ c: LEAVES[Math.floor(r() * LEAVES.length)], rough: 0.95, surf: SURF.leaf });
  const shrub = (u: number, d: number, w: number, h: number) => {
    const y = gy(u, d) + 0.1 + h * 0.7;
    b.blob(leaf(), u, y, d, w, h, w, near ? 8 : 5, 0.22, u * 3 + d);
    if (near) for (let i = 0; i < 3; i++) {
      const a = r() * 6.28;
      b.blob(leaf(), u + Math.cos(a) * w * 0.5, y + h * (r() * 0.5 - 0.2), d + Math.sin(a) * w * 0.5, w * 0.6, h * 0.65, w * 0.6, 6, 0.25, i + u);
    }
  };
  for (const s of [-1, 1]) shrub(s * (hu - 0.38), 0, 0.3, 0.3);
  if (!near) return;
  const bloom: Paint = { c: BLOOMS[Math.floor(r() * BLOOMS.length)], rough: 0.9, surf: SURF.leaf };
  const m = Math.max(3, Math.round(hu * 2.2));
  for (const s of [-1, 1]) for (let i = 0; i < m; i++) {
    const u = ((i + 0.5) / m - 0.5) * (hu - 0.55) * 2 + (r() - 0.5) * 0.1, d = s * (hv - 0.3);
    shrub(u, d, 0.2, 0.13);
    for (let k = 0; k < 3; k++) b.blob(bloom, u + (r() - 0.5) * 0.22, gy(u, d) + 0.3 + r() * 0.04, d + (r() - 0.5) * 0.2, 0.05, 0.04, 0.05, 5);
  }
}
