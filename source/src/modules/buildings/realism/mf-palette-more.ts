
import { FLECK_TILE, fleckField } from './mf-palette-fleck.ts';
import { LAP, LAP_COURSE, LAP_COURSES, LAP_TILE, lapTone, pulses } from './mf-palette-level.ts';
import { isMasonry, MASONRY_TILE, masonryBricks, masonryField, type Masonry } from './mf-palette-masonry.ts';
import { isPattern, PATTERN_TILE, patternBricks, patternField, type Pattern } from './mf-palette-patterns.ts';

const hash = (x: number, y: number, s = 0) => {
  let h = Math.imul(x + 0x9e3779b9, 0x85ebca6b) ^ Math.imul(y + 0x7f4a7c15, 0xc2b2ae35) ^ Math.imul(s + 0x165667b1, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};
const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const wrap = (i: number, n: number) => ((i % n) + n) % n;

function lattice(nx: number, ny: number, seed: number) {
  const g = new Float32Array(nx * ny);
  for (let i = 0; i < g.length; i++) g[i] = hash(i % nx, (i / nx) | 0, seed) - 0.5;
  return (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const x0 = wrap(i, nx), x1 = x0 + 1 === nx ? 0 : x0 + 1, r = wrap(j, ny), y0 = r * nx, y1 = (r + 1 === ny ? 0 : r + 1) * nx;
    const a = g[y0 + x0] + (g[y0 + x1] - g[y0 + x0]) * sx, b = g[y1 + x0] + (g[y1 + x1] - g[y1 + x0]) * sx;
    return a + (b - a) * sy;
  };
}

function fbm(nx: number, ny: number, octaves: number, seed: number) {
  const layers = Array.from({ length: octaves }, (_, o) => ({ at: lattice(nx << o, ny << o, seed + o), x: nx << o, y: ny << o, w: 0.5 ** o }));
  const sum = layers.reduce((a, l) => a + l.w, 0);
  return (u: number, v: number) => {
    let t = 0;
    for (let o = 0; o < layers.length; o++) { const l = layers[o]; t += l.at(u * l.x + o * 3.7, v * l.y + o * 1.3) * l.w; }
    return (t / sum) * 1.6;
  };
}

const light = (c: number) => [16, 8, 0].map((s) => ((c >> s) & 255) / 255).map((v) => v ** 2.2);
const ENC = Float32Array.from({ length: 4097 }, (_, i) => { const v = i / 4096; return 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055); });
const byte = (v: number) => ENC[Math.max(0, Math.min(4096, (v * 1024) | 0))];

export interface Laid { r: number; g: number; b: number; nx: number; ny: number; h: number; ao: number; rough: number }
export type Grain = (id: number, fx: number, fy: number, o: Laid) => number;


const LONG = 0.2032, HIGH = LONG / 3;

function bond(cols: number, rows: number) {
  const at = { id: 0, fx: 0, fy: 0, e: 0, foot: 0, head: 0 };
  return (u: number, v: number) => {
    const y = v * rows, r = Math.min(rows - 1, Math.floor(y)), x = u * cols + (r % 2) * 0.5, c = Math.floor(x);
    at.id = r * cols + (c % cols); at.fx = x - c; at.fy = y - r;
    at.foot = at.fy * HIGH; at.head = HIGH - at.foot;
    at.e = Math.min(Math.min(at.fx, 1 - at.fx) * LONG, at.foot, at.head);
    return at;
  };
}

export const VARIEGATED_COLS = 12, VARIEGATED_ROWS = 36, VARIEGATED_TILE = VARIEGATED_COLS * LONG;
export type Clay = 'red' | 'brown' | 'dark' | 'cream';
export const CLAYS: Record<Clay, { share: number; colors: number[] }> = {
  red: { share: 0.5, colors: [0x8a5844, 0x80523f, 0x94604a, 0x865446, 0x7a4e3e] },
  brown: { share: 0.08, colors: [0x64463a, 0x6c4a3c] },
  dark: { share: 0.25, colors: [0x3a2f2b, 0x42332d, 0x342b29] },
  cream: { share: 0.17, colors: [0xa89680, 0xa08e78, 0xac9a82] },
};
const VARIEGATED_MORTAR = 0x7a6a5c, VARIEGATED_JOINT = 0.005;

export function variegatedClays(): Clay[] {
  const C = VARIEGATED_COLS, R = VARIEGATED_ROWS, n = C * R, out: Clay[] = new Array(n).fill('red');
  const idx = (c: number, r: number) => wrap(r, R) * C + wrap(c, C);
  const around = (i: number) => {
    const c = i % C, r = (i / C) | 0, lean = r % 2 ? 1 : -1;
    return [idx(c - 1, r), idx(c + 1, r), idx(c, r - 1), idx(c + lean, r - 1), idx(c, r + 1), idx(c + lean, r + 1)];
  };
  const drift = fbm(8, 12, 2, 71);
  const BAND = 6;
  for (const [clay, pull, lean] of [['dark', 0.1, 0.35], ['cream', 0.05, 0.1], ['brown', 0.02, 0.2]] as [Clay, number, number][]) {
    const seed = clay.length * 13 + clay.charCodeAt(0);
    for (let b = 0; b < R; b += BAND) {
      const want = Math.round(C * BAND * CLAYS[clay].share), score = new Map<number, number>();
      for (let i = b * C; i < (b + BAND) * C; i++) {
        if (out[i] !== 'red') continue;
        const c = i % C, r = (i / C) | 0;
        score.set(i, hash(i, seed, 72) + lean * drift((c + 0.5) / C + seed * 0.1, (r + 0.5) / R));
      }
      for (let k = 0; k < want; k++) {
        let best = -1, top = -Infinity;
        for (const [i, s] of score) if (s > top) { top = s; best = i; }
        out[best] = clay; score.delete(best);
        around(best).forEach((j, q) => { const s = score.get(j); if (s !== undefined) score.set(j, s + (q < 2 ? pull : pull * 0.7)); });
      }
    }
  }
  return out;
}

function relative(colors: number[][], weights: number[], most = 2.25) {
  const out = colors.map((c) => c.slice());
  for (let pass = 0; pass < 4; pass++) {
    const m = [0, 0, 0];
    out.forEach((c, i) => c.forEach((v, k) => { m[k] += v * weights[i]; }));
    const total = weights.reduce((a, b) => a + b, 0);
    for (const c of out) {
      for (let k = 0; k < 3; k++) c[k] *= total / m[k];
      const peak = Math.max(...c);
      if (peak > most) for (let k = 0; k < 3; k++) c[k] *= most / peak;
    }
  }
  return out;
}

function variegated(px: number, grain: Grain) {
  const at = bond(VARIEGATED_COLS, VARIEGATED_ROWS), clays = variegatedClays(), J = VARIEGATED_JOINT, e0 = Math.max(0.001, px * 0.5);
  const raw = clays.map((clay, i) => {
    const list = CLAYS[clay].colors, g = 0.92 + 0.16 * hash(i, 1, 73);
    return light(list[Math.floor(hash(i, 2, 73) * list.length)]).map((v) => v * g);
  });
  const face = ((LONG - 2 * J) * (HIGH - 2 * J)) / (LONG * HIGH);
  const tones = relative([...raw, light(VARIEGATED_MORTAR)], [...raw.map(() => face), (1 - face) * raw.length]);
  const mortar = tones.pop()!, flash = lattice(64, 64, 74), grit = lattice(128, 128, 75);
  return (u: number, v: number, o: Laid) => {
    const { id, fx, fy, e, foot, head } = at(u, v), t = tones[id], k = sm(J - e0, J + e0, e);
    const ox = hash(id, 3, 73) * 64, oy = hash(id, 4, 73) * 64;
    const burn = flash(ox + fx * 1.6, oy + fy * 0.8), fine = grit(u * 512, v * 512);
    const g = 1 + (grain(id, fx, fy, o) - 1) * 0.9;
    const lip = 1 + 0.1 * (1 - sm(J, J + 0.008, head)) - 0.12 * (1 - sm(J, J + 0.008, foot));
    const f = g * lip * (1 + burn * (clays[id] === 'cream' ? 0.2 : 0.4) + fine * 0.12), m = 0.92 + fine * 0.15;
    o.r = byte(mortar[0] * m * (1 - k) + t[0] * f * k); o.g = byte(mortar[1] * m * (1 - k) + t[1] * f * k); o.b = byte(mortar[2] * m * (1 - k) + t[2] * f * k);
    o.nx *= k; o.ny *= k;
    o.h = 0.007 * sm(J - 0.002, J + 0.004, e);
    o.ao = 0.7 + 0.3 * k; o.rough = 0.9 - 0.08 * k;
  };
}

export const CRISP_COLS = 8, CRISP_ROWS = 24, CRISP_TILE = CRISP_COLS * LONG;
export const CRISP_JOINT = 0.004, CRISP_MORTAR = 2.6;
export const CRISP_DEPTH = 0.0008;

const cover = (x: number, a: number, b: number, w: number) => Math.max(0, Math.min(x + w / 2, b) - Math.max(x - w / 2, a)) / w;

function crisp(px: number, grain: Grain) {
  const at = bond(CRISP_COLS, CRISP_ROWS), J = CRISP_JOINT, n = CRISP_COLS * CRISP_ROWS;
  const share = 1 - ((LONG - 2 * J) * (HIGH - 2 * J)) / (LONG * HIGH), face = 1 / (1 - share + share * CRISP_MORTAR);
  const tone = Float32Array.from({ length: n }, (_, i) => 0.9 + 0.2 * hash(i, 1, 81));
  const grit = lattice(128, 128, 82), drift = lattice(32, 32, 83), w = Math.max(px, 0.0012);
  return (u: number, v: number, o: Laid) => {
    const { id, fx, fy, e, foot, head } = at(u, v);
    const k = cover(fx * LONG, J, LONG - J, w) * cover(foot, J, HIGH - J, w);
    const ox = hash(id, 2, 81) * 32, fine = grit(u * 384, v * 384);
    const g = 1 + (grain(id, fx, fy, o) - 1) * 0.45;
    const lip = 1 + 0.04 * (1 - sm(J, J + 0.005, head)) - 0.04 * (1 - sm(J, J + 0.005, foot));
    const f = tone[id] * g * lip * (1 + drift(ox + fx * 2, ox + fy) * 0.12 + fine * 0.14);
    o.r = o.g = o.b = byte(face * (f * k + CRISP_MORTAR * (1 + fine * 0.08) * (1 - k)));
    o.nx *= 0.3 * k; o.ny *= 0.3 * k;
    o.h = CRISP_DEPTH * sm(J - 0.002, J + 0.004, e);
    o.ao = 0.85 + 0.15 * k; o.rough = 0.88 - 0.1 * k;
  };
}


function lap(px: number, grain: Grain) {
  const streak = lattice(6, 256, 91), drift = lattice(2, 16, 92), w = px / LAP_COURSE;
  return (u: number, v: number, o: Laid) => {
    const y = v * LAP_COURSES, r = Math.min(LAP_COURSES - 1, Math.floor(y)), fy = y - r, below = 1 - fy;
    const l = lapTone(below + 1, Math.min(w, LAP.carryFrom));
    const s = streak(u * 6 + r * 2.3, v * 256), g = 1 + (grain(r, u, fy, o) - 1) * 0.3;
    const vary = 1 + (hash(r, 0, 93) - 0.5) * 0.04 + drift(u * 2 + r * 0.7, r + 0.5) * 0.04;
    o.r = o.g = o.b = byte(l * g * vary * (1 + s * 0.06));
    o.nx *= 0.1; o.ny = LAP.lean + s * 0.03;
    o.h = 0;
    o.ao = 1 - LAP.occl * pulses(below + 1, LAP.soft, 0.12);
    o.rough = LAP.rough;
  };
}


export const MARBLE_TILE = 2.4;

function perlin(nx: number, ny: number, seed: number) {
  const g = new Float32Array(nx * ny * 2), mx = nx - 1, my = ny - 1;
  for (let i = 0; i < nx * ny; i++) { const a = hash(i, seed, 5) * 2 * Math.PI; g[i * 2] = Math.cos(a); g[i * 2 + 1] = Math.sin(a); }
  return (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
    const sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10), sy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const l = (i & mx) * 2, r = ((i + 1) & mx) * 2, y0 = (j & my) * nx * 2, y1 = ((j + 1) & my) * nx * 2;
    const a = g[y0 + l] * fx + g[y0 + l + 1] * fy, b = g[y0 + r] * (fx - 1) + g[y0 + r + 1] * fy;
    const c = g[y1 + l] * fx + g[y1 + l + 1] * (fy - 1), d = g[y1 + r] * (fx - 1) + g[y1 + r + 1] * (fy - 1);
    const lo = a + (b - a) * sx;
    return lo + (c + (d - c) * sx - lo) * sy;
  };
}
type Field = (u: number, v: number) => number;
function flow(nx: number, ny: number, octaves: number, seed: number, gain = 0.55): Field {
  const layers = Array.from({ length: octaves }, (_, o) => ({ at: perlin(nx << o, ny << o, seed + o), x: nx << o, y: ny << o, w: gain ** o, o: o * 0.37 }));
  return (u, v) => {
    let t = 0;
    for (let i = 0; i < layers.length; i++) { const l = layers[i]; t += l.at(u * l.x + l.o, v * l.y - l.o) * l.w; }
    return t;
  };
}
function kept(f: Field, n = 128): Field {
  const g = new Float32Array(n * n), m = n - 1;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) g[j * n + i] = f(i / n, j / n);
  return (u, v) => {
    const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
    const x0 = i & m, x1 = (i + 1) & m, y0 = (j & m) * n, y1 = ((j + 1) & m) * n;
    const a = g[y0 + x0] + (g[y0 + x1] - g[y0 + x0]) * fx, b = g[y1 + x0] + (g[y1 + x1] - g[y1 + x0]) * fx;
    return a + (b - a) * fy;
  };
}

export function marbleField() {
  const w0 = flow(2, 2, 3, 101, 0.45), s0 = flow(4, 4, 2, 111, 0.45);
  const warp = kept(w0), stir = kept((u, v) => { const a = w0(u, v); return s0(u + a * 0.15, v - a * 0.15); }), gate = kept(flow(4, 4, 2, 151), 64);
  const body = flow(2, 4, 6, 121, 0.58), web = flow(2, 4, 5, 131, 0.45), web2 = flow(4, 8, 4, 141, 0.45), feather = flow(4, 16, 3, 161);
  const out = { cloud: 0, vein: 0 };
  return (u: number, v: number) => {
    const a = warp(u, v), b = stir(u, v), s = u + a * 0.1, t = v - u + b * 0.12;
    const c = body(s, t), f = feather(s, t), on = gate(u, v);
    const w = web(s, t + f * 0.004), w2 = web2(u + b * 0.08, v - u - a * 0.1 + f * 0.004);
    const k = 0.35 + 0.65 * sm(-0.2, 0.15, on), wide = 0.01 + 0.01 * sm(-0.1, 0.25, on);
    const main = Math.exp(-((w / wide) ** 2)) * k, side = Math.exp(-((w2 / 0.014) ** 2)) * sm(0, 0.25, -on + a * 0.3);
    const halo = Math.exp(-Math.abs(w) / 0.06) * k;
    out.cloud = Math.min(1, Math.max(0, sm(-0.25, 0.45, c + f * 0.4) * 0.8 + halo * 0.5 * (0.8 + f)));
    out.vein = Math.min(1, main + side * 0.55);
    return out;
  };
}

function marble(grain: Grain) {
  const at = marbleField();
  return (u: number, v: number, o: Laid) => {
    const { cloud, vein } = at(u, v), g = 1 + (grain(0, u, v, o) - 1) * 0.25;
    const l = g * (1.12 - 0.28 * cloud) * (1 - 0.5 * vein), cool = 0.02 * cloud + 0.03 * vein;
    o.r = byte(l * (1 - cool)); o.g = byte(l); o.b = byte(l * (1 + cool));
    o.nx = 0; o.ny = 0;
    o.h = 0; o.ao = 1; o.rough = 0.42 + 0.08 * vein;
  };
}

export type More = 'variegated' | 'crisp' | 'lap' | 'marble' | 'fleck' | Pattern | Masonry;
export const MORE_TILE: Record<More, number> = { variegated: VARIEGATED_TILE, crisp: CRISP_TILE, lap: LAP_TILE, marble: MARBLE_TILE, fleck: FLECK_TILE, ...PATTERN_TILE, ...MASONRY_TILE };
export const isMore = (kind: string): kind is More => Object.prototype.hasOwnProperty.call(MORE_TILE, kind);
export const moreBricks = (kind: string) => kind === 'variegated' || kind === 'crisp' || kind === 'fleck' || patternBricks(kind) || masonryBricks(kind);

export function moreField(kind: More, px: number, grain: Grain): (u: number, v: number, o: Laid) => void {
  if (isPattern(kind)) return patternField(kind, px, grain);
  if (isMasonry(kind)) return masonryField(kind, px, grain);
  switch (kind) {
    case 'variegated': return variegated(px, grain);
    case 'crisp': return crisp(px, grain);
    case 'lap': return lap(px, grain);
    case 'marble': return marble(grain);
    case 'fleck': return fleckField(px, grain);
    default: { const never: never = kind; throw new Error(`unknown layout ${never}`); }
  }
}
