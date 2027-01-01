import * as THREE from 'three/webgpu';

function rng(seed: number) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const q8 = (v: number) => Math.max(0, Math.min(255, Math.round(v * 255)));
const sm = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

class Field {
  H: Float32Array; w: number; h: number; round: number; long: number; soft = false;
  constructor(w: number, h: number, round: number, long: number) { this.w = w; this.h = h; this.round = round; this.long = long; this.H = new Float32Array(w * h); }
  fold(u: number, y: number, ang: number, len: number, wid: number, amp: number, bow = 0) {
    const soft = this.soft;
    const { w, h, H } = this, mx = this.round / w, my = this.long / h, ca = Math.cos(ang), sa = Math.sin(ang);
    const ph = (u * 37.1 + y * 91.7) % 6.28, wob = wid * 0.7, skew = 0.3 * Math.sin(ph * 3);
    const across = wid * 4 + Math.abs(bow) + wob, cx = u * w, cy = y / my;
    const rx = Math.min(w / 2 - 1, Math.ceil((Math.abs(ca) * len + Math.abs(sa) * across) / mx)), ry = Math.ceil((Math.abs(sa) * len + Math.abs(ca) * across) / my);
    for (let j = Math.max(0, Math.floor(cy - ry)); j <= Math.min(h - 1, Math.ceil(cy + ry)); j++) for (let i = Math.floor(cx - rx); i <= Math.ceil(cx + rx); i++) {
      const dx = (i + 0.5 - cx) * mx, dy = (j + 0.5 - cy) * my, a = (dx * ca + dy * sa) / len;
      if (a <= -1 || a >= 1) continue;
      const q = a + skew * (1 - a * a), env = Math.max(0, 1 - q * q) ** 1.2;
      const b = (-dx * sa + dy * ca - bow * a * a - wob * Math.sin(a * 4 + ph)) / (wid * (0.55 + 0.45 * env));
      if (b < -3.5 || b > 4) continue;
      H[j * w + (((i % w) + w) % w)] += amp * env * (soft ? Math.exp(-((b - 0.9) ** 2) / 1.6) - 0.8 * Math.exp(-((b + 1.0) ** 2) / 1.3) : Math.exp(-((b - 0.8) ** 2) / 2.2) - 1.05 * Math.exp(-((b + 0.9) ** 2) / 0.55));
    }
  }
}

export const FW = 192, FH = 384;
export const ARM_SPAN = { round: 0.28, long: 0.6, joint: 0.27 }, LEG_SPAN = { round: 0.44, long: 0.92, joint: 0.43 };

function sleeveFolds(seed: number) {
  const { round, long, joint } = ARM_SPAN, r = rng(seed), j = (k: number) => (r() - 0.5) * 2 * k, sg = r() < 0.5 ? 1 : -1;
  const rest = new Field(FW, FH, round, long), bent = new Field(FW, FH, round, long);
  rest.soft = bent.soft = true;
  for (let k = 0; k < 3; k++) rest.fold(k / 3 + j(0.08), 0.08 + k * 0.025 + j(0.01), j(0.5), 0.06 + r() * 0.02, 0.016 + r() * 0.004, 0.6 + r() * 0.2, j(0.012));
  for (let k = 0; k < 4; k++) rest.fold(k / 4 + 0.1 + j(0.06), 0.15 + (k & 1) * 0.06 + j(0.02), sg * (0.75 + r() * 0.3), 0.08 + r() * 0.03, 0.02 + r() * 0.005, 0.55 + r() * 0.2, j(0.015));
  for (let k = 0; k < 3; k++) rest.fold(j(0.12), joint - 0.05 + k * 0.045 + j(0.008), j(0.35), 0.065, 0.013, 0.8, j(0.012));
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) rest.fold(s * (0.27 + j(0.04)), joint - 0.06 + k * 0.05 + j(0.01), s * (k - 1) * 0.4 + j(0.15), 0.055, 0.013, 0.7, j(0.01));
  for (let k = 0; k < 2; k++) rest.fold(0.5 + j(0.08), joint - 0.04 + k * 0.07, j(0.4), 0.06, 0.014, 0.55, j(0.01));
  for (let k = 0; k < 3; k++) rest.fold(k / 3 + j(0.08), joint + 0.1 + r() * 0.12, -sg * (0.8 + r() * 0.4), 0.08, 0.02, 0.5, j(0.012));
  for (let k = -2; k <= 2; k++) bent.fold(j(0.06), joint + k * 0.045 + j(0.008), j(0.25) + k * 0.12, 0.07 + r() * 0.02, 0.014 + r() * 0.003, 0.95 - 0.15 * Math.abs(k), 0.012 * (k || 1));
  for (let k = 0; k < 4; k++) { const s = k & 1 ? 1 : -1; bent.fold(s * (0.22 + r() * 0.06), joint + (k & 2 ? 0.07 : -0.08) + j(0.02), s * (0.6 + r() * 0.3) * (k & 2 ? 1 : -1), 0.07, 0.018, 0.55, j(0.01)); }
  for (const F of [rest, bent]) for (let i = 0; i < F.H.length; i++) F.H[i] = Math.tanh(F.H[i] * 1.1);
  return { rest, bent };
}

function legFolds(seed: number) {
  const { round, long, joint } = LEG_SPAN, r = rng(seed), j = (k: number) => (r() - 0.5) * 2 * k;
  const rest = new Field(FW, FH, round, long), bent = new Field(FW, FH, round, long);
  rest.soft = bent.soft = true;
  for (let k = 0; k < 4; k++) rest.fold(k * 0.37 + j(0.1), 0.05 + k * 0.035 + j(0.01), j(0.4), 0.08 + r() * 0.04, 0.016 + r() * 0.004, 0.6 - k * 0.08, j(0.015));
  for (let k = 0; k < 5; k++) rest.fold(k / 5 + j(0.08), 0.24 + k * 0.12 + j(0.03), (k & 1 ? 1 : -1) * (0.8 + r() * 0.4), 0.12 + r() * 0.05, 0.026 + r() * 0.006, 0.35 + r() * 0.15, j(0.015));
  for (let k = 0; k < 3; k++) rest.fold(-0.14 + k * 0.02, long - 0.12 - k * 0.06 + j(0.01), 0.7 - k * 0.1, 0.08 + r() * 0.03, 0.016, 0.45 - k * 0.1, j(0.01));
  for (let k = 0; k < 2; k++) rest.fold(j(0.1), joint - 0.06 + k * 0.13 + j(0.01), j(0.3), 0.08, 0.02, 0.35, j(0.01));
  for (let k = -2; k <= 2; k++) bent.fold(0.5 + j(0.04), joint + k * 0.045 + j(0.008), j(0.2), 0.1 + r() * 0.03, 0.016, (1 - Math.abs(k) / 4) * 0.8, 0.012 * (k || 1));
  for (const s of [-1, 1]) bent.fold(s * (0.28 + r() * 0.05), joint + 0.1 + r() * 0.06, s * (0.6 + r() * 0.3), 0.1, 0.024, 0.4, j(0.012));
  for (const F of [rest, bent]) for (let i = 0; i < F.H.length; i++) F.H[i] = Math.tanh(F.H[i]);
  return { rest, bent };
}
function hipFolds(seed: number) {
  const { round, long } = LEG_SPAN, r = rng(seed), j = (k: number) => (r() - 0.5) * 2 * k, F = new Field(FW, FH, round, long);
  F.soft = true;
  for (let k = 0; k < 3; k++) F.fold(-0.13 + k * 0.03 + j(0.02), long - 0.11 - k * 0.065 + j(0.01), 0.75 - k * 0.1 + j(0.1), 0.09 + r() * 0.03, 0.018, 0.6 - k * 0.15, j(0.015));
  for (let i = 0; i < F.H.length; i++) F.H[i] = Math.tanh(F.H[i]);
  return F;
}

export interface Folds { rest: Float32Array; bent: Float32Array; hip: Float32Array | null }
const fields = new Map<string, Folds>();
export function foldsOf(leg: boolean, side: number): Folds {
  const key = `${+leg}${side}`;
  let f = fields.get(key);
  if (!f) {
    const seed = (leg ? 71 : 17) + side * 101, { rest, bent } = leg ? legFolds(seed) : sleeveFolds(seed);
    fields.set(key, (f = { rest: rest.H, bent: bent.H, hip: leg ? hipFolds(seed + 5).H : null }));
  }
  return f;
}
export function sample(H: Float32Array, u: number, v: number) {
  const x = (((u % 1) + 1) % 1) * FW - 0.5, y = Math.max(0, Math.min(FH - 1.001, v * FH - 0.5));
  const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, i0 = (i + FW) % FW, i1 = (i0 + 1) % FW;
  return (H[j * FW + i0] * (1 - a) + H[j * FW + i1] * a) * (1 - b) + (H[(j + 1) * FW + i0] * (1 - a) + H[(j + 1) * FW + i1] * a) * b;
}

function array(d: Uint8Array, w: number, h: number, n: number, wrapT: boolean) {
  const t = new THREE.DataArrayTexture(d, w, h, n);
  t.wrapS = THREE.RepeatWrapping; t.wrapT = wrapT ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

let foldTex: THREE.DataArrayTexture | null = null;
const FD = new Uint8Array(FW * FH * 16), FN = noise(rng(5), 8, 16);
let folded = 0;
function foldLayer(l: number) {
  const n = FW * FH, d = FD, N = FN;
  const F = foldsOf(l > 1, l & 1);
  for (let y = 0; y < FH; y++) for (let x = 0; x < FW; x++) {
    const o = y * FW + x, k = (l * n + o) * 4, u = x / FW, v = y / FH, front = Math.min(u, 1 - u);
    d[k] = q8(0.5 + F.rest[o] * 0.35); d[k + 1] = q8(0.5 + F.bent[o] * 0.35); d[k + 2] = q8(0.5 + (F.hip ? F.hip[o] : 0) * 0.35);
    const wear = l > 1 ? (Math.exp(-((front / 0.13) ** 2)) * (0.8 * Math.exp(-(((v - 0.74) / 0.13) ** 2)) + 0.7 * Math.exp(-(((v - 0.47) / 0.06) ** 2)))) : 0.3 * Math.exp(-(((Math.abs(u - 0.5)) / 0.15) ** 2) - (((v - 0.45) / 0.1) ** 2));
    d[k + 3] = q8(wear * (l > 1 ? 0.8 + 0.2 * N(u + l * 0.3, v) : 0.6 + 0.6 * N(u + l * 0.3, v)));
  }
}
export function foldTexture() {
  while (folded < 4) foldLayer(folded++);
  return (foldTex ??= array(FD, FW, FH, 4, false));
}

function noise(r: () => number, nx: number, ny = nx) {
  const l = Float32Array.from({ length: nx * ny }, r);
  return (x: number, y: number) => {
    const fx = x * nx, fy = y * ny, i = Math.floor(fx), j = Math.floor(fy);
    let u = fx - i, v = fy - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    const g = (a: number, b: number) => l[(((b % ny) + ny) % ny) * nx + (((a % nx) + nx) % nx)];
    return (g(i, j) * (1 - u) + g(i + 1, j) * u) * (1 - v) + (g(i, j + 1) * (1 - u) + g(i + 1, j + 1) * u) * v;
  };
}

const WS = 256;
export const WEAVES = 7;
export const WEAVE_TILE = [0.05, 0.09, 0.08, 0.08, 0.05, 0.06, 0.05];
export const RELIEF_BYTES = ((FW * FH * 16 + WS * WS * 4 * WEAVES) * 4) / 3;

let weaveTex: THREE.DataArrayTexture | null = null, weaver: ((l: number) => void) | null = null, woven = 0, WD: Uint8Array;
export function weaveTexture() {
  while (woven < WEAVES) (weaver ??= loom())(woven++);
  return (weaveTex ??= array(WD, WS, WS, WEAVES, true));
}
export const reliefReady = () => folded >= 4 && woven >= WEAVES;
let warming: Promise<void> | null = null;
export const warmRelief = () => (warming ??= (async () => {
  const next = () => new Promise((ok) => setTimeout(ok, 0));
  while (folded < 4) { await next(); if (folded < 4) foldLayer(folded++); }
  while (woven < WEAVES) { await next(); if (woven < WEAVES) (weaver ??= loom())(woven++); }
})());
function loom() {
  const r = rng(99), out = new Uint8Array(WS * WS * 4 * WEAVES), H = new Float32Array(WS * WS), C = new Float32Array(WS * WS);
  const fr = (x: number) => x - Math.floor(x), arc = (x: number) => Math.sin(Math.PI * fr(x));
  const slow = noise(r, 4), mid = noise(r, 16), fine = noise(r, 64), fuzz = noise(r, 128), slub = noise(r, 64, 6), slub2 = noise(r, 6, 64), warp = noise(r, 48, 3);
  const thread = Float32Array.from({ length: 64 }, r);
  const cells = Float32Array.from({ length: 16 * 16 * 2 }, () => 0.15 + r() * 0.7);
  const cell = (x: number, y: number) => {
    const fx = x * 16, fy = y * 16, i = Math.floor(fx), j = Math.floor(fy); let a = 9, b = 9;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const k = ((((j + dj) % 16) + 16) % 16 * 16 + (((i + di) % 16) + 16) % 16) * 2, d = Math.hypot(i + di + cells[k] - fx, j + dj + cells[k + 1] - fy); if (d < a) { b = a; a = d; } else if (d < b) b = d; }
    return b - a;
  };
  const knit = (x: number, y: number, c: number, w: number) => { const X = x * c, Y = y * w, u = Math.abs(fr(X) - 0.5) * 2; return arc(Y + u * 0.9) * (0.45 + 0.55 * arc(u)); };
  const make: ((x: number, y: number) => [number, number])[] = [
    (x, y) => { const k = knit(x, y, 24, 28), f = fuzz(x, y); return [k * 0.6 + f * 0.4, 0.5 + (k - 0.5) * 0.3 + (fine(x, y) - 0.5) * 0.5 + (slub2(x, y) - 0.5) * 0.4]; },
    (x, y) => {
      const n = 48, X = x * n, Y = y * n, i = Math.floor(X), j = Math.floor(Y), over = ((i + j) & 3) !== 0;
      const s = slub(x, y), t = thread[i & 63], w = warp(x, y);
      const h = over ? arc(X) * (0.7 + 0.3 * arc((Y + i) / 4)) : arc(Y) * 0.6;
      return [h * 0.8 + fuzz(x, y) * 0.2, (over ? 0.42 : 0.62) + (s - 0.5) * 0.4 + (t - 0.5) * 0.15 + (w - 0.5) * 0.2 + (fuzz(x, y) - 0.5) * 0.3 + (fine(x, y) - 0.5) * 0.3];
    },
    (x, y) => { const k = knit(x, y, 12, 14); return [k * 0.85 + fuzz(x, y) * 0.15, 0.5 + (k - 0.5) * 0.6 + (fine(x, y) - 0.5) * 0.3]; },
    (x, y) => { const e = sm(0, 0.35, cell(x + (mid(x, y) - 0.5) * 0.05, y)); return [e * 0.8 + fine(x, y) * 0.2, 0.4 + e * 0.2 + (mid(x, y) - 0.5) * 0.3]; },
    (x, y) => { const k = arc(x * 48) * arc(y * 48); return [k * 0.5 + fine(x, y) * 0.5, 0.5 + (k - 0.4) * 0.2 + (mid(x, y) - 0.5) * 0.3]; },
    (x, y) => { const k = arc((x + y) * 32); return [k * 0.7 + fuzz(x, y) * 0.3, 0.5 + (k - 0.6) * 0.35 + (slub(x, y) - 0.5) * 0.35 + (fine(x, y) - 0.5) * 0.3]; },
    (x, y) => { const X = x * 32, Y = y * 32, k = (Math.floor(X) + Math.floor(Y)) & 1 ? arc(X) * (0.6 + 0.4 * arc(Y)) : arc(Y) * (0.6 + 0.4 * arc(X)); return [k * 0.8 + fuzz(x, y) * 0.2, 0.5 + (k - 0.5) * 0.25 + (slub(x, y) - 0.5) * 0.3 + (slub2(x, y) - 0.5) * 0.3]; },
  ];
  WD = out;
  return (l: number) => {
    const fn = make[l];
    let mean = 0;
    for (let y = 0; y < WS; y++) for (let x = 0; x < WS; x++) { const [h, c] = fn(x / WS, y / WS); H[y * WS + x] = h; C[y * WS + x] = c; mean += c; }
    mean /= WS * WS;
    const at = (x: number, y: number) => H[((y + WS) % WS) * WS + ((x + WS) % WS)];
    for (let y = 0; y < WS; y++) for (let x = 0; x < WS; x++) {
      const k = (l * WS * WS + y * WS + x) * 4;
      out[k] = q8(0.5 - (at(x + 1, y) - at(x - 1, y)) * 0.8); out[k + 1] = q8(0.5 - (at(x, y + 1) - at(x, y - 1)) * 0.8);
      out[k + 2] = q8(0.5 + C[y * WS + x] - mean); out[k + 3] = q8(slow(x / WS + l * 0.37, y / WS + l * 0.21) * 0.6 + mid(y / WS, x / WS) * 0.4);
    }
  };
}
