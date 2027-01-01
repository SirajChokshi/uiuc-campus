
import { BREEDS, KINDS, type Kind } from './species.ts';

export type V3 = [number, number, number];

export const BONE = { body: 0, head: 1, beak: 2, crest: 3, tail: 4, fold: 5, armR: 6, handR: 7, armL: 8, handL: 9, legR: 10, footR: 11, legL: 12, footL: 13 } as const;
export const BONES = 14;

export const J = {
  neck: [0, 0.16, -0.92] as V3,
  beak: [0, 0.2, -1.58] as V3,
  crest: [0, 0.58, -1.22] as V3,
  tail: [0, 0.1, 0.88] as V3,
  shoulder: [0.36, 0.25, -0.38] as V3,
  wrist: [1.4, 0.27, -0.42] as V3,
  hip: [0.24, -0.36, 0.2] as V3,
};
export const SHIN = 0.7, TIP = 3.0, TAIL = 1.15;

export const VERTEX = 12;
export interface Body { data: Float32Array; index: Uint16Array }

const SPINE: [number, number, number, number][] = [
  [1.08, 0.08, 0.04, 0.03], [0.95, 0.07, 0.2, 0.16], [0.7, 0.04, 0.36, 0.32], [0.38, 0, 0.49, 0.48], [0.02, -0.02, 0.56, 0.57],
  [-0.34, 0, 0.55, 0.57], [-0.62, 0.06, 0.47, 0.5], [-0.84, 0.14, 0.4, 0.43], [-0.98, 0.2, 0.37, 0.4],
  [-1.14, 0.25, 0.39, 0.41], [-1.3, 0.27, 0.39, 0.41], [-1.46, 0.26, 0.32, 0.34], [-1.58, 0.23, 0.2, 0.21], [-1.65, 0.21, 0.06, 0.06],
];

const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ss = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

function curve(keys: number[][], t: number) {
  const f = clamp(t) * (keys.length - 1), i = Math.min(keys.length - 2, Math.floor(f)), u = f - i;
  const a = keys[Math.max(0, i - 1)], b = keys[i], c = keys[i + 1], d = keys[Math.min(keys.length - 1, i + 2)];
  return b.map((_, k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u * u + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u * u * u));
}
function section(z: number) {
  let i = 0;
  while (i < SPINE.length - 2 && SPINE[i + 1][0] > z) i++;
  const a = SPINE[i], b = SPINE[i + 1], t = clamp((a[0] - z) / (a[0] - b[0]));
  return [mix(a[1], b[1], t), mix(a[2], b[2], t), mix(a[3], b[3], t)];
}

type Region = [number, number, number, number];
const R_BODY: Region = [0, 0, 0.5, 1], R_WING: Region = [0.5, 0, 0.5, 0.36], R_TAIL: Region = [0.5, 0.36, 0.25, 0.34], R_FOLD: Region = [0.75, 0.36, 0.25, 0.34];
const swatch = (i: number): Region => [0.5 + i * 0.125, 0.72, 0.125, 0.26];
const R_BEAK = swatch(0), R_LEG = swatch(1), R_EYE = swatch(2), R_CREST = swatch(3);
const PAD = 0.012;

interface Skin { a: number; b?: number; w?: number }
type At = (u: number, v: number) => V3;

class Builder {
  out: number[] = []; idx: number[] = [];
  sheet(nu: number, nv: number, at: At, region: Region, skin: (u: number, v: number, p: V3) => Skin, face: V3 | ((u: number, v: number) => V3), o: { mirror?: boolean; flat?: boolean; gloss?: number } = {}) {
    const base = this.out.length / VERTEX, e = 0.01, sx = o.mirror ? -1 : 1, P: V3[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv, p = at(u, v);
      const a0 = at(u > e ? u - e : u, v), a1 = at(u < 1 - e ? u + e : u, v), b0 = at(u, v > e ? v - e : v), b1 = at(u, v < 1 - e ? v + e : v);
      const t1 = [a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2]], t2 = [b1[0] - b0[0], b1[1] - b0[1], b1[2] - b0[2]];
      let n = [t1[1] * t2[2] - t1[2] * t2[1], t1[2] * t2[0] - t1[0] * t2[2], t1[0] * t2[1] - t1[1] * t2[0]];
      const f = typeof face === 'function' ? face(u, v) : face, out = o.flat ? f : [p[0] - f[0], p[1] - f[1], p[2] - f[2]];
      let l = Math.hypot(n[0], n[1], n[2]);
      if (l < 1e-9) { n = [...out]; l = Math.hypot(n[0], n[1], n[2]) || 1; }
      const s = (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] < 0 ? -1 : 1) / l;
      const k = skin(u, v, p);
      this.out.push(p[0] * sx, p[1], p[2], n[0] * s * sx, n[1] * s, n[2] * s,
        region[0] + PAD + u * (region[2] - 2 * PAD), region[1] + PAD + v * (region[3] - 2 * PAD), k.a, k.b ?? k.a, k.w ?? 0, o.gloss ?? 0);
      P.push(p);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
      for (const [x, y, z] of [[a, b, c], [b, d, c]]) {
        const A = P[x], B = P[y], C = P[z], ux = (B[0] - A[0]) * sx, uy = B[1] - A[1], uz = B[2] - A[2], vx = (C[0] - A[0]) * sx, vy = C[1] - A[1], vz = C[2] - A[2];
        const D = this.out, nsum = (q: number) => D[(base + x) * VERTEX + 3 + q] + D[(base + y) * VERTEX + 3 + q] + D[(base + z) * VERTEX + 3 + q];
        const facing = (uy * vz - uz * vy) * nsum(0) + (uz * vx - ux * vz) * nsum(1) + (ux * vy - uy * vx) * nsum(2);
        if (facing >= 0) this.idx.push(base + x, base + y, base + z); else this.idx.push(base + x, base + z, base + y);
      }
    }
  }
}

const around = (u: number) => u * Math.PI;
const EYE: V3 = [0.335, 0.32, -1.36];

export function buildBody(fine = true): Body {
  const m = new Builder(), n = (k: number) => (fine ? k : Math.max(2, Math.round(k * 0.5)));
  const one = (a: number) => (): Skin => ({ a });

  const keys = (t: number) => curve(SPINE, t);
  for (const mirror of [false, true]) {
    m.sheet(n(8), n(22), (u, t) => { const [z, y, w, h] = keys(t), a = around(u); return [Math.sin(a) * Math.max(0.02, w), y - Math.cos(a) * Math.max(0.02, h), z]; },
      R_BODY, (_u, _t, p) => ({ a: BONE.body, b: BONE.head, w: ss(-0.72, -1.08, p[2]) }), (_u, t) => { const k = keys(t); return [0, k[1], clamp(k[0], -1.4, 0.8)]; }, { mirror });
  }

  const beak: At = (u, t) => { const a = u * Math.PI * 2, r = Math.pow(1 - t, 0.8) + 0.02; return [Math.cos(a) * 0.1 * r, J.beak[1] + Math.sin(a) * 0.11 * r + 0.03 * Math.sin(t * 3) - t * 0.05, J.beak[2] + 0.1 - t * 0.46]; };
  m.sheet(n(8), n(4), beak, R_BEAK, one(BONE.beak), (_u, t) => [0, J.beak[1], J.beak[2] - t * 0.4], { gloss: 0.4 });

  m.sheet(n(6), n(3), (u, t) => { const a = u * Math.PI * 2, r = (1 - t) * 0.9 + 0.04; return [Math.cos(a) * 0.2 * r, J.crest[1] - 0.12 + t * 0.55, J.crest[2] + Math.sin(a) * 0.3 * r + t * t * 0.3 + t * 0.1]; },
    R_CREST, one(BONE.crest), (_u, t) => [0, J.crest[1] - 0.12 + t * 0.5, J.crest[2] + t * 0.3]);

  const ball = (c: V3, r: number): At => (u, v) => { const a = v * Math.PI * 2, b = (u * 0.98 + 0.01) * Math.PI; return [c[0] + Math.cos(b) * r, c[1] + Math.sin(b) * Math.cos(a) * r, c[2] + Math.sin(b) * Math.sin(a) * r]; };

  for (const mirror of [false, true]) {
    const arm = mirror ? BONE.armL : BONE.armR, hand = mirror ? BONE.handL : BONE.handR, leg = mirror ? BONE.legL : BONE.legR, foot = mirror ? BONE.footL : BONE.footR;
    if (fine) { const c: V3 = [EYE[0] - 0.03, EYE[1], EYE[2]]; m.sheet(4, 8, ball(c, 0.058), R_EYE, one(BONE.head), c, { mirror, gloss: 1 }); }

    m.sheet(n(5), n(10), (u, t) => {
      const z = mix(-0.6, 1.35, t), [y, w, h] = section(Math.min(z, 0.75)), grow = Math.sin(Math.min(1, 0.12 + t * 2.6) * Math.PI / 2), taper = 1 - ss(0.35, 1.02, t);
      const span = 0.75 * grow * (0.12 + 0.88 * taper), a = 1.95 + (u - 0.5) * 2 * span * 0.85 - t * 0.25;
      const out = mix(0.9, 1.1, Math.sin(u * Math.PI)), k = Math.max(0, z - 0.75);
      return [Math.sin(a) * w * out * (1 - k * 1.1), y - Math.cos(a) * h * out * (1 - k * 0.6) + k * 0.22, z];
    }, R_FOLD, one(BONE.fold), [0, -0.05, 0.2], { mirror });

    m.sheet(n(10), n(4), (u, v) => {
      const [lead, chord] = wingAt(u), x = mix(J.shoulder[0] - 0.1, TIP, u);
      return [x, J.shoulder[1] + Math.sin(v * Math.PI * 0.9) * 0.09 * (1 - u * 0.7) + (u < 0.45 ? (u / 0.45) * 0.02 : 0.02), lead + v * chord];
    }, R_WING, (_u, _v, p) => ({ a: arm, b: hand, w: ss(J.wrist[0] - 0.2, J.wrist[0] + 0.2, p[0]) }), [0, 1, 0], { mirror, flat: true });

    m.sheet(n(3), n(4), (u, t) => [-0.02 + u * mix(0.14, 0.3, Math.pow(t, 0.7)), J.tail[1] + 0.05 * (1 - u) * (1 - t * 0.5), J.tail[2] - 0.12 + t * (TAIL + 0.12) * (1 - u * u * 0.08)],
      R_TAIL, one(BONE.tail), [0, 1, 0], { mirror, flat: true });

    const [hx, hy, hz] = J.hip;
    m.sheet(n(5), 1, (u, t) => { const a = u * Math.PI * 2, r = mix(0.05, 0.035, t); return [hx + Math.cos(a) * r, hy + 0.12 - t * (SHIN + 0.12), hz + Math.sin(a) * r]; },
      R_LEG, one(leg), (_u, t) => [hx, hy - t * SHIN, hz], { mirror });
    for (const [ang, len] of fine ? [[-0.5, 0.26], [0, 0.32], [0.5, 0.26], [Math.PI, 0.18]] : [[0, 0.3], [Math.PI, 0.18]]) {
      const dx = Math.sin(ang) * len, dz = -Math.cos(ang) * len;
      m.sheet(1, 2, (u, t) => { const s = (u - 0.5) * mix(0.07, 0.02, t), l = Math.hypot(dx, dz); return [hx + dx * t - (dz / l) * s, hy - SHIN + 0.04 - Math.sqrt(t) * 0.03, hz + dz * t + (dx / l) * s]; },
        R_LEG, one(foot), [0, 1, 0], { mirror, flat: true });
    }
  }
  return { data: new Float32Array(m.out), index: new Uint16Array(m.idx) };
}

function wingAt(u: number): [number, number] {
  const k = Math.max(0, (u - 0.42) / 0.58), lead = -0.62 - 0.1 * Math.min(1, u / 0.42) + k * k * 0.6;
  const chord = u < 0.42 ? 1.2 - u * 0.3 : 1.074 * Math.max(0.2, Math.pow(1 - k * k * 0.98, 0.6));
  return [lead, chord];
}

type C = [number, number, number];
const rgb = (h: number): C => [(h >> 16) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];
const tint = (a: C, b: C, t: number): C => (t <= 0 ? a : t >= 1 ? b : [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]);
const dim = (a: C, k: number): C => [a[0] * k, a[1] * k, a[2] * k];
const hash = (x: number, y: number) => { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function noise(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y), u = ss(0, 1, x - i), v = ss(0, 1, y - j);
  return mix(mix(hash(i, j), hash(i + 1, j), u), mix(hash(i, j + 1), hash(i + 1, j + 1), u), v);
}

interface Spot { x: number; y: number; z: number; up: number; eye: number }
interface Coat {
  body(s: Spot): C;
  covert: C; flight: C; edge: C; mark?(u: number, v: number, c: C): C;
  fold?(u: number, t: number, c: C): C;
  tail: C; tailMark?(u: number, t: number, c: C): C;
  beak: C; leg: C; eye: C; crest?: C;
  streak?: number;
}
const palette = new Map<number, C>();
const K = (h: number) => { let c = palette.get(h); if (!c) palette.set(h, (c = rgb(h))); return c; };
const back = (s: Spot, lo: C, hi: C, at = 0.1) => tint(lo, hi, ss(at - 0.15, at + 0.15, s.up));
const band = (v: number, a: number, b: number, e = 0.03) => ss(a - e, a + e, v) * (1 - ss(b - e, b + e, v));

const COATS: Record<Kind, Coat> = {
  robin: {
    body(s) {
      let c = back(s, K(0xb0602e), K(0x5c544c), 0.12);
      c = tint(c, K(0xcfc8bc), ss(0.45, 0.62, s.z) * ss(0.1, -0.2, s.up));
      c = tint(c, K(0x34302d), ss(-0.82, -0.98, s.z));
      c = tint(c, K(0xc8c0b4), ss(-0.55, -0.8, s.up) * ss(-0.95, -1.05, s.z) * (0.4 + 0.6 * ss(0.3, 0.7, noise(s.x * 40, s.z * 8))));
      return tint(c, K(0xd8d2c8), band(s.eye, 0.065, 0.09, 0.012) * 0.7 * ss(0.04, 0.06, Math.abs(s.y - EYE[1])));
    },
    covert: K(0x58504a), flight: K(0x3e3833), edge: K(0x7a7066), tail: K(0x38332f), tailMark: (u, t, c) => tint(c, K(0xbab4aa), ss(0.9, 1, t) * ss(0.6, 0.8, u)),
    beak: K(0xc49a2c), leg: K(0x6e5446), eye: K(0x120c0a),
  },
  cardinal: {
    body(s) {
      const c = back(s, K(0xa8281c), K(0x84261e));
      const face = Math.max(ss(-1.48, -1.53, s.z), ss(0.05, -0.05, s.y - 0.17 + Math.max(0, s.z + 1.42) * 0.9) * ss(-1.1, -1.22, s.z));
      return tint(c, K(0x1a1414), Math.max(face, ss(0.14, 0.1, s.eye) * ss(-1.3, -1.4, s.z)));
    },
    covert: K(0x8e2a20), flight: K(0x6a2a22), edge: K(0xa83a2c), tail: K(0x8c2a20), beak: K(0xd0602c), leg: K(0x8a6258), eye: K(0x100a08), crest: K(0xaa2a1e),
  },
  sparrow: {
    streak: 0.5,
    body(s) {
      let c = back(s, K(0xa69e92), K(0x7c5636), 0.2);
      c = tint(c, K(0x6e665e), ss(0.55, 0.8, s.z) * ss(0, 0.3, s.up));
      const head = ss(-0.85, -1.0, s.z);
      let h = tint(K(0xb8b2a8), K(0x6a6662), ss(0.68, 0.8, s.up));
      h = tint(h, K(0x6e3c22), band(s.y, 0.24, 0.44, 0.04) * ss(-1.4, -1.3, s.z) * ss(0.2, 0.4, s.up + 0.1));
      h = tint(h, K(0x1c1816), Math.max(ss(-0.7, -0.85, s.up), ss(0.12, 0.09, s.eye) * ss(-1.34, -1.4, s.z)));
      c = tint(c, h, head);
      return tint(c, K(0x221c1a), ss(-0.72, -0.88, s.up) * band(s.z, -1.0, -0.72, 0.08));
    },
    covert: K(0x7a5232), flight: K(0x3c2c20), edge: K(0xa07c58), mark: (u, v, c) => tint(c, K(0xcfc6b6), band(v, 0.3, 0.37, 0.015) * ss(0.55, 0.4, u)),
    fold: (_u, t, c) => tint(c, K(0xcfc6b6), band(t, 0.3, 0.35, 0.015)), tail: K(0x54443a), beak: K(0x3a3430), leg: K(0x8e6c5c), eye: K(0x120c0a),
  },
  jay: {
    body(s) {
      let c = back(s, K(0xc4c3c0), K(0x4c6c9c), -0.05);
      c = tint(c, K(0xd0cfcb), ss(-1.05, -1.15, s.z) * ss(0.45, 0.3, s.up));
      const ring = s.z + (s.up + 0.2) * 0.12;
      return tint(c, K(0x16181c), Math.max(band(ring, -1.02, -0.94, 0.02) * ss(0.9, 0.6, s.up), ss(-1.52, -1.56, s.z), band(s.eye, 0.05, 0.1, 0.02) * 0.7 * ss(-1.34, -1.4, s.z)));
    },
    covert: K(0x5878a8), flight: K(0x36589a), edge: K(0x7894c0),
    mark: (u, v, c) => tint(tint(c, K(0x14161c), (Math.sin(v * 34) > 0.6 ? 0.8 : 0) * band(v, 0.25, 0.8) * ss(0.75, 0.6, u)), K(0xd8dade), ss(0.86, 0.92, v) * band(u, 0.1, 0.55)),
    fold: (u, t, c) => tint(tint(c, K(0x14161c), (Math.sin(t * 70) > 0.6 ? 0.75 : 0) * band(t, 0.4, 0.65)), K(0xd8dade), band(t, 0.68, 0.73, 0.015) * ss(0.8, 0.6, u)),
    tail: K(0x3c5c98), tailMark: (u, t, c) => tint(tint(c, K(0x14161c), Math.sin(t * 50) > 0.6 ? 0.75 : 0), K(0xd8dade), ss(0.86, 0.92, t) * ss(0.3, 0.5, u)),
    beak: K(0x1e1e20), leg: K(0x2e2c2c), eye: K(0x0c0c0e), crest: K(0x5876a4),
  },
  crow: {
    body: (s) => back(s, K(0x1c1c20), K(0x22252c)),
    covert: K(0x23262d), flight: K(0x1a1b20), edge: K(0x30343e), tail: K(0x1c1d22), beak: K(0x1a1a1c), leg: K(0x1e1d1e), eye: K(0x080808),
  },
  pigeon: {
    body(s) {
      let c = back(s, K(0x6c727e), K(0x8a909c));
      c = tint(c, K(0xb4b6ba), band(s.z, 0.62, 0.85, 0.05) * ss(0.3, 0.6, s.up));
      c = tint(c, K(0x4e5460), ss(-0.5, -0.75, s.z));
      const sheen = band(s.z, -1.12, -0.72, 0.08);
      return tint(c, tint(K(0x3c6a52), K(0x6a4468), ss(-0.98, -0.82, s.z)), sheen * 0.55 * ss(0.7, 0.2, Math.abs(s.up)));
    },
    covert: K(0x9096a2), flight: K(0x6a6e78), edge: K(0xa0a4ae),
    mark: (u, v, c) => tint(tint(c, K(0x34363c), ss(0.5, 0.9, u) * ss(0.2, 0.8, v)), K(0x26282c), Math.max(band(v, 0.5, 0.6, 0.02), band(v, 0.86, 1.1, 0.02)) * ss(0.55, 0.45, u)),
    fold: (u, t, c) => tint(tint(c, K(0x9096a2), ss(0.75, 0.7, t)), K(0x2a2c30), Math.max(band(t + u * 0.1, 0.6, 0.66, 0.012), band(t + u * 0.1, 0.72, 0.78, 0.012))),
    tail: K(0x767a84), tailMark: (_u, t, c) => tint(c, K(0x2a2c30), band(t, 0.76, 0.95, 0.02)),
    beak: K(0x4a4648), leg: K(0xa85a5a), eye: K(0xb0601c),
  },
};

export const COLS = 4, ROWS = 2;
export interface Atlas { w: number; h: number; data: Uint8Array; levels: { data: Uint8Array; width: number; height: number }[] }

export function painter(a: Atlas) {
  const { w, h, data: d } = a, N = w / COLS, jobs: (() => void)[] = [];
  const along = Array.from({ length: N }, (_, i) => i);
  const local = (px: number, o: number, s: number) => clamp(((px + 0.5) / N - o - PAD) / (s - 2 * PAD));
  const rows = along.map((j) => { const t = local(j, R_BODY[1], R_BODY[3]); return { t, k: curve(SPINE, t) }; });
  for (const [n, kind] of KINDS.entries()) {
    const coat = COATS[kind], ox = (n % COLS) * N, oy = Math.floor(n / COLS) * N, fingers = BREEDS[kind].fingers;
    const put = (i: number, j: number, c: C, a = 1) => {
      const o = ((oy + j) * w + ox + i) * 4;
      for (let q = 0; q < 3; q++) d[o + q] = clamp(c[q]) * 255;
      d[o + 3] = clamp(a) * 255;
    };
    const each = ([x, y, rw, rh]: Region, f: (u: number, v: number, i: number, j: number) => void) => {
      for (let j = Math.floor(y * N); j < Math.min(N, Math.ceil((y + rh) * N)); j++) jobs.push(() => { for (let i = Math.floor(x * N); i < Math.ceil((x + rw) * N); i++) f(local(i, x, rw), local(j, y, rh), i, j); });
    };
    each(R_BODY, (u, t, i, j) => {
      const [z, y, hw, hh] = rows[j].k, a = around(u), up = -Math.cos(a);
      const size = mix(16, 26, ss(0.5, 0.7, t)), r = t * 2.7 * size, q = u * 1.7 * size * 0.8, row = Math.floor(r), col = Math.floor(q + (row & 1) * 0.5);
      const fr = r - row, fq = q + (row & 1) * 0.5 - col - 0.5, lip = ss(0.5, 0, fr - fq * fq * 1.2) * 0.09, grain = (hash(row, col + n * 50) - 0.5) * 0.07;
      const wob = (noise(u * 30, t * 60) - 0.5) * 0.06;
      const p = { x: Math.sin(a) * hw, y: y + up * hh + wob, z: z + wob, up: up + wob, eye: 0 };
      p.eye = Math.hypot(p.x - EYE[0], p.y - EYE[1], p.z - EYE[2]);
      let c = dim(coat.body(p), 1.04 - lip + grain);
      if (coat.streak && up > 0.35 && z > -0.7 && z < 0.6) c = dim(c, 1 - coat.streak * ss(0.45, 0.65, noise(u * 36, t * 22)));
      put(i, j, dim(c, 0.72 + 0.28 * ss(-1, -0.3, up)));
    });
    const flight = (u: number, v: number, count: number, i: number, j: number, cut: boolean) => {
      const f = u * count + v * 0.6, id = Math.floor(f), s = f - id - 0.5;
      let c = coat.flight;
      if (v > 0.42) c = tint(dim(c, 0.85 + 0.25 * hash(id, n)), coat.edge, ss(0.2, 0.5, Math.abs(s)) * 0.45);
      const rr = v * 9, cr = Math.floor(rr), cq = u * count * 1.3 + (cr & 1) * 0.5;
      c = tint(c, dim(coat.covert, 0.9 + 0.16 * hash(Math.floor(cq), cr) + 0.12 * (1 - (rr - cr))), ss(0.5, 0.44, v + Math.abs((cq % 1) - 0.5) * 0.1));
      if (coat.mark) c = coat.mark(u, v, c);
      const gap = cut ? ss(0.55, 0.8, u) * fingers * ss(0.4, 1, v) : 0, end = 1 - (s * s) * 0.35 * (cut ? 0.6 + fingers : 0);
      put(i, j, c, cut ? ss(0.52, 0.46, Math.abs(s) + gap * 0.22 + (v > end ? 1 : 0) - 0.04) : 1);
    };
    each(R_WING, (u, v, i, j) => flight(u, v, 15, i, j, true));
    each(R_FOLD, (u, t, i, j) => {
      const f = u * 6 + t * 1.5, id = Math.floor(f), s = f - id - 0.5, long = ss(0.4, 0.55, t + (0.5 - u) * 0.5);
      const r = t * 14, col = Math.floor(u * 7 + (Math.floor(r) & 1) * 0.5);
      let c = tint(dim(coat.covert, 0.92 + 0.12 * hash(col, Math.floor(r)) + 0.1 * (r % 1)), tint(dim(coat.flight, 0.88 + 0.22 * hash(id, n)), coat.edge, ss(0.2, 0.5, Math.abs(s)) * 0.5), long);
      if (coat.fold) c = coat.fold(u, t, c);
      put(i, j, c);
    });
    each(R_TAIL, (u, t, i, j) => {
      const f = u * 4.5 - 0.5, s = f - Math.round(f);
      let c = tint(coat.tail, coat.edge, ss(0.25, 0.5, Math.abs(s)) * 0.35);
      if (coat.tailMark) c = coat.tailMark(u, t, c);
      put(i, j, c, t < 0.98 - s * s * 0.25 ? 1 : 0);
    });
    each(R_BEAK, (u, t, i, j) => put(i, j, dim(coat.beak, (1.05 - t * 0.25) * (Math.abs(u - 0.5) < 0.04 || u < 0.04 ? 0.6 : 1))));
    each(R_LEG, (_u, t, i, j) => put(i, j, dim(coat.leg, 0.9 + 0.15 * Math.sin(t * 60))));
    each(R_EYE, (u, _v, i, j) => put(i, j, tint(K(0x050505), coat.eye, ss(0.12, 0.16, u))));
    each(R_CREST, (u, t, i, j) => put(i, j, dim(coat.crest ?? coat.covert, 0.85 + 0.25 * noise(u * 20, t * 4))));
  }
  let next = 0;
  return (ms = Infinity) => {
    const until = performance.now() + ms;
    while (next < jobs.length) {
      jobs[next++]();
      if (performance.now() > until || (next === jobs.length && ms < Infinity)) return false;
    }
    mips(a.levels);
    return true;
  };
}
export function blankAtlas(N = 256): Atlas {
  const levels: Atlas['levels'] = [];
  for (let w = N * COLS, h = N * ROWS; ; w = Math.max(1, w >> 1), h = Math.max(1, h >> 1)) {
    levels.push({ data: new Uint8Array(w * h * 4).fill(255), width: w, height: h });
    if (w === 1 && h === 1) break;
  }
  return { w: levels[0].width, h: levels[0].height, data: levels[0].data, levels };
}

function mips(levels: Atlas['levels']) {
  for (let i = 1; i < levels.length; i++) {
    const { data: src, width: w, height: h } = levels[i - 1], { data: out, width: W, height: H } = levels[i];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const x0 = Math.min(w - 1, x * 2), x1 = Math.min(w - 1, x * 2 + 1), y0 = Math.min(h - 1, y * 2) * w, y1 = Math.min(h - 1, y * 2 + 1) * w;
      for (let c = 0; c < 4; c++) {
        const v = (src[(y0 + x0) * 4 + c] + src[(y0 + x1) * 4 + c] + src[(y1 + x0) * 4 + c] + src[(y1 + x1) * 4 + c] + 2) >> 2;
        out[(y * W + x) * 4 + c] = c === 3 ? Math.min(255, v * 1.08) : v;
      }
    }
  }
}
