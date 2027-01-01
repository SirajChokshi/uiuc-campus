import { catenary, leaf, lib, shade, solid, type Kit, type P2, type Surf, type V3 } from '../../kit.ts';

export const IRON = solid(0x1d1e20, { rough: 0.45, metal: 0.55 });
const IRON_SOFT = solid(0x2b2c2e, { rough: 0.55, metal: 0.4 });
export const BRASS = solid(0xb08d4a, { rough: 0.35, metal: 0.9 });
export const ALU = solid(0xa9acae, { rough: 0.4, metal: 0.8 });
export const STONE = lib('concrete', 0xb3ada2);
export const STONE_DARK = lib('concrete', 0x7d7972);
export const LIME = lib('concrete', 0xcbc0a8);
export const BRICK = lib('brick_red');
export const CEDAR = lib('wood', 0x8e5c38);
export const TIMBER = lib('wood', 0x6a4a33);
export const PAVERS = lib('pavers', 0x8f5a48);
export const SOIL = solid(0x3a2a20, { rough: 1 });
export const BULB = solid(0xffc27a, { rough: 0.2, glow: 7 });

const TAU = Math.PI * 2;
const nrm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const off = (p: V3, d: V3, f: number): V3 => [p[0] + d[0] * f, p[1] + d[1] * f, p[2] + d[2] * f];

export const density = { f: 1 };

export const bar = (k: Kit, s: Surf, x: number, y: number, z: number, w: number, h: number, d = w) => k.cbox(s, x, y, z, w, h, d, 0);

function slab(k: Kit, s: Surf, x: number, y: number, z: number, w: number, h: number, d: number, r = 0.12, bevel = 0.03, hollow = 0) {
  const ring = (inset: number): P2[] => {
    const pts: P2[] = [], n = k.near ? 3 : 1, R = Math.max(0.005, Math.min(r, w / 2, d / 2) - inset * 0.5);
    for (const [sx, sz, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let i = 0; i <= n; i++) {
      const a = ((a0 + i / n) * Math.PI) / 2;
      pts.push([x + sx * (w / 2 - inset - R) + Math.cos(a) * R, z + sz * (d / 2 - inset - R) + Math.sin(a) * R]);
    }
    return pts;
  };
  const b = k.near ? bevel : 0, A = ring(0), B = ring(b), N = A.length;
  const band = (P: P2[], y0: number, Q: P2[], y1: number, sign: number, up: number) => {
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N, e = (p: P2): V3 => nrm([(p[0] - x) / (w / 2) ** 2 * sign, up / 0.3, (p[1] - z) / (d / 2) ** 2 * sign]);
      const out: V3 = [(P[i][0] + P[j][0] - 2 * x) * sign, up, (P[i][1] + P[j][1] - 2 * z) * sign];
      const straight = k.near ? i % 4 === 3 : i % 2 === 1;
      const pts: V3[] = [[P[i][0], y0, P[i][1]], [P[j][0], y0, P[j][1]], [Q[j][0], y1, Q[j][1]], [Q[i][0], y1, Q[i][1]]];
      k.face(s, pts, straight || !k.near ? { toward: out } : { toward: out, soft: [e(P[i]), e(P[j]), e(Q[j]), e(Q[i])] });
    }
  };
  band(A, y, A, y + h - b, 1, 0);
  if (b) band(A, y + h - b, B, y + h, 1, 0.3);
  if (hollow) { const C = ring(hollow); band(B, y + h, C, y + h, 0, 1); band(C, y + h, C, y + h - 0.15, -1, 0); }
  else k.face(s, B.map((p): V3 => [p[0], y + h, p[1]]), { toward: [0, 1, 0] });
}


export const BLOOMS = [0xc8283a, 0xe0649a, 0xf0c22e, 0x6a5cc0, 0xf0eee6, 0xb83a8a, 0x6f86d8];

function mound(k: Kit, s: Surf, x: number, y: number, z: number, r: number, h: number, N = 6) {
  const rows = k.near ? [0, 0.8, 1.57] : [0, 1.57], ph = k.vary() * 6, g: V3[][] = [], ns: V3[][] = [];
  for (const e of rows) {
    const row: V3[] = [], nr: V3[] = [];
    for (let i = 0; i <= N; i++) {
      const a = -((i % N) / N) * TAU, w = e < 1.5 ? 1 + 0.08 * Math.sin(a * 3 + ph) : 1, d: V3 = [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)];
      row.push([x + d[0] * r * w, y + d[1] * h, z + d[2] * r * w]); nr.push(nrm([d[0], d[1] + 0.4, d[2]]));
    }
    g.push(row); ns.push(nr);
  }
  k.grid(s, g, { normals: ns, ao: rows.map((e) => new Array<number>(N + 1).fill(0.65 + e * 0.22)) });
}

function petal(k: Kit, s: Surf, c: V3, a: number, d: V3, q: number, ao: number, tilt = 0) {
  const up = nrm([d[0] * 0.8, d[1] + 0.6, d[2] * 0.8]), ux = -Math.sin(a) * q, uz = Math.cos(a) * q;
  const vx = -d[0] * d[1] * q + d[0] * tilt, vy = (1 - d[1] * d[1]) * q, vz = -d[2] * d[1] * q + d[2] * tilt;
  k.face(s, [[c[0] + ux, c[1], c[2] + uz], [c[0] + vx, c[1] + vy, c[2] + vz], [c[0] - ux, c[1], c[2] - uz], [c[0] - vx, c[1] - vy, c[2] - vz]], { soft: [up, up, up, up], ao: [ao, ao * 1.12, ao, ao * 0.82] });
}

const blend = (a: Surf, b: Surf, t: number, f: number): Surf => ({ ...a, c: a.c.map((v, i) => (v * (1 - t) + b.c[i] * t) * f) as V3 });
const scale = () => 1 / Math.sqrt(density.f);

export function flowers(k: Kit, x: number, y: number, z: number, r: number, color: number) {
  const R = k.vary, green = leaf(0x42702a), bloom = leaf(color), h = r * 0.85;
  if (!k.near) { mound(k, blend(green, bloom, 0.55, 0.95), x, y, z, r, h, 5); return; }
  mound(k, shade(green, 0.62), x, y - 0.02, z, r * 0.8, h * 0.82);
  const n = Math.round(60 * density.f * Math.min(1.3, Math.max(0.55, r / 0.3))), s = (0.04 + r * 0.055) * scale();
  for (let i = 0; i < n; i++) {
    const t = (i + R()) / n, el = Math.asin(Math.min(1, 0.08 + t * 0.92)), a = i * 2.39996 + R() * 0.3;
    const d: V3 = [Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)], leafy = R() < (t < 0.3 ? 0.85 - t : 0.4);
    const f = 0.86 + R() * 0.18 + (leafy ? 0 : 0.06), q = s * (0.8 + R() * 0.45) * (leafy ? 1.15 : 1.05);
    petal(k, leafy ? shade(green, 0.8 + R() * 0.5) : shade(bloom, 0.85 + R() * 0.3), [x + d[0] * r * f, y + d[1] * h * f, z + d[2] * r * f], a, d, q, 0.78 + t * 0.35, (R() - 0.3) * q * 0.8);
  }
}

export function bush(k: Kit, x: number, y: number, z: number, r: number, h = r, color = 0x3f6a2a, bloom?: number) {
  const R = k.vary, green = leaf(color), H = h * 1.25;
  mound(k, shade(green, k.near ? 0.62 : 0.95), x, y - 0.02, z, r * (k.near ? 0.82 : 1), H * (k.near ? 0.88 : 1), k.near ? 7 : 5);
  if (!k.near) return;
  const n = Math.round(64 * density.f * Math.min(1.5, Math.max(0.6, r / 0.3))), s = (0.03 + r * 0.09) * scale(), fl = bloom === undefined ? green : leaf(bloom);
  for (let i = 0; i < n; i++) {
    const t = (i + R()) / n, el = Math.asin(Math.min(1, 0.05 + t * 0.95)), a = i * 2.39996 + R() * 0.3, f = 0.9 + R() * 0.15;
    const d: V3 = [Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)], flower = bloom !== undefined && R() < 0.3;
    const q = s * (0.8 + R() * 0.5) * (flower ? 0.85 : 1);
    petal(k, shade(flower ? fl : green, 0.8 + R() * 0.45), [x + d[0] * r * f, y + d[1] * H * f, z + d[2] * r * f], a, d, q, 0.75 + t * 0.4, (R() - 0.2) * q);
  }
}

function blades(k: Kit, x: number, y: number, z: number, h: number, spread: number, color: number) {
  const R = k.vary, base = leaf(color), count = k.near ? Math.round(40 * density.f) : 7;
  const q = scale(), greens = [base, blend(base, leaf(0x9ab84e), 0.35, 1.1)];
  for (let i = 0; i < count; i++) {
    const a = R() * TAU, c = Math.cos(a), d = Math.sin(a), reach = spread * (0.25 + R() * 0.95);
    const H = h * (0.7 + R() * 0.4) * (1.2 - (reach / spread) * 0.45), w = (k.near ? 0.024 * q : 0.08) * (0.7 + h * 0.4);
    const n = nrm([c, 1.4, d]), sf = shade(greens[i % 3 === 0 ? 1 : 0], 0.78 + R() * 0.5), roll = (R() - 0.5) * 1.6;
    const sx = -d * Math.cos(roll) + c * Math.sin(roll) * 0.6, sz = c * Math.cos(roll) + d * Math.sin(roll) * 0.6;
    const P = (t: number, e: number): V3 => {
      const o = 0.05 * h + reach * t * t, b = w * e * (1 - t * 0.9);
      return [x + c * o + sx * b, y + H * (1.7 * t - 0.75 * t * t), z + d * o + sz * b];
    };
    if (k.near) {
      k.face(sf, [P(0, -1), P(0, 1), P(0.6, 1), P(0.6, -1)], { soft: [n, n, n, n], ao: [0.5, 0.5, 0.92, 0.92] });
      k.face(sf, [P(0.6, -1), P(0.6, 1), P(1, 0)], { soft: [n, n, n], ao: [0.92, 0.92, 1.2] });
    } else k.face(sf, [P(0, -1), P(0, 1), P(1, 0)], { soft: [n, n, n], ao: [0.55, 0.55, 1.1] });
  }
}

export function grass(k: Kit, x: number, y: number, z: number, h: number, o: { color?: number; spike?: number; spread?: number; spikes?: number } = {}) {
  const R = k.vary, spread = o.spread ?? h * 0.55, color = o.color ?? 0x56803a;
  blades(k, x, y - 0.03, z, h * (o.spike === undefined ? 1 : 0.7), spread, color);
  if (o.spike === undefined) return;
  const n = o.spikes ?? 8, sp = leaf(o.spike), stem = shade(leaf(color), 0.9);
  for (let i = 0; i < (k.near ? Math.ceil(n * density.f) : Math.min(n, 3)); i++) {
    const a = R() * TAU, c = Math.cos(a), d = Math.sin(a), reach = spread * (0.2 + R() * 0.8), H = h * (0.72 + R() * 0.3);
    const base: V3 = [x + c * reach * 0.7, y + H * 0.7, z + d * reach * 0.7], tip: V3 = [x + c * reach, y + H, z + d * reach];
    const mid: V3 = [base[0] + (tip[0] - base[0]) * 0.3, base[1] + (tip[1] - base[1]) * 0.3, base[2] + (tip[2] - base[2]) * 0.3], w = 0.016 + h * 0.01 + (k.near ? 0 : 0.025);
    const side: V3 = [-d, 0, c], nn = nrm([c, 1.2, d]), sf = shade(sp, 0.85 + R() * 0.3), soft = [nn, nn, nn, nn], ao = [0.75, 0.95, 1.15, 0.95];
    k.face(sf, [base, off(mid, side, w), tip, off(mid, side, -w)], { soft, ao });
    if (k.near) {
      k.face(sf, [base, off(mid, [c, 0, d], w), tip, off(mid, [c, 0, d], -w)], { soft, ao });
      k.face(stem, [[x + c * reach * 0.3 - d * 0.008, y, z + d * reach * 0.3 + c * 0.008], [x + c * reach * 0.3 + d * 0.008, y, z + d * reach * 0.3 - c * 0.008], base], { soft: [nn, nn, nn], ao: [0.5, 0.5, 0.85] });
    }
  }
}

function fronds(k: Kit, x: number, y: number, z: number, r: number, color = 0x4f8236) {
  if (!k.near) { mound(k, leaf(color), x, y, z, r, r * 0.8, 5); return; }
  const R = k.vary, g = leaf(color);
  for (let j = 0; j < 3; j++) {
    const n = 9 - j * 2, L = r * (1 - j * 0.22), lift = 0.2 + j * 0.4;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + j, c = Math.cos(a), d = Math.sin(a), side: V3 = [-d, 0, c], b: V3 = [x, y + j * 0.02, z];
      const m: V3 = [x + c * L * 0.55, y + L * (0.55 + lift * 0.5), z + d * L * 0.55], t: V3 = [x + c * L, y + L * lift, z + d * L];
      const nn = nrm([c * 0.6, 1, d * 0.6]);
      k.face(shade(g, 0.8 + R() * 0.4 + j * 0.1), [b, off(m, side, L * 0.38), t, off(m, side, -L * 0.38)], { soft: [nn, nn, nn, nn], ao: [0.45, 0.95, 1.1, 0.95] });
    }
  }
}

function spill(k: Kit, x: number, y: number, z: number, dx: number, dz: number, width: number, color = 0x6a9a34) {
  if (!k.near) return;
  const R = k.vary, sf = leaf(color), n = Math.round(width * 50 * density.f), acr: V3 = [-dz, 0, dx], nn = nrm([dx, 0.8, dz]);
  for (let i = 0; i < n; i++) {
    const u = (R() - 0.5) * width, drop = R() ** 1.6 * 0.3, o = 0.05 + R() * 0.1;
    const c: V3 = [x - dz * u + dx * o, y + 0.06 - drop, z + dx * u + dz * o], q = (0.04 + R() * 0.03) * scale();
    k.face(shade(sf, 0.75 + R() * 0.5), [off(c, [0, 1, 0], q), off(c, acr, q * 0.8), off(c, [dx * 0.3, -1, dz * 0.3], q), off(c, acr, -q * 0.8)], { soft: [nn, nn, nn, nn], ao: [1, 0.9, 0.75, 0.9] });
  }
}

export function conifer(k: Kit, x: number, y: number, z: number, h: number, r = h * 0.24) {
  const g = leaf(0x38602e);
  k.lathe(shade(g, k.near ? 0.55 : 0.9), x, y, z, [[r * 0.5, 0], [r * 0.82, h * 0.28], [r * 0.6, h * 0.65], [0, h * 0.97]], 9);
  if (!k.near) return;
  const R = k.vary, n = Math.round(140 * density.f * (h / 1.8)), sc = (h / 1.8) ** 0.5 * 1.25 * scale();
  for (let i = 0; i < n; i++) {
    const t = R() * 0.97, a = R() * TAU, prof = t < 0.28 ? 0.65 + (t / 0.28) * 0.35 : Math.max(0.05, 1 - ((t - 0.28) / 0.72) ** 1.25), rr = r * prof * (0.85 + R() * 0.2);
    const c = Math.cos(a), d = Math.sin(a), L = 0.2 * sc * (1 - t * 0.5);
    const b: V3 = [x + c * rr * 0.78, y + t * h, z + d * rr * 0.78], m: V3 = [x + c * rr, y + t * h + L * 0.45, z + d * rr], e: V3 = [x + c * rr * 1.04, y + t * h + L * 1.1, z + d * rr * 1.04];
    const nn = nrm([c, 0.6, d]), side: V3 = [-d, 0, c];
    k.face(shade(g, 0.8 + R() * 0.6), [b, off(m, side, L * 0.4), e, off(m, side, -L * 0.4)], { soft: [nn, nn, nn, nn], ao: [0.55, 0.95, 1.2, 0.95] });
  }
}

export type Mix = 'bloom' | 'prairie' | 'green' | 'cottage';
export function plant(k: Kit, x: number, y: number, z: number, w: number, d: number, mix: Mix = 'bloom', tone = 0) {
  const R = k.rng, along = Math.max(1, Math.round(w / 0.55)), rows = Math.max(1, Math.round(d / 0.55));
  const c1 = BLOOMS[tone % BLOOMS.length], c2 = BLOOMS[(tone + 3) % BLOOMS.length], skip = k.near ? 1 : 2;
  for (let i = 0; i < along; i++) for (let j = 0; j < rows; j++) {
    const px = x + ((i + 0.5) / along - 0.5) * w + (R() - 0.5) * 0.12, pz = z + ((j + 0.5) / rows - 0.5) * d + (R() - 0.5) * 0.08, q = R();
    if ((i + j) % skip) continue;
    const s = Math.min(0.38, Math.max(0.22, Math.min(w / along, d / rows) * 0.7)), mid = rows > 1 ? j === rows - 1 : i % 3 === 1;
    switch (mix) {
      case 'bloom':
        if (mid) grass(k, px, y, pz, 0.65 + q * 0.25);
        else if (q < 0.2) fronds(k, px, y, pz, s);
        else flowers(k, px, y, pz, s, q < 0.65 ? c1 : c2);
        break;
      case 'prairie':
        if (mid) grass(k, px, y, pz, 0.75 + q * 0.3, { color: 0x5d8a58, spread: 0.35 });
        else if (q < 0.45) grass(k, px, y, pz, 0.6 + q * 0.3, { spike: 0x6a5cc0 });
        else flowers(k, px, y, pz, s, q < 0.75 ? 0xf0c22e : 0xd0669a);
        break;
      case 'green':
        if (mid) bush(k, px, y, pz, s * 1.15, s + q * 0.1);
        else grass(k, px, y, pz, 0.5 + q * 0.2, { color: 0x4a7a36 });
        break;
      case 'cottage':
        if (mid) grass(k, px, y, pz, 0.75 + q * 0.2, { spike: 0x6f86d8, spikes: 10 });
        else if (q < 0.35) bush(k, px, y, pz, s, s * 0.9, 0x44702c, 0xf0eee6);
        else flowers(k, px, y, pz, s, q < 0.7 ? c1 : BLOOMS[4]);
        break;
      default: { const never: never = mix; void never; }
    }
  }
}


export function concretePlanter(k: Kit, w: number, d: number, h: number, mix: Mix = 'bloom', tone = 0) {
  k.cbox(STONE_DARK, 0, -0.3, 0, w - 0.1, 0.4, d - 0.1, 0, 'bt');
  slab(k, STONE, 0, 0.08, 0, w, h - 0.08, d, 0.06, 0.025, 0.1);
  k.face(SOIL, [[-w / 2 + 0.08, h - 0.07, -d / 2 + 0.08], [w / 2 - 0.08, h - 0.07, -d / 2 + 0.08], [w / 2 - 0.08, h - 0.07, d / 2 - 0.08], [-w / 2 + 0.08, h - 0.07, d / 2 - 0.08]], { toward: [0, 1, 0] });
  k.detail(() => { for (let i = 1, n = Math.round(w / 1.5); i < n; i++) for (const sz of [-1, 1]) bar(k, solid(0x6d6962), -w / 2 + (w * i) / n, 0.1, (sz * d) / 2, 0.012, h - 0.15, 0.008); });
  plant(k, 0, h - 0.08, 0, w - 0.3, d - 0.3, mix, tone);
}

export function brickPlanter(k: Kit, w: number, d: number, h: number, mix: Mix = 'green', tone = 0) {
  const t = 0.22, cap = 0.08;
  k.cbox(STONE_DARK, 0, -0.3, 0, w + 0.04, 0.4, d + 0.04, 0.015);
  for (const s of [-1, 1]) {
    k.cbox(BRICK, 0, 0.1, s * (d / 2 - t / 2), w, h - 0.1 - cap, t, 0.01, 'bt');
    k.cbox(BRICK, s * (w / 2 - t / 2), 0.1, 0, t, h - 0.1 - cap, d - 2 * t, 0, 'btfk');
    k.cbox(LIME, 0, h - cap, s * (d / 2 - t / 2), w + 0.08, cap, t + 0.08, 0.02);
    k.cbox(LIME, s * (w / 2 - t / 2), h - cap, 0, t + 0.08, cap, d - 2 * t - 0.08, 0.02, 'fk');
  }
  k.cbox(SOIL, 0, h - 0.2, 0, w - 2 * t, 0.1, d - 2 * t, 0, 'blrfk');
  plant(k, 0, h - 0.12, 0, w - 2 * t - 0.1, d - 2 * t - 0.1, mix, tone);
}

export function pot(k: Kit, r: number, h: number, s: Surf, mix: 'bloom' | 'grass', tone = 0, style: 'modern' | 'urn' = 'modern') {
  const prof: P2[] = style === 'urn'
    ? [[r * 0.55, -0.1], [r * 0.55, h * 0.12], [r * 0.4, h * 0.18], [r * 0.42, h * 0.3], [r * 0.8, h * 0.5], [r * 0.95, h * 0.8], [r * 1.08, h * 0.88], [r * 1.08, h], [r * 0.9, h], [r * 0.88, h - 0.08]]
    : [[r * 0.78, -0.1], [r, h - 0.03], [r * 0.97, h], [r * 0.86, h], [r * 0.85, h - 0.08]];
  k.lathe(s, 0, 0, 0, prof, 20);
  k.cyl(SOIL, 0, h - 0.1, 0, r * 0.88, 0.04, { seg: 12 });
  const y = h - 0.08;
  if (mix === 'grass') grass(k, 0, y, 0, r * 2.4, { color: 0x4f8a3a });
  else {
    grass(k, 0, y, 0, r * 2, { color: 0x4c8034 });
    for (let i = 0; i < 3; i++) {
      const a = i * 2.094 + 0.4, px = Math.cos(a) * r * 0.45, pz = Math.sin(a) * r * 0.45;
      if (i === 2) k.detail(() => fronds(k, px, y + 0.02, pz, r * 0.65));
      else flowers(k, px, y, pz, r * 0.6, BLOOMS[(tone + i * 4) % BLOOMS.length]);
    }
  }
  for (let i = 0; i < 4; i++) { const c = Math.cos(i * 1.571), d = Math.sin(i * 1.571); spill(k, c * r * 0.92, h, d * r * 0.92, c, d, r * 1.2); }
}


export function bench(k: Kit, w = 1.8, wood: Surf = CEDAR) {
  const ends = w > 2.2 ? [-w / 2 + 0.2, 0, w / 2 - 0.2] : [-w / 2 + 0.18, w / 2 - 0.18];
  if (!k.near) { k.cbox(wood, 0, 0.4, 0, w, 0.06, 0.48); k.beam(wood, [0, 0.55, 0.22], [0, 0.88, 0.32], w, 0.05); for (const x of ends) bar(k, IRON, x, 0, 0, 0.06, 0.42, 0.45); return; }
  const prof: P2[] = [[-0.27, 0.4], [-0.24, 0.45], [-0.12, 0.46], [0.05, 0.44], [0.17, 0.45], [0.23, 0.55], [0.27, 0.72], [0.33, 0.88]];
  for (const x of ends) {
    k.tube(IRON, prof.map(([z, y]): V3 => [x, y - 0.03, z + 0.01]), 0.025, { seg: 6 });
    k.tube(IRON, [[x, 0, -0.26], [x, 0.12, -0.2], [x, 0.3, -0.2], [x, 0.42, -0.23]], 0.03, { seg: 6 });
    k.tube(IRON, [[x, 0, 0.3], [x, 0.2, 0.2], [x, 0.42, 0.15]], 0.03, { seg: 6 });
    if (x !== 0 || ends.length === 2) k.tube(IRON, [[x, 0.7, 0.26], [x, 0.67, 0], [x, 0.66, -0.2], [x, 0.6, -0.27], [x, 0.52, -0.22], [x, 0.43, -0.18]], 0.022, { seg: 6 });
    for (const z of [-0.26, 0.3]) k.cbox(IRON, x, -0.05, z, 0.09, 0.08, 0.12);
  }
  for (let i = 0; i < prof.length - 1; i++) {
    const a = prof[i], b = prof[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 0.1)), tilt = -Math.atan2(b[1] - a[1], b[0] - a[0]);
    for (let j = 0; j < n; j++) {
      const t = (j + 0.5) / n;
      k.rot(0, a[1] + (b[1] - a[1]) * t, a[0] + (b[0] - a[0]) * t, tilt, 0, 0, () => k.cbox(shade(wood, 0.88 + k.vary() * 0.24), 0, -0.005, 0, w, 0.035, (L / n) * 0.82, 0.008));
    }
  }
}

export function plinthBench(k: Kit, w = 2.4, back = false) {
  slab(k, STONE, 0, -0.3, 0, w - 0.3, 0.66, 0.45, 0.05);
  const n = k.near ? 6 : 1;
  for (let i = 0; i < n; i++) k.cbox(shade(CEDAR, k.near ? 0.9 + k.vary() * 0.2 : 1), 0, 0.39, -0.3 + (0.6 * (i + 0.5)) / n, w, 0.06, 0.6 / n - (n > 1 ? 0.012 : 0), 0.008);
  k.cbox(IRON, 0, 0.36, 0, w - 0.1, 0.03, 0.5, 0);
  if (back) {
    for (const x of [-w / 2 + 0.4, w / 2 - 0.4]) k.beam(IRON, [x, 0.4, 0.3], [x, 0.85, 0.4], 0.05, 0.04);
    for (let i = 0; i < 3; i++) k.rot(0, 0.6 + i * 0.11, 0.3 + i * 0.025, 0.2, 0, 0, () => k.cbox(CEDAR, 0, 0, 0, w - 0.2, 0.095, 0.035, 0.006));
  }
}

export function swingCanopy(k: Kit, bays: number, span = 3.0) {
  const steel = solid(0x4a4c4e, { rough: 0.5, metal: 0.6 }), pale = lib('wood', 0xb99a70), W = (bays * span) / 2, H = 2.8, rise = 0.3, back = 0.7;
  const Y = (z: number) => H + (back - z) * rise;
  for (let i = 0; i <= bays; i++) {
    const x = -W + i * span;
    k.cbox(STONE, x, -0.3, back, 0.4, 0.5, 0.4);
    k.cbox(steel, x, 0.2, back, 0.16, 4.3, 0.22, 0.01);
    k.beam(steel, [x, Y(1.6) - 0.12, 1.6], [x, Y(-2.5) - 0.12, -2.5], 0.1, 0.2, 0.01);
    k.rod(ALU, [x, 4.4, back], [x, Y(-2.1), -2.1], 0.015, 4);
    k.rod(ALU, [x, 4.4, back], [x, Y(1.5), 1.5], 0.015, 4);
    k.detail(() => { k.cbox(steel, x, 4.48, back, 0.22, 0.06, 0.28); k.beam(steel, [x, 2.3, back], [x, Y(0) - 0.15, 0], 0.06, 0.08, 0); });
  }
  for (const z of [0.1, -1.6]) k.cbox(steel, 0, Y(z) - 0.3, z, 2 * W + 0.6, 0.16, 0.1);
  for (const [z0, z1] of [[-2.7, -1.3], [-1.1, 1.5]]) {
    const n = k.near ? Math.round((z1 - z0) / 0.14) : 1, len = (z1 - z0) / n;
    for (let i = 0; i < n; i++) {
      const z = z0 + len * (i + 0.5);
      k.rot(0, Y(z), z, rise, 0, 0, () => k.cbox(shade(pale, 0.9 + k.vary() * 0.2), 0, 0, 0, 2 * W + 0.8, 0.12, n > 1 ? len * 0.55 : len * 0.6, 0));
    }
  }
  k.cbox(steel, 0, Y(1.4) - 0.16, 1.4, 2 * W, 0.1, 0.08);
  for (let i = 0; i < bays; i++) k.at(-W + (i + 0.5) * span, 0, 0.1, 0, () => {
    const top = Y(0.1) - 0.3;
    for (const s of [-1, 1]) for (const z of [-0.24, 0.24]) k.rod(steel, [s * 0.88, top, 0], [s * 0.88, 0.46, z], 0.012, 4);
    const n = k.near ? 5 : 1;
    for (let j = 0; j < n; j++) k.cbox(CEDAR, 0, 0.46, -0.27 + (0.52 * (j + 0.5)) / n, 1.8, 0.04, 0.52 / n - (n > 1 ? 0.01 : 0), 0);
    const m = k.near ? 4 : 1;
    for (let j = 0; j < m; j++) k.rot(0, 0.56 + (0.48 * j) / m, 0.26 + j * (0.1 / m), 0.2, 0, 0, () => k.cbox(shade(CEDAR, 0.95), 0, 0, 0, 1.8, 0.48 / m - 0.015, 0.035, 0));
    for (const s of [-1, 1]) {
      k.cbox(CEDAR, s * 0.9, 0.68, -0.02, 0.08, 0.035, 0.58);
      bar(k, IRON, s * 0.7, 0.41, 0, 0.04, 0.05, 0.54); bar(k, IRON, s * 0.9, 0.46, -0.24, 0.035, 0.22);
      k.beam(IRON, [s * 0.7, 0.44, 0.27], [s * 0.7, 1.04, 0.4], 0.04, 0.03, 0);
    }
  });
}

function chair(k: Kit, s: Surf = IRON_SOFT, seat: Surf = s) {
  if (!k.near) { bar(k, seat, 0, 0.42, 0, 0.42, 0.04, 0.42); bar(k, s, 0, 0.6, 0.2, 0.4, 0.22, 0.03); bar(k, s, 0, 0, 0, 0.3, 0.42, 0.03); return; }
  for (const sx of [-1, 1]) {
    k.tube(s, [[sx * 0.2, -0.02, -0.21], [sx * 0.18, 0.45, -0.18]], 0.013, { seg: 4, caps: false });
    k.tube(s, [[sx * 0.21, -0.02, 0.24], [sx * 0.18, 0.45, 0.18], [sx * 0.18, 0.86, 0.25]], 0.013, { seg: 4, caps: false });
  }
  k.tube(s, [[-0.18, 0.25, 0.21], [0.18, 0.25, 0.21]], 0.01, { seg: 3, caps: false });
  if (seat === s) k.cbox(seat, 0, 0.435, 0, 0.42, 0.025, 0.4, 0.01);
  else for (let i = 0; i < 4; i++) bar(k, seat, 0, 0.435, -0.16 + i * 0.105, 0.42, 0.025, 0.09);
  const g: V3[][] = [[0.66, 0.215], [0.86, 0.25]].map(([y, z]) => Array.from({ length: 6 }, (_, i): V3 => { const u = i / 5 - 0.5; return [u * 0.4, y, z + 0.25 * (0.25 - u * u) - 0.01]; }));
  const back = seat.key === s.key ? s : seat;
  k.grid(back, g, { flip: true }); k.grid(back, g.map((r) => r.map((p): V3 => [p[0], p[1], p[2] + 0.012])));
}

export function tableSet(k: Kit, o: { chairs?: number; frame?: Surf; seat?: Surf; top?: Surf; square?: boolean; r?: number; parasol?: [number, number?] } = {}) {
  const f = o.frame ?? IRON_SOFT, top = o.top ?? IRON, H = 0.75, r = o.r ?? (o.square ? 0.4 : 0.38), n = o.chairs ?? 2, R = k.rng;
  if (o.square) { k.cbox(top, 0, H - 0.035, 0, r * 2, 0.035, r * 2, 0.008); bar(k, f, 0, 0, 0, 0.06, H - 0.03); bar(k, f, 0, 0, 0, 0.6, 0.03, 0.06); bar(k, f, 0, 0, 0, 0.06, 0.03, 0.6); }
  else { k.lathe(f, 0, 0, 0, [[0.24, -0.03], [0.24, 0.02], [0.05, 0.08], [0.03, 0.2], [0.03, H - 0.03], [0, H - 0.03]], 10); k.lathe(top, 0, H - 0.035, 0, [[0, 0], [r, 0], [r, 0.035], [0, 0.035]], 14); }
  const y0 = (R() - 0.5) * 0.2;
  for (let i = 0; i < n; i++) {
    const a = y0 + (i / n) * TAU + (n === 2 || n === 4 ? Math.PI / 2 : 0) + (R() - 0.5) * 0.25, dist = r + 0.27 + R() * 0.08;
    k.at(Math.sin(a) * dist, 0, Math.cos(a) * dist, a + (R() - 0.5) * 0.3, () => chair(k, f, o.seat ?? f));
  }
  if (o.parasol) parasol(k, H, o.parasol[0], o.parasol[1]);
  else k.detail(() => { if (R() < 0.6) { k.cyl(solid(0x2a2622), 0.08, H, 0.05, 0.04, 0.09, { seg: 6 }); k.cyl(solid(0xffb860, { glow: 3 }), 0.08, H + 0.09, 0.05, 0.025, 0.03, { seg: 6 }); } });
}

export function parasol(k: Kit, from: number, c1: number, c2 = c1, R = 1.25) {
  k.rod(solid(0x3a332c), [0, from, 0], [0, 2.65, 0], 0.022, 6);
  k.ball(solid(0x3a332c), 0, 2.68, 0, 0.04, 6);
  const N = k.near ? 8 : 6, rim = 2.18, apex = 2.62;
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * TAU, a1 = ((i + 1) / N) * TAU, sf = leaf(i % 2 ? c2 : c1), am = (a0 + a1) / 2;
    const P = (t: number, s: number): V3 => {
      const A: P2 = [Math.cos(a0), -Math.sin(a0)], B: P2 = [Math.cos(a1), -Math.sin(a1)], sag = Math.sin(s * Math.PI) * 0.035 * t;
      const rr = Math.max(0.03, t) * (1 - sag * 0.8);
      return [(A[0] + (B[0] - A[0]) * s) * R * rr, apex - (apex - rim) * t ** 1.5 - sag, (A[1] + (B[1] - A[1]) * s) * R * rr];
    };
    const T = k.near ? [0, 0.35, 0.7, 1] : [0, 1], S = k.near ? [0, 0.5, 1] : [0, 1];
    const up = (t: number): V3 => nrm([Math.cos(am) * (0.2 + t * 0.5), 1, -Math.sin(am) * (0.2 + t * 0.5)]);
    k.grid(sf, T.map((t) => S.map((s) => P(t, s))), { normals: T.map((t) => S.map(() => up(t))) });
    k.detail(() => {
      const e = S.map((s) => P(1, s));
      const out = S.map((): V3 => nrm([Math.cos(am), 0.6, -Math.sin(am)]));
      k.grid(shade(sf, 0.9), [e, e.map((p, j): V3 => [p[0], p[1] - (j === 1 ? 0.09 : 0.12), p[2]])], { normals: [out, out] });
      const p = P(1, 0); k.rod(solid(0x3a332c), [0, apex - 0.04, 0], [p[0], p[1] - 0.03, p[2]], 0.01, 3);
    });
  }
}

export function furled(k: Kit, color: number) {
  k.cyl(IRON, 0, -0.02, 0, 0.25, 0.08, { seg: 10 }); k.rod(solid(0x3a332c), [0, 0, 0], [0, 2.5, 0], 0.022, 6);
  const c = solid(color, { rough: 0.9 });
  k.lathe(c, 0, 0, 0, [[0.03, 1.0], [0.16, 1.05], [0.14, 1.3], [0.07, 1.65], [0.1, 2.05], [0.07, 2.4], [0, 2.5]], 10);
  k.detail(() => k.cyl(IRON, 0, 1.63, 0, 0.078, 0.04, { seg: 8, caps: false }));
}

export function picnic(k: Kit, w = 1.9, wood: Surf = TIMBER) {
  const n = k.near ? 5 : 1;
  for (let i = 0; i < n; i++) k.cbox(shade(wood, 0.9 + k.vary() * 0.2), 0, 0.72, -0.4 + (0.8 * (i + 0.5)) / n, w, 0.045, 0.8 / n - (n > 1 ? 0.012 : 0), 0.008);
  for (const s of [-1, 1]) {
    const m = k.near ? 2 : 1;
    for (let i = 0; i < m; i++) k.cbox(wood, 0, 0.43, s * 0.65 - 0.14 + (0.28 * (i + 0.5)) / m, w, 0.045, 0.28 / m - (m > 1 ? 0.01 : 0), 0.008);
    for (const e of [-1, 1]) k.beam(IRON, [e * (w / 2 - 0.3), -0.05, s * 0.6], [e * (w / 2 - 0.3), 0.72, s * 0.22], 0.05, 0.07, 0);
  }
  for (const e of [-1, 1]) { bar(k, IRON, e * (w / 2 - 0.3), 0.37, 0, 0.05, 0.06, 1.55); bar(k, IRON, e * (w / 2 - 0.3), 0.67, 0, 0.05, 0.05, 0.7); }
}


export function bollard(k: Kit, x = 0, z = 0, h = 0.95, s: Surf = IRON) {
  k.lathe(s, x, 0, z, k.near
    ? [[0.13, -0.1], [0.13, 0.08], [0.1, 0.12], [0.1, 0.22], [0.085, 0.26], [0.075, h - 0.2], [0.1, h - 0.17], [0.1, h - 0.13], [0.075, h - 0.1], [0.08, h - 0.05], [0.05, h], [0, h + 0.02]]
    : [[0.11, 0], [0.08, h - 0.1], [0, h]], 12);
}

export function railing(k: Kit, len: number, o: { h?: number; style?: 'picket' | 'lattice' | 'greek' | 'slat'; y?: number } = {}) {
  const h = o.h ?? 0.95, st = o.style ?? 'picket', y = o.y ?? 0, x0 = -len / 2, n = Math.max(1, Math.round(len / 1.8));
  for (let i = 0; i <= n; i++) {
    const x = x0 + (len * i) / n;
    bar(k, IRON, x, y - 0.15, 0, 0.06, h + 0.15);
    k.detail(() => { if (st === 'greek') k.ball(IRON, x, y + h + 0.05, 0, 0.05, 8); else k.cbox(IRON, x, y + h, 0, 0.08, 0.02, 0.08, 0.005); bar(k, IRON, x, y - 0.02, 0, 0.14, 0.04); });
  }
  k.cbox(IRON, 0, y + h - 0.06, 0, len + 0.04, 0.035, st === 'picket' || st === 'greek' ? 0.05 : 0.08, 0.006);
  bar(k, IRON, 0, y + 0.1, 0, len, 0.035, 0.03);
  if (!k.near) { if (st === 'slat') bar(k, CEDAR, 0, y + 0.1, 0, len, h - 0.2, 0.03); else bar(k, IRON, 0, y + h * 0.5, 0, len, 0.04, 0.02); return; }
  if (st === 'picket') { for (let x = x0 + 0.12; x < len / 2 - 0.05; x += 0.12) bar(k, IRON, x, y + 0.1, 0, 0.018, h - 0.14, 0.018); bar(k, IRON, 0, y + h - 0.2, 0, len, 0.025, 0.025); }
  else if (st === 'slat') { const m = Math.round((h - 0.15) / 0.16); for (let i = 0; i < m; i++) k.cbox(shade(CEDAR, 0.85 + k.vary() * 0.3), 0, y + 0.08 + (i * (h - 0.12)) / m, -0.04, len, ((h - 0.12) / m) * 0.72, 0.035, 0.006); }
  else for (let i = 0; i < n; i++) {
    const a = x0 + (len * i) / n + 0.06, L = len / n - 0.12;
    bar(k, IRON, a + L / 2, y + 0.2, 0, L, 0.025, 0.025);
    if (st === 'lattice') {
      const H = h - 0.4, y0 = y + 0.3, cells = Math.round(L / 0.3), cw = L / cells;
      bar(k, IRON, a + L / 2, y0, 0, L, 0.05, 0.02); bar(k, IRON, a + L / 2, y0 + H - 0.05, 0, L, 0.05, 0.02);
      for (let c = 0; c < cells; c++) {
        const l = a + c * cw;
        for (let r = 0; r < 2; r++) {
          const b = y0 + 0.03 + ((H - 0.06) * r) / 2, t = b + (H - 0.06) / 2;
          k.beam(IRON, [l, b, 0], [l + cw, t, 0], 0.012, 0.03, 0); k.beam(IRON, [l, t, 0], [l + cw, b, 0], 0.012, 0.03, 0);
        }
      }
    } else {
      const cells = Math.max(1, Math.round(L / 0.6)), s = Math.min((L / cells) * 0.36, (h - 0.4) * 0.45), cy = y + 0.22 + (h - 0.28) / 2;
      bar(k, IRON, a + L / 2, y + h - 0.2, 0, L, 0.025, 0.025);
      for (let c = 0; c < cells; c++) {
        const cx = a + (L * (c + 0.5)) / cells, q = (px: number, py: number, w: number, hh: number) => bar(k, IRON, cx + px * s, cy + py * s, 0, w * s + 0.02, hh * s + 0.02, 0.02);
        q(-0.5, 0, 1, 0); q(0, -0.5, 0, 1);
        for (const f of [1, 0.55]) for (const e of [-1, 1]) { q(e * f, -f, 0, 2 * f); q(0, e * f, 2 * f, 0); }
        bar(k, IRON, cx, y + 0.2, 0, 0.02, cy - s - y - 0.2, 0.02); bar(k, IRON, cx, cy + s, 0, 0.02, y + h - 0.2 - cy - s, 0.02);
      }
    }
  }
}

export function basket(k: Kit, y = 2.05, bloom = 0xa3282a) {
  for (const d of [-0.1, 0.25]) k.cyl(IRON, 0, y + d, 0, 0.085, 0.04, { seg: 10, caps: false });
  k.rod(IRON, [0.07, y, 0], [0.45, y - 0.05, 0], 0.018, 5); k.rod(IRON, [0.07, y + 0.27, 0], [0.45, y + 0.2, 0], 0.015, 5);
  const moss = solid(0x5c4630, { rough: 1 });
  k.scaled(0.42, y, 0, [0.8, 1, 1.25], () => k.lathe(moss, 0, 0, 0, [[0.05, -0.12], [0.2, 0], [0.27, 0.18], [0, 0.2]], 12));
  k.detail(() => k.scaled(0.42, y + 0.18, 0, [0.8, 1, 1.25], () => k.cyl(IRON, 0, 0, 0, 0.275, 0.02, { seg: 12, caps: false })));
  k.at(0.46, 0, 0, 0, () => k.scaled(0, 0, 0, [0.85, 1, 1.25], () => flowers(k, 0, y + 0.14, 0, 0.3, bloom)));
  spill(k, 0.62, y + 0.18, 0, 1, 0, 0.6, 0x4f8236);
}


export function lightPole(k: Kit, h: number, wood = false) {
  if (wood) { k.cbox(CEDAR, 0, -0.3, 0, 0.14, h + 0.3, 0.14, 0.015); k.cbox(shade(CEDAR, 0.9), 0, h, 0, 0.19, 0.04, 0.19); bar(k, IRON, 0, -0.1, 0, 0.17, 0.3); return; }
  k.lathe(IRON, 0, 0, 0, k.near ? [[0.16, -0.2], [0.16, 0.03], [0.08, 0.06], [0.075, 0.9], [0.06, 0.95], [0.05, h], [0, h + 0.04]] : [[0.08, 0], [0.05, h], [0, h]], 10);
  k.detail(() => { k.cyl(IRON, 0, h - 0.2, 0, 0.07, 0.05, { seg: 8, caps: false }); k.cyl(IRON, 0, h - 0.5, 0, 0.07, 0.05, { seg: 8, caps: false }); });
}

export function festoon(k: Kit, a: V3, b: V3, sag?: number, gap = 0.65) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), s = sag ?? L * 0.06;
  if (k.near) k.cable(IRON, a, b, s, 0.007);
  const n = Math.max(2, Math.round(L / (k.near ? gap : gap * 2.2)));
  for (let i = 1; i < n; i++) {
    const [x, y, z] = catenary(a, b, s, i / n);
    if (k.near) k.lathe(BULB, x, y - 0.14, z, [[0, 0], [0.042, 0.05], [0.008, 0.14]], 4);
    else bar(k, BULB, x, y - 0.14, z, 0.08, 0.12);
  }
}

export function sail(k: Kit, c: V3[], color: number) {
  const sf = leaf(color), q: V3[] = c.length === 3 ? [c[0], c[1], c[2], c[2]] : c;
  const ctr: V3 = [0, 1, 2].map((i) => c.reduce((m, p) => m + p[i], 0) / c.length) as V3, N = k.near ? 8 : 3;
  const lerp = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const g: V3[][] = [];
  for (let i = 0; i <= N; i++) {
    const row: V3[] = [], v = (i / N) * (c.length === 3 ? 0.98 : 1);
    for (let j = 0; j <= N; j++) {
      const u = j / N, p = lerp(lerp(q[0], q[1], u), lerp(q[3], q[2], u), v), pull = 0.1 * (Math.sin(u * Math.PI) + Math.sin(v * Math.PI));
      const r = lerp(p, ctr, pull); r[1] -= 0.12 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI); row.push(r);
    }
    g.push(row);
  }
  k.grid(sf, g, { normals: g.map((row) => row.map((q): V3 => nrm([(q[0] - ctr[0]) * 0.08, 1, (q[2] - ctr[2]) * 0.08]))) });
  k.detail(() => { for (let i = 0; i < c.length; i++) { const e = Array.from({ length: N + 1 }, (_, j) => (i === 0 ? g[0][j] : i === 1 ? g[j][N] : c.length === 3 ? g[N - j][0] : i === 2 ? g[N][N - j] : g[N - j][0])); k.tube(shade(solid(color), 0.8), e, 0.015, { seg: 3, caps: false }); } });
}
