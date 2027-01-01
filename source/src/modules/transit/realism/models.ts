import * as THREE from 'three/webgpu';
import { Kit, HOLES, LAMP, MATTE, METAL, PERF, WOOD, bend, rounded, section, surf, type Lod, type Shape, type Surf, type V2, type V3 } from './kit.ts';

const BLACK = surf('#25262a', 0.42, 0.1), ROOF = surf('#2a2c30', 0.48, 0.25), IRON = surf('#222326', 0.5, 0.2);
const ZINC = surf('#a4a8aa', 0.42, 0.85, METAL), STEELC = surf('#b4b7ba', 0.3, 1, METAL), RUBBER = surf('#151516', 0.8, 0, MATTE);
const SHEET = surf('#26272b', 0.45, 0.1, PERF), LIGHT = surf('#f4efe4', 0.3, 0, LAMP);
const TIMBER = surf('#6e5240', 0.62, 0, WOOD), SLAT = surf('#2d2e32', 0.5), TRIM = surf('#8c9095', 0.38, 0.8, METAL);

export const UNIT = { pitch: 4.32, hw: 1.83, hd: 0.75, h: 2.45, benchX: -0.815, benchZ: 0.4, benchL: 1.8, caseX: 0.915, caseW: 0.86, caseY0: 0.863, caseY1: 1.938, caseZ: 0.66, live: 0.24 };
export const unitsFor = (L: number) => Math.max(1, Math.floor((L + 1) / UNIT.pitch));
export const unitAt = (n: number, i: number) => (i - (n - 1) / 2) * UNIT.pitch;
export type Style = 'arch' | 'hip';

export interface Solid { x: number; y: number; z: number; w: number; h: number; d: number }
export function solids(style: Style, n: number): Solid[] {
  const { hw, hd, h } = UNIT, out: Solid[] = [];
  const wall = (x: number, w: number) => {
    out.push({ x, y: h / 2, z: hd, w, h, d: 0.1 });
    for (const s of [-1, 1]) out.push({ x: x + (s * w) / 2, y: h / 2, z: 0, w: 0.1, h, d: hd * 2 });
    out.push({ x, y: 2.56, z: 0, w: w + 0.2, h: 0.26, d: 1.7 });
  };
  if (style === 'arch') wall(0, (n - 1) * UNIT.pitch + hw * 2);
  for (let i = 0; i < n; i++) {
    const x = unitAt(n, i);
    if (style === 'hip') wall(x, hw * 2);
    out.push({ x: x + UNIT.benchX, y: 0.23, z: UNIT.benchZ, w: UNIT.benchL, h: 0.46, d: 0.4 });
  }
  return out;
}

export function postLines(style: Style, n: number) {
  if (style === 'hip') return Array.from({ length: n }, (_, i) => [-UNIT.hw, 0, UNIT.hw].map((a) => unitAt(n, i) + a)).flat();
  const half = ((n - 1) * UNIT.pitch) / 2 + UNIT.hw, bays = n * 2, out: number[] = [];
  for (let i = 0; i <= bays; i++) out.push(i % 2 ? unitAt(n, (i - 1) / 2) + 0.21 : -half + (i / bays) * half * 2);
  return out;
}

export interface Pane { o: V3; a: V3; b: V3 }
export interface Model { solid: Shape; panes: Pane[] }

function post(k: Kit, x: number, z: number, top: number) {
  k.use(IRON);
  if (k.far) { k.cyl(x, 0, z, 0.05, top, 20, false); k.cyl(x, 0, z, 0.12, 0.12, 20, false, 0.05); return; }
  k.lathe(x, 0, z, [[0.135, 0], [0.133, 0.024], [0.1, 0.045], [0.078, 0.075], [0.064, 0.11], [0.06, 0.15], [0.064, 0.165], [0.05, 0.172]], 14, true);
  k.use(BLACK).lathe(x, 0, z, [[0.048, 0.17], [0.048, 1.2], [0.048, top]], 14);
}

function mullion(k: Kit, x: number, z: number, y0: number, y1: number, alongX: boolean) {
  k.use(BLACK).box(x, (y0 + y1) / 2, z, alongX ? 0.045 : 0.05, y1 - y0, alongX ? 0.05 : 0.045, 0.006, '-y+y');
}

function rail(k: Kit, len: number, y: number, h = 0.05, d = 0.05, s: Surf = BLACK) { k.use(s).box(0, y, 0, len, h, d, 0.006, '-x+x'); }

function glazing(k: Kit, panes: Pane[], f: (p: V3) => V3, x: number, w: number, y0: number, y1: number) {
  const o = f([x - w / 2, y0, 0]), A = f([x + w / 2, y0, 0]), B = f([x - w / 2, y1, 0]);
  panes.push({ o, a: [A[0] - o[0], 0, A[2] - o[2]], b: [0, B[1] - o[1], 0] });
  if (k.near) {
    k.use(RUBBER);
    for (const y of [y0 + 0.006, y1 - 0.006]) k.box(x, y, 0, w, 0.012, 0.022, 0, '-x+x');
    for (const s of [-1, 1]) k.box(x + s * (w / 2 - 0.006), (y0 + y1) / 2, 0, 0.012, y1 - y0, 0.022, 0, '-y+y');
  }
}

function along(ox: number, oz: number, turned: boolean) { return (p: V3): V3 => (turned ? [ox + p[2], p[1], oz - p[0]] : [ox + p[0], p[1], oz + p[2]]); }

function seat(k: Kit, arm: boolean) {
  const L = UNIT.benchL;
  for (const s of [-1, 1]) {
    const x = s * 0.6;
    k.use(IRON).box(x, 0.008, 0, 0.2, 0.016, 0.28, 0.004, '-y');
    k.use(BLACK);
    if (k.far) k.box(x, 0.21, 0, 0.07, 0.41, 0.07, 0, '-y+y');
    else {
      k.lathe(x, 0, 0, [[0.06, 0.016], [0.05, 0.032], [0.038, 0.07], [0.038, 0.4]], 12);
      k.use(STEELC);
      for (const a of [-1, 1]) for (const b of [-1, 1]) k.bolt(x + a * 0.078, 0.016, b * 0.115, 'y', 1, 0.011);
      k.use(BLACK).box(x, 0.405, 0, 0.05, 0.03, 0.36, 0.005);
    }
  }
  k.use(BLACK);
  if (!k.far) k.box(0, 0.385, 0, 1.5, 0.04, 0.05, 0.005);
  const edge: V2[] = k.far ? [[-0.2, 0.44], [0.2, 0.44]] : k.near ? [[-0.205, 0.405], [-0.2, 0.43], [-0.185, 0.448], [-0.16, 0.456], [0.17, 0.456], [0.195, 0.45], [0.205, 0.43]] : [[-0.2, 0.42], [-0.17, 0.456], [0.2, 0.456]];
  if (k.near) {
    for (let i = 0; i < 6; i++) k.use(SLAT).jitter(i + 3, 0.06).box(0, 0.456, -0.14 + i * 0.062, L - 0.02, 0.022, 0.056, 0.007, '-x+x');
    k.use(BLACK).sweep([[L / 2 - 0.01, 0, 0], [-L / 2 + 0.01, 0, 0]], [[-0.205, 0.41], [-0.188, 0.41], [-0.184, 0.435], [-0.168, 0.448], [-0.17, 0.466], [-0.195, 0.452]], [0, 0, 1]);
    for (const z of [-0.15, 0, 0.16]) k.box(0, 0.432, z, L - 0.06, 0.025, 0.03, 0);
  } else k.use(SLAT).box(0, 0.445, 0, L, 0.045, 0.41, 0.01);
  k.use(IRON);
  if (!k.far) for (const s of [-1, 1]) {
    const loop: V2[] = [...edge, [0.2, 0.41]];
    k.sweep([[(s * L) / 2 + 0.008, 0.012, 0], [(s * L) / 2 - 0.008, 0.012, 0]], loop, [0, 0, 1]);
  }
  if (arm && !k.far) for (const x of [-0.86, 0, 0.86]) k.use(BLACK).tube(bend([[x, 0.45, 0.16], [x, 0.64, 0.13], [x, 0.64, -0.13], [x, 0.45, -0.17]], 0.06, k.near ? 4 : 2), 0.014, 8, [1, 0, 0], false);
  if (arm && k.far) for (const x of [-0.86, 0, 0.86]) k.box(x, 0.63, 0, 0.03, 0.03, 0.28);
}

function mapCase(k: Kit, y0: number, y1: number, wall: number) {
  const { caseW: W, caseY0: a, caseY1: b, caseZ: z } = UNIT, cy = (a + b) / 2, H = b - a, t = 0.06, back = wall + 0.03;
  k.use(BLACK).box(0, cy, (z + 0.012 + back) / 2, W + 2 * t, H + 2 * t, back - z - 0.012, 0.01);
  if (!k.far) {
    k.use(IRON);
    for (const s of [-1, 1]) { k.box(s * (W / 2 + t / 2), cy, z - 0.002, t + 0.004, H + 2 * t + 0.004, 0.034, 0.008); k.box(0, cy + s * (H / 2 + t / 2), z - 0.002, W + 0.01, t + 0.004, 0.033, 0.008, '-x+x'); }
    k.use(TRIM);
    for (const s of [-1, 1]) { k.box(s * (W / 2 + 0.004), cy, z - 0.004, 0.01, H + 0.01, 0.02, 0.003, '-y+y+z'); k.box(0, cy + s * (H / 2 + 0.004), z - 0.004, W + 0.01, 0.01, 0.02, 0.003, '-x+x+z'); }
  }
  if (k.near) {
    k.use(STEELC);
    for (const y of [a + 0.15, b - 0.15]) k.cyl(W / 2 + t + 0.004, y - 0.05, z - 0.012, 0.008, 0.1, 8);
    k.bolt(-W / 2 - t / 2, cy, z - 0.019, 'z', -1, 0.013);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) k.bolt(sx * (W / 2 + t / 2), cy + sy * (H / 2 + t / 2), z - 0.019, 'z', -1, 0.006);
    k.use(IRON); for (const f of [-0.3, 0, 0.3]) k.box(0, cy + f * H, back + 0.006, W - 0.1, 0.035, 0.014, 0.005, '-z');
    for (const s of [-1, 1]) k.box(s * (W / 2), cy, back + 0.006, 0.035, H, 0.014, 0.005, '-z');
  }
  if (!k.far) for (const s of [-1, 1]) mullion(k, s * (W / 2 + 0.083), wall, y0, y1, true);
}

function led(k: Kit, x: number, y: number, z: number, len: number) {
  if (!k.far) k.use(IRON).box(x, y + 0.025, z, len + 0.04, 0.05, 0.09, 0.01);
  k.use(LIGHT).box(x, y - 0.006, z, len, 0.014, 0.06, 0.004, '+y');
}

function occlusion(hw: number, roof: number) {
  return (x: number, y: number, z: number, ny: number) => {
    let a = 0.62 + 0.38 * Math.min(1, Math.max(0, y / 0.35));
    const inside = Math.abs(z) < 0.86 && Math.abs(x) < hw + 0.05 && y < roof - 0.02;
    if (inside || ny < -0.5) a *= 0.74 + 0.2 * Math.min(1, Math.max(0, (0.8 - z) / 1.6));
    return Math.min(1, a);
  };
}

const ARC = { z0: -1.1, z1: 0.95 };
function archY(z: number) { const t = (z - ARC.z0) / (ARC.z1 - ARC.z0); return 2.5 + 0.24 * Math.sin(Math.PI * Math.min(1, Math.max(0, t)) ** 0.85) - 0.03 * t; }

function archShelter(n: number, lod: Lod): Model {
  const k = new Kit(lod), panes: Pane[] = [], { hw, hd } = UNIT, half = ((n - 1) * UNIT.pitch) / 2 + hw;
  const yb = 0.22, yt = 2.12, beam = 2.42;
  k.occlude = occlusion(half, 2.6);
  const posts = postLines('arch', n), front = (i: number) => i % 2 === 0;
  posts.forEach((x, i) => { post(k, x, hd, archY(hd)); if (front(i)) post(k, x, -hd, archY(-hd)); });

  const R = lod === 0 ? 18 : lod === 1 ? 10 : 5, RX = half + 0.22, T = 0.035;
  const zs = Array.from({ length: R + 1 }, (_, i) => ARC.z0 + ((ARC.z1 - ARC.z0) * i) / R);
  const slope = (z: number) => (archY(z + 0.01) - archY(z - 0.01)) / 0.02;
  const xs = lod === 2 ? [-RX, RX] : [-RX, ...posts, RX];
  for (const up of [1, -1]) {
    k.use(up > 0 ? ROOF : IRON);
    const keep: typeof k.occlude = k.occlude; k.occlude = up > 0 ? null : (_x, _y, z) => 0.72 + 0.2 * Math.min(1, Math.abs(z) / 1.1);
    let acc = 0; const v = zs.map((z, i) => (acc += i ? Math.hypot(z - zs[i - 1], archY(z) - archY(zs[i - 1])) : 0));
    for (let s = 0; s < xs.length - 1; s++) {
      k.grid(zs.map((z) => [[xs[s], archY(z) + (up > 0 ? T : 0), z], [xs[s + 1], archY(z) + (up > 0 ? T : 0), z]] as V3[]),
        zs.map((z) => { const m = -slope(z) * up, l = Math.hypot(m, 1); const nn: V3 = [0, up / l, m / l]; return [nn, nn]; }),
        zs.map((_, i) => [[v[i], xs[s]], [v[i], xs[s + 1]]] as V2[]));
    }
    k.occlude = keep;
  }
  const Q = lod === 0 ? 12 : lod === 1 ? 6 : 4, curve = (x: number, dy = 0, from = ARC.z0, to = ARC.z1): V3[] => Array.from({ length: Q + 1 }, (_, i) => { const z = from + ((to - from) * i) / Q; return [x, archY(z) + dy, z]; });
  const ch = lod === 0 ? 0.006 : 0;
  k.use(IRON);
  for (const s of [-1, 1]) k.sweep(curve(s * RX, 0.01), section(0.04, 0.065, ch), [1, 0, 0]);
  for (const x of posts) if (!k.far || x === posts[0] || x === posts[posts.length - 1]) k.sweep(curve(x, -0.04, ARC.z0 + 0.06, ARC.z1 - 0.04), section(0.05, 0.08, ch), [1, 0, 0]);
  if (!k.far) {
    for (let i = 0; i < posts.length; i++) k.use(ROOF).sweep(curve(posts[i], T + 0.006), section(0.04, 0.014), [1, 0, 0], { caps: false });
    if (k.near) for (let i = 0; i < posts.length - 1; i++) if (posts[i + 1] - posts[i] > 1) k.use(ROOF).sweep(curve((posts[i] + posts[i + 1]) / 2, T + 0.005), section(0.03, 0.012), [1, 0, 0], { caps: false });
  }
  k.use(IRON);
  for (const z of [ARC.z0, ARC.z1]) k.box(0, archY(z) + 0.012, z, RX * 2 + 0.04, 0.065, 0.045, 0.012);
  for (const z of [-hd, hd]) k.box(0, archY(z) - 0.1, z, half * 2 + 0.1, 0.09, 0.07, 0.008);
  if (!k.far) for (const [i, x] of posts.entries()) for (const z of front(i) ? [-hd, hd] : [hd]) {
    k.use(IRON).lathe(x, archY(z) - 0.2, z, [[0.048, 0], [0.056, 0.004], [0.056, 0.06], [0.048, 0.064]], 12, true);
    if (z < 0 || Math.abs(Math.abs(x) - half) < 0.01) k.tube([[x, archY(z) - 0.26, z], [x, archY(z * 0.6) - 0.07, z * 0.6]], 0.016, 8, [1, 0, 0], false);
  }
  for (let i = 0; i < n; i++) led(k, unitAt(n, i), archY(-hd) - 0.195, -hd, Math.min(3.0, hw * 2 - 0.9));

  if (!k.far) {
    const arc = Array.from({ length: R + 1 }, (_, i) => { const z = -hd + (2 * hd * i) / R; return [z, archY(z)] as V2; });
    const fill: V2[] = [[-hd, beam], ...arc, [hd, beam]];
    for (const s of [-1, 1]) k.use(BLACK).at(s * half, 0, 0, () => k.plate(fill.map(([z, y]) => [-z, y] as V2), -0.006, 0.006), Math.PI / 2);
  }
  k.at(0, 0, hd, () => {
    rail(k, half * 2, yb); rail(k, half * 2, yt); rail(k, half * 2, beam, 0.06, 0.06);
    const f = along(0, hd, false);
    for (let i = 0; i < posts.length - 1; i++) {
      const a = posts[i] + 0.048, b = posts[i + 1] - 0.048, w = b - a, c = (a + b) / 2;
      k.use(lod === 2 ? BLACK : SHEET).box(c, (yt + beam) / 2, 0, w, beam - yt - 0.04, 0.012, 0, '-x+x-y+y');
      if (i % 2 === 0) { mullion(k, c, 0, yb, yt, true); for (const s of [-1, 1]) glazing(k, panes, f, c + s * (w / 4 + 0.011), w / 2 - 0.023, yb + 0.025, yt - 0.025); }
      else glazing(k, panes, f, c, w, yb + 0.025, yt - 0.025);
    }
  });
  for (const s of [-1, 1]) k.at(s * half, 0, 0, () => endWall(k, panes, along(s * half, 0, true), yb, yt, beam), Math.PI / 2);
  for (let i = 0; i < n; i++) {
    const x = unitAt(n, i);
    k.at(x + UNIT.benchX, 0, UNIT.benchZ, () => seat(k, true));
    k.at(x + UNIT.caseX, 0, 0, () => mapCase(k, yb, yt, hd));
  }
  return { solid: k.shape(), panes };
}

function endWall(k: Kit, panes: Pane[], f: (p: V3) => V3, yb: number, yt: number, top: number) {
  const w = UNIT.hd * 2 - 0.096;
  rail(k, UNIT.hd * 2, yb); rail(k, UNIT.hd * 2, yt);
  if (top > yt) { rail(k, UNIT.hd * 2, top, 0.06, 0.06); k.use(k.far ? BLACK : SHEET).box(0, (yt + top) / 2, 0, w, top - yt - 0.04, 0.012, 0, '-x+x-y+y'); }
  glazing(k, panes, f, 0, w, yb + 0.025, yt - 0.025);
}

function hipShelter(lod: Lod): Model {
  const k = new Kit(lod), panes: Pane[] = [], { hw, hd, h } = UNIT, yb = 0.28, yt = h - 0.2;
  k.occlude = occlusion(hw, h);
  for (const x of [-hw, 0, hw]) for (const z of [-hd, hd]) if (x || z > 0) post(k, x, z, h);
  k.use(BLACK);
  for (const z of [-hd, hd]) k.box(0, h - 0.06, z, hw * 2 + 0.1, 0.12, 0.1, 0.01);
  for (const x of [-hw, 0, hw]) k.box(x, h - 0.06, 0, 0.09, 0.11, hd * 2, 0.01, '-z+z');
  k.at(0, 0, hd, () => { rail(k, hw * 2, yb); rail(k, hw * 2, yt); for (const s of [-1, 1]) glazing(k, panes, along(0, hd, false), (s * hw) / 2, hw - 0.096, yb + 0.025, yt - 0.025); });
  for (const s of [-1, 1]) k.at(s * hw, 0, 0, () => endWall(k, panes, along(s * hw, 0, true), yb, yt, 0), Math.PI / 2);
  const X = hw + 0.12, Z = hd + 0.12, y0 = h + 0.05, rise = 0.22, r = X - Z;
  k.use(IRON).box(0, h + 0.015, 0, X * 2, 0.08, Z * 2, 0.012, '+y');
  if (k.near) { k.use(SHEET); for (const s of [-1, 1]) k.box(s * 0.92, h - 0.028, 0, 1.5, 0.01, 1.1, 0); }
  const keep: typeof k.occlude = k.occlude; k.occlude = null;
  k.use(ROOF);
  for (const s of [-1, 1]) {
    k.poly([[-X, y0, s * Z], [X, y0, s * Z], [r, y0 + rise, 0], [-r, y0 + rise, 0]], unit([0, Z, s * rise]));
    k.poly([[s * X, y0, -Z], [s * X, y0, Z], [s * r, y0 + rise, 0]], unit([s * rise, Z, 0]));
  }
  if (!k.far) {
    k.box(0, y0 + rise, 0, r * 2 + 0.06, 0.035, 0.1, 0.012);
    for (const a of [-1, 1]) for (const b of [-1, 1]) k.tube([[a * X, y0, b * Z], [a * r, y0 + rise, 0]], 0.016, 8, [0, 1, 0], false);
    if (k.near) for (let x = -1.6; x <= 1.61; x += 0.4) for (const s of [-1, 1]) {
      const t = Math.min(0.95, (X - Math.abs(x)) / Z - 0.04);
      if (t > 0.1) k.sweep([[x, y0 + 0.008, s * Z], [x, y0 + rise * t + 0.008, s * Z * (1 - t)]], section(0.016, 0.02), [1, 0, 0], { caps: false });
    }
  }
  k.occlude = keep;
  for (const s of [-1, 1]) led(k, s * 0.92, h - 0.17, -hd, 1.3);
  k.at(UNIT.benchX, 0, UNIT.benchZ, () => seat(k, true));
  k.at(UNIT.caseX, 0, 0, () => mapCase(k, yb, yt, hd));
  return { solid: k.shape(), panes };
}
const unit = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; };

export function shelterModel(style: Style, n: number, lod: Lod): Model { return style === 'arch' ? archShelter(n, lod) : hipShelter(lod); }

export function benchModel(lod: Lod): Shape {
  const k = new Kit(lod), L = 1.8;
  k.occlude = (_x, y, _z, ny) => (0.65 + 0.35 * Math.min(1, y / 0.4)) * (ny < -0.5 ? 0.7 : 1);
  const prof: V2[] = [[-0.22, 0.4], [-0.2, 0.45], [-0.1, 0.465], [0.05, 0.45], [0.14, 0.455], [0.19, 0.52], [0.23, 0.68], [0.29, 0.86]];
  const sm = (t: number): V2 => { const f = Math.min(prof.length - 1.001, Math.max(0, t)), i = Math.floor(f), u = f - i; return [prof[i][0] + (prof[i + 1][0] - prof[i][0]) * u, prof[i][1] + (prof[i + 1][1] - prof[i][1]) * u]; };
  for (const s of [-1, 1]) {
    const x = s * 0.72;
    k.use(IRON);
    k.sweep(bend(prof.map(([z, y]) => [x, y - (y < 0.47 ? 0.03 : 0), z + (y < 0.47 ? 0 : 0.03)] as V3), 0.06, k.near ? 4 : 1), section(0.04, 0.035, k.near ? 0.006 : 0), [1, 0, 0]);
    k.tube([[x, 0, -0.2], [x, 0.43, -0.15]], 0.024, 12, [1, 0, 0], false);
    k.tube([[x, 0, 0.22], [x, 0.44, 0.15]], 0.024, 12, [1, 0, 0], false);
    k.tube(bend([[x, 0.44, -0.17], [x, 0.66, -0.15], [x, 0.66, 0.235]], 0.07, k.near ? 5 : 1), 0.018, 12, [1, 0, 0], false);
    if (!k.far) for (const z of [-0.2, 0.22]) { k.use(IRON).lathe(x, 0, z, [[0.06, 0], [0.06, 0.012], [0.03, 0.03], [0.024, 0.05]], 12, true); k.use(STEELC).bolt(x + 0.045, 0.016, z, 'y', 1, 0.008); k.use(IRON); }
  }
  k.use(IRON).tube(bend([[0, 0.46, 0.2], [0, 0.64, 0.14], [0, 0.64, -0.12], [0, 0.46, -0.15]], 0.06, k.near ? 5 : 1), 0.015, 12, [1, 0, 0], false);
  if (k.far) { k.use(TIMBER).box(0, 0.46, -0.02, L, 0.04, 0.4); k.at(0, 0.68, 0.24, () => k.box(0, 0, 0, L, 0.36, 0.03), 0, 0.28); return k.shape(); }
  const len = [0]; for (let i = 1; i < prof.length; i++) len.push(len[i - 1] + Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]));
  const at = (d: number) => { let i = 0; while (i < len.length - 2 && len[i + 1] < d) i++; return sm(i + (d - len[i]) / (len[i + 1] - len[i])); };
  const total = len[len.length - 1], n = total / 0.092 | 0;
  for (let i = 0; i < n; i++) {
    const d = 0.05 + ((i + 0.5) / n) * (total - 0.05), p = at(d), a = at(d - 0.02), b = at(d + 0.02), ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    k.at(0, p[1], p[0], () => {
      k.use(TIMBER).jitter(i * 7 + 1, 0.1).box(0, 0, 0, L, 0.03, total / n - 0.014, 0.008);
      k.use(STEELC); for (const s of [-1, 1]) k.bolt(s * 0.72, 0.015, 0, 'y', 1, 0.008);
    }, 0, -ang);
  }
  return k.shape();
}

 
export const PLATE = { w: 0.54, h: 0.78, y: 2.86, z: 0.04, r: 0.03 };

export function postModel(lod: Lod): Shape {
  const k = new Kit(lod), { w, h, y, z, r } = PLATE, top = y + h / 2;
  k.occlude = (_x, yy) => 0.7 + 0.3 * Math.min(1, Math.max(0, yy / 0.3));
  const galv = surf('#9fa4a6', 0.45, 0.8, k.far ? METAL : HOLES);
  k.use(galv).box(0, (top - 0.3) / 2, 0, 0.05, top + 0.1, 0.05, 0.005, '-y');
  if (!k.far) {
    k.dirt = 1.6;
    k.use(galv, 0.92).box(0, 0.17, 0, 0.062, 0.64, 0.062, 0.006, '-y');
    k.dirt = 1;
    k.use(ZINC).box(0, top - 0.098, 0, 0.054, 0.012, 0.054, 0.004);
    for (const by of [0.36, 0.44]) k.use(STEELC).bolt(0, by, 0.031, 'z', 1, 0.009);
    k.bolt(0.031, 0.36, 0, 'x', 1, 0.009);
  }
  const out = rounded(w, h, r, k.near ? 5 : k.far ? 0 : 2).map(([a, b]) => [a, b + y] as V2);
  for (const s of [-1, 1]) {
    const z0 = s * z;
    k.use(TRIM).plate(k.far ? section(w, h, 0, 0, y) : out, Math.min(z0, z0 - s * 0.006), Math.max(z0, z0 - s * 0.006));
    if (!k.far) {
      for (const by of [y - h / 2 + 0.07, y + h / 2 - 0.07]) k.use(ZINC).box(0, by, s * 0.03, 0.07, 0.035, 0.012, 0.003);
      k.use(STEELC).bolt(0, y + h / 2 - 0.014, z0, 'z', s, 0.008); k.bolt(0, y - h / 2 + 0.014, z0, 'z', s, 0.008);
    }
  }
  return k.shape();
}

export class Panes {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; info: number[] = []; idx: number[] = [];
  put(list: Pane[], x: number, y: number, z: number, c: number, s: number, seed: number, gx = 0, gz = 0) {
    list.forEach((p, j) => {
      const W = (v: V3): V3 => [v[0] * c - v[2] * s, v[1], v[0] * s + v[2] * c];
      const o = W(p.o), a = W(p.a), w = Math.hypot(a[0], a[2]), h = p.b[1], i = this.pos.length / 3;
      const nx = -a[2] / w, nz = a[0] / w;
      for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        this.pos.push(x + o[0] + a[0] * u, y + o[1] + h * v + gx * (p.o[0] + p.a[0] * u) + gz * (p.o[2] + p.a[2] * u), z + o[2] + a[2] * u);
        this.nor.push(nx, 0, nz); this.uv.push(u, v); this.info.push(w, h, (seed + j * 0.37) % 1, o[1] + h * v);
      }
      this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    });
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('pane', new THREE.Float32BufferAttribute(this.info, 4));
    g.setIndex(this.idx); g.computeBoundingSphere();
    return g;
  }
}
