

type Blob = [lat: number, lon: number, rLat: number, rLon: number, depth?: number];
const MARIA: Blob[] = [
  [33, -16, 13, 19], [28, 17.5, 10, 11], [8, 31, 10, 14], [17, 59, 8, 10], [-6, 52, 11, 8], [-15, 35, 5.5, 5.5],
  [-21, -16, 9, 12], [-24.5, -38.5, 6.5, 6.5], [-10, -23, 6, 6], [7, -30, 8, 11], [13, 3.5, 4.5, 5.5], [2.5, 1.5, 4, 5],
  [18, -56, 18, 13], [36, -55, 11, 14], [-3, -44, 10, 12], [25, -40, 9, 10], [8, -60, 12, 9], [22, 36, 5, 6],
  [56, -25, 4, 20, 0.8], [57, 5, 4.5, 22, 0.85], [55, 30, 4, 12, 0.75], [47, -35, 4, 7], [38, 30, 4.5, 5, 0.8],
  [13, 86, 5, 5, 0.7], [1, 87, 6, 5, 0.7], [44, -31, 4, 4], [25, 29, 5, 5], [-1, 22, 4, 6], [51.6, -9.3, 1.8, 2.6], [-5.4, -68.4, 3.5, 3],
  [20, -3, 4, 6, 0.7], [10, -8, 4, 5, 0.7], [-37, 92, 8, 8, 0.6],
];
const RAYS: [number, number, number, number, number][] = [
  [-43.3, -11.2, 1.5, 1, 40], [9.6, -20.1, 1.6, 0.75, 14], [8.1, -38, 0.8, 0.7, 9], [23.7, -47.4, 0.8, 1, 5], [16.1, 46.8, 0.7, 0.8, 5],
  [-8.9, 61.1, 1.6, 0.35, 4], [29.7, -4, 0.9, 0.4, 3], [-11.4, 26.4, 0.8, 0.4, 2], [38, 47, 1, 0.35, 3], [-25, 60, 1, 0.4, 6],
];

const RAD = Math.PI / 180;
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function hash(x: number, y: number, z: number) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const LAT = Float32Array.from({ length: 4096 }, (_, i) => hash(i, 17, 3));
function noise(x: number, y: number) {
  x += y * 0.37 + 64; y += 64;
  const i = Math.floor(x), j = Math.floor(y);
  let u = x - i, v = y - j;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const i0 = i & 63, i1 = (i + 1) & 63, j0 = (j & 63) << 6, j1 = ((j + 1) & 63) << 6;
  const a = LAT[j0 + i0], b = LAT[j0 + i1], c = LAT[j1 + i0], d = LAT[j1 + i1];
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x: number, y: number, n: number) => { let s = 0, a = 0.5, t = 0; for (let i = 0; i < n; i++) { s += a * noise(x, y); t += a; const r = x * 1.6 - y * 1.2; y = x * 1.2 + y * 1.6 + 3.3; x = r + 7.1; a *= 0.5; } return s / t; };
const dir = (lat: number, lon: number) => [Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD), Math.cos(lat * RAD) * Math.cos(lon * RAD)];
const frameOf = (la: number, lo: number) => {
  const c = dir(la, lo), ex = Math.cos(lo * RAD), ez = -Math.sin(lo * RAD);
  return { c, ex, ez, n: [c[1] * ez, c[2] * ex - c[0] * ez, -c[1] * ex] };
};

export class MoonMap {
  readonly data: Uint8Array;
  private size: number;
  private row = 0;
  private maria = MARIA.flatMap((m, i): Blob[] => {
    const [la, lo, a, b, d = 1] = m, out: Blob[] = [m];
    if (a < 6) return out;
    for (let k = 0; k < 5; k++) {
      const t = (k + hash(i, k, 1)) * 1.2566, f = 0.3 + 0.25 * hash(i, k, 2), r = 0.75 + 0.25 * hash(i, k, 3);
      out.push([la + Math.sin(t) * a * r, lo + Math.cos(t) * b * r, a * f, b * f * (0.8 + 0.6 * hash(i, k, 4)), d * 0.9]);
    }
    return out;
  }).map(([la, lo, a, b, d = 1]) => {
    const ra = a * RAD, rb = b * Math.cos(la * RAD) * RAD, reach = Math.max(ra, rb) * 1.8 + 0.06;
    return { ...frameOf(la, lo), a: ra, b: rb, d, reach, k: Math.cos(Math.min(1.5, reach)) };
  });
  private rays = RAYS.map(([la, lo, r, s, len], i) => {
    const reach = Math.min(1.5, len * RAD * 1.6 + r * RAD * 3);
    return { ...frameOf(la, lo), r: r * RAD, s, len: len * RAD, i, reach, k: Math.cos(reach) };
  });

  constructor(size: number) { this.size = size; this.data = new Uint8Array(size * size * 4).fill(180); }
  get done() { return this.row >= this.size; }

  fill(rows = this.size) {
    const size = this.size, out = this.data, edge = rows + this.row;
    for (; this.row < size && this.row < edge; this.row++) {
      const j = this.row, y0 = ((j + 0.5) / size) * 2 - 1;
      const maria = this.maria.filter((m) => Math.abs(m.c[1] - y0) < m.reach + 0.05), rays = this.rays.filter((r) => Math.abs(r.c[1] - y0) < r.reach + 0.05);
      for (let i = 0; i < size; i++) {
        let x = ((i + 0.5) / size) * 2 - 1, y = y0;
        const rr = Math.sqrt(x * x + y * y);
        if (rr > 1.05) continue;
        if (rr > 0.999) { x *= 0.999 / rr; y *= 0.999 / rr; }
        const z = Math.sqrt(Math.max(0, 1 - x * x - y * y)), u = x * (1.6 - 0.6 * z), v = y * (1.6 - 0.6 * z);
        const wx = x + (noise(u * 6 + 3, v * 6) - 0.5) * 0.09, wy = y + (noise(u * 6, v * 6 + 9) - 0.5) * 0.09;
        const rough = (fbm(u * 7, v * 7, 3) - 0.5) * 1.3;
        let sea = 0;
        for (const m of maria) {
          const c = m.c;
          if (sea >= m.d || wx * c[0] + wy * c[1] + z * c[2] < m.k) continue;
          const de = (wx * m.ex + z * m.ez) / m.b, dn = (wx * m.n[0] + wy * m.n[1] + z * m.n[2]) / m.a;
          const q = Math.sqrt(de * de + dn * dn) + rough;
          if (q < 1.2) sea = Math.max(sea, smooth(1.2, 0.75, q) * m.d);
        }
        const high = fbm(u * 12 + 5, v * 12, 3), broad = noise(u * 3.5, v * 3.5 + 20);
        let a = 0.8 + (high - 0.5) * 0.35 + smooth(0, -0.8, y) * 0.06;
        a += (0.46 + (high - 0.5) * 0.3 + (broad - 0.5) * 0.12 - a) * sea;
        a += smooth(0.8, 0.95, noise(u * 30 + 11, v * 30)) * 0.12;
        for (const r of rays) {
          const c = r.c, k = x * c[0] + y * c[1] + z * c[2];
          if (k < r.k) continue;
          const d = Math.sqrt(Math.max(0, 2 - 2 * k)) + 1e-6, ca = (x * r.ex + z * r.ez) / d, sa = (x * r.n[0] + y * r.n[1] + z * r.n[2]) / d;
          const streak = Math.max(0, noise(ca * 6 + r.i * 17, sa * 6) - 0.45) * 2.2;
          a += r.s * (0.3 * smooth(r.r * 2.2, r.r * 0.6, d) + 0.1 * Math.exp(-d / (r.r * 4)) + 0.16 * streak * Math.exp(-d / (r.len * 0.5)));
        }
        a = Math.min(1, a);
        const o = (j * size + i) * 4, tint = (broad - 0.5) * 0.05 * sea;
        out[o] = (a * (1 - tint) * 255) | 0; out[o + 1] = (a * 255) | 0; out[o + 2] = (Math.min(1, a * (1 + tint)) * 255) | 0;
        out[o + 3] = (Math.min(1, Math.max(0, 0.5 + (high - 0.5) * 1.6 * (1 - sea * 0.7))) * 255) | 0;
      }
    }
    return this.done;
  }
}

export function moonMap(size = 128): Uint8Array { const m = new MoonMap(size); m.fill(); return m.data; }
