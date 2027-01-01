import { rgb, shade, type Mat, type Mesher } from '../mesher.ts';

export type Shape = 'flush' | 'can' | 'dome' | 'globe' | 'shade' | 'lantern' | 'chandelier' | 'panel' | 'linear' | 'track' | 'strip' | 'highbay' | 'onion' | 'paper' | 'chochin' | 'andon' | 'rattan' | 'silk';

export interface Lit { shape: Shape; y: number; top: number; r: number; body: number; glow: number }

const WARM = 0xffd49a;

export function turn(M: Mesher, m: Mat, c: number, prof: [number, number][], n: number, x = 0, z = 0, k = 1) {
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
function lit(M: Mesher, c: number, prof: [number, number][], n: number) {
  const m = prof.length - 1;
  for (let i = 0; i < m; i++) turn(M, 'glow', c, [prof[i], prof[i + 1]], n, 0, 0, 0.34 + 0.3 * Math.sin(((i + 0.5) / m) * Math.PI));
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
    case 'onion': {
      const h = r * 3.4, at = (k: number, q: number): [number, number] => [r * q, y + h * k];
      turn(M, 'paint', body, [at(0, 0), at(0.08, 0.12), at(0.2, 0.5)], n);
      turn(M, 'glow', 0xf0a048, [at(0.2, 0.5), at(0.36, 1), at(0.52, 1), at(0.7, 0.45)], n, 0, 0, 0.6);
      turn(M, 'paint', body, [at(0.7, 0.45), at(0.78, 0.62), at(0.86, 0.3), at(1, 0.06)], n);
      if (fine) {
        turn(M, 'paint', body, [at(0.42, 1.03), at(0.46, 1.03)], n);
        for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); M.rod('paint', body, [c * r * 0.5, y + h * 0.2, s * r * 0.5], [c * r * 1.02, y + h * 0.36, s * r * 1.02], 0.018); M.rod('paint', body, [c * r * 1.02, y + h * 0.52, s * r * 1.02], [c * r * 0.46, y + h * 0.7, s * r * 0.46], 0.018); }
      }
      cord(M, 0x2a2420, 0, y + h - 0.02, top, 0.02);
      return;
    }
    case 'paper': {
      const c = y + r * 0.6;
      turn(M, 'paint', body, [[r * 0.12, y], [r * 0.05, c]], 5);
      const prof: [number, number][] = [0, 1, 2, 3, 4, 5, 6].map((i) => { const a = -1.2 + i * 0.4; return [Math.cos(a) * r, c + r * 0.8 + Math.sin(a) * r * 0.85]; });
      lit(M, 0xc04a2a, prof, n);
      if (fine) for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2, u = Math.cos(a), v = Math.sin(a); for (let j = 1; j < 5; j++) M.rod('glow', 0x5a1a10, [u * prof[j][0], prof[j][1], v * prof[j][0]], [u * prof[j + 1][0], prof[j + 1][1], v * prof[j + 1][0]], 0.012); }
      turn(M, 'paint', 0xc89a40, [[r * 0.45, c + r * 1.5], [r * 0.45, c + r * 1.68], [0, c + r * 1.68]], 8);
      turn(M, 'paint', 0xc89a40, [[0, c - r * 0.06], [r * 0.45, c - r * 0.06], [r * 0.45, c + r * 0.1]], 8);
      cord(M, 0x2a2420, 0, c + r * 1.6, top);
      return;
    }
    case 'chochin': {
      const h = r * 2.6, at = (k: number, q: number): [number, number] => [r * q, y + h * k];
      turn(M, 'paint', 0x1e1a18, [at(0, 0), at(0, 0.62), at(0.07, 0.62)], n);
      lit(M, body, [at(0.07, 0.6), at(0.2, 0.9), at(0.4, 1.02), at(0.6, 1.02), at(0.8, 0.9), at(0.93, 0.6)], n);
      if (fine) for (const [k, q] of [[0.3, 0.975], [0.5, 1.035], [0.7, 0.975]]) turn(M, 'glow', shade(body, 0.6), [at(k - 0.012, q), at(k + 0.012, q)], n, 0, 0, 0.5);
      turn(M, 'paint', 0x1e1a18, [at(0.93, 0.62), at(1, 0.62), at(1, 0)], n);
      cord(M, 0x1e1a18, 0, y + h, top);
      return;
    }
    case 'andon': {
      const h = r * 2.8, s = r * 2;
      M.box('glow', 0x9a8464, 0, y + 0.03, 0, s - 0.02, h - 0.06, s - 0.02);
      M.box('paint', body, 0, y, 0, s + 0.02, 0.035, s + 0.02); M.box('paint', body, 0, y + h - 0.035, 0, s + 0.02, 0.035, s + 0.02);
      for (const a of [-1, 1]) for (const b of [-1, 1]) M.box('paint', body, a * r, y, b * r, 0.025, h, 0.025, 'tb');
      if (fine) for (const k of [0.36, 0.66]) M.box('paint', body, 0, y + h * k, 0, s - 0.01, 0.015, s - 0.01, 'tb');
      cord(M, 0x1e1a18, 0, y + h, top);
      return;
    }
    case 'rattan': {
      const h = r * 1.5, prof: [number, number][] = [[r * 0.55, y], [r, y + h * 0.3], [r * 0.95, y + h * 0.6], [r * 0.55, y + h * 0.9], [r * 0.2, y + h]];
      turn(M, 'glow', 0xc88a48, prof.map(([q, v]) => [q * 0.97, v] as [number, number]), n, 0, 0, 0.6);
      under(M, 'glow', WARM, y + 0.02, r * 0.55, n, 0, 0, 0.7);
      for (let i = 0; i + 1 < prof.length; i++) { const [q, v] = prof[i]; turn(M, 'paint', body, [[q * 1.01, v], [q * 1.01 + (prof[i + 1][0] - q) * 0.25, v + (prof[i + 1][1] - v) * 0.25]], n); }
      if (fine) for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); for (let j = 0; j < 3; j++) M.rod('paint', body, [c * prof[j][0], prof[j][1], s * prof[j][0]], [c * prof[j + 1][0], prof[j + 1][1], s * prof[j + 1][0]], 0.014); }
      cord(M, 0x2a2420, 0, y + h, top);
      return;
    }
    case 'silk': {
      const h = r * 3, at = (k: number, q: number): [number, number] => [r * q, y + h * k];
      turn(M, 'paint', 0x8a2a1a, [at(0, 0.1), at(0.2, 0.04)], 5);
      lit(M, body, [at(0.2, 0.3), at(0.4, 0.85), at(0.6, 1), at(0.8, 0.8), at(0.97, 0.3)], n);
      turn(M, 'paint', 0x3a2a20, [at(0.96, 0.34), at(1, 0.34), at(1, 0)], 8);
      cord(M, 0x2a2420, 0, y + h, top);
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

export interface Laid { x: number; z: number; yaw: number; w: number; d: number; top: number; plates: [number, number][]; candle: boolean;   v?: number; round?: boolean;   meal?: boolean; cloth?: number }

export function layTable(M: Mesher, t: Laid, cloth: number, fine: boolean) {
  const y = t.top + 0.008, hx = t.w / 2 + 0.012, hz = t.d / 2 + 0.012, drop = 0.17, lo = y - drop;
  M.quad('paint', cloth, [-hx, y, hz], [hx * 2, 0, 0], [0, 0, -hz * 2]);
  const skirt = (x: number, z: number, ex: number, ez: number) => M.quad('paint', cloth, [x, lo, z], [ex, 0, ez], [0, drop, 0], undefined, 0.72, 0.95);
  skirt(-hx, hz, hx * 2, 0); skirt(hx, -hz, -hx * 2, 0); skirt(hx, hz, 0, -hz * 2); skirt(-hx, -hz, 0, hz * 2);
  if (!fine) return;
  for (const [x, z] of t.plates) {
    turn(M, 'paint', 0xa88c58, [[0.13, y + 0.004], [0, y + 0.004]], 10, x, z);
    turn(M, 'paint', 0xfbfaf6, [[0.1, y + 0.008], [0, y + 0.008]], 10, x, z);
    turn(M, 'paint', 0x6e2420, [[0.06, y + 0.012], [0, y + 0.07]], 4, x, z);
  }
  if (t.candle) {
    turn(M, 'paint', 0xa8843e, [[0.045, y], [0.045, y + 0.09]], 6);
    turn(M, 'glow', WARM, [[0, y + 0.08], [0.035, y + 0.13], [0, y + 0.19]], 6, 0, 0, 0.9);
  }
}

export function drawDuct(M: Mesher, x: number, y: number, top: number, fine: boolean) {
  const n = fine ? 12 : 8, c = 0x6e5646;
  turn(M, 'paint', c, [[0.16, y], [0.16, y + 0.05], [0.05, y + 0.2], [0.05, top]], n, x);
  under(M, 'paint', 0x2a2826, y + 0.01, 0.15, n, x);
  if (fine) for (let v = y + 0.3; v < Math.min(top - 0.1, y + 1.1); v += 0.12) turn(M, 'paint', 0x5a4030, [[0.057, v], [0.057, v + 0.03]], n, x);
}
