
const hash = (x: number, y: number, s = 0) => {
  let h = Math.imul(x + 0x9e3779b9, 0x85ebca6b) ^ Math.imul(y + 0x7f4a7c15, 0xc2b2ae35) ^ Math.imul(s + 0x165667b1, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};
const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export const RIB_COLS = 4, RIB_ROWS = 8, RIBS = 4;
export const RIB_TILE = 1.6256;
const W = RIB_TILE / RIB_COLS, H = RIB_TILE / RIB_ROWS, PITCH = W / RIBS;
const JOINT = 0.0045, DEPTH = 0.02;

function lattice(n: number, seed: number) {
  const m = n - 1, g = new Float32Array(n * n);
  for (let i = 0; i < g.length; i++) g[i] = hash(i % n, (i / n) | 0, seed);
  return (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const x0 = i & m, x1 = (i + 1) & m, y0 = (j & m) * n, y1 = ((j + 1) & m) * n;
    const a = g[y0 + x0] + (g[y0 + x1] - g[y0 + x0]) * sx, b = g[y1 + x0] + (g[y1 + x1] - g[y1 + x0]) * sx;
    return a + (b - a) * sy;
  };
}

function facets(n: number, seed: number) {
  const px = new Float32Array(n * n), py = new Float32Array(n * n), pz = new Float32Array(n * n), tx = new Float32Array(n * n), ty = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) {
    const x = i % n, y = (i / n) | 0;
    px[i] = 0.15 + 0.7 * hash(x, y, seed); py[i] = 0.15 + 0.7 * hash(x, y, seed + 1);
    pz[i] = hash(x, y, seed + 2) - 0.5; tx[i] = (hash(x, y, seed + 3) - 0.5) * 1.6; ty[i] = (hash(x, y, seed + 4) - 0.5) * 1.6;
  }
  const m = n - 1;
  return (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y);
    let d1 = 9, z = 0;
    for (let b = j - 1; b <= j + 1; b++) for (let a = i - 1; a <= i + 1; a++) {
      const k = (b & m) * n + (a & m), dx = x - a - px[k], dy = y - b - py[k], d = dx * dx + dy * dy;
      if (d < d1) { d1 = d; z = pz[k] + tx[k] * dx + ty[k] * dy; }
    }
    return z;
  };
}

export interface RibPoint {
  h: number;
  face: number;
  block: number;
  tone: number; warm: number;
  ao: number;
  su: number; sv: number;
}

export function ribField(soft: number) {
  const swell = lattice(64, 11), chip = lattice(64, 12), grit = lattice(128, 13), big = facets(32, 20), small = facets(32, 30);
  const e0 = Math.min(0.003, Math.max(0.0012, soft * 0.7));
  const p: RibPoint = { h: 0, face: 0, block: 0, tone: 1, warm: 0, ao: 1, su: 0, sv: 0 };
  return (u: number, v: number): RibPoint => {
    const X = u * RIB_COLS, Y = v * RIB_ROWS, c = Math.floor(X), r = Math.floor(Y), fx = (X - c) * W, fy = (Y - r) * H;
    const q = Math.min(RIBS - 1, Math.floor(fx / PITCH)), id = c * RIBS + q, across = fx - (q + 0.5) * PITCH;
    const ou = hash(id, r, 1) * 64, ov = hash(id, r, 2) * 64;
    const s1 = swell(ou + across * 22, ov + fy * 14) - 0.5, s2 = chip(ou + across * 60, ov + fy * 45) - 0.5, s3 = grit(ou + across * 150, ov + fy * 130) - 0.5;
    const z1 = big(ou + across * 26 + s2 * 0.4, ov + fy * 18);
    const z2 = small(ou + across * 70 + s2, ov + fy * 60);

    const bite = Math.max(0, s2 + s1 * 0.6 - 0.2) * 0.016 + Math.max(0, -z1 - 0.3) * 0.008;
    const half = 0.037 + (hash(id, r, 3) - 0.5) * 0.002 - bite + s3 * 0.002;
    const end = Math.min(fy, H - fy), side = Math.min(fx, W - fx);
    const inset = half - Math.abs(across), tip = end - JOINT - bite * 0.4;
    const rise = sm(-0.005, 0.004, inset), cut = sm(-0.003, 0.003, tip);
    const face = sm(-0.002 - e0, 0.001 + e0, Math.min(inset, tip));
    const crown = 1 - 0.12 * (across / 0.04) ** 2;
    const lift = 0.9 + hash(id, r, 4) * 0.06;
    const rough = Math.min(1, Math.max(0.6, (lift + s1 * 0.16 + z1 * 0.14 + z2 * 0.07 + s3 * 0.03) * crown));

    const joint = Math.min(end, side), block = sm(JOINT - e0, JOINT + e0, joint);
    const floor = 0.25 * (0.6 + 0.4 * sm(JOINT - 0.002, JOINT + 0.003, joint));
    const rib = floor + rise * (rough - floor);
    p.h = DEPTH * (rib - (1 - cut) * rise * 0.35);
    p.face = face; p.block = block;

    const own = 1 + (hash(c, r, 5) - 0.5) * 0.07;
    const broken = 1.02 + s1 * 0.05 + z1 * 0.06 + z2 * 0.06 + s3 * 0.08;
    const channel = 0.92 + s3 * 0.03;
    const body = own * (channel + (broken - channel) * face);
    p.tone = 0.86 * (1 - block) + body * block;
    p.warm = (hash(c, r, 6) - 0.5) * 0.02 * block;
    p.ao = 0.72 + 0.28 * (0.3 * block + 0.7 * sm(-0.01, 0.006, inset));
    const cell = Math.floor(hash(id, r, 7) * 64);
    p.su = ((cell % 8) + 0.5 + 0.18 + (across / PITCH + 0.5) * 0.64) / 8;
    p.sv = ((cell >> 3) + 0.5 + 0.14 + (fy / H) * 0.72) / 8;
    return p;
  };
}
