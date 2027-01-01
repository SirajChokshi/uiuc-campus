
import { triangulate } from '../poly.ts';
import { brickwork } from '../realism/brickwork.ts';
import { craftDoor } from '../realism/mf-craft-doors.ts';
import { frame as signFrame, lettering } from '../realism/mf-craft-signs.ts';
import { hasModelledFront } from '../realism/mf-standin.ts';
import { Face, JOINT, NO, joints, lathe } from '../realism/brickwork-kit.ts';
import { tube } from '../realism/roofwork-kit.ts';
import { SURF, at, edgeAB, material, mixc, pt2, shade, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type XZ } from './_api.ts';

type Q = [number, number];
const LEAF: Q[] = [[-0.138,0.53],[-0.062,0.475],[-0.022,0.425],[0.013,0.45],[0.077,0.405],[0.188,0.49],[0.245,0.43],[0.307,0.435],[0.383,0.415],[0.398,0.375],[0.477,0.35],[0.453,0.295],[0.398,0.23],[0.438,0.163],[0.453,0.025],[0.443,-0.125],[0.468,-0.2],[0.383,-0.19],[0.302,-0.105],[0.278,-0.225],[0.237,-0.312],[0.233,-0.438],[0.207,-0.53],[0.158,-0.455],[0.077,-0.405],[0.007,-0.37],[0.013,-0.445],[-0.043,-0.42],[-0.102,-0.345],[-0.152,-0.425],[-0.203,-0.52],[-0.207,-0.4],[-0.242,-0.275],[-0.292,-0.305],[-0.328,-0.355],[-0.393,-0.375],[-0.477,-0.438],[-0.458,-0.3],[-0.427,-0.15],[-0.398,-0.05],[-0.412,-0.02],[-0.388,0.037],[-0.477,0.125],[-0.398,0.195],[-0.383,0.245],[-0.292,0.245],[-0.142,0.29],[-0.062,0.225],[-0.043,0.265],[-0.092,0.335],[-0.163,0.412]];
const ROO: Q[] = [[-0.507,-0.307],[-0.398,-0.305],[-0.284,-0.273],[-0.159,-0.205],[-0.057,-0.125],[0.023,-0.05],[0.125,0.005],[0.193,0.086],[0.273,0.159],[0.28,0.209],[0.33,0.295],[0.37,0.391],[0.411,0.455],[0.448,0.423],[0.484,0.432],[0.507,0.405],[0.466,0.307],[0.448,0.239],[0.461,0.159],[0.42,0.118],[0.366,0.118],[0.366,0.086],[0.432,0.086],[0.489,0.118],[0.516,0.148],[0.545,0.102],[0.539,0.0],[0.5,-0.045],[0.42,-0.05],[0.364,-0.102],[0.364,-0.136],[0.42,-0.182],[0.364,-0.239],[0.307,-0.307],[0.318,-0.341],[0.409,-0.375],[0.416,-0.414],[0.261,-0.409],[0.08,-0.45],[0.052,-0.42],[0.057,-0.386],[-0.011,-0.382],[-0.061,-0.405],[-0.12,-0.341],[-0.239,-0.368],[-0.375,-0.391],[-0.455,-0.368]];
const VEINS: Q[][] = [[[0.033,0.212],[-0.092,0.138],[-0.242,0.1],[-0.393,0.113]],[[-0.092,0.138],[-0.217,-0.025],[-0.318,-0.2],[-0.417,-0.35]],[[0.007,0.163],[-0.068,-0.075],[-0.155,-0.425]],[[0.058,0.163],[0.107,-0.075],[0.195,-0.425]],[[0.107,0.2],[0.258,0.075],[0.407,-0.138]],[[0.107,0.225],[0.258,0.287],[0.407,0.325]],[[0.033,0.25],[-0.055,0.362],[-0.117,0.475]]];
const POUCH: Q[] = [[0.205,-0.136],[0.307,-0.125],[0.386,-0.186],[0.284,-0.273],[0.216,-0.227]];
const EYE: Q[] = [[0.402,0.193],[0.439,0.17],[0.402,0.148],[0.37,0.17]];

const OX = -1175, OZ = -262, ANG = Math.atan2(0.4, 46.3), CA = Math.cos(ANG), SA = Math.sin(ANG);
const SOFFIT = 2.62, TOP = 5.16, B0 = 3.04, B1 = 4.74, MID = (B0 + B1) / 2;
const EAVES = 5.62, TW = 2.6, DEEP = 2.4, PIER = 0.42, COURSE = 0.2;
const UE = 46.3, VN = 27.4, UW = -11.6, VS = -15.8;
const BAY_S = (UE - TW - PIER / 2) / 8, W0 = 0.8, BAY_W = (VN - TW - PIER / 2 - W0) / 5;

const xz = (u: number, v: number): XZ => [OX + u * CA + v * SA, OZ + u * SA - v * CA];
const edge = (u0: number, v0: number, u1: number, v1: number) => edgeAB(xz(u0, v0), xz(u1, v1));
const flat = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const dim = (s: Surf, k: number): Surf => ({ s: s.s, c: shade(s.c, k) });

const STEEL = flat(0x3b3836, SURF.metal), LINTEL = flat(0x3a3431), IRON = flat(0x2a2928, SURF.metal), CONC = flat(0xa9a59d, SURF.concrete);
const CEIL = flat(0x8d8a84, SURF.stucco), GLOW = flat(0xffd9a8, SURF.lamp), WHITE = flat(0xeeeeea);

function layPiers(): Q[] {
  const i = PIER / 2, out: Q[] = [];
  for (let n = 1; n <= 8; n++) out.push([n * BAY_S, -i]);
  out.push([UE - i, -i], [UE - i, -DEEP + i - 0.02]);
  for (let n = 0; n <= 5; n++) out.push([-i, W0 + n * BAY_W]);
  out.push([-i, VN - i], [-DEEP + i - 0.02, VN - i]);
  return out;
}
const PIERS = layPiers();
const piers = () => PIERS;
const TRIS = new Map<Q[], Q[][]>();
function trisOf(pts: Q[]) {
  let t = TRIS.get(pts);
  if (!t) {
    t = triangulate([pts]).map((q): Q[] => ((q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[1][1] - q[0][1]) * (q[2][0] - q[0][0]) > 0 ? q : [q[0], q[2], q[1]]));
    TRIS.set(pts, t);
  }
  return t;
}
const TILT = -0.2, TC = Math.cos(TILT), TS = Math.sin(TILT);
const wide = ([a, b]: Q): Q => { const x = a * 1.1, y = b * 0.98; return [x * TC - y * TS, x * TS + y * TC]; };
const EMBLEM = LEAF.map(wide), EMBLEM_VEINS = VEINS.map((v) => v.map(wide));
const LEAF_HALF = EMBLEM.filter((_, i) => i % 2 === 0), LEAF_FEW = EMBLEM.filter((_, i) => i % 3 === 0), ROO_HALF = ROO.filter((_, i) => i % 2 === 0);
const TOWERS: Q[] = [[UE - TW / 2, -TW / 2], [-TW / 2, VN - TW / 2]];

class Pen {
  m: MeshBuf; Y: number; lod: number; k: MassSite;
  constructor(k: MassSite) { this.k = k; this.m = k.m; this.Y = k.model.base; this.lod = k.lod; }
  get near() { return this.lod === 0; }
  get close() { return this.lod === 0 && this.k.close; }
  p(u: number, y: number, v: number): P3 { const [x, z] = xz(u, v); return [x, this.Y + y, z]; }
  g(u: number, v: number) { const [x, z] = xz(u, v); return this.k.groundY(x, z) - this.Y; }
  gAt(e: Edge, s: number, o = 0) { const [x, z] = pt2(e, s, o); return this.k.groundY(x, z) - this.Y; }
  use(s: Surf, gr = 0) { this.m.paint(s, 0, gr); return this; }
  box(u0: number, v0: number, u1: number, v1: number, y0: number, y1: number, open = 1) {
    const [x, z] = xz((u0 + u1) / 2, (v0 + v1) / 2);
    this.m.box(x, this.Y + y0, z, Math.abs(u1 - u0), y1 - y0, Math.abs(v1 - v0), CA, SA, open);
  }
  cyl(u: number, v: number, y0: number, y1: number, r0: number, r1 = r0, n = 10) {
    const [x, z] = xz(u, v); this.m.cyl(x, this.Y + y0, z, r0, r1, y1 - y0, this.near ? n : Math.min(n, 6));
  }
  lid(u0: number, v0: number, u1: number, v1: number, y: number, up = 1) {
    this.m.faceTo([this.p(u0, y, v0), this.p(u1, y, v0), this.p(u1, y, v1), this.p(u0, y, v1)], 0, up, 0);
  }
  face(e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) { this.m.wall(e, s0, s1, this.Y + y0, this.Y + y1, s0, y0, o); }
  plain = false;
  blk(e: Edge, s0: number, s1: number, y0: number, y1: number, d: number, keep = false) {
    if ((this.near && !(this.plain && !this.close)) || keep) this.m.relief(e, s0, s1, this.Y + y0, this.Y + y1, d, !this.near);
    else this.face(e, s0, s1, y0, y1, d);
  }
  on(e: Edge, surf: Surf) { return new Face(this.m, e).paint(surf); }
  ebox(e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) { this.m.ebox(e, s0, s1, this.Y + y0, this.Y + y1, o0, o1); }

  soldiers(e: Edge, s0: number, s1: number, y0: number, surf: Surf) {
    const y1 = y0 + COURSE;
    if (this.near && brickwork.level > 0) {
      const pitch = (s1 - s0) / Math.max(2, Math.round((s1 - s0) / 0.0677));
      this.m.paint(dim(surf, 0.9), joints(JOINT.brick, pitch), 0);
      this.m.wall(e, s0, s1, this.Y + y0, this.Y + y1, 0, this.Y + y0, 0.01);
      this.m.style = 0;
    } else { this.use(dim(surf, 0.95)); this.face(e, s0, s1, y0, y1, 0.012); }
  }

  shape(e: Edge, pts: Q[], s: number, y: number, k: number, o: number, back: number, front: Surf, side: Surf = front) {
    const m = this.m, Y = this.Y, ox = e.a[0] + e.nx * o, oz = e.a[1] + e.nz * o;
    this.use(front);
    for (const t of trisOf(pts)) {
      const i = m.nv;
      for (const q of t) { const a = s + q[0] * k, b = y + q[1] * k; m.v(ox + e.tx * a, Y + b, oz + e.tz * a, e.nx, 0, e.nz, a, b); }
      m.tri(i, i + 1, i + 2);
    }
    if (o - back < 0.005) return;
    const P = pts.map(([a, b]): Q => [s + a * k, y + b * k]);
    let area = 0;
    P.forEach((p, i) => { const q = P[(i + 1) % P.length]; area += p[0] * q[1] - q[0] * p[1]; });
    const sg = area > 0 ? 1 : -1;
    this.use(side);
    P.forEach((p, i) => {
      const q = P[(i + 1) % P.length], ds = (q[1] - p[1]) * sg, dy = (p[0] - q[0]) * sg;
      m.faceTo([at(e, p[0], Y + p[1], back), at(e, q[0], Y + q[1], back), at(e, q[0], Y + q[1], o), at(e, p[0], Y + p[1], o)], e.tx * ds, dy, e.tz * ds);
    });
  }
  stroke(e: Edge, a: Q, b: Q, w: number, o: number) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = (-dy / l) * w / 2, ny = (dx / l) * w / 2, Y = this.Y;
    this.m.faceTo([at(e, a[0] - nx, Y + a[1] - ny, o), at(e, b[0] - nx, Y + b[1] - ny, o), at(e, b[0] + nx, Y + b[1] + ny, o), at(e, a[0] + nx, Y + a[1] + ny, o)], e.nx, 0, e.nz);
  }
}

const SOUTH = { e: edge(UE, 0, 0, 0), s: (c: number) => UE - c, run: UE - TW };
const WEST = { e: edge(0, 0, 0, VN), s: (c: number) => c, run: VN - TW };

const LIFT = 0.05, CURB = flat(0xc99c34, SURF.concrete), BARE = 0xa29e95;
const OUT = 0.3, KERB = 0.15, CROWN = 0.07, FALL = 1.6, END = 1.6, LOT = 26;
const PL = 6.0, RISE = 0.13, BLEND = 1.6, R2 = Math.SQRT1_2;
const RAMP_W = 0.8, RAMP_END = 2 * PL * R2 - RAMP_W, RAMP_RUN = 2.6, RAMP_TOP = RAMP_END - RAMP_RUN, FOOT = 0.025;
const unit = (x: number) => Math.min(1, Math.max(0, x));
const ease = (x: number) => { const t = unit(x); return t * t * (3 - 2 * t); };
const along = (q: Q) => (q[0] + q[1]) * R2, across = (q: Q) => (q[0] - q[1]) * R2;
const diag = (d: number, t: number): Q => [(d + t) * R2, (d - t) * R2];
function lift(u: number, v: number) {
  const south = u > v, out = south ? v : u, run = south ? UE - u : VN - v;
  const crown = CROWN * unit((out - OUT + FALL) / FALL) * ease(run / END);
  const deck = RISE * ease(((u + v - Math.sqrt((u - v) * (u - v) + 0.5)) / 2 + 1.0) / (BLEND + 1.0));
  return LIFT + Math.max(crown, deck) - (LIFT - FOOT) * (1 - unit(run / 0.8));
}
const rampLift = (q: Q) => { const h = lift(q[0], q[1]); return h + (FOOT - h) * unit((along(q) - RAMP_TOP) / RAMP_RUN); };

const hash = (a: number, b: number) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };

function drift(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y), u = ease(x - i), v = ease(y - j), a = hash(i, j), c = hash(i, j + 1);
  const lo = a + (hash(i + 1, j) - a) * u, hi = c + (hash(i + 1, j + 1) - c) * u;
  return lo + (hi - lo) * v;
}

function clip(poly: Q[], f: (q: Q) => number): Q[] {
  const out: Q[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], fa = f(a), fb = f(b);
    if (fa <= 0) out.push(a);
    if ((fa < 0 && fb > 0) || (fa > 0 && fb < 0)) { const t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out.filter((a, i) => { const b = out[(i + 1) % out.length]; return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) > 1e-3; });
}
const box4 = (u0: number, v0: number, u1: number, v1: number): Q[] => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
function stations(a: number, b: number, step: number, must: number[] = []) {
  const n = Math.max(1, Math.round((b - a) / step)), out = [a, b, ...must.filter((x) => x > a + 0.2 && x < b - 0.2)];
  for (let i = 1; i < n; i++) { const x = a + ((b - a) * i) / n; if (out.every((y) => Math.abs(x - y) > step * 0.4)) out.push(x); }
  return out.sort((x, y) => x - y);
}

class Paving {
  p: Pen; seen = new Map<number, number>();
  constructor(p: Pen) { this.p = p; }
  g(u: number, v: number) {
    const key = Math.round(u * 500) * 65536 + Math.round(v * 500);
    let g = this.seen.get(key);
    if (g === undefined) this.seen.set(key, (g = this.p.g(u, v)));
    return g;
  }
  top(poly: Q[], col: number, h?: (q: Q) => number) {
    if (poly.length < 3) return;
    const p = this.p, m = p.m, i0 = m.nv, e = 0.2;
    m.col = col;
    for (const q of poly) {
      const [u, v] = q, [x, z] = xz(u, v);
      let y: number, du: number, dv: number;
      const g = this.g(u, v);
      if (h) { y = g + h(q); du = dv = ((FOOT - LIFT - RISE) / RAMP_RUN) * R2; }
      else { const l0 = lift(u, v); y = g + l0; du = (lift(u + e, v) - l0) / e; dv = (lift(u, v + e) - l0) / e; }
      const nx = -(du * CA + dv * SA), nz = -(du * SA - dv * CA), l = 1 / Math.sqrt(nx * nx + 1 + nz * nz);
      m.v(x, p.Y + y, z, nx * l, l, nz * l, x, -z);
    }
    for (let i = 1; i < poly.length - 1; i++) m.tri(i0, i0 + i, i0 + i + 1);
  }
  face(a: Q, b: Q, du: number, dv: number, col: number, ha = lift(a[0], a[1]), hb = lift(b[0], b[1])) {
    const p = this.p, m = p.m, nx = du * CA + dv * SA, nz = du * SA - dv * CA, ga = this.g(a[0], a[1]), gb = this.g(b[0], b[1]), ch = 0.02;
    const A = p.p(a[0], ga + ha, a[1]), B = p.p(b[0], gb + hb, b[1]);
    const A1 = p.p(a[0] + du * ch, ga + ha - ch, a[1] + dv * ch), B1 = p.p(b[0] + du * ch, gb + hb - ch, b[1] + dv * ch);
    const A2 = p.p(a[0] + du * (ch + 0.01), ga - 0.08, a[1] + dv * (ch + 0.01)), B2 = p.p(b[0] + du * (ch + 0.01), gb - 0.08, b[1] + dv * (ch + 0.01));
    m.col = col;
    if (p.close) { m.faceTo([A, B, B1, A1], nx, 1, nz); m.col = shade(col, 0.92); m.faceTo([A1, B1, B2, A2], nx, 0.05, nz); }
    else m.faceTo([A, B, B2, A2], nx, 0.15, nz);
  }
  worn(a: Q, b: Q, du: number, dv: number, mitre = false) {
    const p = this.p, m = p.m, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.05) return;
    const tu = (b[0] - a[0]) / len, tv = (b[1] - a[1]) / len, s0 = a[0] * tu + a[1] * tv + du * 31 + (a[0] * du + a[1] * dv) * 7;
    const nx = du * CA + dv * SA, nz = du * SA - dv * CA;
    const ga = this.g(a[0], a[1]), gb = this.g(b[0], b[1]), ha = lift(a[0], a[1]), hb = lift(b[0], b[1]);
    const V = (t0: number, o: number, y: number, up: number, col: number) => {
      const t = mitre && t0 >= len ? len + Math.min(o, 0) : t0, f = t / len, [x, z] = xz(a[0] + tu * t + du * o, a[1] + tv * t + dv * o), h = Math.sqrt(1 - up * up);
      m.col = col;
      return m.v(x, p.Y + ga + (gb - ga) * f + ha + (hb - ha) * f - y, z, nx * h, up, nz * h, s0 + t, o + y);
    };
    const flip = tu * dv - tv * du > 0;
    const band = (i: number, j: number) => (flip ? m.q(i, j, j + 1, i + 1) : m.q(i, i + 1, j + 1, j));
    const tri = (i: number, j: number, k: number) => (flip ? m.tri(i, j, k) : m.tri(i, k, j));
    const ch = 0.015, foot = (t: number) => ha + (hb - ha) * (t / len), down = (t: number) => foot(t) + 0.06;
    const out = (t: number, y: number) => ch + 0.01 * ((y - ch) / (down(t) - ch));
    const wear = (t: number) => drift((s0 + t) * 0.8, 3.3);
    const coat = (t: number) => mixc(CURB.c, BARE, 0.05 + 0.4 * unit((wear(t) - 0.45) * 2.4));
    const grime = (c: number) => mixc(shade(c, 0.85), 0x6a655c, 0.35);
    if (!p.close) {
      const i = m.nv;
      for (const t of [0, len]) {
        const c = coat(t);
        V(t, -KERB, 0, 1, mixc(BARE, c, 0.7)); V(t, 0, 0, 1, c);
        V(t, 0, 0, 0.3, c); V(t, ch + 0.01, down(t), 0.1, grime(c));
      }
      band(i, i + 4); band(i + 2, i + 6);
      return;
    }
    const n = Math.max(1, Math.round(len / 0.55));
    let prev = -1;
    for (let i = 0; i <= n; i++) {
      const t = (len * i) / n, s = s0 + t, key = Math.round(s * 50), w = wear(t), c = shade(coat(t), 0.95 + 0.1 * hash(key, 4.4));
      const bare = mixc(shade(BARE, 0.92 + 0.1 * drift(s * 1.3, 8.1)), c, 0.2);
      const back = 0.05 + 0.09 * unit(1.4 - w * 1.6 + (hash(key, 5.1) - 0.5) * 0.7), v0 = m.nv;
      V(t, -KERB, 0, 1, bare); V(t, -back, 0, 1, bare); V(t, -back + 0.008, 0, 1, c); V(t, 0, 0, 0.95, c);
      V(t, ch, ch, 0.25, c); V(t, out(t, down(t)), down(t), 0.05, grime(c));
      if (prev >= 0) for (let k = 0; k < 5; k++) band(prev + k, v0 + k);
      prev = v0;
    }
    const reach = mitre ? len - KERB : len, e = 0.003;
    const chips = Math.floor(len * 0.9 + hash(s0, 1));
    for (let i = 0; i < chips; i++) {
      const r = (j: number) => hash(s0 * 3.1 + i, j + 0.5), w = 0.05 + 0.14 * r(1) * r(1) + 0.05 * wear(len / 2);
      if (reach < 2 * w + 0.04) continue;
      const t = w + 0.02 + r(2) * (reach - 2 * w - 0.04), d = 0.02 + r(3) * 0.05, h = 0.018 + r(4) * 0.035;
      const col = mixc(shade(BARE, 0.84 + r(5) * 0.12), coat(t), 0.12 + r(6) * 0.2), N = 3;
      let q0 = -1;
      for (let j = 0; j <= N; j++) {
        const f = j / N, tt = t - w + 2 * w * f, k = j === 0 || j === N ? 0 : 0.4 + 0.8 * r(10 + j);
        const y = ch + h * k * (0.5 + r(20 + j)), v0 = m.nv;
        V(tt, -d * k, -e, 0.95, col); V(tt, ch * 0.5 + e * 1.6, ch * 0.5 - e * 1.6, 0.7, col); V(tt, out(tt, y) + e, y, 0.25, col);
        if (q0 >= 0) for (let q = 0; q < 2; q++) band(q0 + q, v0 + q);
        q0 = v0;
      }
    }
    const scuffs = Math.floor(len * 0.7 + hash(s0, 2));
    for (let i = 0; i < scuffs; i++) {
      const r = (j: number) => hash(s0 * 5.3 + i, j + 40.5), dirt = r(0) < 0.45;
      const w = dirt ? 0.012 + r(1) * 0.025 : 0.03 + r(1) * 0.1, h = dirt ? 0.02 + r(5) * 0.02 : 0.012 + r(5) * 0.018;
      if (len < 2 * w + 0.05) continue;
      const t = w + r(2) * (len - 2 * w), y = ch + 0.025 + h + r(7) * Math.max(0, foot(t) - ch - 0.05 - 2 * h), c0 = coat(t);
      const col = dirt ? mixc(c0, 0x4a443a, 0.5) : mixc(shade(BARE, 0.8), c0, 0.1 + r(3) * 0.25), rim = mixc(col, c0, dirt ? 0.75 : 0.4);
      const F = (dt: number, dy: number, c: number) => V(t + dt, out(t + dt, y + dy) + e + 0.001, y + dy, 0.15, c);
      const c = F(0, 0, col), N = 5, i0 = m.nv;
      for (let j = 0; j < N; j++) { const q = (j / N) * Math.PI * 2, k = 0.55 + 0.7 * r(10 + j); F(Math.cos(q) * w * k, Math.sin(q) * h * k, rim); }
      for (let j = 0; j < N; j++) tri(c, i0 + j, i0 + ((j + 1) % N));
    }
  }
}

const RAMP_A = diag(RAMP_END, RAMP_W), RAMP_B = diag(RAMP_END, -RAMP_W);

function plaza(p: Pen, G: Paving, solid = false) {
  const S = solid || !p.near ? [0, 1.6, 3.2, PL] : [0, 0.8, 1.6, 3.2, 4.6, PL];
  const w = p.close && !solid ? 0.018 : 0;
  p.use(CONC);
  const deck = (c: Q[]) => clip(clip(c, (q) => q[0] - (solid ? PL : PL - KERB)), (q) => q[1] - (solid ? PL : PL - KERB));
  const around = (c: Q[]): Q[][] => {
    if (c.length < 3 || c.every((q) => along(q) <= RAMP_TOP)) return [c];
    const low = clip(c, (q) => along(q) - RAMP_TOP), high = clip(c, (q) => RAMP_TOP - along(q));
    return [low, clip(high, (q) => RAMP_W - across(q)), clip(high, (q) => RAMP_W + across(q))];
  };
  for (let i = 0; i + 1 < S.length; i++) for (let j = 0; j + 1 < S.length; j++) {
    const a = S[i], b = S[i + 1], c = S[j], d = S[j + 1];
    const wa = i && (i !== 1 || S[1] > 1) ? w : 0, wc = j && (j !== 1 || S[1] > 1) ? w : 0;
    const k = solid || !p.close ? 1 : 0.97 + 0.05 * hash(Math.floor(a / 1.5), Math.floor(c / 1.5));
    for (const q of around(deck(box4(a + wa, c + wc, b, d)))) G.top(q, shade(CONC.c, k));
    if (wa) for (const q of around(deck(box4(a, c, a + wa, d)))) G.top(q, shade(CONC.c, 0.84));
    if (wc) for (const q of around(deck(box4(a + wa, c, b, c + wc)))) G.top(q, shade(CONC.c, 0.84));
  }
  const n = solid || !p.near ? 2 : 4, D = (i: number) => RAMP_TOP + (RAMP_RUN * i) / n;
  for (let i = 0; i < n; i++) {
    G.top([diag(D(i), RAMP_W), diag(D(i + 1), RAMP_W), diag(D(i + 1), -RAMP_W), diag(D(i), -RAMP_W)], shade(CONC.c, 0.93), rampLift);
    for (const sg of [1, -1]) {
      const a = diag(D(i), sg * RAMP_W), b = diag(D(i + 1), sg * RAMP_W), ga = p.g(a[0], a[1]), gb = p.g(b[0], b[1]);
      const du = -sg * R2, dv = sg * R2;
      p.m.col = shade(CONC.c, 0.8);
      p.m.faceTo([p.p(a[0], ga + lift(a[0], a[1]), a[1]), p.p(b[0], gb + lift(b[0], b[1]), b[1]), p.p(b[0], gb + rampLift(b) - 0.01, b[1]), p.p(a[0], ga + rampLift(a) - 0.01, a[1])], du * CA + dv * SA, 0, du * SA - dv * CA);
    }
  }
  G.face(RAMP_A, RAMP_B, R2, R2, shade(CONC.c, 0.85), FOOT, FOOT);
  const K = solid || !p.near ? [0, 1.6, 3.2] : [0, 0.8, 1.6, 2.4, 3.2, 3.9];
  for (const side of [0, 1]) {
    const end = side ? RAMP_B : RAMP_A, last = end[side ? 0 : 1], du = side ? 0 : 1, dv = side ? 1 : 0;
    const at2 = (c: number, o: number): Q => (side ? [c, o] : [o, c]);
    const st = [...K, last];
    for (let i = 0; i + 1 < st.length; i++) {
      const col = shade(CURB.c, 0.95), a = at2(st[i], PL), b = at2(st[i + 1], PL);
      if (!solid && p.near) { G.worn(a, b, du, dv, i + 2 === st.length); continue; }
      if (!solid) {
        const cell = side ? box4(st[i], PL - KERB, st[i + 1], PL) : box4(PL - KERB, st[i], PL, st[i + 1]);
        G.top(clip(cell, (q) => RAMP_W - (side ? -across(q) : across(q))), col);
      }
      G.face(a, b, du, dv, col);
    }
  }
}

function walkway(p: Pen, solid = false) {
  const G = new Paving(p), step = solid || !p.near ? 4 : p.close ? 1.6 : 2.4, tuck = 0.4, IN = -DEEP - tuck, KNEE = OUT - FALL;
  const w = p.close && !solid ? 0.018 : 0;
  p.use(CONC);
  const slab = (U: number[], V: number[]) => {
    for (let i = 0; i + 1 < U.length; i++) for (let j = 0; j + 1 < V.length; j++) {
      const a = U[i], b = U[i + 1], c = V[j], d = V[j + 1], wa = i ? w : 0, wc = j ? w : 0;
      G.top(box4(a + wa, c + wc, b, d), shade(CONC.c, w ? 0.97 + 0.05 * hash(a, c) : 1));
      if (wa) G.top(box4(a, c, a + wa, d), shade(CONC.c, 0.84));
      if (wc) G.top(box4(a + wa, c, b, c + wc), shade(CONC.c, 0.84));
    }
  };
  const curb = (south: boolean, C: number[], painted: boolean) => {
    const at2 = (c: number, o: number): Q => (south ? [c, o] : [o, c]), du = south ? 0 : 1, dv = south ? 1 : 0;
    for (let i = 0; i + 1 < C.length; i++) {
      const a = C[i], b = C[i + 1], base = painted ? CURB.c : CONC.c;
      if (painted && p.near && !solid) { G.worn(at2(a, OUT), at2(b, OUT), du, dv); continue; }
      const col = shade(base, p.close ? (painted ? 0.95 + 0.07 * hash(a, du) : 0.97) : 1);
      if (!solid) G.top(south ? box4(a, OUT - KERB, b, OUT) : box4(OUT - KERB, a, OUT, b), col);
      G.face(at2(a, OUT), at2(b, OUT), du, dv, col);
    }
  };
  const edgeO = solid ? OUT : OUT - KERB;
  const across2 = solid ? [KNEE, edgeO] : [IN, KNEE, edgeO], across3 = solid ? [KNEE, edgeO] : [-DEEP, KNEE, edgeO];
  const TE = UE - TW - PIER, S1 = stations(PL, UE, step, solid ? [UE - END, UE - END / 2] : [TE, UE - END, UE - END / 2]), W1 = stations(PL, LOT, step, [VN - END]), W2 = [LOT, VN - END / 2, VN];
  const S0 = [0, 1.6, 3.2, 4.6, PL];
  slab(solid ? [-1, 0] : [IN, -1, 0], solid ? [-1, 0] : [IN, -1, 0]);
  slab(S0, across2);
  slab(across2, S0);
  slab(S1, across2);
  slab(across2, W1);
  slab(across3, W2);
  if (solid) curb(true, S1, true);
  else { curb(true, S1.filter((c) => c <= TE), true); curb(true, S1.filter((c) => c >= TE), false); }
  curb(false, W1, true);
  curb(false, W2, false);
  const jamb = -DEEP + PIER - 0.02;
  if (!solid) {
    G.face([UE, jamb], [UE, OUT], 1, 0, shade(CONC.c, 0.85));
    G.face([jamb, VN], [OUT, VN], 0, 1, shade(CONC.c, 0.85));
  }
  plaza(p, G, solid);
}

const ROWS = [{ south: true, from: 7.425, n: 13, tail: 6.6 }, { south: false, from: 8.225, n: 6, tail: 6.2 }];
const STALL = 2.75, HEAD = 0.7, PAVE = 0.024, UNDER = 0.012, LINE = 0xc8962a, PAVING = 0xa29b8d;

function lot(p: Pen) {
  const m = p.m;
  p.use(CONC);
  for (const { south, from, n, tail } of ROWS) {
    const V = (c: number, o: number, up: number, col: number) => {
      const u = south ? c : o, v = south ? o : c, [x, z] = xz(u, v);
      m.col = col;
      return m.v(x, p.Y + p.g(u, v) + up, z, 0, 1, 0, x, -z);
    };
    const tri = (a: number, b: number, c: number) => (south ? m.tri(a, b, c) : m.tri(a, c, b));
    const seg = p.close ? 4 : p.near ? 3 : 1, w = p.close ? 0.045 : 0.06, skirt = p.close ? 0.06 : 0, cols = skirt ? 4 : 2;
    for (let i = 0; i <= n; i++) {
      const c = from + i * STALL, seed = i * 7.3 + from, fade = 0.1 + 0.25 * hash(seed, 1);
      let prev = -1;
      for (let j = 0; j <= seg; j++) {
        const o = HEAD + ((tail - HEAD) * j) / seg, v0 = m.nv;
        const k = p.close ? unit(fade + (drift(o * 1.3, seed) - 0.5) * 0.7 + 0.2 * unit(1 - Math.abs(o - 4.6) / 1.5)) : fade;
        const col = mixc(LINE, PAVING, k * 0.7);
        if (skirt) V(c - w - skirt, o, UNDER, PAVING);
        V(c - w, o, PAVE, col); V(c + w, o, PAVE, col);
        if (skirt) V(c + w + skirt, o, UNDER, PAVING);
        if (prev >= 0) for (let q = 0; q < cols - 1; q++) { tri(prev + q, prev + q + 1, v0 + q + 1); tri(prev + q, v0 + q + 1, v0 + q); }
        prev = v0;
      }
    }
    if (!p.close) continue;
    for (let i = 0; i < n; i++) {
      const seed = i * 3.7 + from * 2, r = (j: number) => hash(seed, j);
      if (r(0) < 0.3) continue;
      const c = from + (i + 0.5) * STALL + (r(1) - 0.5) * 0.3, o = 2.2 + r(2) * 1.0, R = 0.35 + r(3) * 0.3, dark = 0.5 + r(4) * 0.2, N = 8;
      const ph = r(5) * 6.28, mid = V(c + (r(6) - 0.5) * 0.1, o, PAVE, shade(PAVING, dark)), i0 = m.nv;
      for (let j = 0; j < N; j++) {
        const t = (j / N) * Math.PI * 2, q = R * (0.85 + 0.18 * Math.sin(2 * t + ph) + 0.12 * Math.sin(3 * t + 2 * ph) + 0.15 * r(10 + j));
        const dc = Math.cos(t) * q, dO = Math.sin(t) * q * 1.4;
        V(c + dc * 0.5, o + dO * 0.5, PAVE, shade(PAVING, dark + (1 - dark) * (0.35 + 0.25 * r(30 + j))));
        V(c + dc, o + dO, UNDER, PAVING);
      }
      for (let j = 0; j < N; j++) {
        const a = i0 + j * 2, b = i0 + ((j + 1) % N) * 2;
        tri(mid, a, b); tri(a, a + 1, b + 1); tri(a, b + 1, b);
      }
    }
  }
}

function arcade(p: Pen, red: Surf) {
  const h = PIER / 2;
  for (const [u, v] of piers()) {
    const g = p.g(u, v);
    if (!p.near) { p.use(red, p.Y || 1e-3).box(u - h, v - h, u + h, v + h, g - 0.4, SOFFIT + 0.02, 3); continue; }
    const R: Q[] = [[-h, -h], [h, -h], [h, h], [-h, h]];
    const rows: Q[] = [[g - 0.4, 0.8], [g + 0.35, 1], [SOFFIT + 0.02, 0.9]];
    let run = 0;
    p.use(red, p.Y || 1e-3);
    for (let i = 0; i < R.length; i++) {
      const a = R[i], b = R[(i + 1) % R.length], e = edge(u + a[0], v + a[1], u + b[0], v + b[1]);
      for (let j = 0; j + 1 < rows.length; j++) {
        const [y0, k0] = rows[j], [y1, k1] = rows[j + 1];
        const V = (s: number, y: number, k: number) => { p.m.col = shade(red.c, k); return p.m.v(...at(e, s, p.Y + y, 0), e.nx, 0, e.nz, run + s + u, y); };
        p.m.q(V(0, y0, k0), V(e.len, y0, k0), V(e.len, y1, k1), V(0, y1, k1));
      }
      run += e.len;
    }
  }
  if (p.lod > 1) return;
  p.use(CEIL);
  if (p.near) {
    const C = (u: number, v: number, k: number) => { p.m.col = shade(CEIL.c, k); const [x, y, z] = p.p(u, SOFFIT - 0.01, v); return p.m.v(x, y, z, 0, -1, 0, x, z); };
    p.m.q(C(-DEEP, -DEEP, 0.72), C(-DEEP, 0, 0.8), C(0, 0, 1), C(0, -DEEP, 0.8));
    p.m.q(C(0, -DEEP, 0.8), C(0, 0, 1), C(UE, 0, 1), C(UE, -DEEP, 0.8));
    p.m.q(C(-DEEP, 0, 0.8), C(-DEEP, VN, 0.8), C(0, VN, 1), C(0, 0, 1));
  } else {
    p.lid(-DEEP, -DEEP, UE, 0, SOFFIT - 0.01, -1);
    p.lid(-DEEP, 0, 0, VN, SOFFIT - 0.01, -1);
  }
  p.use(LINTEL);
  const lintel = (u0: number, v0: number, u1: number, v1: number) => p.box(u0, v0, u1, v1, SOFFIT - 0.03, SOFFIT + 0.06, 2);
  if (p.near) {
    const S = [-h, ...Array.from({ length: 8 }, (_, n) => (n + 1) * BAY_S), UE - h], W = [...Array.from({ length: 6 }, (_, n) => W0 + n * BAY_W), VN - h];
    for (let i = 0; i + 1 < S.length; i++) lintel(i ? S[i] + h : 0, -0.12, S[i + 1] - h, 0.012);
    for (let i = 0; i + 1 < W.length; i++) lintel(-0.12, W[i] + h, 0.012, W[i + 1] - h);
    lintel(-0.12, -0.12, 0.012, W[0] - h);
    lintel(UE - 0.12, -DEEP + PIER - 0.02, UE + 0.012, -PIER);
    lintel(-DEEP + PIER - 0.02, VN - 0.12, -PIER, VN + 0.012);
  } else {
    lintel(0, -0.12, UE + 0.012, 0.012);
    lintel(-0.12, -0.12, 0.012, VN + 0.012);
    lintel(UE - 0.12, -DEEP, UE + 0.012, -0.12);
    lintel(-DEEP, VN - 0.12, -0.12, VN + 0.012);
  }
  if (!p.near) return;
  const light = (u: number, v: number) => {
    const [x, z] = xz(u, v), y = p.Y + SOFFIT - 0.03, n = p.close ? 8 : 6;
    const disc = (r: number, h: number) => p.m.faceTo(Array.from({ length: n }, (_, i): P3 => [x + Math.cos((i * 2 * Math.PI) / n) * r, h, z + Math.sin((i * 2 * Math.PI) / n) * r]), 0, -1, 0);
    if (p.close) { p.use(IRON); disc(0.13, y + 0.01); }
    p.use(GLOW); disc(0.1, y);
  };
  for (let n = 0; n < 8; n++) for (const f of [0.3, 0.7]) light((n + f) * BAY_S, -1.15);
  for (let n = 0; n < 5; n++) for (const f of [0.3, 0.7]) light(-1.15, W0 + (n + f) * BAY_W);
  light(-1.1, -1.1); light(UE - 1.2, -1.15); light(-1.15, VN - 1.2);
}

function fascia(p: Pen, brown: Surf) {
  const band = (e: Edge, s0: number, s1: number, y1: number) => {
    p.soldiers(e, s0, s1, B0, brown);
    p.soldiers(e, s0, s1, y1 - COURSE, brown);
  };
  band(SOUTH.e, TW, UE - 0.4, B1);
  band(WEST.e, 0.4, VN - TW, B1);
  if (p.near) {
    p.use(flat(0x4a3a34));
    for (let n = 2; n < 8; n += 2) { const s = SOUTH.s(n * BAY_S); p.face(SOUTH.e, s - 0.012, s + 0.012, SOFFIT + 0.07, TOP - 0.12, 0.014); }
    for (const n of [2, 4]) { const s = W0 + n * BAY_W; p.face(WEST.e, s - 0.012, s + 0.012, SOFFIT + 0.07, TOP - 0.12, 0.014); }
  }
  const generated = (id: string, name: RegExp) => {
    if (hasModelledFront(id)) return false;
    const mine = (p.k.model.cover ?? []).filter((c) => c.own.some((n) => name.test(n)));
    return mine.length <= 2;
  };
  const race = (e: Edge, s: number, len: number, c: number) => { p.use(flat(c)); p.blk(e, s - len / 2, s + len / 2, MID - 0.12, MID + 0.1, 0.1, true); };
  if (generated('d-p-dough', /dough/i)) race(WEST.e, W0 + 3 * BAY_W + 0.3, 7.0, 0x5a5550);
  if (generated('sportsworld', /sportsworld/i)) race(SOUTH.e, SOUTH.s(5.5 * BAY_S + 0.3), 4.5, 0x6a645e);
  if (generated('fasprint', /fasprint/i)) {
    const fs = W0 + 4.5 * BAY_W - 0.2, ks = fs + 2.4;
    if (p.close) p.shape(WEST.e, ROO, ks, MID + 0.05, 0.8, 0.12, 0.03, WHITE, flat(0x55524e)); else p.shape(WEST.e, ROO_HALF, ks, MID + 0.05, 0.8, 0.12, 0.12, WHITE);
    if (p.near) {
      p.shape(WEST.e, POUCH, ks, MID + 0.05, 0.8, 0.126, 0.126, flat(0x7fc4b8));
      p.shape(WEST.e, EYE, ks, MID + 0.05, 0.8, 0.126, 0.126, IRON);
    }
  }
  if (p.close) {
    const cam = (e: Edge, s: number) => {
      const y = p.Y + B0 + COURSE + 0.12;
      p.on(e, flat(0xd8d8d4)).boss(s, y, [[0.06, 0], [0.045, 0.05], [0.05, 0.16]], 6);
      p.on(e, flat(0x1a1a1c, SURF.glass)).boss(s, y, [[0.05, 0.16], [0, 0.17]], 6);
    };
    cam(edge(UE, -TW, UE, 0), 0.52);
    cam(SOUTH.e, TW + 0.3);
  }
  const ring: Q[] = [[0, 0], [0, VN - TW], [UE - TW, 0], [0, 0], [UE, VS], [UE, -TW], [UW, VS], [UE, VS], [UW, VN], [UW, VS], [-TW, VN], [UW, VN]];
  for (let i = 0; i < ring.length; i += 2) {
    const e = edge(...ring[i], ...ring[i + 1]), ext = (q: Q) => ((q[0] === UE || q[0] === UW) && q[1] === VS) || (q[0] === UW && q[1] === VN) ? 0.06 : 0;
    p.use(STEEL).ebox(e, -ext(ring[i]), e.len + ext(ring[i + 1]), TOP - 0.12, TOP + 0.04, -0.22, 0.06);
    if (p.close && i < 6) { p.use(dim(STEEL, 1.3)); for (let s = 3; s < e.len - 0.5; s += 3) p.face(e, s - 0.05, s + 0.05, TOP - 0.12, TOP + 0.04, 0.066); }
  }
}

function leaf(p: Pen, e: Edge) {
  const s = e.len / 2, y = (B0 + EAVES - 0.38) / 2 - 0.06, k = 0.8;
  const teal = flat(0x3a9a8e), rim = flat(0xbfe0da);
  if (p.near) {
    const O = p.close ? EMBLEM : LEAF_HALF;
    p.shape(e, O, s, y, k, 0.17, 0.02, teal, flat(0x1a1c1c));
    p.use(rim);
    const L = O.map(([a, b]): Q => [s + a * k, y + b * k]);
    L.forEach((a, i) => p.stroke(e, a, L[(i + 1) % L.length], 0.022, 0.174));
    p.use(flat(0x1f5a55));
    for (const v of EMBLEM_VEINS) for (let i = 0; i + 1 < v.length; i++) p.stroke(e, [s + v[i][0] * k, y + v[i][1] * k], [s + v[i + 1][0] * k, y + v[i + 1][1] * k], 0.016, 0.178);
  } else p.shape(e, LEAF_FEW, s, y, k, 0.12, 0.12, teal);
}

function tower(p: Pen, [cu, cv]: Q, brown: Surf) {
  const h = TW / 2;
  const sides = [edge(cu + h, cv + h, cu - h, cv + h), edge(cu + h, cv - h, cu + h, cv + h)];
  for (const e of sides) {
    p.soldiers(e, 0.4, TW - 0.4, B0, brown);
    p.soldiers(e, 0.4, TW - 0.4, EAVES - 0.38 - COURSE, brown);
    leaf(p, e);
  }
  cap(p, cu, cv);
}

function cap(p: Pen, cu: number, cv: number) {
  const R = TW / 2 + 0.08, y0 = EAVES + 0.03, rise = 1.05, green = flat(0x5c8a6c);
  const C: Q[] = [[-1, -1], [1, -1], [1, 1], [-1, 1]], apex = p.p(cu, y0 + rise, cv), O = p.p(cu, y0, cv);
  if (p.lod < 2) p.use(dim(green, 0.75)).box(cu - R, cv - R, cu + R, cv + R, EAVES - 0.02, y0, 2);
  for (let i = 0; i < 4; i++) {
    const a = C[i], b = C[(i + 1) % 4], A = p.p(cu + a[0] * R, y0, cv + a[1] * R), B = p.p(cu + b[0] * R, y0, cv + b[1] * R);
    const dx = (A[0] + B[0]) / 2 - O[0], dz = (A[2] + B[2]) / 2 - O[2];
    p.use(green).m.faceTo([A, B, apex], dx, 1, dz);
    if (!p.near) continue;
    const ex = (B[0] - A[0]) / (2 * R), ez = (B[2] - A[2]) / (2 * R);
    const rib = (t: number, f: number, w: number, hgt: number) => {
      const P = (q: number, side: number, up: number): P3 => [A[0] + (B[0] - A[0]) * t - dx * q + ex * side, A[1] + rise * q + up, A[2] + (B[2] - A[2]) * t - dz * q + ez * side];
      for (const sg of [-1, 1]) p.m.faceTo([P(0, sg * w, 0), P(f, sg * w, 0), P(f, 0, hgt), P(0, 0, hgt)], ex * sg, 0.5, ez * sg);
    };
    p.use(dim(green, 0.72));
    const n = 10;
    for (let j = 1; j < n; j++) { const t = j / n; rib(t, 1 - Math.abs(t * 2 - 1), 0.016, 0.035); }
    const hx = A[0] - O[0], hz = A[2] - O[2], hl = Math.hypot(hx, hz), sx = (-hz / hl) * 0.06, sz = (hx / hl) * 0.06;
    const Hp = (q: number, sg: number, up: number): P3 => [A[0] - hx * q + sx * sg, A[1] + rise * q + up, A[2] - hz * q + sz * sg];
    p.use(dim(green, 0.75));
    for (const sg of [-1, 1]) p.m.faceTo([Hp(0.02, sg, -0.03), Hp(0.97, sg * 0.5, -0.03), Hp(0.97, 0, 0.035), Hp(0.02, 0, 0.035)], sx * sg, 0.5, sz * sg);
  }
  if (p.near) p.use(dim(green, 0.9)).cyl(cu, cv, y0 + rise - 0.1, y0 + rise + 0.05, 0.14, 0.01, 8);
}

function serviceDoor(p: Pen, e: Edge, s: number) {
  const g = p.gAt(e, s, 0.5), k = p.close ? { ...p.k, close: false } : p.k;
  craftDoor(k, { e, s0: s - 0.48, s1: s + 0.48, y0: g + 0.06, y1: g + 2.18 }, { kind: 'steel', color: 0xbdb5a4, frame: 0x4b4541, handle: 'lever', latch: 'right', keep: true });
  if (p.close) {
    p.use(CONC); p.blk(e, s - 0.7, s + 0.7, g - 0.4, g + 0.06, 0.35);
    p.use(STEEL); p.blk(e, s - 0.7, s + 0.7, g + 2.24, g + 2.3, 0.05);
  }
}

function rear(p: Pen) {
  const e = edge(UW, VS, UE, VS), s = (u: number) => u - UW;
  const doors = [-8, 1, 7, 13, 20, 27.5, 35, 42];
  for (const u of doors) serviceDoor(p, e, s(u));
  const pipe = flat(0x5c544e);
  p.use(pipe);
  p.blk(e, s(-9), s(43), 3.6, 3.66, 0.07);
  p.blk(e, s(-9), s(43), 3.85, 3.9, 0.06);
  if (!p.near) return;
  for (const u of [13, 20, 27.5, 35, 42]) {
    const x = s(u) + 2.6, g = p.gAt(e, x, 0.5);
    p.use(pipe).blk(e, x - 0.03, x + 0.03, g + 1.2, 3.6, 0.06);
  }
  const bank = (c: number, n: number) => {
    const g = p.gAt(e, c, 0.5);
    p.use(flat(0x74767a)).blk(e, c - 0.25, c + (n - 1) * 0.45 + 0.25, g + 1.85, g + 2.05, 0.14);
    p.use(pipe).blk(e, c - 0.05, c + 0.05, g + 2.05, 3.6, 0.08);
    for (let i = 0; i < n; i++) {
      const x = c + i * 0.45;
      p.use(flat(0x85878a)).blk(e, x - 0.16, x + 0.16, g + 1.2, g + 1.72, 0.13);
      p.use(pipe).blk(e, x - 0.03, x + 0.03, g + 1.72, g + 1.85, 0.07);
      if (p.close) p.on(e, flat(0x8e9698, SURF.glass)).boss(x, p.Y + g + 1.48, [[0.1, 0.13], [0.1, 0.2], [0, 0.24]], 6);
      else p.use(flat(0x8e9698, SURF.glass)).face(e, x - 0.08, x + 0.08, g + 1.4, g + 1.56, 0.14);
    }
  };
  bank(s(-5.6), 4); bank(s(3.2), 4);
}

function vacant(p: Pen, e: Edge, s0: number, s1: number) {
  const g = p.gAt(e, (s0 + s1) / 2, 0.6) + LIFT, top = SOFFIT - 0.02, head = g + 2.1;
  const fit = craftDoor(p.k, { e, s0, s1, y0: g, y1: head }, { kind: 'storefront', color: 0x1f1d1c, run: [s0, s1], bay: 1.15, at: s0 + 1.7, width: 1.0, transom: top - head - 0.13, base: 0.1, depth: 0.13, keep: true });
  if (!fit || !p.near) return;
  const on = signFrame(p.k, e), o = fit.glass + 0.006;
  const ny = (head + 0.07 + top - 0.06) / 2;
  p.use(flat(0x1f1d1c)).face(e, fit.a, fit.b, head + 0.07, top - 0.06, fit.glass + 0.03);
  lettering(on, '39', fit.s, ny, { style: 'flat', face: 'sans', h: 0.14, color: 0xe8e8e4, o: fit.glass + 0.036 });
  if (!p.close) return;
  p.use(flat(0xd9d7d0)).face(e, fit.s - 0.15, fit.s + 0.15, g + 1.28, g + 1.66, o);
  lettering(on, 'CLOSED', fit.s, g + 1.56, { style: 'flat', face: 'bold', h: 0.045, w: 0.24, color: 0x9a2a24, o: o + 0.004 });
  p.use(flat(0x6a6a6a));
  for (let i = 0; i < 5; i++) p.face(e, fit.s - 0.11, fit.s + (i === 4 ? 0.02 : 0.11), g + 1.48 - i * 0.035, g + 1.492 - i * 0.035, o + 0.004);
}

const SPLITS: [string, boolean, Q, number, number, number][] = [
  ['choong-man-chicken', true, [-1132.022, -259.229], 1.065, 1.22, 2.44],
  ['lelands-barbershop', true, [-1136.322, -259.266], 1.06, 1.25, 2.41],
  ['lelands-barbershop', true, [-1136.322, -259.266], 3.71, 1.25, 2.41],
  ['indian-chaat-cafe', true, [-1170.121, -259.558], 3.53, 1.37, 2.29],
  ['fasprint', false, [-1177.226, -282.12], 1.125, 1.17, 2.49],
  ['fasprint', false, [-1177.226, -282.12], 3.925, 1.17, 2.49],
  ['d-p-dough', false, [-1177.308, -272.62], 1.1, 1.21, 2.45],
  ['d-p-dough', false, [-1177.308, -272.62], 3.57, 1.21, 2.45],
];
function splits(p: Pen) {
  if (!p.near) return;
  const back = edge(UE, -DEEP, -DEEP, -DEEP), west = edge(-DEEP, -DEEP, -DEEP, VN);
  for (const [id, south, [x, z], d, y, head] of SPLITS) {
    if (hasModelledFront(id)) continue;
    const e = south ? back : west, s = (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz + d;
    p.on(e, flat(0x1f1d1c)).slab(s - 0.03, s + 0.03, y + 0.14, y + head - 0.06, 0.35, NO.top | NO.bottom, 0.26);
  }
}

function bin(p: Pen, u: number, v: number) {
  const [x, z] = xz(u, v), y = p.Y + p.g(u, v) + lift(u, v), n = 12, R = 0.29, top = 0.8, green = 0x2c5e45;
  if (!p.close) {
    p.use(flat(green)); lathe(p.m, x, z, [[R, y - 0.05], [R, y + 0.68]], 8, shade(green, 0.85));
    p.use(flat(0x1e1e1e)); lathe(p.m, x, z, [[R + 0.01, y + 0.68], [R + 0.01, y + top], [0.22, y + top + 0.11], [0, y + top + 0.12]], 8, 0x1e1e1e);
    return;
  }
  const at2 = (t: number, h: number, r: number) => p.m.v(x + Math.cos(t) * r, y + h, z - Math.sin(t) * r, Math.cos(t), 0, -Math.sin(t), t * r, h);
  p.use(flat(green));
  lathe(p.m, x, z, [[R, y - 0.05], [R, y + top]], n, green, (h) => (h - y < 0.1 ? 0.82 : 1));
  lathe(p.m, x, z, [[R + 0.012, y - 0.05], [R + 0.012, y + 0.06]], n, shade(green, 0.85));
  lathe(p.m, x, z, [[R + 0.012, y + top - 0.05], [R + 0.012, y + top]], n, green);
  if (p.close) {
    const cols = 20, rows = 10, da = (Math.PI * 2) / cols, dh = (top - 0.12) / (rows + 1), r = R + 0.006;
    p.use(flat(0x14201a));
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const t = (i + (j % 2) / 2) * da, h = 0.06 + (j + 1) * dh;
      p.m.col = shade(0x1b2c23, 0.85 + 0.35 * (((i * 7 + j * 13) % 5) / 4));
      p.m.q(at2(t, h - dh * 0.7, r), at2(t + da * 0.35, h, r), at2(t, h + dh * 0.7, r), at2(t - da * 0.35, h, r));
    }
  }
  const m = p.m, i0 = m.nv, black = 0x1c1d1e;
  p.use(flat(black));
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * Math.PI * 2, k = i % n, drop = 0.13 + 0.04 * Math.sin(3 * t + u) + 0.025 * Math.sin(7 * t + v);
    m.col = shade(black, k % 2 ? 1.25 : 1);
    at2(t, top - drop, R + 0.016); at2(t, top + 0.005, R + 0.018);
  }
  for (let i = 0; i < n; i++) m.q(i0 + i * 2, i0 + i * 2 + 2, i0 + i * 2 + 3, i0 + i * 2 + 1);
  const lid: Q[] = [[R + 0.018, top + 0.005], [R + 0.012, top + 0.04], [0.27, top + 0.085], [0.21, top + 0.12], [0.15, top + 0.135], [0.13, top + 0.12], [0.13, top + 0.06], [0, top + 0.06]];
  lathe(m, x, z, lid.map(([a, b]): Q => [a, y + b]), n, 0x232425, (_h, a) => (a < 0.14 ? 0.4 : 1));
}

const RACKS: [number, number, number, number][] = [[4.4, 1.5, 1, 0], [1.5, 4.4, 0, 1]];
function rack(p: Pen, [cu, cv, du, dv]: [number, number, number, number]) {
  const y = p.g(cu, cv) + lift(cu, cv), r = 0.17, n = p.close ? 6 : p.near ? 3 : 2, path: Q[] = [[-0.51, -0.05]];
  for (let k = 0; k < 3; k++) {
    const up = k % 2 === 0, cx = -0.34 + k * 0.34, cy = up ? 0.72 : 0.36;
    for (let i = 0; i <= n; i++) { const t = Math.PI * (1 - i / n); path.push([cx + Math.cos(t) * r, cy + Math.sin(t) * r * (up ? 1 : -1)]); }
  }
  path.push([0.51, -0.05]);
  p.use(flat(0x2a9c8e));
  tube(p.m, path.map(([x, h]) => p.p(cu + du * x, y + h, cv + dv * x)), 0.032, p.close ? 6 : p.near ? 4 : 3);
  if (p.close) for (const x of [-0.51, 0.51]) p.cyl(cu + du * x, cv + dv * x, y - 0.02, y + 0.015, 0.08, 0.08, 8);
}

function fittings(p: Pen) {
  for (const r of RACKS) rack(p, r);
  const back = edge(UE, -DEEP, -DEEP, -DEEP);
  vacant(p, back, UE - 10.4, UE - 5.9);
  const c = UE + 1.3, g = p.gAt(back, c, 0.5) + 0.05;
  craftDoor(p.k, { e: back, s0: c - 0.46, s1: c + 0.46, y0: g, y1: g + 2.15 }, { kind: 'steel', color: 0x2a2224, frame: 0x1c1a1a, handle: 'lever', latch: 'left', keep: true });
  const west = edge(-DEEP, -DEEP, -DEEP, VN), m0 = 0.25, m1 = 1.45, mg = p.gAt(west, 0.85, 0.5) + 0.05, my = mg + 0.95;
  p.use(flat(0x2b2b2d)).blk(west, m0, m1, my, my + 0.62, 0.1, true);
  if (!p.near) return;
  p.use(flat(0x4a4b4e));
  p.plain = true;
  for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) {
    const a = m0 + 0.03 + i * 0.19, b = my + 0.03 + j * 0.29;
    p.use(flat(0x4a4b4e)).blk(west, a, a + 0.18, b, b + 0.27, 0.11);
    if (p.close) { p.use(flat(0x9a9a96, SURF.metal)).face(west, a + 0.13, a + 0.15, b + 0.12, b + 0.15, 0.115); p.use(flat(0x1a1a1a)).face(west, a + 0.03, a + 0.15, b + 0.2, b + 0.225, 0.115); }
  }
  p.use(flat(0x8d8b86)).blk(back, UE + 0.3, UE + 0.52, g + 0.18, g + 0.4, 0.02);
  p.use(flat(0x3a3a38)); for (let y = 0.22; y < 0.37; y += 0.045) p.face(back, UE + 0.33, UE + 0.49, g + y, g + y + 0.02, 0.025);
  for (const [u, v] of [[BAY_S + 0.75, -0.4], [UE - TW - PIER - 0.4, -0.4], [-0.4, W0 + 4 * BAY_W - 0.75]] as Q[]) bin(p, u, v);
  splits(p);
  p.use(flat(0x8a8a86)).box(1, -10.2, 43, -10.14, TOP + 0.15, TOP + 0.21, 0);
  p.use(flat(0x77746e));
  for (let u = 2; u < 43; u += 6) p.box(u - 0.1, -10.35, u + 0.1, -10.0, TOP, TOP + 0.15);
}

export default {
  id: 'osm:way/207772317',
  noPosters: true,
  arrange(_city, model) {

    const all = model.detail ?? [];
    for (const d of all) {
      if (d.roof.shape !== 'pyramidal') continue;
      const st = d.style;
      if (d.ids.has(st) && all.every((o) => (o === d || o.style !== st) && o.walls.every((w) => w.style !== st))) st.cornice = 0.001;
      const r = d.roof, { cx, cz } = r.box;
      const faces = r.faces.map((f) => f.map(([x, y, z]): P3 => [cx + (x - cx) * 0.85, r.eave + (y - r.eave) * 0.8 - 0.05, cz + (z - cz) * 0.85]));
      d.roof = { ...r, faces, ridges: [], eaves: [] };
    }
  },
  draw(k) {
    if (k.index !== 0) return;
    const p = new Pen(k), red = k.detail.style.wall;
    const brown = material('brick_crisp_neutral', '#62504c', flat(0x62504c, SURF.brick3));
    arcade(p, red);
    if (k.lod > 1) {
      for (const [cu, cv] of TOWERS) {
        const h = TW / 2;
        cap(p, cu, cv);
        p.use(flat(0x3f9e94));
        for (const e of [edge(cu + h, cv + h, cu - h, cv + h), edge(cu + h, cv - h, cu + h, cv + h)]) p.face(e, h - 0.32, h + 0.32, 3.76, 4.4, 0.1);
      }
      return;
    }
    walkway(p);
    lot(p);
    k.castLight(p.p(24, SOFFIT - 0.3, -1.0), { color: 0xffd9a8, intensity: 2.5, range: 16 });
    k.castLight(p.p(-1.0, SOFFIT - 0.3, 12), { color: 0xffd9a8, intensity: 2.5, range: 14 });
    fascia(p, brown);
    for (const t of TOWERS) tower(p, t, brown);
    p.plain = true; rear(p); p.plain = false;
    fittings(p);
  },
  collide(k) {
    if (k.index !== 0) return;
    const p = new Pen(k), h = PIER / 2;
    for (const [u, v] of piers()) p.box(u - h, v - h, u + h, v + h, p.g(u, v) - 0.5, SOFFIT, 3);
    walkway(p, true);
    for (const [u, v, du, dv] of RACKS) { const g = p.g(u, v), a = 0.05 + du * 0.48, b = 0.05 + dv * 0.48; p.box(u - a, v - b, u + a, v + b, g - 0.5, g + 0.9, 3); }
  },
} satisfies Site;
