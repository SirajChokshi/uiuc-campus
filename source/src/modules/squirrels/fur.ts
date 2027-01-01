import { makeRng } from '../../core/load.ts';
import { CELLS } from './mesh.ts';

export interface Pixels { w: number; h: number; levels: { data: Uint8Array; width: number; height: number }[] }

function mips(w: number, h: number, data: Uint8Array, keep = 0) {
  const levels = [{ data, width: w, height: h }];
  const cover = (d: Uint8Array, k = 1) => { let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] * k >= 128) n++; return n; };
  const want = keep ? cover(data) : 0;
  while (w > 1 || h > 1) {
    const src = levels[levels.length - 1].data, W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), d = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 4; c++) {
      const a = (Math.min(h - 1, y * 2) * w + Math.min(w - 1, x * 2)) * 4 + c, b = (Math.min(h - 1, y * 2) * w + Math.min(w - 1, x * 2 + 1)) * 4 + c;
      const e = (Math.min(h - 1, y * 2 + 1) * w) * 4 - (Math.min(h - 1, y * 2) * w) * 4;
      d[(y * W + x) * 4 + c] = (src[a] + src[b] + src[a + e] + src[b + e] + 2) >> 2;
    }
    if (keep && W >= 8) {
      const target = (want * W * H) / (levels[0].width * levels[0].height);
      let k = 1;
      while (k < keep && cover(d, k) < target) k += 0.08;
      for (let i = 3; i < d.length; i += 4) d[i] = Math.min(255, d[i] * k);
    }
    levels.push({ data: d, width: W, height: H }); w = W; h = H;
  }
  return levels;
}

const u8 = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));

export function cardAtlas(): Pixels {
  const cw = 128, ch = 256, w = cw * 4, h = ch * 2, d = new Uint8Array(w * h * 4), r = makeRng(5, 'squirrels.cards');
  for (let i = 0; i < w * h; i++) { d[i * 4] = 128; d[i * 4 + 1] = 128; d[i * 4 + 2] = 128; }
  const pad = 0.05;
  const cell = (c: number, n: number, o: { spread: number; len: [number, number]; width: number; curl: number; full?: number }) => {
    const ox = (c % 4) * cw, oy = Math.floor(c / 4) * ch;
    for (let i = 0; i < n; i++) {
      const x0 = 0.5 + (r() - 0.5) * 0.8, L = o.len[0] + (o.len[1] - o.len[0]) * r() * (1 - Math.abs(x0 - 0.5) * 0.6);
      const lean = (x0 - 0.5) * o.spread + (r() - 0.5) * o.curl, ph = r() * 6, bright = r(), tip = r(), wid = o.width * (0.7 + 0.6 * r());
      const steps = Math.ceil(L * ch);
      for (let s = 0; s <= steps; s++) {
        const t = s / steps, v = t * L, x = x0 + lean * t * (0.4 + 0.6 * t) + Math.sin(ph + t * 5) * 0.012 * t;
        const px = ox + (pad + x * (1 - 2 * pad)) * cw, py = Math.floor(oy + (pad + v * (1 - 2 * pad)) * ch);
        const hw = wid * (1 - 0.75 * t * t) * (o.full && t < o.full ? 1.8 : 1);
        for (let q = Math.floor(px - hw); q <= Math.ceil(px + hw); q++) {
          if (q < ox + 2 || q > ox + cw - 3 || py >= oy + ch - 2) continue;
          const a = Math.max(0, Math.min(1, hw + 0.5 - Math.abs(q + 0.5 - px))) * (t > 0.9 ? (1 - t) * 10 : 1), k = (py * w + q) * 4;
          if (a * 255 < 90 && d[k + 3] > 0) continue;
          d[k] = u8(bright); d[k + 1] = u8(tip); d[k + 2] = u8(t); d[k + 3] = Math.max(d[k + 3], u8(a));
        }
      }
    }
  };
  cell(CELLS.clump, 26, { spread: 0.25, len: [0.55, 1], width: 2.2, curl: 0.15, full: 0.3 });
  cell(CELLS.clump2, 20, { spread: 0.1, len: [0.5, 1], width: 2.6, curl: 0.25, full: 0.25 });
  cell(CELLS.wisp, 12, { spread: 0.3, len: [0.6, 1], width: 2, curl: 0.3 });
  cell(CELLS.tail, 30, { spread: 0.3, len: [0.6, 1], width: 1.8, curl: 0.25, full: 0.4 });
  cell(CELLS.tail2, 26, { spread: 0.4, len: [0.55, 1], width: 2.0, curl: 0.3, full: 0.35 });
  cell(CELLS.fine, 30, { spread: 0.2, len: [0.5, 1], width: 1.5, curl: 0.2, full: 0.3 });
  cell(CELLS.tail3, 22, { spread: 0.45, len: [0.65, 1], width: 2.0, curl: 0.35, full: 0.3 });
  for (let y = ch; y < h; y++) for (let x = cw * 3; x < w; x++) { const k = (y * w + x) * 4; d[k] = 128; d[k + 1] = 128; d[k + 2] = 0; d[k + 3] = 255; }
  return { w, h, levels: mips(w, h, d, 2.2) };
}

export function coatDetail(n = 256): Pixels {
  const r = makeRng(9, 'squirrels.coat'), S = new Float32Array(n * n).fill(0.5);
  for (let i = 0; i < 2600; i++) {
    const x0 = r() * n, y0 = Math.floor(r() * n), L = 14 + r() * 30, v = r(), dx = (r() - 0.5) * 0.25;
    for (let s = 0; s < L; s++) {
      const x = ((Math.round(x0 + dx * s) % n) + n) % n, y = (y0 + s) % n, k = y * n + x;
      S[k] = v * 0.6 + 0.4 * (0.5 + 0.5 * Math.sin((s / L) * 6 + v * 9));
    }
  }
  const lattice = (m: number) => { const a = Float32Array.from({ length: m * m }, r); return (x: number, y: number) => {
    const fx = (x / n) * m, fy = (y / n) * m, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
    const at = (p: number, q: number) => a[(q % m) * m + (p % m)];
    return (at(i, j) * (1 - su) + at(i + 1, j) * su) * (1 - sv) + (at(i, j + 1) * (1 - su) + at(i + 1, j + 1) * su) * sv;
  }; };
  const a = lattice(8), b = lattice(16), c = lattice(64), d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const k = y * n + x;
    d[k * 4] = u8(S[k]); d[k * 4 + 1] = u8(a(x, y) * 0.6 + b(x, y) * 0.4); d[k * 4 + 2] = u8(c(x, y) * 0.5 + r() * 0.5); d[k * 4 + 3] = 255;
  }
  return { w: n, h: n, levels: mips(n, n, d) };
}
