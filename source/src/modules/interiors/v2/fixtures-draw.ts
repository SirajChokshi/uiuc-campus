import { rgb, shade, type Mat, type Mesher } from '../mesher.ts';

export type Shape = 'flush' | 'can' | 'dome' | 'globe' | 'shade' | 'lantern' | 'chandelier' | 'panel' | 'linear' | 'track' | 'strip' | 'highbay';

export interface Lit { shape: Shape; y: number; top: number; r: number; body: number; glow: number }

const WARM = 0xffd49a;

function turn(M: Mesher, m: Mat, c: number, prof: [number, number][], n: number, x = 0, z = 0, k = 1) {
  const b = M.buf(m), col = rgb(c);
  for (let s = 0; s + 1 < prof.length; s++) {
    const [r0, y0] = prof[s], [r1, y1] = prof[s + 1], dr = r1 - r0, dy = y1 - y0, l = Math.hypot(dr, dy) || 1, i0 = b.n;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), nx = (ca * dy) / l, ny = -dr / l, nz = (sa * dy) / l;
      M.vert(b, x + ca * r0, y0, z + sa * r0, nx, ny, nz, i / n, 0, col, k);
      M.vert(b, x + ca * r1, y1, z + sa * r1, nx, ny, nz, i / n, 1, col, k);
      if (i) { const q = i0 + i * 2; b.idx.push(q - 2, q - 1, q, q, q - 1, q + 1); }
    }
  }
}
const under = (M: Mesher, m: Mat, c: number, y: number, r: number, n: number, x = 0, z = 0, k = 1) => turn(M, m, c, [[0, y], [r, y]], n, x, z, k);
const face = (M: Mesher, m: Mat, c: number, y: number, hx: number, hz: number, x = 0, k = 1) => M.quad(m, c, [x - hx, y, -hz], [hx * 2, 0, 0], [0, 0, hz * 2], undefined, k);
const cord = (M: Mesher, c: number, x: number, y0: number, y1: number, t = 0.016) => { if (y1 - y0 > 0.01) M.box('paint', c, x, y0, 0, t, y1 - y0, t, 'tb'); };
const rose = (M: Mesher, c: number, top: number) => turn(M, 'paint', c, [[0, top - 0.03], [0.06, top - 0.03], [0.07, top]], 8);

export function drawLight(M: Mesher, q: Lit, fine: boolean) {
  const { y, top, r, body, glow } = q, n = fine ? 12 : 8;
  switch (q.shape) {
    case 'flush': {
      const h = top - y;
      const k = fine ? 10 : 8;
      turn(M, 'glow', WARM, [[0, y], [r * 0.75, y + h * 0.25], [r, top - 0.025]], k, 0, 0, 0.62);
      turn(M, 'paint', body, [[r, top - 0.03], [r * 1.08, top - 0.02], [r * 1.08, top]], k);
      return;
    }
    case 'can':
      turn(M, 'paint', 0xf2f0ea, [[r, top - 0.008], [r * 1.3, top - 0.008]], 8);
      under(M, 'glow', glow, top - 0.01, r, 8, 0, 0, 0.8);
      return;
    case 'dome': {
      const h = r * 0.85;
      cord(M, 0x242220, 0, y + h, top); rose(M, body, top);
      turn(M, 'paint', body, fine ? [[r, y], [r * 0.9, y + h * 0.4], [r * 0.62, y + h * 0.78], [r * 0.25, y + h], [0, y + h]] : [[r, y], [r * 0.7, y + h * 0.7], [r * 0.2, y + h]], n);
      under(M, 'glow', WARM, y + 0.015, r * 0.97, n, 0, 0, 0.75);
      return;
    }
    case 'globe': {
      cord(M, 0x242220, 0, y + r * 2, top); rose(M, body, top);
      M.ball('glow', shade(WARM, 0.78), 0, y + r, 0, r, r, r, n);
      turn(M, 'paint', body, [[r * 0.4, y + r * 1.85], [r * 0.35, y + r * 2.2], [0, y + r * 2.2]], 8);
      return;
    }
    case 'shade': {
      const h = Math.min(r * 0.75, 0.36);
      cord(M, 0x2a2622, 0, y + h, top); rose(M, body, top);
      turn(M, 'glow', 0xd8b48a, [[r, y], [r * 0.96, y + h]], n, 0, 0, 0.72);
      under(M, 'glow', WARM, y + 0.01, r * 0.98, n, 0, 0, 0.7);
      turn(M, 'paint', body, [[r * 1.01, y - 0.005], [r * 1.01, y + 0.02]], n);
      if (fine) turn(M, 'paint', body, [[r * 0.975, y + h - 0.02], [r * 0.97, y + h]], n);
      return;
    }
    case 'lantern': {
      const h = r * 2.6, foot = r * 0.8, cap = r * 0.9, mid = y + foot;
      turn(M, 'paint', body, [[0, y], [r, mid]], 6);
      turn(M, 'glow', WARM, [[r * 0.95, mid], [r * 1.08, mid + h]], 6, 0, 0, 0.62);
      turn(M, 'paint', body, [[r * 1.2, mid + h], [r * 0.2, mid + h + cap]], 6);
      turn(M, 'paint', body, [[r * 0.9, mid + h - 0.01], [r * 1.2, mid + h - 0.01]], 6);
      if (fine) for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; M.rod('paint', body, [Math.cos(a) * r * 0.97, mid, Math.sin(a) * r * 0.97], [Math.cos(a) * r * 1.1, mid + h, Math.sin(a) * r * 1.1], r * 0.08); }
      cord(M, body, 0, mid + h + cap - 0.02, top, 0.03);
      return;
    }
    case 'chandelier': {
      const arms = fine ? 8 : 5, hub = y + 0.08, ring = hub + 0.04;
      cord(M, body, 0, hub, top, 0.02); rose(M, body, top);
      turn(M, 'paint', body, [[0, y], [0.06, hub], [0.02, hub + 0.4]], 8);
      turn(M, 'paint', body, [[r, ring - 0.015], [r, ring + 0.015]], arms);
      for (let i = 0; i < arms; i++) {
        const a = (i / arms) * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r;
        if (i % 2 === 0 || !fine) M.rod('paint', body, [0, hub, 0], [x, ring, z], 0.016);
        turn(M, 'paint', 0xe8e0cc, [[0.018, ring], [0.018, ring + 0.11]], 5, x, z);
        turn(M, 'glow', WARM, [[0, ring + 0.1], [0.035, ring + 0.15], [0, ring + 0.23]], 6, x, z, 0.8);
      }
      return;
    }
    case 'panel': {
      const d = r >= 0.5 ? 0.3 : r;
      face(M, 'paint', 0xd8d6d0, top - 0.006, r + 0.025, d + 0.025);
      face(M, 'glow', glow, top - 0.01, r, d, 0, 0.72);
      return;
    }
    case 'linear': {
      M.box('paint', body, 0, y, 0, r * 2, 0.07, 0.09, 'b');
      face(M, 'glow', glow, y, r, 0.045, 0, 0.85);
      if (top - y > 0.1) for (const s of [-0.7, 0.7]) cord(M, 0x303030, s * r, y + 0.07, top, 0.012);
      return;
    }
    case 'track': {
      const rail = y + 0.16, heads = r > 0.8 ? 3 : 2;
      M.box('paint', body, 0, rail, 0, r * 2, 0.04, 0.05);
      if (top - rail > 0.06) for (const s of [-0.7, 0.7]) cord(M, body, s * r, rail + 0.04, top, 0.014);
      for (let i = 0; i < heads; i++) {
        const x = -r + ((i + 0.5) / heads) * r * 2;
        turn(M, 'paint', body, [[0.05, y], [0.05, rail]], 6, x);
        under(M, 'glow', WARM, y - 0.002, 0.045, 6, x, 0, 0.9);
      }
      return;
    }
    case 'strip':
      M.box('paint', body, 0, y, 0, r * 2, 0.07, 0.16, 'b');
      face(M, 'glow', glow, y, r, 0.08, 0, 0.85);
      if (top - y > 0.1) for (const s of [-0.7, 0.7]) cord(M, 0x404040, s * r, y + 0.07, top, 0.014);
      return;
    case 'highbay':
      cord(M, 0x303030, 0, y + r * 0.6, top, 0.03);
      turn(M, 'paint', body, [[r, y], [r * 0.55, y + r * 0.45], [r * 0.5, y + r * 0.7], [0, y + r * 0.7]], n);
      under(M, 'glow', glow, y + 0.01, r * 0.96, n, 0, 0, 0.85);
      return;
    default: { const never: never = q.shape; return never; }
  }
}
