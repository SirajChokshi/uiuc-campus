import type { Body } from './body.ts';
import { tailor } from './drape.ts';
import { PARTS, type Part } from './looks.ts';
import { CHEST, HEAD, HIPS, JAW, foot, sx, thigh, toe } from './rig.ts';

export const K = { body: 0, eye: 1, hair: 2, shirt: 3, pants: 4, pack: 6, shoe: 7, sole: 8, dark: 9, metal: 10, hat: 11, teeth: 12 } as const;

type P3 = [number, number, number];
type Skin = [number, number, number];
const TAU = Math.PI * 2;
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const sm = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

export interface MeshData { pos: number[]; nrm: number[]; skin: number[]; info: number[]; fem: number[]; heavy: number[]; cloth: number[]; musc: number[]; index: number[]; parts: { part: number; start: number; count: number }[] }

interface Surf { kind: number; skin?: Skin | ((p: P3, u: number, v: number) => Skin); follow?: number; shade?: (u: number, v: number) => number; flip?: boolean; wrap?: boolean; shift?: [P3, P3] }

export class Shape {
  b: Body;
  hc: P3;
  private head: Float32Array;
  private HN = 48; private HM = 32;
  private grid = new Map<number, number[]>();
  private outer: Float32Array;
  drape: ReturnType<typeof tailor>;
  constructor(b: Body) {
    this.b = b; this.drape = tailor(b);
    const m = b.meta, [fem] = b.morphs, cloth = this.drape.off;
    this.outer = b.pos.map((v, i) => v + cloth[i] * 1.2);
    this.hc = [0, m.eyes[1] + 0.005, m.eyes[2] + 0.085];
    const R = (this.head = new Float32Array(this.HN * this.HM));
    for (let n2 = 0; n2 < m.count * 2; n2++) {
      const i = n2 >> 1, f = n2 & 1;
      const x = b.pos[i * 3] + fem[i * 3] * f, y = b.pos[i * 3 + 1] + fem[i * 3 + 1] * f, z = b.pos[i * 3 + 2] + fem[i * 3 + 2] * f;
      const key = this.key(this.outer[i * 3], this.outer[i * 3 + 1], this.outer[i * 3 + 2]);
      if (!f && b.mask[i * 4] < 100) (this.grid.get(key) ?? this.grid.set(key, []).get(key)!).push(i);
      const bone = b.skin[i * 3];
      if (bone !== HEAD && bone !== JAW) continue;
      const ear = Math.abs(x) > 0.055 && y < m.ear[4] && y > m.ear[1] && z > m.ear[2] && z < m.ear[5];
      const dx = ear ? Math.min(Math.abs(x), 0.068) : Math.abs(x), dy = y - this.hc[1], dz = z - this.hc[2], r = Math.hypot(dx, dy, dz);
      const az = Math.atan2(dx, -dz), el = Math.asin(dy / r);
      const ia = Math.min(this.HN - 1, Math.floor((az / Math.PI) * this.HN)), ie = clamp(Math.floor(((el + Math.PI / 2) / Math.PI) * this.HM), 0, this.HM - 1);
      R[ie * this.HN + ia] = Math.max(R[ie * this.HN + ia], r);
    }
    for (let it = 0; it < 40; it++) {
      const c = R.slice();
      for (let e = 0; e < this.HM; e++) for (let a = 0; a < this.HN; a++) {
        if (c[e * this.HN + a]) continue;
        let s = 0, n = 0;
        for (const [da, de] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const v = c[clamp(e + de, 0, this.HM - 1) * this.HN + clamp(a + da, 0, this.HN - 1)]; if (v) { s += v; n++; } }
        if (n) R[e * this.HN + a] = s / n;
      }
    }
    const raw = R.slice();
    for (let it = 0; it < 3; it++) {
      const c = R.slice();
      for (let e = 0; e < this.HM; e++) for (let a = 0; a < this.HN; a++) {
        let s = 0;
        for (let de = -1; de <= 1; de++) for (let da = -1; da <= 1; da++) s += c[clamp(e + de, 0, this.HM - 1) * this.HN + clamp(a + da, 0, this.HN - 1)];
        R[e * this.HN + a] = Math.max(s / 9, raw[e * this.HN + a] + 0.001);
      }
    }
  }
  private key(x: number, y: number, z: number) { return (Math.floor(x / 0.05) + 50) * 10000 + (Math.floor(y / 0.05) + 50) * 100 + Math.floor(z / 0.05) + 50; }
  headR(az: number, el: number) {
    az = Math.abs(Math.atan2(Math.sin(az), Math.cos(az)));
    const fa = clamp((az / Math.PI) * this.HN - 0.5, 0, this.HN - 1.001), fe = clamp(((el + Math.PI / 2) / Math.PI) * this.HM - 0.5, 0, this.HM - 1.001);
    const a = Math.floor(fa), e = Math.floor(fe), u = fa - a, v = fe - e, R = this.head, i = e * this.HN + a;
    return mix(mix(R[i], R[i + 1], u), mix(R[i + this.HN], R[i + this.HN + 1], u), v);
  }
  onHead(az: number, el: number, off = 0): P3 {
    const r = this.headR(az, el) + off, c = Math.cos(el);
    return [this.hc[0] + Math.sin(az) * c * r, this.hc[1] + Math.sin(el) * r, this.hc[2] - Math.cos(az) * c * r];
  }
  torso(y: number, which: 'torso' | 'torsoF' | 'torsoH' = 'torso'): P3 {
    const m = this.b.meta, t = m[which], f = clamp((y - m.torsoY[0]) / (m.torsoY[1] - m.torsoY[0])) * (t.length - 1.001), i = Math.floor(f);
    return [0, 1, 2].map((k) => mix(t[i][k], t[i + 1][k], f - i)) as P3;
  }
  nearest(p: P3) {
    let best = -1, bd = 1e9;
    for (let rad = 1; best < 0 && rad < 6; rad++) for (let i = -rad; i <= rad; i++) for (let j = -rad; j <= rad; j++) for (let k = -rad; k <= rad; k++) {
      for (const v of this.grid.get(this.key(p[0] + i * 0.05, p[1] + j * 0.05, p[2] + k * 0.05)) ?? []) {
        const d = (this.outer[v * 3] - p[0]) ** 2 + (this.outer[v * 3 + 1] - p[1]) ** 2 + (this.outer[v * 3 + 2] - p[2]) ** 2;
        if (d < bd) { bd = d; best = v; }
      }
    }
    return best;
  }
  surfaceZ(x: number, y: number, side: number) {
    let z = side < 0 ? 1 : -1;
    for (let i = 0; i < this.b.meta.count; i++) {
      if (this.b.mask[i * 4] > 128 || Math.abs(this.outer[i * 3] - x) > 0.02 || Math.abs(this.outer[i * 3 + 1] - y) > 0.02) continue;
      z = side < 0 ? Math.min(z, this.outer[i * 3 + 2]) : Math.max(z, this.outer[i * 3 + 2]);
    }
    return Math.abs(z) === 1 ? this.torso(y)[side < 0 ? 1 : 2] : z;
  }
}

class Builder {
  d: MeshData = { pos: [], nrm: [], skin: [], info: [], fem: [], heavy: [], cloth: [], musc: [], index: [], parts: [] };
  part = 0;
  q: number;
  S: Shape;
  constructor(S: Shape, q: number) { this.S = S; this.q = q; }
  get n() { return this.d.pos.length / 3; }
  seg(n: number, min = 4) { return Math.max(min, Math.round(n * this.q)); }
  begin(p?: Part) { this.part = p ? PARTS.indexOf(p) + 1 : 0; this.d.parts.push({ part: this.part, start: this.d.index.length, count: 0 }); }
  end() { const p = this.d.parts[this.d.parts.length - 1]; p.count = this.d.index.length - p.start; }

  grid(nu: number, nv: number, f: (u: number, v: number) => P3, s: Surf) {
    const d = this.d, o = this.n, b = this.S.b, [fem, heavy, thin] = b.morphs;
    const pts: P3[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) pts.push(f(i / nu, j / nv));
    const at = (i: number, j: number) => pts[clamp(j, 0, nv) * (nu + 1) + (s.wrap ? (i + nu) % nu : clamp(i, 0, nu))];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv, p = at(i, j);
      const jj = j === 0 ? 1 : j === nv ? nv - 1 : j;
      let a0 = at(i - 1, j), a1 = at(i + 1, j);
      if (Math.hypot(a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2]) < 1e-6) { a0 = at(i - 1, jj); a1 = at(i + 1, jj); }
      const b0 = at(i, j - 1), b1 = at(i, j + 1);
      const A = [a1[0] - a0[0], a1[1] - a0[1], a1[2] - a0[2]], B = [b1[0] - b0[0], b1[1] - b0[1], b1[2] - b0[2]];
      let n = [A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]];
      const l = (Math.hypot(n[0], n[1], n[2]) || 1) * (s.flip ? -1 : 1);
      n = n.map((c) => c / l);
      let sk: Skin = typeof s.skin === 'function' ? s.skin(p, u, v) : s.skin ?? [HEAD, HEAD, 1];
      let df: number[] = s.shift?.[0] ?? [0, 0, 0], dh: number[] = s.shift?.[1] ?? [0, 0, 0];
      if (s.follow) {
        const k = this.S.nearest(p);
        if (k >= 0) {
          df = [0, 1, 2].map((c) => fem[k * 3 + c] * s.follow!); dh = [0, 1, 2].map((c) => ((heavy[k * 3 + c] - thin[k * 3 + c]) / 2) * s.follow!);
          if (!s.skin) sk = [b.skin[k * 3], b.skin[k * 3 + 1], b.skin[k * 3 + 2] / 255];
        }
      }
      d.pos.push(...p); d.nrm.push(...n); d.skin.push(sk[0], sk[1], sk[2], s.kind + 16 * this.part);
      d.info.push(u, v, s.shade ? s.shade(u, v) : 1, 0);
      d.fem.push(...df); d.heavy.push(...dh); d.cloth.push(0, 0, 0); d.musc.push(0, 0, 0);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = o + j * (nu + 1) + i, c = a + nu + 1;
      if (s.flip) d.index.push(a, c, a + 1, a + 1, c, c + 1); else d.index.push(a, a + 1, c, a + 1, c + 1, c);
    }
  }

  blob(c: P3, r: P3, s: Surf, e = 1, n = 12, warp?: (p: P3) => P3) {
    const sp = (x: number) => Math.sign(x) * Math.pow(Math.abs(x), e);
    this.grid(this.seg(n, 6), this.seg(n * 0.7, 4), (u, v) => {
      const a = u * TAU, t = (v - 0.5) * Math.PI, k = sp(Math.cos(t));
      const p: P3 = [c[0] + r[0] * k * sp(Math.sin(a)), c[1] + r[1] * sp(Math.sin(t)), c[2] + r[2] * k * sp(Math.cos(a))];
      return warp ? warp(p) : p;
    }, { ...s, wrap: true });
  }

  tube(path: P3[], rad: (v: number) => [number, number], s: Surf, n = 8, up: P3 = [0, 0, 1]) {
    const N = path.length - 1;
    this.grid(this.seg(n, 4), N, (u, v) => {
      const i = Math.round(v * N), p = path[i], a = path[Math.max(i - 1, 0)], b = path[Math.min(i + 1, N)];
      const t = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), x = norm(cross(t, up)), y = cross(x, t);
      const [rx, ry] = rad(v), c = Math.cos(u * TAU) * rx, sn = Math.sin(u * TAU) * ry;
      return [p[0] + x[0] * c + y[0] * sn, p[1] + x[1] * c + y[1] * sn, p[2] + x[2] * c + y[2] * sn];
    }, { ...s, wrap: true });
  }
}
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: P3): P3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
function spline(k: P3[], n: number): P3[] {
  const out: P3[] = [];
  for (let i = 0; i <= n; i++) {
    const f = (i / n) * (k.length - 1), j = Math.min(Math.floor(f), k.length - 2), t = f - j;
    const g = (o: number) => k[clamp(j + o, 0, k.length - 1)];
    out.push([0, 1, 2].map((c) => { const p0 = g(-1)[c], p1 = g(0)[c], p2 = g(1)[c], p3 = g(2)[c]; return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3); }) as P3);
  }
  return out;
}

const hairline = (az: number) => {
  const a = Math.abs(az);
  return a < 0.7 ? mix(0.62, 0.5, a / 0.7) : a < 1.25 ? mix(0.5, 0.05, sm(0.7, 1.25, a)) : a < 1.5 ? mix(0.05, 0.22, sm(1.25, 1.5, a)) : mix(0.22, -0.62, sm(1.75, 2.5, a));
};

export function buildMesh(S: Shape, lod: number, extras = true, lean?: { q: number; body: Uint32Array }): MeshData {
  const B = new Builder(S, lean?.q ?? [1, 0.45, 0.3][lod]), d = B.d, b = S.b, m = b.meta;
  const [, heavy, thin, musc] = b.morphs, cloth = S.drape.off;
  const J = (i: number): P3 => [m.joints[i * 3], m.joints[i * 3 + 1], m.joints[i * 3 + 2]];
  const sh = J(7), wr = J(9), hip = J(16), hc = S.hc, eyeY = m.eyes[1], eyeZ = m.eyes[2], eyeX = Math.abs(m.eyes[0]);

  B.begin();
  const map = new Map<number, number>();
  for (const i of lean?.body ?? b.lods[lod]) {
    let k = map.get(i);
    if (k === undefined) {
      map.set(i, (k = B.n));
      const o = i * 3, armW = b.mask[i * 4] / 255;
      d.pos.push(b.pos[o], b.pos[o + 1], b.pos[o + 2]);
      d.nrm.push(b.nrm[o], b.nrm[o + 1], b.nrm[o + 2]);
      d.skin.push(b.skin[o], b.skin[o + 1], b.skin[o + 2] / 255, K.body);
      const armT = (sh[1] - b.pos[o + 1]) / (sh[1] - wr[1]);
      const D = S.drape;
      if (i < m.nface) d.info.push(armT, armW, b.mask[i * 4 + 3] / 255, i + 1); else d.info.push(armT, armW, D.ao[i], D.packed[i]);
      d.fem.push(D.fem[o], D.fem[o + 1], D.fem[o + 2]);
      d.heavy.push(...[0, 1, 2].map((c) => (heavy[o + c] - thin[o + c]) * 0.5));
      d.cloth.push(cloth[o], cloth[o + 1], cloth[o + 2]); d.musc.push(musc[o], musc[o + 1], musc[o + 2]);
    }
    d.index.push(k);
  }
  B.end();

  B.begin();
  for (const s of [0, 1]) {
    const e = m.eyes.slice(s * 4, s * 4 + 4), r = e[3] * 0.97;
    if (lod < 1) B.grid(B.seg(16, 8), B.seg(10, 4), (u, v) => {
      const a = u * TAU, t = v * 1.7;
      return [e[0] + Math.cos(a) * Math.sin(t) * r, e[1] + Math.sin(a) * Math.sin(t) * r, e[2] - Math.cos(t) * r];
    }, { kind: K.eye, wrap: true });
  }
  const my = (m.mouth[1] + m.mouth[2]) / 2;
  if (lod === 0) for (const [bone, dy] of [[HEAD, 0.005], [JAW, -0.006]]) B.grid(10, 1, (u, v) => {
    const a = (u - 0.5) * 2.6;
    return [Math.sin(a) * 0.024, my + dy + (v - 0.5) * 0.008, m.mouth[3] + 0.02 + (1 - Math.cos(a)) * 0.03];
  }, { kind: K.teeth, skin: [bone, bone, 1], flip: true });
  B.end();

  B.begin();
  for (const s of [0, 1]) {
    const an = J(foot(s)), tb = J(toe(s)), x0 = an[0] + sx(s) * 0.006;
    const zH = m.foot[5] + 0.012, zT = m.foot[2] - 0.018;
    const skin = (p: P3): Skin => [foot(s), toe(s), sm(tb[2] - 0.03, tb[2] + 0.03, p[2])];
    const width = (v: number) => 0.036 + 0.016 * sm(0.2, 0.7, v) - 0.004 * sm(0.8, 1, v);
    const cap = (v: number) => Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(v * 2 - 1), 4)));
    const top = (v: number) => mix(0.105, 0.058, sm(0.3, 0.72, v)) - 0.012 * sm(0.75, 1, v);
    const soleH = 0.026;
    B.grid(B.seg(12, 4), B.seg(12, 4), (u, v) => {
      const a = (u - 0.5) * Math.PI * 1.15, c = Math.max(cap(v), 0.02), w = width(v) * c;
      const h = (top(v) - soleH) * Math.pow(c, 0.6);
      return [x0 + Math.sin(a) * w, soleH - 0.004 + Math.max(Math.cos(a), -0.1) * h + 0.004, mix(zH, zT, v)];
    }, { kind: K.shoe, skin });
    B.grid(B.seg(8, 4), B.seg(10, 3), (u, v) => {
      const a = u * TAU, c = Math.max(cap(v), 0.05), w = width(v) * c + 0.004, ca = Math.cos(a), sa = Math.sin(a);
      return [x0 + Math.sign(ca) * Math.pow(Math.abs(ca), 0.4) * w, soleH / 2 + Math.sign(sa) * Math.pow(Math.abs(sa), 0.4) * soleH / 2 + 0.008 * sm(0.8, 1, v), mix(zH + 0.004, zT - 0.004, v)];
    }, { kind: K.sole, skin, wrap: true, flip: true });
  }
  B.end();

  const [HU, HV, TU, TV] = lean ? [18, 8, 8, 6] : [[32, 12, 10, 10], [12, 6, 6, 5], [8, 3, 4, 2]][lod];
  const wrapA = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
  const front = (az: number) => sm(1.4, 0.2, Math.abs(az));
  const noise = (a: number, b: number) => Math.sin(a * 7.1 + b * 3.3) * 0.5 + Math.sin(a * 13.7 - b * 5.1 + 1) * 0.3 + Math.sin(a * 23.3 + b * 9.7 + 2) * 0.2;
  const detail = lod ? 0 : 1;
  const rnd = (i: number) => { const x = Math.sin(i * 91.7 + 13.1) * 43758.5453; return x - Math.floor(x); };
  const hairSkin = (p: P3): Skin => [HEAD, CHEST, sm(1.46, 1.58, p[1])];
  interface Style { line?: (az: number) => number; thick: (az: number, v: number) => number; fall?: number; open?: number; sweep?: number; locks?: number; tail?: (v: number) => [P3, number, number] }
  const hairStyle = (name: Part, st: Style) => {
    B.begin(name);
    const line = st.line ?? hairline;
    const sheet = (u: number, v: number): P3 => {
      if (!st.fall) {
        const az = wrapA(u * TAU + Math.PI);
        return S.onHead(az + (st.sweep ?? 0) * (1 - v), mix(Math.PI / 2, line(az), v), mix(st.thick(az, v), 0.0005, sm(0.8, 1, v)));
      }
      const open = st.open!, vs = 0.4, split = 0.05, o = open * sm(0.05, vs, v) + 0.02;
      const az = wrapA(mix(o, TAU - o, u)), side = Math.abs(az), th = st.thick(az, Math.min(v / vs, 1));
      if (v <= vs) return S.onHead(az, mix(Math.PI / 2, split, v / vs), th);
      const t = (v - vs) / (1 - vs), p0 = S.onHead(az, split, th);
      const L = st.fall * mix(0.85, 1, sm(open, 2.2, side)) * (1 + 0.05 * detail * noise(az * 3, 1));
      const y = p0[1] - L * t, dx = p0[0] - hc[0], dz = p0[2] - hc[2];
      const r0 = Math.max(Math.hypot(dx, dz), 0.085), ux = Math.sin(az), uz = -Math.cos(az);
      const long = st.fall > 0.2;
      const tuck = 0.014 * sm(0.05, 0, Math.min(u, 1 - u)) * sm(0, 0.4, t);
      const r = r0 + 0.014 * Math.sin(Math.min(t * 1.5, 1) * 1.57) - (long ? 0.012 : 0.018) * sm(0.6, 1, t) - tuck + detail * 0.004 * Math.sin(az * 17);
      let x = ux * r, z = hc[2] + uz * r;
      if (long) {
        const k = sm(1.6, 1.46, y), a2 = mix(2.0, TAU - 2.0, u);
        const back = Math.max(S.torso(clamp(y, 1.25, 1.42))[2], S.torso(clamp(y, 1.25, 1.42), 'torsoF')[2]);
        x = mix(x, Math.sin(a2) * 0.13, k);
        z = mix(z, Math.max(z, (y > 1.47 ? 0.1 : back + 0.022) + 0.02 * Math.cos(Math.sin(a2) * 1.5) - 0.02 * Math.abs(Math.sin(a2))), k);
      }
      return [x, y, z];
    };
    B.grid(HU, HV, sheet, { kind: K.hair, wrap: !st.fall, shade: (u, v) => mix(1.05, 0.7, v * v) * (0.92 + 0.1 * Math.sin(u * 40)), skin: hairSkin });
    const tail = st.tail ?? (() => [hc, 0, 0] as [P3, number, number]);
    B.grid(TU, TV, (u, v) => {
      const [c, rx, rz] = tail(v), [c2] = tail(Math.min(v + 0.02, 1)), [c1] = tail(Math.max(v - 0.02, 0));
      const Y = cross([1, 0, 0], norm([c2[0] - c1[0], c2[1] - c1[1] - 1e-6, c2[2] - c1[2]])), a = u * TAU, sa = Math.sin(a) * rz;
      return [c[0] + Math.cos(a) * rx, c[1] + Y[1] * sa, c[2] + Y[2] * sa];
    }, { kind: K.hair, wrap: true, flip: true, shade: (_u, v) => mix(0.8, 1, Math.sin(v * 3)) });
    if (!lod && extras && st.fall) {
      B.grid(HU, 8, (u, v) => { const q = sheet(u, mix(0.35, 1, v)), d = norm([q[0] - hc[0], 0, q[2] - hc[2]]), k = 0.022 * (1 - v * 0.9); return [q[0] - d[0] * k, q[1], q[2] - d[2] * k]; }, { kind: K.hair, flip: true, skin: hairSkin, shade: () => 0.5 });
      for (const u of [0.02, 0.98, 0.07, 0.93, 0.13, 0.87]) {
        const edge = u < 0.05 || u > 0.95, path = Array.from({ length: 11 }, (_, i): P3 => { const q = sheet(u, 0.35 + (i / 10) * 0.65), d = norm([q[0] - hc[0], 0, q[2] - hc[2]]); return [q[0] - d[0] * 0.008, q[1] - (edge ? 0 : 0.012) * (i / 10), q[2] - d[2] * 0.008]; });
        B.tube(path, (v) => { const r = (0.005 + 0.008 * Math.sin(Math.PI * Math.min(v * 0.9 + 0.1, 1))) * (1 - v ** 5); return [r, r * 1.6]; }, { kind: K.hair, skin: hairSkin, flip: true, shade: (_u, v) => 0.95 - 0.2 * v }, 6);
      }
    }
    if (!lod && extras) for (let i = 0; i < (st.locks ?? 70); i++) {
      const n = st.locks ?? 70, u0 = (i + rnd(i)) / n, v0 = 0.08 + 0.5 * rnd(i + 100), v1 = Math.min(1.04, v0 + 0.35 + 0.4 * rnd(i + 200));
      const wid = 0.6 / n + 0.012, drift = (rnd(i + 300) - 0.5) * 0.04, lift = 0.004 + 0.006 * rnd(i + 400), tone = 0.8 + 0.4 * rnd(i + 500);
      B.grid(2, 5, (u, v) => {
        const vv = mix(v0, v1, v), w = wid * Math.sin(Math.PI * (0.15 + 0.85 * v));
        const uu = u0 + drift * v + (u - 0.5) * 2 * w;
        const q = sheet(st.fall ? clamp(uu) : (uu + 1) % 1, Math.min(vv, 1));
        if (vv > 1) { const q0 = sheet(st.fall ? clamp(uu) : (uu + 1) % 1, 0.95); for (let c = 0; c < 3; c++) q[c] += ((q[c] - q0[c]) * (vv - 1)) / 0.05; }
        const d = norm([q[0] - hc[0], Math.max(q[1] - hc[1], 0), q[2] - hc[2]]), h = 0.0015 + lift * Math.sin(Math.PI * Math.min(v * 1.2, 1)) * (u === 0.5 ? 1.4 : 0.3);
        return [q[0] + d[0] * h, q[1] + d[1] * h, q[2] + d[2] * h];
      }, { kind: K.hair, skin: hairSkin, shade: (_u, v) => tone * mix(0.8, 1.1, v) });
    }
    B.end();
  };
  const curl = (az: number, v: number, a: number) => detail * a * noise(az * 2.2, v * 2.5);
  const lowLine = (az: number) => hairline(az) - 0.06 * front(az);
  hairStyle('hairCrop', { thick: (az, v) => 0.004 + 0.012 * sm(0.8, 0.3, v) + 0.006 * front(az) * sm(1, 0.6, v), sweep: 0.3 });
  hairStyle('hairQuiff', { line: lowLine, thick: (az, v) => 0.004 + 0.013 * sm(0.75, 0.35, v) + 0.02 * front(az - 0.35) * sm(0.15, 0.6, v) * sm(1.05, 0.8, v), sweep: 0.8, locks: 90 });
  hairStyle('hairAfro', { thick: (az, v) => (0.024 + 0.035 * sm(1, 0.4, v)) * mix(1, 0.7, front(az) * v) + curl(az, v, 0.012), locks: 0 });
  hairStyle('hairCurly', { line: (az) => hairline(az) - 0.12, thick: (az, v) => 0.013 + 0.016 * sm(1, 0.4, v) + curl(az, v, 0.014), locks: 0 });
  hairStyle('hairBob', { fall: 0.15, open: 0.8, thick: (_az, v) => 0.011 + 0.011 * v, locks: 60 });
  hairStyle('hairLong', { fall: 0.34, open: 0.9, thick: (_az, v) => 0.01 + 0.012 * v, locks: 60 });
  {
    const o = S.onHead(Math.PI, 0.3, 0.0), path = spline([o, [0, o[1], o[2] + 0.045], [0, o[1] - 0.08, o[2] + 0.07], [0, o[1] - 0.19, o[2] + 0.06], [0, o[1] - 0.26, o[2] + 0.045]], 20);
    hairStyle('hairPony', { thick: () => 0.008, locks: 40, tail: (v) => { const r = (0.014 + 0.024 * Math.sin(Math.PI * Math.min(v * 1.15, 1))) * (1 - v ** 3); return [path[Math.round(v * 20)], r, r * 0.85]; } });
    const c = S.onHead(Math.PI, 0.7, 0.028);
    hairStyle('hairBun', { thick: () => 0.008, locks: 40, tail: (v) => { const a = v * Math.PI, r = 0.046 * Math.sin(a); return [[c[0], c[1] + 0.04 * Math.cos(a), c[2]], r, r]; } });
  }

  B.begin('beard');
  if (lod < 1) B.grid(B.seg(24, 8), B.seg(8, 3), (u, v) => {
    const az = (u - 0.5) * 3.0, a = Math.abs(az);
    const topE = a < 0.45 ? -0.8 : mix(-0.8, -0.2, sm(0.45, 1.45, a));
    return S.onHead(az, mix(-1.3, topE, v), 0.011 * Math.sin(Math.PI * clamp(v * 0.9 + 0.1)) * (1 - sm(1.1, 1.5, a)) * mix(1.3, 0.6, a / 1.5) - 0.002);
  }, { kind: K.hair, skin: [JAW, JAW, 1], flip: true, follow: 1 });
  B.end();

  const hatLine = (az: number) => mix(0.42, 0.05, sm(0.3, 2.6, Math.abs(az)));
  const hat = (name: Part, kind: number, crown: (az: number, v: number) => P3, brim: [len: number, el: number, droop: number, kind: number], shade?: (u: number, v: number) => number) => {
    B.begin(name);
    B.grid(B.seg(24, 8), B.seg(8, 3), (u, v) => crown((u - 0.5) * TAU, v), { kind, wrap: true, flip: true, shade });
    const [len, el, droop, bk] = brim;
    for (const flip of !lod && extras ? [false, true] : [false]) B.grid(B.seg(12, 4), lod ? 1 : 2, (u, v) => {
      if (!len) return hc;
      const az = (u - 0.5) * 2.2, p = S.onHead(az, el, 0.014), k = Math.cos((u - 0.5) * Math.PI);
      return [p[0] * (1 + 0.1 * v), p[1] - droop * v - 0.012 * (1 - k) * v + (flip ? -0.004 : 0), p[2] - len * v * (0.35 + 0.65 * k)];
    }, { kind: bk, flip });
    B.end();
  };
  hat('cap', K.hat, (az, v) => S.onHead(az, mix(hatLine(az), Math.PI / 2, v), 0.016), [0.075, 0.42, 0.012, K.hat]);
  hat('beanie', K.hat, (az, v) => S.onHead(az, mix(hatLine(az) - 0.12, Math.PI / 2, v), 0.018 + (v < 0.3 ? 0.006 : 0) + 0.012 * v), [0, 0, 0, K.hat], (_u, v) => (v < 0.3 ? 0.8 : 1));
  hat('policeCap', K.shirt, (az, v) => {
    const fl = clamp((v - 0.3) / 0.36), top = clamp(1 - (v - 0.66) / 0.34);
    const y = eyeY + 0.045 + Math.min(v / 0.3, 1) * 0.03 + fl * (0.05 + 0.02 * Math.cos(az) * top) + (1 - top) * 0.012;
    return [Math.sin(az) * mix(0.09, 0.125, fl) * top, y, hc[2] - 0.005 - Math.cos(az) * mix(0.11, 0.135, fl) * top];
  }, [0.055, 0.4, 0.02, K.dark]);
  if (!lod && extras) { B.begin('policeCap'); B.blob([0, eyeY + 0.11, hc[2] - 0.138], [0.013, 0.016, 0.01], { kind: K.metal }, 1, 8); B.end(); }

  B.begin('glasses');
  if (lod < 1) {
    const gz = eyeZ - 0.03;
    for (const s of [0, 1]) {
      const cx = sx(s) * (eyeX + 0.003);
      const rim: P3[] = [];
      const nr = B.seg(16, 6); for (let i = 0; i <= nr; i++) { const a = (i / nr) * TAU, c = Math.cos(a), n = Math.sin(a); rim.push([cx + 0.024 * Math.sign(c) * Math.abs(c) ** 0.6, eyeY + 0.017 * Math.sign(n) * Math.abs(n) ** 0.6, gz + 0.004 * Math.max(0, c * sx(s))]); }
      B.tube(rim, () => [0.0018, 0.0018], { kind: K.dark, flip: true }, 4);
      B.tube([[cx + sx(s) * 0.024, eyeY + 0.006, gz + 0.004], [sx(s) * 0.074, eyeY + 0.008, eyeZ + 0.03], [sx(s) * 0.076, eyeY + 0.004, eyeZ + 0.1]], () => [0.0018, 0.0025], { kind: K.dark, flip: true }, 4, [0, 1, 0]);
    }
    B.tube([[-0.009, eyeY + 0.004, gz], [0, eyeY + 0.007, gz - 0.002], [0.009, eyeY + 0.004, gz]], () => [0.0018, 0.0018], { kind: K.dark, flip: true }, 4);
  }
  B.end();

  const nk = J(3), chest: Skin = [CHEST, CHEST, 1], hips: Skin = [HIPS, HIPS, 1];
  const nz = nk[2] - 0.005;
  B.begin('collar');
  if (lod < 1) for (const flip of [true, false]) B.grid(B.seg(20, 8), 3, (u, v) => {
    const a = mix(0.25, TAU - 0.25, u), fr = front(Math.atan2(Math.sin(a), Math.cos(a)));
    const r = v < 0.5 ? mix(0.068, 0.066, v * 2) : mix(0.066, 0.085 + 0.01 * fr, v * 2 - 1);
    const y = nk[1] - 0.035 - 0.03 * fr + (v < 0.5 ? v * 2 * 0.04 : 0.04 - (v * 2 - 1) * (0.03 + 0.02 * fr));
    return [Math.sin(a) * r, y, nz - Math.cos(a) * (r + 0.004)];
  }, { kind: K.shirt, skin: chest, flip, follow: 0.6 });
  B.end();

  B.begin('hood');
  if (lod < 2) {
    B.grid(B.seg(24, 8), B.seg(8, 5), (u, v) => {
      const a = mix(0.5, TAU - 0.5, u), bk = sm(0.6, 2.8, Math.abs(wrapA(a))), t = v * TAU;
      const R = 0.078 + 0.012 * bk, tr = (0.012 + 0.026 * bk) * sm(0, 0.08, Math.min(u, 1 - u) + 0.03), rr = R + Math.cos(t) * tr * 0.8;
      return [Math.sin(a) * rr, nk[1] - 0.035 - 0.03 * (1 - bk) + 0.012 * bk + Math.sin(t) * tr * 1.2, nz + 0.005 - Math.cos(a) * rr];
    }, { kind: K.shirt, skin: chest, flip: true, follow: 0.8 });
    const z0 = S.surfaceZ(0, 1.38, 1);
    B.blob([0, 1.41, z0 + 0.012], [0.1, 0.075, 0.028], { kind: K.shirt, skin: chest, follow: 0.8, shade: () => 0.92 }, 0.9, 12, (p) => [p[0] * mix(0.6, 1, sm(1.34, 1.44, p[1])), p[1], p[2] - 0.03 * sm(1.42, 1.48, p[1])]);
  }
  B.end();

  B.begin('backpack');
  {
    const by = 1.22, depth = 0.085, back = (w?: 'torsoF' | 'torsoH') => Math.max(...[1.15, 1.25, 1.33].map((y) => S.torso(y, w)[2]));
    const b0 = back() + 0.004, bz = b0 + depth * 0.6, shift: [P3, P3] = [[0, 0, back('torsoF') - b0], [0, 0, (back('torsoH') - b0) * 0.6]];
    const body: Surf = { kind: K.pack, skin: chest, shift };
    B.blob([0, by, bz], [0.14, 0.2, depth], body, 0.6, 16, (p) => {
      const t = (p[1] - by) / 0.2;
      return [p[0] * (1 - 0.18 * sm(0.1, 1, t)), p[1], Math.max(b0 + 0.002, bz + (p[2] - bz) * mix(1.1, 0.75, sm(-0.4, 1, t)) - 0.0)];
    });
    if (lod < 1) {
      B.blob([0, by - 0.085, bz + 0.075], [0.095, 0.08, 0.03], { ...body, shade: () => 0.82 }, 0.55, 12);
      B.tube(spline([[-0.035, by + 0.19, b0 + 0.04], [0, by + 0.225, b0 + 0.045], [0.035, by + 0.19, b0 + 0.04]], 6), () => [0.005, 0.008], { ...body, shade: () => 0.6, flip: true }, 4);
    }
  }
  B.end();

  const waist = (y: number, a: number, off: number): P3 => {
    const [w, f, bk] = S.torso(y), c = Math.cos(a), sn = Math.sin(a), e = 0.8;
    const sq = (x: number) => Math.sign(x) * Math.abs(x) ** e;
    return [sq(sn) * (w + off), y, (f + bk) / 2 - sq(c) * ((bk - f) / 2 + off)];
  };
  B.begin('belt');
  if (lod < 2) {
    const y = hip[1] + 0.07;
    B.grid(B.seg(28, 8), 3, (u, v) => waist(y + (v - 0.5) * 0.05, (u - 0.5) * TAU, v === 0 || v === 1 ? 0.004 : 0.016), { kind: K.dark, skin: hips, wrap: true, flip: true, follow: 1 });
    const f = waist(y, 0, 0.018);
    B.blob(f, [0.025, 0.02, 0.006], { kind: K.metal, skin: hips, follow: 1 }, 0.4, 8);
    if (lod < 1) {
      const h = waist(y - 0.04, 1.75, 0.03); B.blob(h, [0.025, 0.09, 0.05], { kind: K.dark, skin: hips, follow: 1 }, 0.5, 8);
      for (const a of [-1.2, -2.2, 0.8, 2.6]) B.blob(waist(y, a, 0.03), [0.025, 0.035, 0.025], { kind: K.dark, skin: hips, follow: 1 }, 0.5, 8);
    }
  }
  B.end();

  B.begin('badge');
  if (lod < 1) {
    B.blob([-0.09, 1.31, S.surfaceZ(-0.09, 1.31, -1) - 0.008], [0.022, 0.027, 0.006], { kind: K.metal, skin: chest, follow: 1 }, 0.8, 8);
    B.blob([0.09, 1.31, S.surfaceZ(0.09, 1.31, -1) - 0.008], [0.03, 0.008, 0.005], { kind: K.metal, skin: chest, follow: 1 }, 0.4, 8);
  }
  B.end();

  const flare = (y0: number, y1: number, grow: number, kind: number, gap: number) => {
    for (const flip of [false, true]) {
      if (!flip && lod > 0) continue;
      B.grid(B.seg(28, 8), B.seg(8, 3), (u, v) => {
        const a = mix(gap * (0.3 + v), TAU - gap * (0.3 + v), u), y = mix(y0, y1, v);
        const yy = Math.max(y, hip[1]), [w, f, bk] = S.torso(yy), [wf, ff, bf] = S.torso(yy, 'torsoF');
        const off = 0.015 + grow * v + (flip ? 0 : -0.004) + 0.03 * sm(0, 0.3, v), z0 = Math.min(f, ff) - off - 0.05 * v, z1 = Math.max(bk, bf) + off, x0 = Math.max(w, wf) + off;
        const c = Math.cos(a), sn = Math.sin(a), sq = (x: number) => Math.sign(x) * Math.abs(x) ** 0.8;
        return [sq(sn) * x0, y, (z0 + z1) / 2 - sq(c) * ((z1 - z0) / 2)];
      }, { kind, flip, wrap: !gap, skin: (p) => { const s = p[0] > 0 ? 1 : 0; return [HIPS, thigh(s), 1 - 0.6 * sm(hip[1], y1, p[1])]; } });
    }
  };
  B.begin('skirt'); flare(hip[1] + 0.08, hip[1] - 0.36, 0.07, K.pants, 0); B.end();
  B.begin('coat'); flare(hip[1] + 0.02, hip[1] - 0.3, 0.05, K.shirt, 0.12); B.end();
  return d;
}
