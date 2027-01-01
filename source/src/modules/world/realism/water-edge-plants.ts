import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { rng } from '../util.ts';
import { SPECIES, SPECIES_COUNT } from './water-edge-beds.ts';

type N = any;
const T: N = TSL;
const { float, vec2, vec3, vec4, mix, smoothstep, saturate, dot, sin, cos, fract, abs, normalize } = T;
type V3 = [number, number, number];

const PART = { leaf: 0, stem: 1, head: 2, plume: 3, bloom: 4, dry: 5 };

class Grower {
  pos: number[] = []; nor: number[] = []; leaf: number[] = []; idx: number[] = [];
  R: () => number; fine: boolean;
  constructor(seed: number, fine: boolean) { this.R = rng(seed); this.fine = fine; }
  r(a: number, b: number) { return a + (b - a) * this.R(); }
  v(p: V3, n: V3, t: number, seed: number, part: number, u = 0) {
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0] / l, n[1] / l, n[2] / l);
    this.leaf.push(t, seed, part + (u * 0.5 + 0.5) * 0.8);
    return this.pos.length / 3 - 1;
  }

  strip(at: (t: number) => V3, wide: (t: number) => number, side: V3, segs: number, seed: number, part: number, o: { twist?: number; t0?: number; t1?: number; blunt?: boolean } = {}) {
    const { twist = 0, t0 = 0, t1 = 1, blunt = false } = o;
    let prev = -1;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs, p = at(t), tt = t0 + (t1 - t0) * t;
      const c = Math.cos(twist * t), sn = Math.sin(twist * t);
      const sx = side[0] * c + side[2] * sn, sz = side[2] * c - side[0] * sn, sy = side[1];
      const l = Math.hypot(p[0], p[2]) || 1, ox = (p[0] / l) * 0.7, oz = (p[2] / l) * 0.7;
      const tip = s === segs && !blunt, w = wide(t) / 2;
      const i = this.pos.length / 3;
      if (tip) this.v(p, [ox, 0.9, oz], tt, seed, part, 0);
      else for (const d of [-1, 1]) this.v([p[0] + sx * w * d, p[1] + sy * w * d, p[2] + sz * w * d], [ox + sx * d * 0.45, 0.75, oz + sz * d * 0.45], tt, seed, part, d);
      if (prev >= 0) { this.idx.push(prev, prev + 1, i); if (!tip) this.idx.push(prev + 1, i + 1, i); }
      prev = i;
    }
  }

  blade(x: number, z: number, a: number, h: number, lean: number, w: number, seed: number, part = PART.leaf, segs = this.fine ? 4 : 2, shape = (t: number) => 1 - t * t * 0.9) {
    const ca = Math.cos(a), sa = Math.sin(a), wob = this.r(-0.12, 0.12) * h;
    const at = (t: number): V3 => {
      const out = lean * h * t * t, y = h * (t - Math.min(lean, 1.2) * 0.42 * t * t * t), sw = wob * t * t;
      return [x + ca * out - sa * sw, y, z + sa * out + ca * sw];
    };
    this.strip(at, (t) => w * shape(t), [-sa, 0, ca], segs, seed, part, { twist: this.r(-1.4, 1.4) });
    return at;
  }

  stalk(at: (t: number) => V3, w: number, seed: number, part = PART.stem, segs = this.fine ? 2 : 1) {
    this.strip(at, (t) => w * (1 - t * 0.4), [1, 0, 0], segs, seed, part, { blunt: true });
    if (this.fine) this.strip(at, (t) => w * (1 - t * 0.4), [0, 0, 1], segs, seed, part, { blunt: true });
  }

  solid(a: V3, b: V3, r: number, prof: number[][], sides: number, seed: number, part: number) {
    const i0 = this.pos.length / 3;
    prof.forEach(([t, k], j) => {
      for (let s = 0; s < sides; s++) {
        const an = (s / sides) * Math.PI * 2, rr = r * k;
        const c: V3 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
        this.v([c[0] + Math.cos(an) * rr, c[1], c[2] + Math.sin(an) * rr], [Math.cos(an), 0.35 + (t - 0.5) * 0.8, Math.sin(an)], 1, seed, part, t * 2 - 1);
        if (j) { const p = i0 + (j - 1) * sides + s, q = i0 + (j - 1) * sides + ((s + 1) % sides); this.idx.push(p, q, p + sides, q, q + sides, p + sides); }
      }
    });
  }

  plume(base: V3, a: number, len: number, spread: number, n: number, seed: number, part = PART.plume) {
    const ca = Math.cos(a), sa = Math.sin(a);
    const axis = (t: number): V3 => [base[0] + ca * len * 0.45 * t * t, base[1] + len * (t - 0.25 * t * t), base[2] + sa * len * 0.45 * t * t];
    if (!this.fine) {
      this.strip(axis, (t) => spread * 1.5 * Math.sin(Math.PI * (0.15 + t * 0.8)), [-sa, 0, ca], 2, seed, part, { t0: 1, t1: 1 });
      return;
    }
    this.stalk(axis, 0.01, seed, PART.stem, 1);
    for (let i = 0; i < n; i++) {
      const t = (i / n) * 0.85, o = axis(t), an = a + this.r(-2.2, 2.2), l = spread * (1.25 - t * 0.8) * this.r(0.8, 1.3);
      const dx = Math.cos(an), dz = Math.sin(an), up = len * this.r(0.2, 0.38);
      const tip: V3 = [o[0] + dx * l + ca * l * 0.6, o[1] + up, o[2] + dz * l + sa * l * 0.6];
      const m: V3 = [(o[0] + tip[0]) / 2, (o[1] + tip[1]) / 2 + up * 0.15, (o[2] + tip[2]) / 2], w = 0.008 + l * 0.1;
      const nn: V3 = [dx * 0.6, 0.8, dz * 0.6], sd = seed;
      const i0 = this.v(o, nn, 1, sd, part, -1);
      this.v([m[0] - dz * w, m[1], m[2] + dx * w], nn, 1, sd, part, 0);
      this.v([m[0] + dz * w, m[1], m[2] - dx * w], nn, 1, sd, part, 0);
      this.v(tip, nn, 1, sd, part, 1);
      this.idx.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2);
    }
  }

  flower(c: V3, r: number, n: number, seed: number) {
    for (let i = 0; i < n; i++) {
      const an = (i / n) * Math.PI * 2 + seed * 6, dx = Math.cos(an), dz = Math.sin(an), rise = i % 2 ? 0.7 : -0.35;
      const nn: V3 = [dx * 0.4, 1, dz * 0.4], w = r * 0.45;
      const i0 = this.v(c, nn, 1, seed, PART.bloom, -1);
      this.v([c[0] + dx * r * 0.6 - dz * w, c[1] + r * rise * 0.7, c[2] + dz * r * 0.6 + dx * w], nn, 1, seed, PART.bloom, 0);
      this.v([c[0] + dx * r * 0.6 + dz * w, c[1] + r * rise * 0.7, c[2] + dz * r * 0.6 - dx * w], nn, 1, seed, PART.bloom, 0);
      this.v([c[0] + dx * r, c[1] + r * rise, c[2] + dz * r], nn, 1, seed, PART.bloom, 1);
      this.idx.push(i0, i0 + 1, i0 + 2, i0 + 1, i0 + 3, i0 + 2);
    }
  }

  done() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('leaf', new THREE.Float32BufferAttribute(this.leaf, 3));
    g.setIndex(this.idx);
    return g;
  }
}

const around = (g: Grower, r: number): [number, number, number] => { const a = g.r(0, 6.283), d = r * Math.sqrt(g.R()); return [Math.cos(a) * d, Math.sin(a) * d, a]; };
const upright = (x: number, z: number, a: number, h: number, lean: number) => (t: number): V3 => [x + Math.cos(a) * lean * h * t * t, h * t, z + Math.sin(a) * lean * h * t * t];

function reed(g: Grower) {
  const n = g.fine ? 5 : 4;
  for (let i = 0; i < n; i++) {
    const [x, z, a] = around(g, 0.32), h = g.r(0.9, 1.4), s = g.R(), at = upright(x, z, a, h, g.r(0.05, 0.2));
    g.stalk(at, g.fine ? 0.018 : 0.04, s, PART.stem, 1);
    const leaves = g.fine ? 4 : 2;
    for (let k = 0; k < leaves; k++) {
      const t = 0.3 + (k / leaves) * 0.5 + g.r(0, 0.08), o = at(t), an = (k % 2 ? a : a + 2.6) + g.r(-0.7, 0.7), l = g.r(0.35, 0.55);
      const ca = Math.cos(an), sa = Math.sin(an);
      g.strip((u) => [o[0] + ca * l * u * 0.85, o[1] + l * (0.75 * u - 0.6 * u * u), o[2] + sa * l * u * 0.85], (u) => (g.fine ? 0.05 : 0.1) * (0.6 + 1.6 * u * (1 - u)), [-sa, 0.3, ca], g.fine ? 2 : 1, s, PART.leaf, { t0: t, t1: t + 0.15, twist: g.r(-1, 1) });
    }
    if (i % 3 === 0) g.plume(at(1), a * 0.3, g.r(0.2, 0.26), 0.05, 8, s);
  }
  for (let i = 0; i < (g.fine ? 10 : 4); i++) { const [x, z, a] = around(g, 0.28); g.blade(x, z, a, g.r(0.6, 1.1), g.r(0.3, 0.7), g.fine ? 0.035 : 0.08, g.R(), i === 0 ? PART.dry : PART.leaf, g.fine ? 3 : 1); }
}

function cattail(g: Grower) {
  const n = g.fine ? 20 : 5;
  for (let i = 0; i < n; i++) {
    const [x, z, a] = around(g, 0.3), dry = i % 6 === 5;
    g.blade(x, z, a, g.r(0.9, 1.6) * (dry ? 0.8 : 1), dry ? g.r(0.6, 1.0) : g.r(0.12, 0.5), g.fine ? 0.042 : 0.1, g.R(), dry ? PART.dry : PART.leaf, g.fine ? 3 : 2, (t) => 1 - t * 0.6);
  }
  for (let i = 0; i < (g.fine ? 3 : 2); i++) {
    const [x, z] = around(g, 0.22), h = g.r(1.1, 1.5), s = g.R(), len = g.r(0.14, 0.2);
    const at = (t: number): V3 => [x, h * t, z];
    if (g.fine) g.stalk(at, 0.012, s, PART.stem, 1); else g.strip(at, () => 0.03, [0.7, 0, 0.7], 1, s, PART.stem, { blunt: true });
    g.solid([x, h - len, z], [x, h, z], g.fine ? 0.017 : 0.024, g.fine ? [[0, 0.6], [0.1, 1], [0.9, 1], [1, 0.6]] : [[0, 1], [1, 0.9]], g.fine ? 4 : 3, s, PART.head);
    if (g.fine) g.strip((t) => [x, h + t * 0.08, z], () => 0.008, [0.7, 0, 0.7], 1, s, PART.dry, { t0: 1, t1: 1 });
  }
}

function sedge(g: Grower) {
  const n = g.fine ? 30 : 10;
  for (let i = 0; i < n; i++) {
    const [x, z, a] = around(g, 0.14), outer = i / n;
    g.blade(x, z, a + g.r(-0.5, 0.5), g.r(0.4, 0.75) * (1 - outer * 0.3), 0.25 + outer * 0.8 + g.r(0, 0.3), g.fine ? 0.026 : 0.07, g.R(), i % 9 === 4 ? PART.dry : PART.leaf, g.fine ? 3 : 2);
  }
  if (g.fine) for (let i = 0; i < 3; i++) {
    const [x, z, a] = around(g, 0.1), s = g.R(), at = g.blade(x, z, a, g.r(0.6, 0.8), 0.4, 0.01, s, PART.stem, 2, () => 1);
    const c = at(1);
    g.solid([c[0], c[1] - 0.01, c[2]], [c[0] + Math.cos(a) * 0.03, c[1] - 0.07, c[2] + Math.sin(a) * 0.03], 0.009, [[0, 1], [1, 0.4]], 3, s, PART.plume);
  }
}

function rush(g: Grower) {
  const n = g.fine ? 30 : 10;
  for (let i = 0; i < n; i++) {
    const [x, z, a] = around(g, 0.28), s = g.R(), h = g.r(0.8, 1.5);
    const at = g.blade(x, z, a, h, g.r(0.04, 0.28), g.fine ? 0.022 : 0.055, s, i % 8 === 3 ? PART.dry : PART.leaf, 2, (t) => 1 - t * 0.5);
    if (g.fine && i % 6 === 0) {
      const c = at(0.93);
      for (let k = 0; k < 3; k++) {
        const an = a + k * 2.1, e: V3 = [c[0] + Math.cos(an) * 0.05, c[1] - 0.03 - k * 0.01, c[2] + Math.sin(an) * 0.05];
        g.solid(c, e, 0.012, [[0.3, 1], [1.2, 0.3]], 3, s, PART.head);
      }
    }
  }
}

function iris(g: Grower) {
  const fans = g.fine ? 5 : 3;
  for (let f = 0; f < fans; f++) {
    const [x, z, a] = around(g, 0.2), m = g.fine ? 6 : 3;
    for (let i = 0; i < m; i++) {
      const k = (i / (m - 1)) * 2 - 1, an = a + (k < 0 ? Math.PI : 0) + g.r(-0.25, 0.25);
      const ca = Math.cos(an), sa = Math.sin(an), h = g.r(0.6, 0.85) * (1 - Math.abs(k) * 0.25), lean = 0.12 + Math.abs(k) * 0.6;
      g.strip((t) => [x + ca * lean * h * t * (0.4 + 0.6 * t), h * t * (1 - 0.35 * lean * t * t), z + sa * lean * h * t * (0.4 + 0.6 * t)],
        (t) => (g.fine ? 0.036 : 0.07) * (0.7 + 1.2 * t * (1 - t)), [ca, 0, sa], g.fine ? 3 : 2, g.R(), PART.leaf, { twist: g.r(-0.8, 0.8) });
    }
    if (f < 1 && g.fine) {
      const at = upright(x, z, a, g.r(0.7, 0.85), 0.12), s = g.R();
      g.stalk(at, 0.014, s, PART.stem, 1);
      g.flower(at(1), 0.06, 6, s);
    }
  }
}

function tussock(g: Grower, n: number, r: number, lo: number, hi: number) {
  for (let i = 0; i < n; i++) {
    const [x, z, a] = around(g, r), h = g.r(lo, hi);
    if (g.fine) g.blade(x, z, a, h, g.r(0.2, 0.7), 0.065, g.R(), i % 6 === 1 ? PART.dry : PART.leaf, 3, (t) => 1 - t * 0.8);
    else {
      const ca = Math.cos(a), sa = Math.sin(a), f = (i * 2.4) % 6.283, out = g.r(0.15, 0.5), w = g.r(0.13, 0.2);
      g.strip((t) => [x + ca * out * h * t, h * t, z + sa * out * h * t], () => w, [Math.cos(f), 0, Math.sin(f)], 1, g.R(), i % 7 === 2 ? PART.dry : PART.leaf, { t0: 0.3, t1: 0.9 });
    }
  }
}

function prairie(g: Grower) {
  tussock(g, g.fine ? 31 : 27, 1.0, 0.5, 1.0);
  for (let i = 0; i < (g.fine ? 3 : 2); i++) {
    const [x, z, a] = around(g, 0.5), h = g.r(1.0, 1.3), s = g.R(), at = upright(x, z, a, h, 0.15), c = at(1);
    if (g.fine) { g.stalk(at, 0.014, s, PART.stem, 1); g.solid([c[0], c[1] - 0.2, c[2]], c, 0.016, [[0, 1], [1, 0.4]], 3, s, PART.plume); }
    else g.strip(at, () => 0.06, [Math.cos(a), 0, Math.sin(a)], 1, s, PART.dry, { t0: 0.2, t1: 0.9 });
  }
}

function bloom(g: Grower) {
  tussock(g, g.fine ? 24 : 29, 0.9, 0.5, 0.9);
  if (g.fine) for (let i = 0; i < 6; i++) {
    const [x, z, a] = around(g, 0.6), h = g.r(0.75, 1.1), s = g.R(), at = upright(x, z, a, h, 0.1);
    g.strip(at, () => 0.014, [Math.cos(a), 0, Math.sin(a)], 1, s, PART.stem, { blunt: true });
    g.flower(at(1), 0.05, 4, s);
  }
}

const GROW: Record<number, (g: Grower) => void> = { [SPECIES.prairie]: prairie, [SPECIES.bloom]: bloom, [SPECIES.reed]: reed, [SPECIES.cattail]: cattail, [SPECIES.sedge]: sedge, [SPECIES.rush]: rush, [SPECIES.iris]: iris };

export function clumpShape(kind: number, fine: boolean) {
  const g = new Grower(900 + kind, fine);
  GROW[kind](g);
  return g.done();
}

interface Look { leaf: V3; leaf2: V3; head?: V3; plume?: V3; bloom?: V3; bloom2?: V3}
const STRAW: V3 = [0.2, 0.16, 0.085], BROWN: V3 = [0.14, 0.11, 0.07];
const LOOK: Record<number, Look> = {
  [SPECIES.reed]: { leaf: [0.07, 0.115, 0.035], leaf2: [0.11, 0.13, 0.045], plume: [0.22, 0.18, 0.14] },
  [SPECIES.cattail]: { leaf: [0.065, 0.11, 0.04], leaf2: [0.1, 0.125, 0.04], head: [0.06, 0.034, 0.02] },
  [SPECIES.sedge]: { leaf: [0.06, 0.115, 0.025], leaf2: [0.11, 0.14, 0.035], plume: [0.13, 0.12, 0.06] },
  [SPECIES.rush]: { leaf: [0.04, 0.085, 0.03], leaf2: [0.07, 0.1, 0.035], head: [0.12, 0.065, 0.03] },
  [SPECIES.iris]: { leaf: [0.065, 0.115, 0.045], leaf2: [0.09, 0.13, 0.05], bloom: [0.17, 0.13, 0.36], bloom2: [0.45, 0.34, 0.06] },
  [SPECIES.prairie]: { leaf: [0.1, 0.13, 0.04], leaf2: [0.15, 0.145, 0.055], plume: [0.24, 0.19, 0.11] },
  [SPECIES.bloom]: { leaf: [0.09, 0.13, 0.04], leaf2: [0.13, 0.14, 0.05], bloom: [0.5, 0.33, 0.04], bloom2: [0.3, 0.14, 0.36] },
};

function tones(K: Look, part: number, seed: number): [V3, V3] {
  const k = (c: V3, f: number): V3 => [c[0] * f, c[1] * f, c[2] * f];
  if (part === PART.leaf) return [K.leaf, K.leaf2];
  if (part === PART.stem) return [k(K.leaf, 0.85), k(K.leaf2, 0.85)];
  if (part === PART.dry) return [k(STRAW, 0.75), k(STRAW, 1.1)];
  if (part === PART.bloom) { const c = K.bloom ?? BROWN; return [c, K.bloom2 ?? c]; }
  const c = part === PART.head ? K.head ?? BROWN : k(K.plume ?? BROWN, 0.75 + seed * 0.45);
  return [c, c];
}

class LeafLight extends THREE.PhysicalLightingModel {
  override direct(input: N, builder: N) {
    super.direct(input, builder);
    const { lightDirection, lightColor, reflectedLight } = input;
    const back = saturate(dot(T.positionViewDirection, lightDirection.negate())).pow(3).mul(0.7).add(0.4);
    reflectedLight.directDiffuse.addAssign(lightColor.mul(T.diffuseColor.rgb).mul(vec3(1.1, 1.05, 0.55)).mul(back).mul(1 / Math.PI));
  }
}
class LeafMaterial extends THREE.MeshStandardNodeMaterial {
  override setupLightingModel() { return new LeafLight(); }
  override setupSpecular() { T.specularColor.assign(vec3(0.012)); T.specularColorBlended.assign(vec3(0.012)); T.specularF90.assign(0.12); }
}

const turn = (v: N, c: N, s: N) => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));

const TEXELS = 4, PER_ROW = 256;
const SPECIES_STEP = 256;

export function markSpecies(c: { data: Float32Array; count: number }, kind: number) { c.data[c.count * 8 - 1] += kind * SPECIES_STEP; }

export function clumpBatch(U: { time: N; wind: N; heading: N; noise: THREE.Texture }, grow: N, fine: boolean) {
  const shapes = Array.from({ length: SPECIES_COUNT }, (_, k) => clumpShape(k, fine));
  const most = shapes.reduce((a, b) => (b.index!.count > a.index!.count ? b : a)), corners = most.index!.count;
  const rows = Math.ceil(corners / PER_ROW), width = PER_ROW * TEXELS, data = new Float32Array(width * rows * SPECIES_COUNT * 4);
  shapes.forEach((g, kind) => {
    const P = g.attributes.position.array, Nn = g.attributes.normal.array, L = g.attributes.leaf.array, I = g.index!.array, K = LOOK[kind];
    for (let i = 0; i < corners; i++) {
      const o = (kind * rows * PER_ROW + i) * TEXELS * 4;
      if (i >= I.length) { data[o + 5] = 1; continue; }
      const v = I[i] * 3, t = L[v], seed = L[v + 1], part = Math.floor(L[v + 2]), [a, b] = tones(K, part, seed);
      const tip = part === PART.leaf ? Math.min(1, Math.max(0, (t - 0.75) / 0.25)) * 0.6 : 0;
      data.set([P[v], P[v + 1], P[v + 2], t, Nn[v], Nn[v + 1], Nn[v + 2], seed, a[0], a[1], a[2], L[v + 2], b[0], b[1], b[2], tip], o);
    }
  });
  const tex = new THREE.DataTexture(data, width, rows * SPECIES_COUNT, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = tex.magFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.needsUpdate = true;

  const pos = new Float32Array(corners * 3), slot = new Float32Array(corners * 2), MP = most.attributes.position.array;
  for (let i = 0; i < corners; i++) {
    for (let c = 0; c < 3; c++) pos[i * 3 + c] = MP[most.index!.array[i] * 3 + c];
    slot[i * 2] = (i % PER_ROW) * TEXELS; slot[i * 2 + 1] = Math.floor(i / PER_ROW);
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  shape.setAttribute('slot', new THREE.BufferAttribute(slot, 2));

  const m = new LeafMaterial({ roughness: 0.75, metalness: 0, side: THREE.DoubleSide });
  m.name = 'waterside.plant'; m.userData.weather = 'moving'; m.shadowSide = THREE.DoubleSide;
  m.addEventListener('dispose', () => tex.dispose());
  const iA = T.attribute('iA', 'vec4'), iB = T.attribute('iB', 'vec4'), S = T.attribute('slot', 'vec2');
  const kind = T.floor(iB.w.div(SPECIES_STEP)), seed = T.floor(iB.w.sub(kind.mul(SPECIES_STEP))).div(255);
  const row = T.int(S.y.add(kind.mul(rows)).add(0.5));
  const read = (i: number) => T.textureLoad(tex, T.ivec2(T.int(S.x.add(i + 0.5)), row));
  const A = read(0), B = read(1), C = read(2), D = read(3);
  const g = A.xyz, t = A.w, c = cos(iA.w), s = sin(iA.w);
  const h1 = fract(seed.mul(7.31).add(0.13)), h2 = fract(seed.mul(13.7).add(0.71));
  const own = fract(B.w.mul(5.17).add(seed.mul(3.91)));
  const tall = mix(0.85, 1.15, h1).mul(mix(0.88, 1.1, own)), wide = mix(0.9, 1.2, h2);
  const bent = vec3(g.x.mul(wide).add(g.y.mul(h2.sub(0.5)).mul(0.25)), g.y.mul(tall), g.z.mul(wide).add(g.y.mul(h1.sub(0.5)).mul(0.25)));
  const local = turn(bent.mul(iB.xyz).mul(grow), c, s);
  const ph = dot(iA.xz, vec2(0.21, 0.17)).add(B.w.mul(1.5));
  const sway = sin(U.time.mul(1.6).sub(ph)).mul(0.06).add(sin(U.time.mul(3.7).add(ph.mul(3))).mul(0.02)).add(0.06).mul(U.wind).mul(t.mul(t)).mul(local.y);
  m.positionNode = iA.xyz.add(local).add(vec3(U.heading.x.mul(sway), 0, U.heading.y.mul(sway)));

  const part = T.floor(C.w), is = (k: number) => T.step(abs(part.sub(k)), 0.5);
  const tone = sin(iA.x.mul(0.23).add(sin(iA.z.mul(0.31)).mul(2))).mul(0.5).add(0.5);
  const blend = mix(saturate(tone.mul(0.6).add(own.mul(0.6)).sub(0.1)), T.step(0.7, tone), is(PART.bloom));
  const base = mix(mix(C.xyz, D.xyz, blend), vec3(...STRAW), D.w.mul(smoothstep(0.55, 1, own)));
  const shade = mix(0.4, 1.1, smoothstep(0, 0.65, t)).mul(seed.mul(0.25).add(0.88));
  const v = T.varying(vec4(base.mul(shade), t)), vn = T.varying(turn(B.xyz, c, s));
  if (fine) {
    const w = T.varying(vec3(fract(C.w).div(0.8).mul(2).sub(1), is(PART.head), is(PART.leaf)));
    const grain = T.texture(U.noise, T.positionWorld.xy.add(T.positionWorld.z).mul(24)).w;
    const rib = smoothstep(0.0, 0.35, abs(w.x)).oneMinus().mul(w.z);
    m.colorNode = v.xyz.mul(mix(float(1), grain.mul(0.6).add(0.75), w.y)).mul(rib.mul(0.18).add(1));
  } else m.colorNode = v.xyz;
  m.normalNode = normalize(T.cameraViewMatrix.mul(vec4(vn, 0)).xyz);
  m.aoNode = mix(0.45, 1, v.w);
  return { shape, material: m as THREE.Material };
}
