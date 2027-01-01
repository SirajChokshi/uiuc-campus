import { paintTexels } from '../slim/driftcut.ts';

export type Pixels = Uint8ClampedArray<ArrayBuffer>;

export interface Courses { size: number; rows: number; per: number; bond: number; joint: number; dark: number; vary: number; grain: number; seed: number; gain: number; ties?: [number, number] }

type Arg = number | string | boolean;
export interface Step { op: string; args: Arg[]; set?: boolean; measured?: number[] }
export interface Sheet { w: number; h: number; steps: Step[] }

export type Job = { courses: Courses } | { sheet: Sheet };

function random(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function noise(size: number, cells: number, rnd: () => number) {
  const g = new Float32Array(cells * cells), out = new Float32Array(size * size), k = cells / size;
  for (let i = 0; i < g.length; i++) g[i] = rnd();
  const from = new Int32Array(size), to = new Int32Array(size), mix = new Float64Array(size);
  for (let x = 0; x < size; x++) { const f = x * k, i = Math.floor(f), t = f - i; from[x] = i; to[x] = (i + 1) % cells; mix[x] = t * t * (3 - 2 * t); }
  for (let y = 0; y < size; y++) {
    const r0 = from[y] * cells, r1 = to[y] * cells, ty = mix[y], row = y * size;
    for (let x = 0; x < size; x++) {
      const x0 = from[x], x1 = to[x], tx = mix[x], a = g[r0 + x0], b = g[r0 + x1], c = g[r1 + x0], d = g[r1 + x1];
      out[row + x] = a + (b - a) * tx + (c - a + (a - b + d - c) * tx) * ty - 0.5;
    }
  }
  return out;
}

export function paintCourses({ size, rows, per, bond, joint, dark, vary, grain, seed, gain, ties }: Courses): Pixels[] {
  const s = size / 512, n = size * size, rnd = random(seed);
  const broad = noise(size, 8, rnd), mid = noise(size, 32, rnd), fine = noise(size, Math.min(128, size / 2), rnd);
  const tones = Float32Array.from({ length: rows * per }, () => 1 + (rnd() - 0.5) * 2 * vary), hues = Float32Array.from({ length: rows * per }, () => (rnd() - 0.5) * 0.05);
  const lum = new Float32Array(n), warm = new Float32Array(n), hgt = new Float32Array(n), ch = size / rows, cw = size / per;
  const layout = [0, 1].map((odd) => {
    const q = new Int32Array(size), fx = new Float64Array(size);
    for (let x = 0; x < size; x++) { const sx = (x + 0.5 + odd * bond * cw) % size; q[x] = Math.min(per - 1, Math.floor(sx / cw)); fx[x] = sx - q[x] * cw; }
    return { q, fx };
  });
  let mean = 0;
  for (let y = 0; y < size; y++) {
    const r = Math.floor(y / ch), fy = y + 0.5 - r * ch, ey = Math.min(fy, ch - fy), L = layout[r % 2];
    for (let x = 0; x < size; x++) {
      const fx = L.fx[x], i = y * size + x, b = r * per + L.q[x];
      const e = Math.min(fx, cw - fx, ey) / s, face = Math.max(0, Math.min(1, (e - joint) / 1.5));
      const g = (broad[i] + mid[i] * 0.8 + fine[i] * 0.7) * grain * 2;
      let l = dark + (tones[b] * (1 + g) - dark) * face;
      if (ties) { const hx = (fx / cw) * ties[0], hy = (fy / ch) * ties[1]; if (Math.hypot(((hx % 1) - 0.5) * (cw / ties[0]), ((hy % 1) - 0.5) * (ch / ties[1])) < 3.5 * s) l *= 0.25; }
      lum[i] = l; warm[i] = hues[b]; hgt[i] = face + g * 0.8; mean += lum[i];
    }
  }
  mean /= n;
  return paintTexels(lum, warm, hgt, size, mean, gain, 1.2 * s);
}

export const measure = (m: TextMetrics) => [m.width, m.actualBoundingBoxLeft, m.actualBoundingBoxRight, m.actualBoundingBoxAscent, m.actualBoundingBoxDescent];

export function canvas(w: number, h: number) {
  const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
  if (g) g.fillStyle = g.strokeStyle = '#fff';
  return g;
}

export function cover(g: OffscreenCanvasRenderingContext2D, w: number, h: number): Pixels {
  const d = g.getImageData(0, 0, w, h).data;
  for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = 255;
  return d as Pixels;
}

export function paintSheet({ w, h, steps }: Sheet): Pixels[] | null {
  const g = canvas(w, h);
  if (!g) return null;
  const pen = g as unknown as Record<string, unknown>;
  for (const { op, args, set, measured } of steps) {
    if (set) pen[op] = args[0];
    else if (measured) { const m = measure(g.measureText(String(args[0]))); if (m.some((v, i) => v !== measured[i])) return null; }
    else (pen[op] as (...a: Arg[]) => void).apply(g, args);
  }
  return [cover(g, w, h)];
}

export const paint = (job: Job) => ('courses' in job ? paintCourses(job.courses) : paintSheet(job.sheet));
