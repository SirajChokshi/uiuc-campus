import type { LayerJob, Source } from '../texels.ts';
import { ASHLAR_TILE, ashlarField } from './mf-palette-ashlar.ts';
import { FLEMISH_TILE, flemishField, shadeSplit, SPLIT_TILE, splitField } from './mf-palette-bonds.ts';
import { isMore, moreBricks, moreField, MORE_TILE, type Grain, type More } from './mf-palette-more.ts';
import { RIB_TILE, ribField } from './mf-palette-ribs.ts';
import { rubbleField } from './mf-palette-rubble.ts';
import { SCALE_TILE, scaleField } from './mf-palette-scales.ts';

export type Lay = 'blend' | 'calm_blend' | 'common_bond' | 'roman' | 'gloss' | 'eifs' | 'panel' | 'grooved' | 'plank' | 'rubble' | 'ribs' | 'corrugated' | 'scales' | 'split_brick' | 'flemish' | 'ashlar' | More;
export interface LayJob { kind: Lay; rows?: number; phase?: number }
type From = NonNullable<LayerJob['from']>;

export const LAY_TILE: Record<Lay, number> = { blend: 1.6256, calm_blend: 1.6256, common_bond: 1.6256, roman: 1.524, gloss: 1.6256, eifs: 2.4384, panel: 2.4384, grooved: 1.2192, plank: 1.8288, rubble: 3.2, ribs: RIB_TILE, corrugated: 1.2192, scales: SCALE_TILE, split_brick: SPLIT_TILE, flemish: FLEMISH_TILE, ashlar: ASHLAR_TILE, ...MORE_TILE };

const hash = (x: number, y: number, s = 0) => {
  let h = Math.imul(x + 0x9e3779b9, 0x85ebca6b) ^ Math.imul(y + 0x7f4a7c15, 0xc2b2ae35) ^ Math.imul(s + 0x165667b1, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};
const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const wrap = (i: number, n: number) => ((i % n) + n) % n;
const edge = (f: number) => Math.min(f, 1 - f);

class Pic {
  n: number; a: Uint8Array | Uint8ClampedArray; d: Uint8Array | Uint8ClampedArray; o: Uint8Array | Uint8ClampedArray;
  mean = [0, 0, 0];
  constructor(f: From) {
    this.n = f.map.width; this.a = f.map.data; this.d = f.normal!.data; this.o = f.orm!.data;
    for (let i = 0; i < this.a.length; i += 4) for (let k = 0; k < 3; k++) this.mean[k] += this.a[i + k];
    this.mean = this.mean.map((v) => v / (this.n * this.n));
  }
  at(x: number, y: number) { return (wrap(Math.floor(y), this.n) * this.n + wrap(Math.floor(x), this.n)) * 4; }
}

interface Px { r: number; g: number; b: number; nx: number; ny: number; h: number; ao: number; rough: number }

function take(p: Pic, i: number, o: Px, contrast = 1, tilt = 1, turned = false) {
  o.r = p.mean[0] + (p.a[i] - p.mean[0]) * contrast; o.g = p.mean[1] + (p.a[i + 1] - p.mean[1]) * contrast; o.b = p.mean[2] + (p.a[i + 2] - p.mean[2]) * contrast;
  const x = ((p.d[i] - 127.5) / 127.5) * tilt, y = ((p.d[i + 1] - 127.5) / 127.5) * tilt;
  o.nx = turned ? y : x; o.ny = turned ? x : y;
  o.ao = p.o[i] / 255;
}

interface Face { x: number; y: number; w: number; h: number; even: number }

function harvest(p: Pic, rows: number, phase: number, metres: number) {
  const n = p.n, per = n / rows, faces: Face[] = [], mortar = [0, 0, 0];
  const H = (x: number, y: number) => p.o[p.at(x, y) + 3];
  let count = 0;
  const prof = new Float32Array(n);
  for (let r = 0; r < rows; r++) {
    const y0 = phase * n + r * per;
    for (let x = 0; x < n; x++) {
      let s = 0;
      for (let k = 0; k < 5; k++) s += H(x, y0 + per * (0.3 + k * 0.1));
      prof[x] = s / 5;
      const i = p.at(x, y0);
      for (let k = 0; k < 3; k++) mortar[k] += p.a[i + k];
      count++;
    }
    const sorted = prof.slice().sort(), lo = sorted[Math.floor(n * 0.04)], hi = sorted[Math.floor(n * 0.6)], cut = lo + (hi - lo) * 0.55;
    if (hi - lo < 8) continue;
    const start = prof.findIndex((v) => v < cut);
    let run = -1;
    for (let k = 1; k <= n; k++) {
      const up = prof[(start + k) % n] >= cut;
      if (up && run < 0) run = k;
      if (!up && run >= 0) {
        const w = k - run, len = (w / n) * metres;
        let dips = 0;
        for (let q = run + 3; q < k - 3; q++) if (prof[(start + q) % n] < lo + (hi - lo) * 0.8) dips++;
        if (len > 0.14 && len < 0.34 && !dips) faces.push({ x: start + run + w * 0.08, y: y0 + per * 0.24, w: w * 0.84, h: per * 0.52, even: 1 });
        run = -1;
      }
    }
  }
  if (faces.length < 8) {
    faces.length = 0;
    for (let i = 0; i < 32; i++) faces.push({ x: hash(i, 1) * n, y: hash(i, 2) * n, w: n / 8, h: n / 28, even: 1 });
  }
  const tone = faces.map((f) => { let t = 0; for (let i = 0; i < 16; i++) t += p.a[p.at(f.x + ((i % 8) + 0.5) / 8 * f.w, f.y + (i < 8 ? 0.3 : 0.7) * f.h) + 1]; return t / 16; });
  const mid = tone.reduce((a, b) => a + b, 0) / tone.length;
  faces.forEach((f, i) => { f.even = Math.min(1.5, Math.max(0.7, mid / Math.max(tone[i], 1))); });
  return { faces, mortar: mortar.map((v) => v / count) };
}

interface Bond { cols: number; rows: number; joint: number; bevel: number; depth: number; rough: number; spread: number; contrast: number; header?: number; mortar?: number; dark?: number; mix?: number[][]; calm?: number }

type Bonded = 'blend' | 'calm_blend' | 'common_bond' | 'roman' | 'gloss';
const BLEND = [[1.06, 1, 0.96], [1.06, 1, 0.96], [1.1, 1.22, 1.3], [0.8, 0.82, 0.86], [0.92, 0.96, 1], [1.12, 1.1, 1.05]];
const BLEND_MEAN = [0, 1, 2].map((k) => BLEND.reduce((a, t) => a + t[k], 0) / BLEND.length);

const BONDS: Record<Bonded, Bond> = {
  blend: { cols: 8, rows: 24, joint: 0.005, bevel: 0.004, depth: 0.006, rough: 0.82, spread: 0.06, contrast: 1, mix: BLEND },
  calm_blend: { cols: 8, rows: 24, joint: 0.005, bevel: 0.004, depth: 0.006, rough: 0.82, spread: 0.03, contrast: 0.7, mix: BLEND.map((t) => t.map((v, k) => (v + BLEND_MEAN[k]) / 2)), calm: 0.5 },
  common_bond: { cols: 8, rows: 24, joint: 0.005, bevel: 0.004, depth: 0.006, rough: 0.82, spread: 0.13, contrast: 1, header: 6, dark: 0.92 },
  roman: { cols: 5, rows: 30, joint: 0.0045, bevel: 0.003, depth: 0.005, rough: 0.8, spread: 0.08, contrast: 0.6 },
  gloss: { cols: 8, rows: 24, joint: 0.0045, bevel: 0.005, depth: 0.004, rough: 0.22, spread: 0.04, contrast: 0.25, mortar: 0.85 },
};

const isBonded = (kind: Lay): kind is Bonded => kind in BONDS;

export const picksBricks = (kind: Lay) => kind in BONDS || kind === 'split_brick' || kind === 'flemish' || moreBricks(kind);

function brickwork(p: Pic, job: LayJob, B: Bond, metres: number, guide: Pic) {
  const T = LAY_TILE[job.kind], { faces, mortar } = harvest(guide, job.rows ?? 18, job.phase ?? 0, metres), scale = p.n / guide.n;
  if (scale !== 1) for (const f of faces) { f.x *= scale; f.y *= scale; f.w *= scale; f.h *= scale; }
  const lum = (c: number[]) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
  const joint = B.mortar ? p.mean.map((v) => v * B.mortar!) : mortar.map((v, k) => v * Math.min(1, (p.mean[k] * 1.35 + 20) / Math.max(v, 1)));
  if (B.calm) for (let k = 0; k < 3; k++) joint[k] = p.mean[k] + (joint[k] - p.mean[k]) * B.calm;
  const grey = lum(joint);
  const across = B.cols * 2, deck = new Float32Array(across * B.rows), size = across * 2;
  for (let d = 0; d < deck.length; d += size) {
    const order = Array.from({ length: size }, (_, i) => i).sort((i, j) => hash(i, d, 9) - hash(j, d, 9));
    order.forEach((at, i) => { deck[d + at] = (i + 0.5) / size; });
  }
  return (u: number, v: number, o: Px) => {
    const y = v * B.rows, r = Math.floor(y), fy = y - r;
    const head = !!B.header && r % B.header === B.header - 1, cols = head ? B.cols * 2 : B.cols;
    const x = u * cols + (head ? 0.5 : (r % 2) * 0.5), c = Math.floor(x), fx = x - c, id = c % cols;
    const w = T / cols, h = T / B.rows, e = Math.min(edge(fx) * w, edge(fy) * h);
    const k = sm(B.joint - 0.0012, B.joint + 0.0012, e);
    const f = faces[Math.floor(hash(id, r, 3) * faces.length)];
    const along = head ? 0.2 + fx * 0.5 : fx, flip = hash(id, r, 4) < 0.5;
    take(p, p.at(f.x + (flip ? 1 - along : along) * f.w, f.y + fy * f.h), o, B.contrast, B.contrast * 0.8);
    if (flip) o.nx = -o.nx;
    const dealt = deck[r * across + id];
    const g = (1 + (f.even - 1) * B.contrast * 0.8) * (1 + (dealt - 0.5) * 2 * B.spread) * (head ? B.dark ?? 1 : 1), warm = (hash(id, r, 6) - 0.5) * B.spread * 0.5;
    if (B.mix) { const t = B.mix[Math.floor(dealt * B.mix.length)]; o.r *= t[0]; o.g *= t[1]; o.b *= t[2]; }
    const grit = 0.96 + hash(Math.floor(u * 512), Math.floor(v * 512), 7) * 0.08;
    o.r = joint[0] * grit * (1 - k) + o.r * g * (1 + warm) * k;
    o.g = (B.mortar ? joint[1] : (joint[1] + grey) / 2) * grit * (1 - k) + o.g * g * k;
    o.b = (B.mortar ? joint[2] : (joint[2] + grey) / 2) * grit * (1 - k) + o.b * g * (1 - warm) * k;
    o.nx *= k; o.ny *= k;
    o.h = sm(B.joint - B.bevel * 0.5, B.joint + B.bevel, e) * B.depth;
    o.ao = 0.55 + 0.45 * k * (0.6 + 0.4 * o.ao);
    o.rough = 0.9 + (B.rough - 0.9) * k;
  };
}

function mixedBond(p: Pic, job: LayJob, kind: 'split_brick' | 'flemish', metres: number, guide: Pic) {
  const T = LAY_TILE[job.kind], { faces } = harvest(guide, job.rows ?? 18, job.phase ?? 0, metres), scale = p.n / guide.n;
  if (scale !== 1) for (const f of faces) { f.x *= scale; f.y *= scale; f.w *= scale; f.h *= scale; }
  const field = kind === 'split_brick' ? splitField(T / p.n) : flemishField(T / p.n), grain = 0.8;
  const GREY = 130;
  return (u: number, v: number, o: Px) => {
    const q = field(u, v), f = faces[Math.floor(hash(q.id, 7, 61) * faces.length)], flip = hash(q.id, 8, 61) < 0.5;
    const along = q.header ? 0.25 + q.fx * 0.5 : q.fx, i = p.at(f.x + (flip ? 1 - along : along) * f.w, f.y + q.fy * f.h), k = q.k;
    take(p, i, o, 1, grain * k);
    if (flip) o.nx = -o.nx;
    const g = GREY * q.g * (1 + (Math.min(1.35, Math.max(0.7, (o.g * f.even) / Math.max(p.mean[1], 1))) - 1) * grain * k);
    o.r = g * (q.mortar[0] + (q.tone[0] - q.mortar[0]) * k);
    o.g = g * (q.mortar[1] + (q.tone[1] - q.mortar[1]) * k);
    o.b = g * (q.mortar[2] + (q.tone[2] - q.mortar[2]) * k);
    o.h = q.h; o.ao = q.ao; o.rough = q.rough;
  };
}

function more(p: Pic, job: LayJob, kind: More, metres: number, guide: Pic) {
  const T = LAY_TILE[kind], n = p.n, mean = Math.max(p.mean[1], 1);
  const read = (i: number, even: number, o: Px) => {
    o.nx = (p.d[i] - 127.5) / 127.5; o.ny = (p.d[i + 1] - 127.5) / 127.5;
    return Math.min(1.35, Math.max(0.7, (p.a[i + 1] * even) / mean));
  };
  let grain: Grain = (id, fx, fy, o) => read(p.at((fx + hash(id, 9, 61)) * n, (id ? hash(id, 10, 61) + fy * 0.06 : fy) * n), 1, o);
  if (moreBricks(kind)) {
    const { faces } = harvest(guide, job.rows ?? 18, job.phase ?? 0, metres), scale = n / guide.n;
    if (scale !== 1) for (const f of faces) { f.x *= scale; f.y *= scale; f.w *= scale; f.h *= scale; }
    grain = (id, fx, fy, o) => {
      const f = faces[Math.floor(hash(id, 7, 61) * faces.length)], flip = hash(id, 8, 61) < 0.5;
      const g = read(p.at(f.x + (flip ? 1 - fx : fx) * f.w, f.y + fy * f.h), f.even, o);
      if (flip) o.nx = -o.nx;
      return g;
    };
  }
  return moreField(kind, T / n, grain);
}

function cladding(p: Pic, kind: 'eifs' | 'panel' | 'grooved' | 'plank' | 'rubble' | 'ribs' | 'corrugated' | 'scales' | 'ashlar') {
  const T = LAY_TILE[kind], n = p.n, field = kind === 'rubble' ? rubbleField(T) : undefined, ribs = kind === 'ribs' ? ribField(T / n) : undefined;
  const scales = kind === 'scales' ? scaleField() : undefined, ashlar = kind === 'ashlar' ? ashlarField() : undefined;
  return (u: number, v: number, o: Px) => {
    switch (kind) {
      case 'eifs': {
        take(p, p.at(u * n, v * n), o, 0.7, 0.6);
        const e = Math.min(edge((u * 2) % 1), edge((v * 2) % 1)) * (T / 2), k = sm(0.006, 0.016, e);
        o.r *= 0.62 + 0.38 * k; o.g *= 0.62 + 0.38 * k; o.b *= 0.62 + 0.38 * k;
        o.h = k * 0.014; o.ao = 0.5 + 0.5 * k; o.rough = 0.88;
        return;
      }
      case 'panel': {
        const x = u * 4, y = v * 2, c = Math.floor(x), r = Math.floor(y);
        take(p, p.at(u * n + hash(c, r, 1) * n, v * n + hash(c, r, 2) * n), o, 0.35, 0.3);
        const e = Math.min(edge(x - c) * (T / 4), edge(y - r) * (T / 2)), k = sm(0.004, 0.008, e);
        const g = (0.97 + hash(c, r, 3) * 0.06) * (0.35 + 0.65 * k);
        o.r *= g; o.g *= g; o.b *= g;
        o.h = sm(0.003, 0.011, e) * 0.012; o.ao = 0.4 + 0.6 * k; o.rough = 0.72;
        return;
      }
      case 'grooved': {
        const x = u * 12, c = Math.floor(x);
        take(p, p.at(u * n, v * n), o, 0.22, 0.15);
        const e = edge(x - c) * (T / 12), k = sm(0.0035, 0.0075, e);
        const g = (0.985 + hash(c, 0, 2) * 0.03) * (0.68 + 0.32 * k);
        o.r *= g; o.g *= g; o.b *= g;
        o.h = k * 0.007; o.ao = 0.55 + 0.45 * k; o.rough = 0.7;
        return;
      }
      case 'plank': {
        const y = v * 12, r = Math.floor(y), fy = y - r, x = (u + hash(r, 0, 1)) % 1;
        take(p, p.at(hash(r, 0, 2) * n + fy * (n / 12), x * n + hash(r, 0, 3) * n), o, 0.65, 0.4, true);
        const e = Math.min(edge(fy) * (T / 12), edge(x) * T), k = sm(0.002, 0.006, e);
        const g = (0.93 + hash(r, 0, 4) * 0.14) * (0.45 + 0.55 * k);
        o.r *= g; o.g *= g; o.b *= g;
        o.h = k * 0.008; o.ao = 0.45 + 0.55 * k; o.rough = 0.6;
        return;
      }
      case 'rubble': {
        const f = field!(u * T, v * T), s = f.stone, soft = Math.max(0.002, T / n);
        take(p, p.at((u * 2 + s.du) * n, (v * 2 + s.dv) * n), o, 0.28, 0.45);
        const k = sm(0.007 - soft, 0.007 + soft, f.edge), grit = 0.9 + (0.1 * o.g) / Math.max(p.mean[1], 1);
        o.r = p.mean[0] * grit * (1 - k) + o.r * s.tone[0] * k;
        o.g = p.mean[1] * grit * (1 - k) + o.g * s.tone[1] * k;
        o.b = p.mean[2] * 1.03 * grit * (1 - k) + o.b * s.tone[2] * k;
        o.nx *= k; o.ny *= k;
        o.h = sm(0.003, 0.025, f.edge) * (0.01 * s.lift + s.lx * f.x + s.ly * f.y);
        o.ao = 0.85 + 0.15 * sm(0.003, 0.025, f.edge); o.rough = 0.88;
        return;
      }
      case 'ribs': {
        const f = ribs!(u, v);
        take(p, p.at(f.su * n, f.sv * n), o, 0.2 + 0.4 * f.face, 0.1 + 0.3 * f.face);
        o.r *= f.tone * (1 + f.warm); o.g *= f.tone; o.b *= f.tone * (1 - f.warm);
        o.h = f.h; o.ao = f.ao; o.rough = 0.9;
        return;
      }
      case 'corrugated': {
        const y = v * 12, r = Math.floor(y), a = (y - r) * 2 * Math.PI, sheet = Math.floor(r / 6);
        take(p, p.at(u * n, v * n), o, 0.5, 0.1);
        const wave = 0.5 - 0.5 * Math.cos(a), w = wave + 0.25 * (sm(0.1, 0.9, wave) - wave);
        const up = Math.sin(a), seam = sm(0.002, 0.006, edge((y / 6) % 1) * (T / 2));
        const g = (0.84 + 0.2 * w - 0.1 * up) * (0.985 + hash(sheet, 0, 8) * 0.03) * (0.8 + 0.2 * seam);
        o.r *= g; o.g *= g; o.b *= g;
        o.h = w * 0.024; o.ao = 0.55 + 0.45 * w; o.rough = 0.55 - 0.08 * w;
        return;
      }
      case 'scales': {
        const f = scales!(u, v), soft = Math.max(0.002, T / n);
        take(p, p.at((u + hash(f.col, f.row, 11)) * n, (v + hash(f.col, f.row, 12)) * n), o, 0.2, 0.15);
        const under = sm(0, 0.035, f.below), line = sm(0.004 - soft, 0.008 + soft, Math.min(f.below, f.above + 0.004));
        const g = (0.975 + hash(f.col, f.row, 13) * 0.05) * (0.9 + 0.1 * under) * (0.72 + 0.28 * line);
        o.r *= g; o.g *= g; o.b *= g;
        o.nx += (hash(f.col, f.row, 14) - 0.5) * 0.05; o.ny += (hash(f.col, f.row, 15) - 0.5) * 0.05;
        o.h = f.h; o.ao = 0.6 + 0.4 * under; o.rough = 0.6;
        return;
      }
      case 'ashlar': {
        const f = ashlar!(u, v), b = f.block, soft = Math.max(0.0015, (T / n) * 0.6);
        take(p, p.at((b.du + f.x / 2) * n, (b.dv + f.y / 2) * n), o, 0.6, 0.4);
        const k = sm(0.005 - soft, 0.005 + soft, f.edge);
        const arris = 0.04 * (1 - sm(0.004, 0.016, b.h - f.y)) - 0.05 * (1 - sm(0.004, 0.016, f.y));
        const g = (b.tone + f.cloud * 0.09 + arris) * k + 0.7 * (1 - k);
        o.r *= g * (1 + b.warm * k); o.g *= g; o.b *= g * (1 - b.warm * k);
        o.h = sm(0.001, 0.009, f.edge) * 0.005; o.ao = 0.6 + 0.4 * k; o.rough = 0.8;
        return;
      }
      default: { const never: never = kind; throw new Error(`unknown layout ${never}`); }
    }
  };
}

const whole = (f: From) => [f.map, f.normal, f.orm].every((s) => !!s && s.width === f.map.width && s.height === f.map.width && !s.flipY);

export interface Again {
  guide?: From;
  heights?: Float32Array;
}

export function relay(f: From, job: LayJob, { guide, heights }: Again = {}): From {
  const n = f.map.width;
  if (!whole(f) || (guide && !whole(guide))) return f;
  const p = new Pic(f), g = guide ? new Pic(guide) : p, T = LAY_TILE[job.kind], kind = job.kind;
  p.mean = g.mean;
  const lay = isMore(kind) ? more(p, job, kind, f.tile[0], g) : isBonded(kind) ? brickwork(p, job, BONDS[kind], f.tile[0], g) : kind === 'split_brick' || kind === 'flemish' ? mixedBond(p, job, kind, f.tile[0], g) : cladding(p, kind);
  const a = new Uint8ClampedArray(n * n * 4), d = new Uint8ClampedArray(n * n * 4), m = new Uint8ClampedArray(n * n * 4), H = heights ?? new Float32Array(n * n);
  const o: Px = { r: 0, g: 0, b: 0, nx: 0, ny: 0, h: 0, ao: 1, rough: 0.8 };
  let rough = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    lay((x + 0.5) / n, (y + 0.5) / n, o);
    const i = (y * n + x) * 4;
    a[i] = o.r; a[i + 1] = o.g; a[i + 2] = o.b; a[i + 3] = 255;
    d[i] = 127.5 + o.nx * 127.5; d[i + 1] = 127.5 + o.ny * 127.5;
    m[i] = o.ao * 255; m[i + 1] = o.rough * 255; m[i + 2] = 0; m[i + 3] = 255;
    H[y * n + x] = o.h; rough += o.rough;
  }
  if (kind === 'split_brick') shadeSplit(a, H, n);
  const k = ((kind === 'split_brick' ? 1 : 0.6) * n) / (2 * T);
  for (let y = 0; y < n; y++) {
    const up = ((y + 1) % n) * n, dn = ((y + n - 1) % n) * n;
    for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4;
      const sx = (H[y * n + ((x + 1) % n)] - H[y * n + ((x + n - 1) % n)]) * k - (d[i] - 127.5) / 127.5;
      const sy = (H[up + x] - H[dn + x]) * k - (d[i + 1] - 127.5) / 127.5;
      const l = 127.5 / Math.sqrt(sx * sx + sy * sy + 1);
      d[i] = 127.5 - sx * l; d[i + 1] = 127.5 - sy * l; d[i + 2] = 127.5 + l; d[i + 3] = 255;
    }
  }
  const src = (data: Uint8ClampedArray): Source => ({ data, width: n, height: n, flipY: false });
  return { map: src(a), normal: src(d), orm: src(m), roughness: rough / (n * n), metalness: kind === 'corrugated' ? 0.15 : 0, tile: [T, T] };
}
