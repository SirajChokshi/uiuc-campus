

const hash = (x: number, y: number, s = 0) => {
  let h = Math.imul(x + 0x9e3779b9, 0x85ebca6b) ^ Math.imul(y + 0x7f4a7c15, 0xc2b2ae35) ^ Math.imul(s + 0x165667b1, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};
const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);

function lattice(seed: number) {
  const g = Float32Array.from({ length: 4096 }, (_, i) => hash(i & 63, i >> 6, seed) - 0.5);
  return (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const x0 = i & 63, x1 = (i + 1) & 63, y0 = (j & 63) << 6, y1 = ((j + 1) & 63) << 6;
    const a = g[y0 + x0] + (g[y0 + x1] - g[y0 + x0]) * sx, b = g[y1 + x0] + (g[y1 + x1] - g[y1 + x0]) * sx;
    return a + (b - a) * sy;
  };
}

const light = (c: number) => [16, 8, 0].map((s) => (((c >> s) & 255) / 255) ** 2.2);
const ENC = Float32Array.from({ length: 4097 }, (_, i) => { const v = i / 4096; return 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055); });
const byte = (v: number) => ENC[Math.max(0, Math.min(4096, (v * 1024) | 0))];

interface Laid { r: number; g: number; b: number; nx: number; ny: number; h: number; ao: number; rough: number }
type Grain = (id: number, fx: number, fy: number, o: Laid) => number;
type Field = (u: number, v: number, o: Laid) => void;

const cover = (x: number, a: number, b: number, w: number) => Math.max(0, Math.min(x + w / 2, b) - Math.max(x - w / 2, a)) / w;

function deal(count: number, size: number, seed: number) {
  const out = new Float32Array(count);
  for (let d = 0; d < count; d += size) {
    const n = Math.min(size, count - d);
    Array.from({ length: n }, (_, i) => i).sort((i, j) => hash(d + i, seed, 9) - hash(d + j, seed, 9)).forEach((at, i) => { out[d + at] = (i + 0.5) / n; });
  }
  return out;
}

function tones(colors: number[][], area: number[], joint: number[], most = 2.1) {
  const total = area.reduce((a, b) => a + b, 0), all = [...colors, joint], w = [...area, 1 - total];
  const out = all.map((c) => c.slice());
  for (let pass = 0; pass < 5; pass++) {
    const m = [0, 0, 0];
    out.forEach((c, i) => { for (let k = 0; k < 3; k++) m[k] += c[k] * w[i]; });
    for (const c of out) {
      for (let k = 0; k < 3; k++) c[k] /= m[k];
      const peak = Math.max(c[0], c[1], c[2]);
      if (peak > most) for (let k = 0; k < 3; k++) c[k] *= most / peak;
    }
  }
  const j = out.pop()!;
  return { unit: Float32Array.from(out.flat()), joint: j };
}

function mixIn(o: Laid, t: Float32Array, i: number, f: number, j: number[], s: number, k: number) {
  const a = f * k, b = s * (1 - k);
  o.r = byte(t[i] * a + j[0] * b); o.g = byte(t[i + 1] * a + j[1] * b); o.b = byte(t[i + 2] * a + j[2] * b);
}


export const SOLDIER_COLS = 32, SOLDIER_ROWS = 12, SOLDIER_TILE = SOLDIER_ROWS * 0.2032;
export const SOLDIER_DARK = 0.07;

function soldier(px: number, grain: Grain): Field {
  const C = SOLDIER_COLS, R = SOLDIER_ROWS, W = SOLDIER_TILE / C, H = SOLDIER_TILE / R, J = 0.005, w = Math.max(px, 0.0015), n = C * R;
  const rank = deal(n, 64, 301), face = ((W - 2 * J) * (H - 2 * J)) / (W * H);
  const clay = [0x7c5448, 0x84604f, 0x74504a, 0x8a6454, 0x6c4c46].map(light), dark = light(0x56403c);
  const colors = Array.from({ length: n }, (_, i) => {
    const q = rank[i], c = clay[Math.floor(hash(i, 4, 302) * clay.length)], g = 0.9 + 0.2 * hash(i, 1, 302), d = q < SOLDIER_DARK ? 1 - (0.5 * q) / SOLDIER_DARK : 0;
    return c.map((v, k) => (v + (dark[k] - v) * d) * g);
  });
  const { unit, joint } = tones(colors, colors.map(() => face / n), light(0x9c8c84));
  const drift = lattice(303), grit = lattice(304);
  return (u, v, o) => {
    const x = u * C, y = v * R, c = Math.min(C - 1, Math.floor(x)), r = Math.min(R - 1, Math.floor(y)), id = r * C + c;
    const fx = x - c, fy = y - r, mx = fx * W, my = fy * H, e = Math.min(mx, W - mx, my, H - my);
    const k = cover(mx, J, W - J, w) * cover(my, J, H - J, w), fine = grit(u * 512, v * 512);
    const g = 1 + (grain(id, fy, fx, o) - 1) * 0.6, t = o.nx;
    o.nx = o.ny * 0.6 * k; o.ny = t * 0.6 * k;
    const lip = 1 + 0.1 * (1 - sm(J, J + 0.008, H - my)) - 0.14 * (1 - sm(J, J + 0.01, my));
    mixIn(o, unit, id * 3, g * lip * (1 + drift(hash(id, 2, 302) * 64 + fx, hash(id, 3, 302) * 64 + fy * 2) * 0.16 + fine * 0.1), joint, 1 + fine * 0.1, k);
    o.h = 0.006 * sm(J - 0.002, J + 0.004, e);
    o.ao = 0.75 + 0.25 * k; o.rough = 0.9 - 0.08 * k;
  };
}


export const PALE_PAIRS = 6, PALE_ROWS = 28, PALE_TILE = 1.8965;
export function paleHeaders(): Float32Array {
  const rank = deal(PALE_PAIRS * PALE_ROWS, PALE_PAIRS * 4, 311);
  return rank.map((q) => (q < 0.12 ? 0.25 + q * 2 : 0.62 + (0.38 * (q - 0.12)) / 0.88));
}

function pale(px: number, grain: Grain): Field {
  const C = PALE_PAIRS, R = PALE_ROWS, P = PALE_TILE / C, H = PALE_TILE / R, J = 0.005, w = Math.max(px, 0.0015), n = C * R;
  const heads = paleHeaders(), rank = deal(n, C * 4, 312);
  const clay = [0x6e4640, 0x7a4c44, 0x66423e, 0x82524a, 0x74504a].map(light), buff = light(0x9e8e86);
  const colors: number[][] = [], area: number[] = [];
  const share = (len: number) => ((len - 2 * J) * (H - 2 * J)) / (PALE_TILE * PALE_TILE);
  for (let i = 0; i < n; i++) {
    const g = 0.9 + 0.2 * hash(i, 1, 313), red = clay[Math.floor(rank[i] * clay.length)], other = clay[Math.floor(hash(i, 2, 313) * clay.length)], p = heads[i];
    colors.push(red.map((v) => v * g), other.map((v, k) => v * g + (buff[k] - v * g) * p));
    area.push(share((P * 2) / 3), share(P / 3));
  }
  const { unit, joint } = tones(colors, area, light(0x7e6c66), 2.05);
  const drift = lattice(314), grit = lattice(315);
  return (u, v, o) => {
    const y = v * R, r = Math.min(R - 1, Math.floor(y)), x = u * C + (r % 2) * 0.5, c = Math.floor(x), t = x - c;
    const head = t >= 2 / 3, W = head ? P / 3 : (P * 2) / 3, fx = head ? (t - 2 / 3) * 3 : t * 1.5, fy = y - r, id = (r * C + (c % C)) * 2 + (head ? 1 : 0);
    const mx = fx * W, my = fy * H, e = Math.min(mx, W - mx, my, H - my), k = cover(mx, J, W - J, w) * cover(my, J, H - J, w);
    const ox = hash(id, 3, 313) * 64, oy = hash(id, 4, 313) * 64, fine = grit(u * 512, v * 512);
    const g = 1 + (grain(id, head ? 0.25 + fx * 0.5 : fx, fy, o) - 1) * 0.8;
    const lip = 1 + 0.08 * (1 - sm(J, J + 0.007, H - my)) - 0.1 * (1 - sm(J, J + 0.007, my));
    mixIn(o, unit, id * 3, g * lip * (1 + drift(ox + mx * 9, oy + my * 12) * 0.3 + fine * 0.12), joint, 1 + fine * 0.12, k);
    o.nx *= k * 0.8; o.ny *= k * 0.8;
    o.h = 0.006 * sm(J - 0.002, J + 0.004, e);
    o.ao = 0.85 + 0.15 * k; o.rough = 0.9 - 0.08 * k;
  };
}


export const WEAVE_CELLS = 12, WEAVE_CELL = 0.3, WEAVE_TILE = WEAVE_CELLS * WEAVE_CELL;
export type Paver = 'tan' | 'rose' | 'charcoal';
export const PAVERS: Record<Paver, { share: number; colors: number[] }> = {
  tan: { share: 0.54, colors: [0xb0a090, 0xac9c8e, 0xb4a494, 0xa89a8e] },
  rose: { share: 0.34, colors: [0xa88c82, 0xa49088, 0xac9086, 0xa08880] },
  charcoal: { share: 0.12, colors: [0x786c6a, 0x72686a, 0x7e726c] },
};

export function pavers(): Paver[] {
  const C = WEAVE_CELLS, Q = C / 2, out: Paver[] = new Array(C * C * 2).fill('tan');
  const dark = (c: number, r: number) => { const i = (((r + C) % C) * C + ((c + C) % C)) * 2; return out[i] === 'charcoal' || out[i + 1] === 'charcoal'; };
  for (let z = 0; z < 4; z++) {
    const cells = Array.from({ length: Q * Q }, (_, i) => ((z >> 1) * Q + Math.floor(i / Q)) * C + (z & 1) * Q + (i % Q)).sort((a, b) => hash(a, 1, 321) - hash(b, 1, 321));
    let left = Math.round(Q * Q * 2 * PAVERS.charcoal.share);
    for (const cell of cells) {
      const c = cell % C, r = Math.floor(cell / C);
      if (!left || dark(c - 1, r) || dark(c + 1, r) || dark(c, r - 1) || dark(c, r + 1)) continue;
      out[cell * 2 + (hash(cell, 2, 321) < 0.5 ? 0 : 1)] = 'charcoal'; left--;
    }
    const rest = cells.flatMap((cell) => [cell * 2, cell * 2 + 1]).filter((i) => out[i] === 'tan').sort((a, b) => hash(a, 3, 321) - hash(b, 3, 321));
    for (const i of rest.slice(0, Math.round(Q * Q * 2 * PAVERS.rose.share))) out[i] = 'rose';
  }
  return out;
}

export function weaveAt() {
  const at = { id: 0, along: 0, across: 0, turned: false };
  return (u: number, v: number) => {
    const x = u * WEAVE_CELLS, y = v * WEAVE_CELLS, c = Math.min(WEAVE_CELLS - 1, Math.floor(x)), r = Math.min(WEAVE_CELLS - 1, Math.floor(y));
    const turned = ((c + r) & 1) === 1, a = turned ? x - c : y - r, half = a < 0.5 ? 0 : 1;
    at.id = (r * WEAVE_CELLS + c) * 2 + half; at.turned = turned; at.along = turned ? y - r : x - c; at.across = a * 2 - half;
    return at;
  };
}

function weave(px: number, grain: Grain): Field {
  const L = WEAVE_CELL, B = L / 2, J = 0.004, w = Math.max(px, 0.0015), kinds = pavers(), at = weaveAt();
  const face = ((L - 2 * J) * (B - 2 * J)) / (L * B);
  const colors = kinds.map((p, i) => {
    const list = PAVERS[p].colors, g = 0.93 + 0.14 * hash(i, 1, 322);
    return light(list[Math.floor(hash(i, 2, 322) * list.length)]).map((v) => v * g);
  });
  const { unit, joint } = tones(colors, colors.map(() => face / colors.length), light(0x7c726a));
  const drift = lattice(323), grit = lattice(324);
  return (u, v, o) => {
    const { id, along, across, turned } = at(u, v), ma = along * L, mb = across * B, e = Math.min(ma, L - ma, mb, B - mb);
    const k = cover(ma, J, L - J, w) * cover(mb, J, B - J, w), fine = grit(u * 512, v * 512);
    const g = 1 + (grain(id, along, across, o) - 1) * 0.5;
    if (turned) { const t = o.nx; o.nx = o.ny; o.ny = t; }
    o.nx = (o.nx * 0.4 + (hash(id, 3, 322) - 0.5) * 0.07) * k; o.ny = (o.ny * 0.4 + (hash(id, 4, 322) - 0.5) * 0.07) * k;
    const chamfer = sm(J, J + 0.01, e);
    mixIn(o, unit, id * 3, g * (0.9 + 0.1 * chamfer) * (1 + drift(hash(id, 5, 322) * 64 + along * 2.5, hash(id, 6, 322) * 64 + across * 1.3) * 0.16 + fine * 0.16), joint, 1 + fine * 0.2, k);
    o.h = 0.005 * sm(J - 0.001, J + 0.006, e);
    o.ao = 0.7 + 0.3 * k; o.rough = 0.92 - 0.08 * k;
  };
}


export const TROWEL_TILE = 2.4;

function blur(src: Float32Array, n: number, r: number) {
  const tmp = new Float32Array(n * n), out = new Float32Array(n * n), k = 1 / (2 * r + 1);
  for (let pass = 0; pass < 2; pass++) {
    const from = pass ? tmp : src, to = pass ? out : tmp, step = pass ? n : 1, line = pass ? 1 : n;
    for (let j = 0; j < n; j++) {
      const o = j * line;
      let s = 0;
      for (let i = -r; i <= r; i++) s += from[o + ((i + n) % n) * step];
      for (let i = 0; i < n; i++) {
        to[o + i * step] = s * k;
        s += from[o + ((i + r + 1) % n) * step] - from[o + ((i - r + n) % n) * step];
      }
    }
  }
  return out;
}

export function trowelRelief(n: number): Float32Array {
  const T = TROWEL_TILE, px = T / n, H = new Float32Array(n * n), lump = lattice(331), rag = lattice(332), fine = lattice(333), lean = lattice(334);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = (x + 0.5) / n, v = (y + 0.5) / n;
    const ridge = 0.5 - Math.abs(rag(u * 64 + 3, v * 32)) * 2;
    H[y * n + x] = 0.004 + 0.007 * lump(u * 32, v * 32) + 0.005 * lump(u * 64 + 7, v * 64) + 0.004 * ridge * ridge + 0.003 * fine(u * 192, v * 192);
  }
  let s = 0;
  const rnd = () => hash(s++, 17, 335);
  const COUNT = 520, soft = Math.max(0.005, px);
  for (let i = 0; i < COUNT; i++) {
    const cu = rnd(), cv = rnd();
    const ang = Math.PI / 2 + lean(cu * 8, cv * 8) * 1.8 + (rnd() - 0.5) * 1.7, ca = Math.cos(ang), sa = Math.sin(ang);
    const len = 0.06 + 0.12 * rnd() ** 1.5, wid = 0.03 + 0.05 * rnd(), bend = (rnd() - 0.5) * 4, side = rnd() < 0.5 ? -1 : 1;
    const lift = 0.005 + 0.007 * rnd(), lipH = 0.003 + 0.006 * rnd(), lipW = Math.max(0.012 + 0.014 * rnd(), px * 1.5), ox = rnd() * 64, oy = rnd() * 64;
    const span = wid * 1.7 + Math.abs(bend) * len * len, reach = Math.ceil(Math.hypot(len, span) / px), cx = Math.floor(cu * n), cy = Math.floor(cv * n);
    for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
      const mx = dx * px, my = dy * px, a = mx * ca + my * sa;
      if (a >= len || a <= -len) continue;
      const b = (my * ca - mx * sa - bend * a * a) * side;
      if (b > wid * 1.7 || b < -wid * 1.7) continue;
      const t = a / len, rough = rag(ox + a * 22, oy + b * 22) + 0.5 * fine(ox + a * 80, oy + b * 80);
      const half = wid * Math.min(1.6, Math.sqrt(1 - t * t) * (0.95 + rough * 1.1));
      if (half <= 0) continue;
      const edge = half - Math.abs(b), inside = sm(-soft, soft, edge);
      if (inside <= 0) continue;
      const q = (((cy + dy) % n + n) % n) * n + (((cx + dx) % n + n) % n);
      const across = clamp((b / half + 1) / 2, 0, 1), body = lift * (0.35 + 0.65 * across) * sm(1, 0.5, Math.abs(t));
      const d = (half - b) / lipW, lip = b > 0 ? lipH * Math.exp(-d * d) * clamp(0.5 + rough * 2.4, 0, 1.4) : 0;
      const streak = 0.0012 * fine(ox + a * 12, oy + b * 110);
      const was = H[q], now = 0.002 + was * 0.45 + body + lip + streak;
      H[q] = was + (Math.min(now, 0.022) - was) * inside * sm(0, 0.7, across);
    }
  }
  return H;
}

function trowel(px: number, grain: Grain): Field {
  const n = Math.round(TROWEL_TILE / px), H = trowelRelief(n), G = new Float32Array(n * n), A = new Float32Array(n * n);
  const steps = (m: number) => Math.max(1, Math.round(m / px));
  const near = blur(H, n, steps(0.012)), wide = blur(H, n, steps(0.05)), d = steps(0.005), mottle = lattice(336);
  const at = (x: number, y: number) => H[((y + n) % n) * n + ((x + n) % n)];
  const reach = [0.008, 0.016, 0.026].map(steps);
  let sum = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, h = H[i], up = (at(x, y + d) - at(x, y - d)) / (2 * d * px), side = (at(x + d, y) - at(x - d, y)) / (2 * d * px);
    let cast = 0;
    for (const r of reach) cast = Math.max(cast, (at(x, y + r) - h) / (r * px) - 0.25);
    const hollow = clamp((near[i] - h) / 0.004, -1, 1), low = clamp((wide[i] - h) / 0.006, -1, 1);
    const g = (1 - 0.55 * clamp(up, -0.8, 0.8) + 0.2 * clamp(side, -0.8, 0.8)) * (1 - 0.3 * sm(0, 0.6, cast)) * (1 - 0.22 * hollow - 0.12 * low) * (1 + 0.08 * mottle((x / n) * 16, (y / n) * 16));
    G[i] = g; sum += g;
    A[i] = clamp(0.95 - 0.5 * Math.max(0, hollow) - 0.3 * Math.max(0, low), 0.3, 1);
  }
  const mean = sum / (n * n);
  return (u, v, o) => {
    const i = Math.min(n - 1, Math.floor(v * n)) * n + Math.min(n - 1, Math.floor(u * n));
    const g = (G[i] / mean) * (1 + (grain(0, u, v, o) - 1) * 0.35), warm = clamp((1 - g) * 0.12, -0.04, 0.06);
    o.r = byte(g * (1 + warm)); o.g = byte(g); o.b = byte(g * (1 - warm));
    o.nx *= 0.3; o.ny *= 0.3;
    o.h = H[i] * 1.5; o.ao = A[i]; o.rough = 0.92;
  };
}

export type Pattern = 'soldier' | 'pale_flemish' | 'trowel' | 'weave';
export const PATTERN_TILE: Record<Pattern, number> = { soldier: SOLDIER_TILE, pale_flemish: PALE_TILE, trowel: TROWEL_TILE, weave: WEAVE_TILE };
export const isPattern = (kind: string): kind is Pattern => Object.prototype.hasOwnProperty.call(PATTERN_TILE, kind);
export const patternBricks = (kind: string) => isPattern(kind) && kind !== 'trowel';

export function patternField(kind: Pattern, px: number, grain: Grain): Field {
  switch (kind) {
    case 'soldier': return soldier(px, grain);
    case 'pale_flemish': return pale(px, grain);
    case 'trowel': return trowel(px, grain);
    case 'weave': return weave(px, grain);
    default: { const never: never = kind; throw new Error(`unknown layout ${never}`); }
  }
}

export { hash, sm, clamp, lattice, light, byte, cover, deal, tones, mixIn, blur, type Grain, type Field };
