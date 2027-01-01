
const hash = (x: number, y: number, s = 0) => {
  let h = Math.imul(x + 0x9e3779b9, 0x85ebca6b) ^ Math.imul(y + 0x7f4a7c15, 0xc2b2ae35) ^ Math.imul(s + 0x165667b1, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};
const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const wrap = (i: number, n: number) => ((i % n) + n) % n;

function lattice(seed: number) {
  const g = Float32Array.from({ length: 4096 }, (_, i) => hash(i & 63, i >> 6, seed) - 0.5);
  return (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const x0 = i & 63, x1 = (i + 1) & 63, y0 = (j & 63) << 6, y1 = ((j + 1) & 63) << 6;
    const a = g[y0 + x0] + (g[y0 + x1] - g[y0 + x0]) * sx, b = g[y1 + x0] + (g[y1 + x1] - g[y1 + x0]) * sx;
    return a + (b - a) * sy;
  };
}

export const FLECK_COLS = 12, FLECK_ROWS = 36, FLECK_TILE = FLECK_COLS * 0.2032;
export const FLECK_SHARE = 0.14;

const idx = (c: number, r: number) => wrap(r, FLECK_ROWS) * FLECK_COLS + wrap(c, FLECK_COLS);

export function neighbours(i: number) {
  const c = i % FLECK_COLS, r = Math.floor(i / FLECK_COLS), lean = r % 2 ? 1 : -1;
  return [idx(c - 1, r), idx(c + 1, r), idx(c, r - 1), idx(c + lean, r - 1), idx(c, r + 1), idx(c + lean, r + 1)];
}

export function flecks(): Float32Array {
  const C = FLECK_COLS, R = FLECK_ROWS, out = new Float32Array(C * R), Z = 2, cw = C / Z, rh = R / Z;
  const want = Math.round(cw * rh * FLECK_SHARE);
  let n = 0;
  const rnd = () => hash(n++, 5, 201);
  for (let zr = 0; zr < Z; zr++) for (let zc = 0; zc < Z; zc++) {
    let got = 0;
    while (got < want) {
      const seed = idx(zc * cw + Math.floor(rnd() * cw), zr * rh + Math.floor(rnd() * rh));
      if (out[seed] || neighbours(seed).some((j) => out[j])) continue;
      const size = Math.min(want - got, [1, 2, 2, 3, 3, 4, 5][Math.floor(rnd() * 7)]), group = [seed], depth = 0.7 + 0.3 * rnd();
      out[seed] = depth;
      for (let tries = 0; group.length < size && tries < 20; tries++) {
        const from = group[Math.floor(rnd() * group.length)], q = rnd(), near = neighbours(from);
        const j = q < 0.5 ? near[Math.floor(q * 4)] : near[2 + Math.floor((q - 0.5) * 8)];
        if (out[j]) continue;
        out[j] = Math.max(0.5, depth * (0.7 + 0.3 * rnd()));
        group.push(j);
      }
      got += group.length;
    }
  }
  return out;
}

const ENC = Float32Array.from({ length: 4097 }, (_, i) => { const v = i / 4096; return 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055); });
const byte = (v: number) => ENC[Math.max(0, Math.min(4096, (v * 1024) | 0))];

interface Laid { r: number; g: number; b: number; nx: number; ny: number; h: number; ao: number; rough: number }
type Grain = (id: number, fx: number, fy: number, o: Laid) => number;

const CLAY = [1.16, 0.93, 0.82], DARK = [0.42, 0.5, 0.56], MORTAR = [0.95, 1.4, 1.6];

export function fleckField(px: number, grain: Grain) {
  const C = FLECK_COLS, R = FLECK_ROWS, W = FLECK_TILE / C, H = FLECK_TILE / R, J = 0.0045, e0 = Math.max(0.001, px * 0.5);
  const dark = flecks(), tone = new Float32Array(C * R * 3), mean = [0, 0, 0];
  const face = ((W - 2 * J) * (H - 2 * J)) / (W * H);
  for (let i = 0; i < C * R; i++) {
    const g = 0.86 + 0.28 * hash(i, 1, 202), w = (hash(i, 2, 202) - 0.5) * 0.14, d = dark[i];
    for (let k = 0; k < 3; k++) {
      const clay = CLAY[k] * g * (1 + (k === 0 ? w : k === 2 ? -w : 0));
      tone[i * 3 + k] = d ? clay + (DARK[k] * g - clay) * d : clay;
      mean[k] += (tone[i * 3 + k] * face) / (C * R);
    }
  }
  for (let k = 0; k < 3; k++) mean[k] += MORTAR[k] * (1 - face);
  for (let i = 0; i < tone.length; i++) tone[i] /= mean[i % 3];
  const m = MORTAR.map((v, k) => v / mean[k]), flash = lattice(203), grit = lattice(204);
  return (u: number, v: number, o: Laid) => {
    const y = v * R, r = Math.min(R - 1, Math.floor(y)), x = u * C + (r % 2) * 0.5, c = Math.floor(x), id = r * C + (c % C);
    const fx = x - c, fy = y - r, foot = fy * H, head = H - foot, e = Math.min(Math.min(fx, 1 - fx) * W, foot, head), k = sm(J - e0, J + e0, e);
    const ox = hash(id, 3, 202) * 64, oy = hash(id, 4, 202) * 64, fine = grit(u * 512, v * 512);
    const lip = 1 + 0.08 * (1 - sm(J, J + 0.007, head)) - 0.1 * (1 - sm(J, J + 0.007, foot));
    const f = (1 + (grain(id, fx, fy, o) - 1) * 0.9) * lip * (1 + flash(ox + fx * 1.8, oy + fy * 0.8) * (dark[id] ? 0.5 : 0.25) + fine * 0.1) * k;
    const s = (1 + fine * 0.12) * (1 - k), t = id * 3;
    o.r = byte(tone[t] * f + m[0] * s); o.g = byte(tone[t + 1] * f + m[1] * s); o.b = byte(tone[t + 2] * f + m[2] * s);
    o.nx *= k * 0.8; o.ny *= k * 0.8;
    o.h = 0.005 * sm(J - 0.002, J + 0.004, e);
    o.ao = 0.8 + 0.2 * k; o.rough = 0.9 - 0.08 * k;
  };
}
