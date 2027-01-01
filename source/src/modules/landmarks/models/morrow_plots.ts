import { M, SPRAY_MARK, SURFACES, mat, mix, type Kit, type Mat, type P2, type Surface, type V3 } from '../kit.ts';
import type { Box4, Model, Site } from '../site.ts';

const X0 = 61.2, X1 = 120.7, Z0 = 277.2, Z1 = 358.0;
const LIFT = 0.12;
const GX = 102, GW = 2.75;
const FENCE_H = 1.95;
const HEDGE_D = 3.4, HEDGE_H = 3.9;
const PX = 117.2, PZ = 355.6;

const FX0 = 68.5, FX1 = 113.5, FZ0 = 284.5, FZ1 = 353;
const ALLEY = 0.8, WALK = 2.5;
const SW = (FX1 - FX0 - 3 * ALLEY) / 4;
const PD = (FZ1 - FZ0 - 2 * WALK) / 3;
const SD = (PD - ALLEY) / 2;

type Crop = 'corn' | 'soy' | 'oats';
const CROPS: Crop[] = ['corn', 'soy', 'oats'];
const VIGOR = [[0, 1, 0, 0], [1, 1, 0.7, 0.7]];

interface Sub { crop: Crop; x0: number; z0: number; x1: number; z1: number; v: number; n: number; s: number; w: number; e: number }

const SUBS: Sub[] = [];
CROPS.forEach((crop, p) => {
  for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) {
    const x0 = FX0 + c * (SW + ALLEY), z0 = FZ0 + p * (PD + WALK) + r * (SD + ALLEY);
    SUBS.push({ crop, x0, z0, x1: x0 + SW, z1: z0 + SD, v: VIGOR[r][c], n: r ? 0.5 : 1, s: r ? 1 : 0.5, w: c ? 0.5 : 1, e: c < 3 ? 0.5 : 1 });
  }
});

type C3 = [number, number, number];
const lin = (v: number) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const C = (h: number, f = 1): C3 => [lin((h >> 16) & 255) * f, lin((h >> 8) & 255) * f, lin(h & 255) * f];
const mul = (c: C3, f: number): C3 => [c[0] * f, c[1] * f, c[2] * f];
const blend = (a: C3, b: C3, t: number): C3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

class Raw {
  b: Kit['buf'];
  srf = 0; rough = 0.8; metal = 0; uvs = 0.5;
  rnd: () => number;
  constructor(k: Kit) { this.b = k.buf; this.rnd = k.rnd; }
  use(s: Surface, rough = 0.8, uvs = 0.5, metal = 0) { this.srf = SURFACES[s]; this.rough = rough; this.uvs = uvs; this.metal = metal; return this; }
  r(a = 0, b = 1) { return a + (b - a) * this.rnd(); }
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, c: C3) {
    const b = this.b, l = 1 / (Math.hypot(nx, ny, nz) || 1);
    b.pos.push(x, y, z); b.nor.push(nx * l, ny * l, nz * l);
    b.uv.push((x + z * 0.6) * this.uvs, (y - z * 0.8) * this.uvs);
    b.col.push(c[0], c[1], c[2]); b.srf.push(this.srf, this.rough, this.metal, 0);
    return b.count - 1;
  }
  uv(u: number, v: number) { const a = this.b.uv; a[a.length - 2] = u; a[a.length - 1] = v; }
  t(a: number, b: number, c: number, dx: number, dy: number, dz: number, two = false) {
    const P = this.b.pos, I = this.b.idx;
    if (two) { I.push(a, b, c, a, c, b); return; }
    const A = a * 3, B = b * 3, Q = c * 3;
    const ux = P[B] - P[A], uy = P[B + 1] - P[A + 1], uz = P[B + 2] - P[A + 2];
    const vx = P[Q] - P[A], vy = P[Q + 1] - P[A + 1], vz = P[Q + 2] - P[A + 2];
    const d = (uy * vz - uz * vy) * dx + (uz * vx - ux * vz) * dy + (ux * vy - uy * vx) * dz;
    if (d >= 0) I.push(a, b, c); else I.push(a, c, b);
  }
  q(a: number, b: number, c: number, d: number, dx: number, dy: number, dz: number, two = false) {
    this.t(a, b, c, dx, dy, dz, two); this.t(a, c, d, dx, dy, dz, two);
  }
  stem(x: number, y: number, z: number, tx: number, ty: number, tz: number, r: number, c0: C3, c1: C3, a = 0) {
    const base = this.b.count;
    for (let i = 0; i < 3; i++) {
      const q = a + i * 2.0944, cx = Math.cos(q), cz = Math.sin(q);
      this.v(x + cx * r, y, z + cz * r, cx, 0.35, cz, c0);
    }
    const top = this.v(tx, ty, tz, 0, 1, 0, c1);
    for (let i = 0; i < 3; i++) { const q = a + (i + 0.5) * 2.0944; this.t(base + i, base + ((i + 1) % 3), top, Math.cos(q), 0, Math.sin(q)); }
  }
  spike(x: number, y: number, z: number, tx: number, ty: number, tz: number, w: number, a: number, c0: C3, c1: C3, two = true) {
    const sx = Math.cos(a) * w / 2, sz = Math.sin(a) * w / 2, nx = -Math.sin(a) * 0.5, nz = Math.cos(a) * 0.5;
    const i = this.v(x - sx, y, z - sz, nx, 1, nz, c0);
    this.v(x + sx, y, z + sz, nx, 1, nz, c0); this.v(tx, ty, tz, nx, 1, nz, c1);
    this.t(i, i + 1, i + 2, tx - x, 0.3, tz - z, two);
  }
  head(x: number, y: number, z: number, tx: number, ty: number, tz: number, w: number, a: number, c0: C3, c1: C3) {
    const sx = (Math.cos(a) * w) / 2, sz = (Math.sin(a) * w) / 2, mx = x + (tx - x) * 0.4, my = y + (ty - y) * 0.4, mz = z + (tz - z) * 0.4;
    const i = this.v(x, y, z, 0, 1, 0, c0);
    this.v(mx - sx, my, mz - sz, -sx * 8, 1, -sz * 8, c1); this.v(tx, ty, tz, 0, 1, 0, c1); this.v(mx + sx, my, mz + sz, sx * 8, 1, sz * 8, c1);
    this.q(i, i + 1, i + 2, i + 3, 0, 1, 0, true);
  }
}

class Ground {
  s: Site; cache = new Map<number, number>();
  constructor(s: Site) { this.s = s; }
  at(x: number, z: number) { return this.s.ground(x, z); }
  fast(x: number, z: number) {
    const fx = x / 2, fz = z / 2, ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, v = fz - iz;
    const g = (i: number, j: number) => {
      const key = i * 4096 + j;
      let h = this.cache.get(key);
      if (h === undefined) this.cache.set(key, (h = this.s.ground(i * 2, j * 2)));
      return h;
    };
    return (g(ix, iz) * (1 - u) + g(ix + 1, iz) * u) * (1 - v) + (g(ix, iz + 1) * (1 - u) + g(ix + 1, iz + 1) * u) * v;
  }
  top(x: number, z: number) { return this.fast(x, z) + LIFT; }
}

const GRASS = 0x6c8a40, SOIL = 0x4a4034;

function cuts(a: number, b: number, marks: number[], step: number) {
  const m = [a, ...marks.filter((v) => v > a && v < b), b].sort((p, q) => p - q), out = [a];
  for (let i = 1; i < m.length; i++) {
    const n = Math.max(1, Math.ceil((m[i] - m[i - 1]) / step - 0.05));
    for (let j = 1; j <= n; j++) out.push(m[i - 1] + ((m[i] - m[i - 1]) * j) / n);
  }
  return out;
}

function ground(k: Kit, R: Raw, G: Ground) {
  const step = k.pick(5.5, 11, 40);
  const BED = 0.3;
  const xs = cuts(X0, X1, SUBS.slice(0, 4).flatMap((s) => [s.x0 + BED, s.x1 - BED]), step);
  const zs = cuts(Z0 + 1, Z1, SUBS.filter((_, i) => i % 4 === 0).flatMap((s) => [s.z0 + BED, s.z1 - BED]), step);
  const grass = C(GRASS), soil = C(SOIL), worn = C(0x7d7a4a);
  const sheet = (isSoil: boolean) => {
    R.use(isSoil ? 'soil' : 'grass', 0.95);
    const ids = new Map<number, number>();
    const vert = (i: number, j: number) => {
      const key = j * 1000 + i;
      let id = ids.get(key);
      if (id !== undefined) return id;
      const x = xs[i], z = zs[j], y = G.at(x, z) + LIFT;
      const inF = x > FX0 - 0.1 && x < FX1 + 0.1 && z > FZ0 - 0.1 && z < FZ1 + 0.1;
      const c = isSoil ? mul(soil, R.r(0.9, 1.1)) : mul(inF ? blend(grass, worn, 0.35) : grass, R.r(0.92, 1.08));
      id = R.v(x, y, z, 0, 1, 0, c);
      if (isSoil) R.uv(z / (0.76 * 5), x / 4); else R.uv(x / 6, z / 6);
      ids.set(key, id);
      return id;
    };
    for (let j = 0; j < zs.length - 1; j++) for (let i = 0; i < xs.length - 1; i++) {
      const cx = (xs[i] + xs[i + 1]) / 2, cz = (zs[j] + zs[j + 1]) / 2;
      const hit = SUBS.some((s) => cx > s.x0 + BED && cx < s.x1 - BED && cz > s.z0 + BED && cz < s.z1 - BED);
      if (hit === isSoil) R.q(vert(i, j), vert(i + 1, j), vert(i + 1, j + 1), vert(i, j + 1), 0, 1, 0);
    }
  };
  sheet(false); sheet(true);
  R.use('grass', 0.95, 1 / 6);
  if (!k.lo) {
    const reach = 1.6, fall = 0.2, deep = C(0x5c7c36);
    const edge: [number, number, number, number][] = [
      ...zs.map((z, j): [number, number, number, number] => [X0, z, -1, j === zs.length - 1 ? 1 : 0]),
      ...xs.slice(1).map((x, i): [number, number, number, number] => [x, Z1, i === xs.length - 2 ? 1 : 0, 1]),
      ...zs.slice(0, -1).reverse().map((z): [number, number, number, number] => [X1, z, 1, 0]),
    ];
    let prev = -1;
    for (const [x, z, ox, oz] of edge) {
      const ex = x + ox * reach, ez = z + oz * reach;
      const i = R.v(x, G.at(x, z) + LIFT, z, 0, 1, 0, grass);
      R.uv(x / 6, z / 6);
      R.v(ex, G.at(ex, ez) - fall, ez, ox * 0.1, 1, oz * 0.1, deep);
      R.uv(ex / 6, ez / 6);
      if (prev >= 0) R.q(prev, i, i + 1, prev + 1, 0, 1, 0);
      prev = i;
    }
    return;
  }
  const sk = mul(grass, 0.7);
  const skirt = (pts: P2[], nx: number, nz: number) => {
    let prev = -1;
    for (const [x, z] of pts) {
      const y = G.at(x, z), i = R.v(x, y + LIFT, z, nx, 0.6, nz, sk);
      R.v(x + nx * 0.25, y - 0.3, z + nz * 0.25, nx, 0.6, nz, sk);
      if (prev >= 0) R.q(prev, i, i + 1, prev + 1, nx, 0, nz);
      prev = i;
    }
  };
  skirt(xs.map((x) => [x, Z1]), 0, 1);
  skirt(zs.map((z) => [X0, z]), -1, 0);
  skirt(zs.map((z) => [X1, z]), 1, 0);
}

 
function ridge(R: Raw, G: Ground, x0: number, x1: number, z: number, segs: number, prof: V3[], c: C3, jit: number, lump = 0.06, capped = false) {
  const n = prof.length, base = R.b.count, len = x1 - x0;
  const acc: number[] = [0];
  for (let j = 1; j < n; j++) acc.push(acc[j - 1] + Math.hypot(prof[j][0] - prof[j - 1][0], prof[j][1] - prof[j - 1][1]));
  for (let i = 0; i <= segs; i++) {
    const x = x0 + (len * i) / segs, y = G.top(x, z), f = 1 + R.r(-jit, jit), tone = R.r(0.88, 1.12);
      const end = i === 0 || i === segs ? 0.75 : 1;
    for (let j = 0; j < n; j++) {
      const [dz, h, sh] = prof[j], a = prof[Math.max(0, j - 1)], b = prof[Math.min(n - 1, j + 1)];
      const tz = b[0] - a[0], ty = b[1] - a[1], g = h > 0.05 ? f * (1 + R.r(-lump, lump)) * end : 1;
      const wx = end < 1 ? x + (i ? 0.15 : -0.15) : x;
      R.v(wx, y + h * g, z + dz * g, R.r(-lump, lump) * 3, tz + 0.3 * (Math.abs(tz) + Math.abs(ty)), -ty, mul(c, sh * tone * R.r(0.92, 1.08)));
      R.uv(x * R.uvs, (z + acc[j]) * R.uvs);
    }
  }
  for (let i = 0; i < segs; i++) for (let j = 0; j < n - 1; j++) {
    const a = base + i * n + j, tz = prof[j + 1][0] - prof[j][0], ty = prof[j + 1][1] - prof[j][1];
    R.q(a, a + n, a + n + 1, a + 1, 0, tz, -ty);
  }
  const cap = (e: number) => {
    if (!capped) return e;
    const first = R.b.count, { pos, nor, col } = R.b;
    for (let j = 0; j < n; j++) {
      const q = (e + j) * 3;
      R.v(pos[q], pos[q + 1], pos[q + 2], nor[q], nor[q + 1], nor[q + 2], [col[q], col[q + 1], col[q + 2]]);
      R.uv(pos[q + 2] * R.uvs, pos[q + 1] * R.uvs);
    }
    return first;
  };
  const w = cap(base), e = cap(base + segs * n);
  for (let j = 1; j < n - 1; j++) {
    R.t(w, w + j, w + j + 1, -1, 0, 0);
    R.t(e, e + j, e + j + 1, 1, 0, 0);
  }
}

const rowsOf = (s: Sub, sp: number) => {
  const n = Math.round((s.z1 - s.z0) / sp), d = (s.z1 - s.z0) / n;
  return Array.from({ length: n }, (_, i) => s.z0 + d * (i + 0.5));
};

function along(R: Raw, a: number, b: number, gap: number, fn: (u: number) => void) {
  const n = Math.max(1, Math.round((b - a) / gap));
  for (let i = 0; i < n; i++) fn(a + ((b - a) * (i + 0.5 + R.r(-0.3, 0.3))) / n);
}

function rim(s: Sub, d: number): [P2, P2, P2, number][] {
  const x0 = s.x0 + d, x1 = s.x1 - d, z0 = s.z0 + d, z1 = s.z1 - d;
  return [[[x0, z0], [x1, z0], [0, -1], s.n], [[x0, z1], [x1, z1], [0, 1], s.s], [[x0, z0], [x0, z1], [-1, 0], s.w], [[x1, z0], [x1, z1], [1, 0], s.e]];
}

function onRim(R: Raw, s: Sub, d: number, gap: number, spread: number, fn: (x: number, z: number, out: number, open: boolean) => void) {
  for (const [a, b, o, wgt] of rim(s, d)) {
    const out = Math.atan2(o[1], o[0]), len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    along(R, 0, 1, (gap * (wgt === 1 ? 1 : 3)) / len, (u) => {
      const j = R.r(-spread, spread);
      fn(a[0] + (b[0] - a[0]) * u - o[0] * j, a[1] + (b[1] - a[1]) * u - o[1] * j, out, wgt === 1);
    });
  }
}

function blade(R: Raw, x: number, y0: number, z: number, y1: number, w: number, out: number, lean: number, c0: C3, c1: C3, two = false) {
  const ox = Math.cos(out), oz = Math.sin(out), a = out + R.r(-0.6, 0.6), sx = (-Math.sin(a) * w) / 2, sz = (Math.cos(a) * w) / 2;
  const i = R.v(x - sx, y0, z - sz, ox * 0.6, 1, oz * 0.6, c0);
  R.v(x + sx, y0, z + sz, ox * 0.6, 1, oz * 0.6, c0);
  R.v(x + ox * lean * 0.4 + (sx / w) * lean, y1, z + oz * lean * 0.4 + (sz / w) * lean, ox * 0.6, 1, oz * 0.6, c1);
  R.t(i, i + 1, i + 2, ox, 0, oz, two);
}

function canopy(R: Raw, G: Ground, b: Sub, rows: number, segs: number, h: number, dip: number, jit: number, flare: number, c: C3, o: { low?: number; bulge?: number; edge?: number; vary?: number; ruffle?: number; grain?: number; comb?: number } = {}) {
  const { x0, z0, x1, z1 } = b, nx = segs, nz = rows * 2, base = R.b.count, top: V3[] = [], edge = o.edge ?? 1, vary = o.vary ?? 0.07, ruf = o.ruffle ?? 0;
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const rimE = i === 0 || i === nx || j === 0 || j === nz, crest = j % 2 === 1;
    const corner = (i === 0 || i === nx) && (j === 0 || j === nz), m = corner ? 0 : ruf;
    const x = x0 + ((x1 - x0) * i) / nx + R.r(-m, m), z = z0 + ((z1 - z0) * j) / nz + R.r(-m, m) * 0.6;
    const y = G.top(x, z) + h * (crest ? 1 : 1 - dip) * (1 + R.r(-jit, jit)) * (rimE ? edge : 1);
    top.push([x, y, z]);
    R.v(x, y, z, R.r(-3, 3) * jit, 1, R.r(-3, 3) * jit, mul(c, (crest ? 1.06 : 1.06 - dip * 1.2) * (1 + R.r(-vary, vary))));
    const comb = o.comb ?? 1;
    if (comb === 1) R.uv(x * R.uvs, z * R.uvs);
    else R.uv(((x * 0.94 + z * 0.34) * R.uvs) / comb, (z * 0.94 - x * 0.34) * R.uvs * Math.sqrt(comb));
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = base + j * (nx + 1) + i; R.q(a, a + 1, a + nx + 2, a + nx + 1, 0, 1, 0); }
  const lo = mul(c, o.low ?? 0.45), hi = mul(c, 0.95), bulge = o.bulge ?? 0, L = bulge ? 3 : 2;
  const skirt = (ids: number[], ox: number, oz: number) => {
    let prev = -1;
    ids.forEach((id, n) => {
      const [x, y, z] = top[id], g = G.top(x, z), tone = 1 + R.r(-vary, vary) * 1.5, grain = o.grain ?? 1, end = n === 0 || n === ids.length - 1, e = jit && !end ? R.r(0.4, 1.6) : end ? 0 : 1;
      const at = (f: number, yy: number, up: number, col: C3) => {
        const i = R.v(x + ox * f * e, yy, z + oz * f * e, ox * 0.7, up, oz * 0.7, mul(col, tone));
        R.uv((x + z) * R.uvs * grain, (yy * R.uvs) / (grain * grain));
        return i;
      };
      const v = at(0, y, 1, hi);
      if (bulge) at(bulge, g + (y - g) * 0.55, 1, mul(hi, 0.85));
      at(flare, g - 0.05, 0.8, lo);
      if (prev >= 0) for (let l = 0; l < L - 1; l++) R.q(prev + l, v + l, v + l + 1, prev + l + 1, ox, 0, oz);
      prev = v;
    });
  };
  const row = (j: number) => Array.from({ length: nx + 1 }, (_, i) => j * (nx + 1) + i);
  const colm = (i: number) => Array.from({ length: nz + 1 }, (_, j) => j * (nx + 1) + i);
  skirt(row(0), 0, -1); skirt(row(nz), 0, 1); skirt(colm(0), -1, 0); skirt(colm(nx), 1, 0);
}
const shrink = (s: Sub, d: number, open = d): Sub => ({ ...s, x0: s.x0 + (s.w === 1 ? open : d), x1: s.x1 - (s.e === 1 ? open : d), z0: s.z0 + (s.n === 1 ? open : d), z1: s.z1 - (s.s === 1 ? open : d) });

function stems(R: Raw, G: Ground, s: Sub, d: number, gap: number, w: number, h0: number, h1: number, c0: C3, c1: C3) {
  onRim(R, s, d, gap, 0.05, (x, z, out) => { const y = G.top(x, z), t = R.r(0.85, 1.15); blade(R, x, y - 0.03, z, y + R.r(h0, h1), w, out, R.r(-0.15, 0.15), mul(c0, t), mul(c1, t)); });
}

function leafCard(R: Raw, x: number, y: number, z: number, out: number, len: number, w: number, c0: C3, c1: C3, two = false) {
  const ox = Math.cos(out), oz = Math.sin(out), sg = R.rnd() < 0.5 ? 1 : -1, tx = -oz * sg * len, tz = ox * sg * len;
  const push = len * R.r(0.1, 0.4), up = len * R.r(0.15, 0.6), down = len * R.r(0.05, 0.6), m = R.r(0.3, 0.55);
  const i = R.v(x, y, z, ox, 0.8, oz, c0);
  R.v(x + tx * m + ox * push * 0.6, y + up + w / 2, z + tz * m + oz * push * 0.6, ox * 0.6, 1, oz * 0.6, c1);
  R.v(x + tx + ox * push, y + up - down, z + tz + oz * push, ox, 0.6, oz, c1);
  R.v(x + tx * (m + 0.08) + ox * push * 0.6, y + up - w / 2, z + tz * (m + 0.08) + oz * push * 0.6, ox, 0.6, oz, mul(c1, 0.85));
  R.q(i, i + 1, i + 2, i + 3, ox, 0.2, oz, two);
}

function cornLeaf(R: Raw, x: number, y: number, z: number, a: number, len: number, w: number, rise: number, droop: number, c0: C3, c1: C3, two: boolean, fine = false) {
  const dx = Math.cos(a), dz = Math.sin(a), tw = R.r(-0.9, 0.9);
  const pt = (t: number, s: number) => {
    const h = rise * Math.sin(t * 2.4) - droop * t * t, d = len * t;
    return R.v(x + dx * d - dz * s, y + h + s * tw, z + dz * d + dx * s, dx * (0.3 + t * 0.7) - dz * tw * 0.5, 1, dz * (0.3 + t * 0.7) + dx * tw * 0.5, t < 0.3 ? c0 : c1);
  };
  let p0: number, p1: number;
  if (!fine) { p0 = pt(0.02, -w * 0.35); p1 = pt(0.02, w * 0.35); }
  else { const p = pt(0, 0); p0 = pt(0.33, -w / 2); p1 = pt(0.33, w / 2); R.t(p, p0, p1, dx * 0.3, 1, dz * 0.3, two); }
  const t = fine ? 0.68 : 0.5, hw = w * (fine ? 0.38 : 0.5), q0 = pt(t, -hw), q1 = pt(t, hw);
  R.q(p0, p1, q1, q0, dx * 0.4, 1, dz * 0.4, two);
  R.t(q0, q1, pt(1, 0), dx * 0.7, 1, dz * 0.7, two);
}

function tassel(R: Raw, x: number, y: number, z: number, th: number, out: number, arms: number) {
  const tas = C(mix(0xb8a05a, 0xa07c48, R.rnd()), R.r(0.85, 1.1));
  blade(R, x, y - 0.08, z, y + th, 0.035, out, 0.03, mul(tas, 0.8), tas, true);
  for (let i = 0; i < arms; i++) {
    const a = out + i * 2.4 + R.r(0, 1.5), ex = x + Math.cos(a) * 0.14, ez = z + Math.sin(a) * 0.14, ey = y + th * 0.6;
    const j = R.v(x, y, z, 0, 1, 0, mul(tas, 0.8));
    R.v(ex, ey + 0.02, ez, 0, 1, 0, tas); R.v(ex, ey - 0.015, ez, 0, 1, 0, tas);
    R.t(j, j + 1, j + 2, 0, 0, 0, true);
  }
}

function cornPlant(R: Raw, x: number, y: number, z: number, h: number, col: C3, out: number, rich: boolean, cheap = false) {
  const lx = R.r(-0.07, 0.07), lz = R.r(-0.07, 0.07), top = h * 0.88;
  const stalk = blend(col, C(0x8f9c58), 0.3);
  R.stem(x, y - 0.05, z, x + lx, y + top, z + lz, 0.024, mul(stalk, 0.45), mul(stalk, 0.9), out + 3.14 + R.r(-0.5, 0.5));
  const nL = rich ? 8 : 5, side = R.rnd() < 0.5 ? 1 : -1;
  for (let i = 0; i < nL; i++) {
    const f = 0.12 + (0.84 * (i + R.r(0.1, 0.8))) / nL, sg = i % 2 ? side : -side;
    const px = x + lx * f, py = y + top * f, pz = z + lz * f, len = h * R.r(0.27, 0.36) * (1.2 - f * 0.5);
    const c1 = mul(f < 0.25 && R.rnd() < 0.3 ? blend(col, C(0x9a8c4a), 0.4) : col, 0.68 + f * 0.55 + R.r(-0.1, 0.1));
    if (f < 0.7 && cheap) { leafCard(R, px, py, pz, out, len * 0.85, 0.1, mul(c1, 0.6), c1); continue; }
    const a = out + sg * R.r(0.5, 1.6);
    cornLeaf(R, px, py, pz, a, len, R.r(0.1, 0.13), len * (0.4 + f * 0.4) * R.r(0.8, 1.2), len * R.r(0.35, 0.7) * (1.2 - f * 0.7), mul(c1, 0.6), c1, f > 0.75 && !cheap, rich && f > 0.6);
  }
  tassel(R, x + lx, y + top, z + lz, h * 0.13, out, rich ? 2 : 0);
  if (rich) {
    const f = 0.5, a = out + R.r(-0.8, 0.8), husk = blend(col, C(0xa0aa5c), 0.45), ex = x + lx * f, ez = z + lz * f;
    R.stem(ex, y + top * f, ez, ex + Math.cos(a) * 0.12, y + top * f + 0.26, ez + Math.sin(a) * 0.12, 0.04, mul(husk, 0.75), husk);
  }
}

const cornH = (s: Sub) => 1.85 + 0.75 * s.v, cornC = (s: Sub) => C(mix(0x7a9440, 0x4e7c2e, s.v));
const soyH = (s: Sub) => 0.75 + 0.22 * s.v, soyC = (s: Sub) => C(mix(0x558032, 0x3f7229, s.v));
const oatH = (s: Sub) => 0.82 + 0.22 * s.v, oatC = (s: Sub) => C(mix(0xa8985c, 0xb89c52, s.v));

function corn(k: Kit, R: Raw, G: Ground, s: Sub) {
  const h = cornH(s), col = cornC(s), rows = rowsOf(s, 0.76), last = rows.length - 1;
  if (!k.hi) {
    R.use('foliage', 0.85, 0.8);
    canopy(R, G, shrink(s, 0.15), rows.length, 3, h * 0.88, 0.15, 0.05, -0.05, col, { low: 0.4 });
    R.use('plain', 0.8);
    for (let i = 0; i < 30; i++) { const x = R.r(s.x0 + 0.3, s.x1 - 0.3), z = R.r(s.z0 + 0.3, s.z1 - 0.3), y = G.top(x, z); blade(R, x, y + h * 0.75, z, y + h * 1.05, 0.3, R.r(0, 6.28), 0.1, C(0x8f8a48), C(0xb09a58), true); }
    return;
  }
  const core = shrink(s, 0.7, 0.95), ch = h * 0.72;
  R.use('foliage', 0.85, 0.45);
  canopy(R, G, core, 8, 6, ch, 0.14, 0.1, -0.35, mul(col, 0.5), { low: 0.45, edge: 0.85, vary: 0.15, ruffle: 0.2, grain: 1.5, comb: 2 });
  R.use('plain', 0.7);
  for (let i = 0; i < 50; i++) {
    const x = R.r(core.x0, core.x1), z = R.r(core.z0, core.z1), y = G.top(x, z), a = R.r(0, 6.28);
    cornLeaf(R, x, y + ch * 0.85, z, a, 0.8, 0.18, 0.55, 0.4, mul(col, 0.75), mul(col, R.r(1.0, 1.3)), false);
    if (i % 2) tassel(R, x, y + ch * 1.12, z, h * 0.16, a, 0);
  }
  const stalk = blend(col, C(0x8f9c58), 0.3);
  onRim(R, core, 0, 0.16, 0.15, (x, z, out) => { const y = G.top(x, z); blade(R, x, y - 0.05, z, y + h * 0.85, 0.08, out, 0.06, mul(stalk, 0.4), mul(stalk, 0.8)); });
  onRim(R, core, -0.15, 0.085, 0.2, (x, z, out) => {
    const f = R.r(0.12, 0.7), c1 = mul(col, 0.62 + f * 0.65 + R.r(-0.12, 0.12));
    leafCard(R, x, G.top(x, z) + h * f, z, out, R.r(0.6, 0.85), R.r(0.1, 0.15), mul(c1, 0.6), c1);
  });
  onRim(R, core, 0.25, 0.3, 0.35, (x, z, out) => leafCard(R, x, G.top(x, z) + ch * 0.75, z, out, 0.65, 0.1, mul(col, 0.8), mul(col, R.r(1.05, 1.3)), true));
  const plant = (x: number, z: number, out: number, rich: boolean, cheap = false) =>
    cornPlant(R, x, G.top(x, z), z, h * R.r(0.92, 1.06), blend(col, C(0x6f8f38), R.r(0, 0.3)), out, rich, cheap);
  const thin = 1.25 - 0.25 * s.v;
  for (const [i, wgt, dir] of [[0, s.n, -1], [last, s.s, 1]]) {
    const out = (dir * Math.PI) / 2;
    along(R, s.x0 + 0.05, s.x1 - 0.05, (wgt === 1 ? 0.34 : 0.75) * thin, (x) => plant(x, rows[i] + R.r(-0.05, 0.05), out, wgt === 1 && R.rnd() < 0.55, wgt !== 1));
    if (wgt === 1) along(R, core.x0, core.x1, 0.9, (x) => plant(x, rows[i - dir] + dir * 0.35, out, false, true));
  }
  for (let i = 1; i < last; i++) for (const [sg, wgt, bx] of [[-1, s.w, s.x0], [1, s.e, s.x1]]) {
    const out = sg < 0 ? Math.PI : 0;
    if (wgt === 1) {
      plant(bx - sg * R.r(0.1, 0.2), rows[i], out, true);
      plant(bx - sg * R.r(0.4, 0.6), rows[i] + 0.3, out, false, true);
    } else if (i % 2) plant(bx - sg * 0.15, rows[i], out, false, true);
  }
}

function leaflet(R: Raw, x: number, y: number, z: number, a: number, l: number, drop: number, c: C3) {
  const dx = Math.cos(a), dz = Math.sin(a), hw = l * 0.45, j = R.v(x - dz * hw, y, z + dx * hw, dx * 0.4 - dz * 0.5, 1, dz * 0.4 + dx * 0.5, mul(c, 0.78));
  R.v(x + dz * hw, y + 0.03, z - dx * hw, dx * 0.4 + dz * 0.5, 1, dz * 0.4 - dx * 0.5, mul(c, 0.78));
  R.v(x + dx * l, y - drop, z + dz * l, dx, 0.8, dz, c);
  R.t(j, j + 1, j + 2, dx * 0.5, 1, dz * 0.5);
}

function trifoliate(R: Raw, cx: number, cy: number, cz: number, a: number, L: number, tilt: number, c1: C3, fine: boolean) {
  for (const o of [-1.2, 0, 1.2]) {
    const b = a + o + R.r(-0.2, 0.2), l = L * R.r(0.85, 1.15);
    if (!fine) { leaflet(R, cx, cy, cz, b, l * 1.15, tilt, c1); continue; }
    const dx = Math.cos(b), dz = Math.sin(b), hw = l * 0.42, mx = cx + dx * l * 0.5, mz = cz + dz * l * 0.5, my = cy + 0.03 - tilt * 0.3;
    const j = R.v(cx, cy, cz, 0, 1, 0, mul(c1, 0.65));
    R.v(mx - dz * hw, my, mz + dx * hw, dx * 0.5 - dz * 0.4, 1, dz * 0.5 + dx * 0.4, c1);
    R.v(cx + dx * l, cy - tilt, cz + dz * l, dx, 0.7, dz, c1);
    R.v(mx + dz * hw, my, mz - dx * hw, dx * 0.5 + dz * 0.4, 1, dz * 0.5 - dx * 0.4, c1);
    R.q(j, j + 1, j + 2, j + 3, dx * 0.3, 1, dz * 0.3);
  }
}

function soyPlant(R: Raw, x: number, y: number, z: number, h: number, col: C3, out: number, rich: boolean) {
  const st = blend(col, C(0x7f8a48), 0.4), n = 4;
  blade(R, x, y - 0.03, z, y + h * 0.8, 0.035, out, 0.03, mul(st, 0.5), st);
  for (let i = 0; i < n; i++) {
    const f = 0.3 + (0.7 * (i + R.r(0.2, 0.8))) / n, a = out + (i % 2 ? 1 : -1) * R.r(0.2, 1.3), r = 0.08;
    trifoliate(R, x + Math.cos(a) * r, y + h * f, z + Math.sin(a) * r, a, R.r(0.15, 0.2), 0.11 * (1.4 - f), mul(col, 0.7 + f * 0.65 + R.r(-0.12, 0.12)), rich && i > 1);
  }
}

function soy(k: Kit, R: Raw, G: Ground, s: Sub) {
  const h = soyH(s), col = soyC(s), rows = rowsOf(s, 0.76), dip = 0.36 - 0.12 * s.v;
  R.use('foliage', 0.85, 1.8);
  if (!k.hi) { canopy(R, G, shrink(s, 0.15), rows.length, 3, h * 0.95, 0.25, 0.05, 0.05, col); return; }
  const core = shrink(s, 0.3, 0.35), ch = h * 0.92;
  canopy(R, G, core, rows.length, 10, ch, dip, 0.06, -0.05, mul(col, 0.9), { low: 0.5, bulge: 0.16, edge: 0.85, vary: 0.12, ruffle: 0.06 });
  R.use('plain', 0.7);
  const sp = (core.z1 - core.z0) / rows.length;
  const last = rows.length - 1;
  rows.forEach((_, r) => {
    const near = (r === 0 && s.n === 1) || (r === last && s.s === 1);
    along(R, core.x0, core.x1, near ? 0.18 : 0.3, (x) => {
      const end = (s.w === 1 && x < core.x0 + 2) || (s.e === 1 && x > core.x1 - 2);
      if (!near && !end && R.rnd() < 0.5) return;
      const o = R.r(-0.22, 0.22), z = core.z0 + sp * (r + 0.5) + o, y = G.top(x, z) + ch * (1 - (dip * Math.abs(o)) / (sp / 2)) - 0.01;
      leaflet(R, x, y, z, (o > 0 ? 1 : -1) * Math.PI / 2 + R.r(-1.1, 1.1), 0.24, 0.1, mul(col, R.r(1.0, 1.4)));
    });
  });
  onRim(R, core, -0.14, 0.075, 0.08, (x, z, out) => {
    const f = R.r(0.3, 1.0);
    leaflet(R, x, G.top(x, z) + h * f, z, out + R.r(-0.8, 0.8), 0.2, 0.12, mul(col, 0.65 + f * 0.65 + R.r(-0.12, 0.12)));
  });
  onRim(R, s, 0.2, 0.36, 0.05, (x, z, out, open) => soyPlant(R, x, G.top(x, z), z, h * R.r(0.88, 1.06), blend(col, C(0x6a8f3a), R.r(0, 0.3)), out, open));
}

function oatStalk(R: Raw, x: number, y: number, z: number, h: number, col: C3, straw: C3, out: number, rich: boolean) {
  const a = out + R.r(-1.3, 1.3), dx = Math.cos(a), dz = Math.sin(a), lean = R.r(0.02, 0.1);
  const tx = x + dx * lean, tz = z + dz * lean, ty = y + h * 0.8, L = h * 0.2;
  R.spike(x, y - 0.03, z, tx, ty + 0.03, tz, 0.022, out + 1.57 + R.r(-0.5, 0.5), mul(straw, 0.5), straw, rich);
  const c = mul(col, R.r(1.15, 1.4));
  R.head(tx, ty - 0.03, tz, tx + dx * 0.1, ty + L, tz + dz * 0.1, 0.055, out + 1.57 + R.r(-0.8, 0.8), mul(c, 0.8), c);
  if (rich) for (const sg of [-1, 1]) {
    const b = out + sg * R.r(1.0, 1.8);
    R.head(tx + dx * 0.02, ty + L * 0.35, tz + dz * 0.02, tx + dx * 0.04 + Math.cos(b) * 0.08, ty + L * R.r(0.1, 0.5), tz + dz * 0.04 + Math.sin(b) * 0.08, 0.035, b + 1.0, mul(c, 0.8), c);
  }
}

function oats(k: Kit, R: Raw, G: Ground, s: Sub) {
  const h = oatH(s), col = oatC(s);
  R.use('foliage', 0.9, 1.2);
  if (!k.hi) { canopy(R, G, shrink(s, 0.1), 10, 3, h * 0.93, 0.08, 0.03, 0.05, col, { low: 0.5, grain: 3 }); return; }
  const ch = h * 0.84, core = shrink(s, 0.2, 0.3);
  canopy(R, G, core, 13, 7, ch, 0.1, 0.04, 0.05, mul(col, 0.92), { low: 0.5, edge: 0.92, vary: 0.1, ruffle: 0.06, grain: 4 });
  R.use('plain', 0.85);
  const straw = blend(col, C(0x8c8048), 0.4);
  stems(R, G, core, -0.06, 0.055, 0.055, h * 0.75, h * 1.05, mul(straw, 0.5), mul(col, 1.05));
  stems(R, G, core, -0.14, 0.07, 0.035, h * 0.8, h * 1.0, mul(straw, 0.6), straw);
  stems(R, G, core, 0.25, 0.1, 0.06, h * 0.9, h * 1.02, mul(col, 0.6), mul(col, 1.2));
  onRim(R, s, 0.1, 0.28, 0.06, (x, z, out, open) => {
    const y = G.top(x, z), c = blend(col, C(0xa89a55), R.r(0, 0.4));
    oatStalk(R, x, y, z, h * R.r(0.9, 1.1), c, straw, out, open);
  });
  for (let i = 0; i < 100; i++) {
    const x = R.r(core.x0 + 0.2, core.x1 - 0.2), z = R.r(core.z0 + 0.2, core.z1 - 0.2), y = G.top(x, z) + ch * 0.99, a = R.r(-0.8, 0.8);
    const c = mul(col, R.r(1.05, 1.35)), j = R.v(x, y - 0.03, z, 0, 1, 0, mul(c, 0.85));
    R.v(x + 0.3 * Math.cos(a), y + 0.06, z + 0.3 * Math.sin(a), 0, 1, 0, c); R.v(x + 0.05, y + 0.02, z + 0.1, 0, 1, 0, c);
    R.t(j, j + 1, j + 2, 0, 1, 0);
  }
}

function block(R: Raw, G: Ground, s: Sub, h: number, c: C3) {
  R.use('foliage', 0.9, 0.5);
  canopy(R, G, shrink(s, 0.1), 1, 1, h, 0, 0, 0.1, c);
}

function crops(k: Kit, R: Raw, G: Ground) {
  for (const s of SUBS) {
    switch (s.crop) {
      case 'corn': if (k.lo) block(R, G, s, cornH(s) * 0.85, cornC(s)); else corn(k, R, G, s); break;
      case 'soy': if (k.lo) block(R, G, s, soyH(s) * 0.88, soyC(s)); else soy(k, R, G, s); break;
      case 'oats': if (k.lo) block(R, G, s, oatH(s) * 0.92, oatC(s)); else oats(k, R, G, s); break;
      default: { const never: never = s.crop; throw new Error(String(never)); }
    }
  }
}

const IRON = mat('plain', 0x1e1f21, { r: 0.5, m: 0.4 });

function collider(k: Kit, G: Ground, a: P2, b: P2, h: number, t: number) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(len / 10)), yaw = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
  for (let i = 0; i < n; i++) {
    const u0 = i / n, u1 = (i + 1) / n;
    const ax = a[0] + (b[0] - a[0]) * u0, az = a[1] + (b[1] - a[1]) * u0, bx = a[0] + (b[0] - a[0]) * u1, bz = a[1] + (b[1] - a[1]) * u1;
    const ga = G.at(ax, az), gb = G.at(bx, bz);
    k.at((ax + bx) / 2, 0, (az + bz) / 2, yaw, () => k.solid(-len / n / 2, Math.min(ga, gb) - 1, -t / 2, len / n / 2, Math.max(ga, gb) + h, t / 2));
  }
}

function fence(k: Kit, R: Raw, G: Ground, a: P2, b: P2) {
  collider(k, G, a, b, FENCE_H, 0.2);
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len, nx = -dz, nz = dx;
  const c = C(0x26272a);
  R.use('plain', 0.5, 0.25, 0.4);
  const n = Math.max(1, Math.round(len / k.pick(2.4, 4.8, 12)));
  const P = (u: number): [number, number, number] => { const x = a[0] + dx * u, z = a[1] + dz * u; return [x, G.at(x, z), z]; };
  const bar = (x: number, y: number, z: number, y0: number, y1: number, w: number, ex: number, ez: number) => {
    const hx = ex * w / 2, hz = ez * w / 2, i = R.v(x - hx, y + y0, z - hz, -ez, 0.3, ex, c);
    R.v(x + hx, y + y0, z + hz, -ez, 0.3, ex, c); R.v(x + hx, y + y1, z + hz, -ez, 0.3, ex, c); R.v(x - hx, y + y1, z - hz, -ez, 0.3, ex, c);
    R.q(i, i + 1, i + 2, i + 3, 0, 0, 0, true);
  };
  const rails = k.lo ? [FENCE_H - 0.1] : [0.28, FENCE_H - 0.2, FENCE_H - 0.04];
  const rt = k.pick(0.025, 0.04, 0.08);
  for (let i = 0; i <= n; i++) {
    const [x, y, z] = P((len * i) / n);
    if (k.hi) k.cbox(IRON, x, y - 0.3, z, 0.07, FENCE_H + 0.32, 0.07);
    else bar(x, y, z, -0.3, FENCE_H, k.pick(0.07, 0.1, 0.2), dx, dz);
    if (i === n) break;
    const [x2, y2, z2] = P((len * (i + 1)) / n);
    for (const r of rails) {
      const j = R.v(x, y + r - rt, z, nx, 0.4, nz, c);
      R.v(x2, y2 + r - rt, z2, nx, 0.4, nz, c); R.v(x2, y2 + r + rt, z2, nx, 0.4, nz, c); R.v(x, y + r + rt, z, nx, 0.4, nz, c);
      R.q(j, j + 1, j + 2, j + 3, 0, 0, 0, true);
    }
    if (k.lo) continue;
    const m = Math.round(len / n / k.pick(0.16, 0.6, 1)), w = k.pick(0.026, 0.07, 0.1);
    for (let p = 1; p < m; p++) {
      const f = p / m, px = x + (x2 - x) * f, py = y + (y2 - y) * f, pz = z + (z2 - z) * f;
      if (k.hi) {
        const j = R.v(px - dx * w / 2, py + 0.18, pz - dz * w / 2, nx, 0.3, nz, c);
        R.v(px + nx * w, py + 0.18, pz + nz * w, nx, 0.3, nz, c);
        R.v(px + dx * w / 2, py + 0.18, pz + dz * w / 2, nx, 0.3, nz, c);
        R.v(px, py + FENCE_H + 0.1, pz, nx, 0.3, nz, c);
        R.t(j, j + 1, j + 3, -dx + nx, 0, -dz + nz); R.t(j + 1, j + 2, j + 3, dx + nx, 0, dz + nz); R.t(j, j + 2, j + 3, -nx, 0, -nz);
      } else bar(px, py, pz, 0.2, FENCE_H, w, dx, dz);
    }
  }
}

interface Arbor { x: number; z: number; h: number; rx: number; rz: number; tone: C3 }

const seeded = (s: number) => () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
const ARBOR_A = C(0x3a5a2c), ARBOR_B = C(0x55743a);

const ARBORS: Arbor[] = (() => {
  const rnd = seeded(1876), r = (a: number, b: number) => a + (b - a) * rnd(), out: Arbor[] = [];
  const zc = Z0 + HEDGE_D / 2, x0 = X0 + 0.9, x1 = X1 - 0.9, n = 36;
  for (const row of [1, -1]) for (let i = 0; i < n; i++) {
    const u = (i + (row > 0 ? 0 : 0.5)) / (n - 0.5);
    out.push({ x: x0 + (x1 - x0) * u + r(-0.2, 0.2), z: zc + row * r(0.45, 0.7), h: HEDGE_H * r(0.86, 1.14), rx: r(1.0, 1.25), rz: r(1.0, 1.15), tone: blend(ARBOR_A, ARBOR_B, rnd()) });
  }
  return out;
})();

const girth = (t: number) => (t < 0.25 ? 0.8 + 0.8 * Math.max(0, t) : Math.max(0, 1 - ((t - 0.25) / 0.75) ** 1.7) ** 0.75);

function arborCore(R: Raw, A: Arbor, y: number, sides: number, rings: number[], k: number, shade: number) {
  const base = R.b.count, n = sides + 1, round = Math.PI * 2 * A.rx * k, top = A.h * (0.55 + 0.45 * k);
  for (const t of rings) for (let i = 0; i <= sides; i++) {
    const a = ((i % sides) / sides) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), g = girth(t) * k * (t ? 1 : 0.8), h = t ? t * A.h : -0.3;
    R.v(A.x + ca * A.rx * g, y + h, A.z + sa * A.rz * g, ca, 0.4 + t, sa, mul(A.tone, shade * (0.6 + 0.6 * t)));
    R.uv((A.x + (round * i) / sides) * R.uvs, (h + (k - g) * 0.8) * R.uvs);
  }
  const tip = R.b.count;
  for (let i = 0; i < sides; i++) {
    R.v(A.x, y + top, A.z, 0, 1, 0, mul(A.tone, shade * 1.2));
    R.uv((A.x + (round * (i + 0.5)) / sides) * R.uvs, (top + k * 0.8) * R.uvs);
  }
  for (let j = 0; j < rings.length; j++) for (let i = 0; i < sides; i++) {
    const a = ((i + 0.5) / sides) * Math.PI * 2, p = base + j * n + i, q = p + 1;
    if (j < rings.length - 1) R.q(p, q, q + n, p + n, Math.cos(a), 0.2, Math.sin(a)); else R.t(p, q, tip + i, Math.cos(a), 0.6, Math.sin(a));
  }
}

function spray(R: Raw, p: V3, up: V3, face: V3, size: number, n: V3, c0: C3, c1: C3, two: boolean) {
  const norm = (v: V3): V3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const U = norm(up), S = norm([U[1] * face[2] - U[2] * face[1], U[2] * face[0] - U[0] * face[2], U[0] * face[1] - U[1] * face[0]]);
  const cell = Math.floor(R.rnd() * 4), u0 = (cell % 2) / 2, v0 = Math.floor(cell / 2) / 2, flip = R.rnd() < 0.5;
  const at = (s: number, t: number) => {
    const w = s * size * 0.42, l = (t - 0.15) * size;
    const i = R.v(p[0] + S[0] * w + U[0] * l, p[1] + S[1] * w + U[1] * l, p[2] + S[2] * w + U[2] * l, n[0] + S[0] * s * 0.3, n[1] + t * 0.2, n[2] + S[2] * s * 0.3, t ? c1 : c0);
    R.uv(u0 + ((s > 0) !== flip ? 0.5 : 0), v0 + t * 0.5);
    return i;
  };
  const i = at(-1, 0);
  at(1, 0); at(1, 1); at(-1, 1);
  R.q(i, i + 1, i + 2, i + 3, face[0], face[1], face[2], two);
}

function hedge(k: Kit, R: Raw, G: Ground) {
  const zc = Z0 + HEDGE_D / 2;
  collider(k, G, [X0, zc], [X1, zc], HEDGE_H, HEDGE_D - 0.6);
  R.use('foliage', 0.95, k.lo ? 0.6 : 0.75);
  if (k.lo) {
    ARBORS.forEach((A, i) => { if (i % 3 === 0) arborCore(R, { ...A, rx: A.rx * 2.1 }, G.top(A.x, A.z), 5, [0, 0.6], 1, 0.95); });
    return;
  }
  ridge(R, G, X0 + 1.2, X1 - 1.2, zc, k.pick(12, 6, 6), [[-0.9, -0.4, 0.5], [-0.8, 2.2, 0.8], [0, 2.7, 1], [0.8, 2.2, 0.8], [0.9, -0.4, 0.5]], mul(ARBOR_A, 0.4), 0.05, 0.06, true);
  for (const A of ARBORS) arborCore(R, A, G.top(A.x, A.z), k.pick(7, 5, 5), k.pick([0, 0.3, 0.65], [0, 0.55], [0]), k.pick(0.72, 0.8, 1), k.pick(0.5, 0.6, 1));

  const keep = R.rnd;
  R.rnd = seeded(4096);
  R.use('foliage', SPRAY_MARK, 1);
  const count = k.pick(64, 14, 0), size = k.pick(1.0, 2, 2);
  ARBORS.forEach((A, idx) => {
    const y = G.top(A.x, A.z), side = A.z > zc ? 1 : -1, end = idx % 36 === 0 ? -1 : idx % 36 === 35 ? 1 : 0;
    for (let i = 0; i < count; i++) {
      const t = 0.9 * ((i + R.rnd()) / count) ** 1.1;
      const round = t > 0.72 || (end !== 0 && R.rnd() < 0.5);
      const a = round ? (end && t <= 0.72 ? (end > 0 ? 0 : Math.PI) + R.r(-1.3, 1.3) : R.r(0, Math.PI * 2)) : side * Math.PI / 2 + R.r(-1.45, 1.45);
      const ca = Math.cos(a), sa = Math.sin(a), g = girth(t) * R.r(0.8, 0.95);
      const p: V3 = [A.x + ca * A.rx * g, y + t * A.h - 0.15 * (1 - t), A.z + sa * A.rz * g];
      const s = size * R.r(0.8, 1.2) * (1 - 0.35 * t * t), lean = R.r(0.2, 0.55), tw = R.r(-0.45, 0.45);
      const up: V3 = [ca * lean - sa * tw, 1, sa * lean + ca * tw];
      const light = (0.6 + 0.5 * t) * R.r(0.88, 1.12), n: V3 = [ca, 0.35 + 0.8 * t, sa];
      const edge = i % 3 === 0;
      const face: V3 = edge ? [-sa + ca * 0.5, 0.2, ca + sa * 0.5] : [ca - sa * tw * 0.5, 0.45, sa + ca * tw * 0.5];
      spray(R, p, up, face, s, n, mul(A.tone, light * 0.72), mul(A.tone, light * 1.05), edge || t > 0.72);
    }
  });
  R.rnd = keep;
}

const GATE_FR = mat('plain', 0x2e2420, { r: 0.5, m: 0.4 });
const GATE_G1 = mat('plain', 0x2f5a3c, { r: 0.55, m: 0.2 });
const GATE_G2 = mat('plain', 0x263d30, { r: 0.55, m: 0.2 });
const GATE_GOLD = 0xc9b27a;

const GS = (GW * 2) / 930;
const gp = (x: number, y: number): P2 => [(x - 485) * GS, (430 - y) * GS + 0.12];

function bez(p: P2[], n: number): P2[] {
  const out: P2[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    out.push([0, 1].map((j) => u * u * u * p[0][j] + 3 * u * u * t * p[1][j] + 3 * u * t * t * p[2][j] + t * t * t * p[3][j]) as P2);
  }
  return out;
}

function band(k: Kit, m: Mat, path: P2[], w0: number, w1: number, d: number) {
  const L: P2[] = [], Rr: P2[] = [];
  path.forEach((p, i) => {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
    const w = (w0 + ((w1 - w0) * i) / (path.length - 1)) / 2;
    L.push([p[0] + nx * w, p[1] + ny * w]); Rr.push([p[0] - nx * w, p[1] - ny * w]);
  });
  for (let i = 0; i < path.length - 1; i++) {
    const v = (p: P2, z: number): V3 => [p[0], p[1], z];
    k.quad(m, v(Rr[i], d), v(Rr[i + 1], d), v(L[i + 1], d), v(L[i], d));
    k.quad(m, v(L[i], -d), v(L[i + 1], -d), v(Rr[i + 1], -d), v(Rr[i], -d));
    if (k.hi) {
      k.quad(m, v(Rr[i], -d), v(Rr[i + 1], -d), v(Rr[i + 1], d), v(Rr[i], d));
      k.quad(m, v(L[i], d), v(L[i + 1], d), v(L[i + 1], -d), v(L[i], -d));
    }
  }
}

function gateLeaf(k: Kit, right: boolean) {
  const n = k.pick(8, 4, 3), B = (m: Mat, p: P2[], w0: number, w1 = w0, d = 0.02, seg = n) => band(k, m, bez(p.map(([x, y]) => gp(x, y)), seg), w0 * GS, w1 * GS, d);
  const S = (m: Mat, a: P2, b: P2, w = 12, d = 0.035) => band(k, m, [gp(...a), gp(...b)], w * GS, w * GS, d);
  const F = (m: Mat, p: P2[]) => k.extrude(m, p.map(([x, y]) => gp(x, y)), -0.015, 0.015, [], true);
  const red = mat('plain', 0x4a2a26, { r: 0.6 }), tan = mat('plain', 0x8a6a4c, { r: 0.6 }), grey = mat('plain', 0x5a5550, { r: 0.6 });
  const gold = mat('plain', GATE_GOLD, { r: 0.45, m: 0.4 });
  const seam: P2[] = [[485, 210], [520, 250], [590, 300], [610, 430]];
  if (!right) {
    S(GATE_FR, [25, 100], [25, 436], 14); S(GATE_FR, [20, 430], [600, 430], 16);
    S(GATE_FR, [25, 105], [205, 135], 14); S(GATE_FR, [475, 30], [475, 215], 14);
    B(GATE_FR, [[475, 210], [510, 250], [575, 300], [595, 430]], 14, 14, 0.035);
    B(GATE_FR, [[475, 35], [250, 40], [130, 180], [100, 360]], 14, 14, 0.035, n + 4);
    B(GATE_FR, [[100, 360], [90, 380], [70, 410], [60, 430]], 14, 14, 0.035, 2);
    F(red, [[25, 185], [160, 180], [135, 240], [25, 228]]);
    F(tan, [[25, 232], [133, 244], [115, 285], [25, 300]]);
    F(grey, [[25, 304], [113, 290], [100, 360], [25, 355]]);
    B(GATE_G2, [[475, 100], [380, 75], [270, 90], [190, 150]], 30, 12);
    B(GATE_G2, [[475, 175], [380, 120], [240, 130], [150, 215]], 34, 14);
    B(GATE_G1, [[90, 430], [150, 300], [280, 215], [475, 205]], 75, 16);
    B(GATE_G1, [[225, 430], [250, 320], [340, 240], [478, 222]], 60, 14);
    B(GATE_G1, [[325, 430], [335, 340], [390, 265], [490, 238]], 50, 12);
    B(GATE_G1, [[420, 430], [420, 360], [450, 295], [508, 258]], 42, 12);
    B(GATE_G1, [[515, 430], [510, 380], [520, 330], [540, 300]], 34, 12);
    if (k.hi) {
      const marks: P2[][] = [[[165, 420], [210, 310], [320, 235], [470, 214]], [[280, 420], [295, 330], [365, 255], [480, 230]], [[375, 420], [380, 350], [420, 280], [495, 248]], [[470, 420], [468, 370], [485, 315], [520, 278]]];
      marks.forEach((mk, mi) => {
        const pts = bez(mk, 12);
        for (let i = 1; i < 11 - mi; i += 2) {
          const [x, y] = gp(...pts[i]), s = 0.09 - i * 0.006;
          band(k, gold, [[x - s, y - s * 0.2], [x, y + s * 0.15], [x + s, y - s * 0.2]], 0.022, 0.022, 0.012);
          band(k, gold, [[x - s * 0.2, y + s * 0.1], [x - s * 0.5, y + s * 0.9]], 0.02, 0.02, 0.012);
        }
      });
    }
  } else {
    S(GATE_FR, [945, 85], [945, 436], 14); S(GATE_FR, [615, 430], [950, 430], 16);
    S(GATE_FR, [765, 120], [945, 88], 14); S(GATE_FR, [497, 30], [497, 210], 14);
    B(GATE_FR, seam.map(([x, y]): P2 => [x + 12, y]), 14, 14, 0.035);
    B(GATE_FR, [[497, 35], [700, 45], [860, 170], [890, 370]], 14, 14, 0.035, n + 4);
    B(GATE_FR, [[890, 370], [900, 400], [920, 415], [935, 430]], 14, 14, 0.035, 2);
    F(red, [[835, 170], [945, 140], [945, 195], [860, 205]]);
    F(tan, [[862, 209], [945, 199], [945, 250], [880, 265]]);
    F(GATE_FR, [[885, 300], [945, 310], [945, 420]]);
    B(GATE_G2, [[505, 65], [640, 70], [740, 120], [815, 190]], 40, 30);
    B(GATE_G2, [[505, 140], [540, 150], [570, 165], [600, 190]], 30, 30, 0.02, 3);
    S(GATE_FR, [505, 192], [825, 192], 10); S(GATE_FR, [540, 242], [860, 242], 10);
    B(GATE_G2, [[625, 245], [680, 300], [705, 360], [715, 430]], 60, 85);
    B(GATE_G2, [[755, 245], [810, 310], [850, 370], [870, 430]], 70, 120);
    const [tx, ty] = gp(685, 217), [yx, yy] = gp(790, 285);
    k.sign({ text: 'MORROW PLOTS', fg: GATE_GOLD, font: 'sans' }, tx, ty, 270 * GS, 40 * GS, 0.05);
    k.sign({ text: '1876', fg: GATE_GOLD, font: 'sans' }, yx, yy, 80 * GS, 40 * GS, 0.05);
    k.at(0, 0, 0, Math.PI, () => k.sign({ text: 'MORROW PLOTS', fg: GATE_GOLD, font: 'sans' }, -tx, ty, 270 * GS, 40 * GS, 0.05));
  }
}

const OPEN = 1.15;

function gate(k: Kit, G: Ground) {
  const y = G.at(GX, Z1), brick = mat('brick', 0x9a5640), cap = mat('plain', 0xd6d0c2);
  for (const sg of [-1, 1]) {
    const px = GX + sg * (GW + 0.55), py = G.at(px, Z1);
    k.cbox(M.concrete, px - sg * 0.1, py - 0.5, Z1, 1.05, 0.62, 0.95);
    k.cbox(brick, px, py, Z1, 0.68, 2.2, 0.68);
    k.cbox(cap, px, py + 2.2, Z1, 0.8, 0.16, 0.8, '');
    k.cbox(GATE_FR, GX + sg * (GW + 0.1), py, Z1, 0.14, 2.15, 0.14);
    k.solid(px - 0.36 - (sg > 0 ? 0.2 : 0), py - 1, Z1 - 0.36, px + 0.36 + (sg < 0 ? 0.2 : 0), py + 2.36, Z1 + 0.36);
  }
  k.at(GX - GW, y, Z1, OPEN, () => {
    k.solid(0, -1, -0.08, GW * 2 * 0.6, 2.4, 0.08);
    k.at(GW, 0, 0, 0, () => gateLeaf(k, false));
  });
  k.at(GX, y, Z1, 0, () => {
    k.solid(0.05, -1, -0.08, GW, 2.4, 0.08);
    gateLeaf(k, true);
  });
}

function signBoard(k: Kit, G: Ground) {
  const x = (PX + X1) / 2 + 0.1, z = 357.2, y = G.at(x, z), W = 1.0;
  const navy = mat('plain', 0x1c2c5c, { r: 0.5 }), fr = mat('plain', 0x2a2c30, { r: 0.5, m: 0.4 });
  k.at(x, y, z, 0, () => {
    for (const sg of [-1, 1]) k.cbox(fr, sg * W, -0.4, 0, 0.07, 2.3, 0.07);
    k.box(navy, -W, 0.6, -0.02, W, 1.88, 0.02);
    if (k.lo) return;
    for (const yy of [0.6, 1.62, 1.88]) k.box(fr, -W, yy - 0.03, -0.035, W, yy + 0.03, 0.035, 'ew');
    k.panel(M.orange, -0.66, 1.68, -0.6, 1.82, 0.03);
    k.panel(M.orange, -0.69, 1.79, -0.57, 1.83, 0.031); k.panel(M.orange, -0.69, 1.67, -0.57, 1.71, 0.031);
    k.panel(M.white, -0.47, 1.69, -0.46, 1.81, 0.03);
    const t = (text: string, cx: number, cy: number, w: number, h: number) => k.sign({ text, fg: 0xf2f2ee, font: 'sans' }, cx, cy, w, h, 0.04);
    t('University of Illinois', 0.15, 1.75, 1.1, 0.13);
    t('The Morrow Plots', 0, 1.38, 1.45, 0.2);
    t("America's Oldest Experimental Field\nEstablished in 1876\nResults Demonstrate That\nSoil Quality Is a Vital Component of\nAgricultural Productivity", 0, 0.98, 1.6, 0.5);
  });
}

export default {
  key: 'morrow_plots',
  name: 'Morrow Plots',
  ref: [60.7, 277.0, 121.2, 358.5] as Box4,
  match: /^(the )?morrow plots?( experimental field| national historic landmark)?$/,
  alias: ['morrow', 'the_morrow_plots'],
  site: true,
  ownCollision: true,
  height: 3,
  range: 0.7,
  view: [0, 1],
  build(k, s) {
    for (const d of s.doors) d.done = true;
    k.ao = 0;
    const R = new Raw(k), G = new Ground(s);
    ground(k, R, G);
    crops(k, R, G);
    hedge(k, R, G);
    const hz = Z0 + HEDGE_D / 2;
    fence(k, R, G, [X0, hz], [X0, Z1]);
    fence(k, R, G, [X0, Z1], [GX - GW - 0.85, Z1]);
    fence(k, R, G, [GX + GW + 0.85, Z1], [PX, Z1]);
    fence(k, R, G, [PX, Z1], [PX, PZ]);
    fence(k, R, G, [PX, PZ], [X1, PZ]);
    fence(k, R, G, [X1, PZ], [X1, hz]);
    gate(k, G);
    signBoard(k, G);
  },
} satisfies Model;
