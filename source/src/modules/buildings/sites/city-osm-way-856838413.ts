import { SURF, type MassSite, type MeshBuf, type Model, type P3, type Site, type Surf, type XZ } from './_api.ts';


const flat = (c: number, s: number = SURF.plain): Surf => ({ s, c });

function hollow(model: Model) {
  model.doors = [];
  model.columns = [];
  model.masses.forEach((q, i) => {
    const d = model.detail![i];
    d.walls = [];
    d.elements = [];
    d.gables = d.hollows = d.arcs = undefined;
    d.style.parapet = d.style.cornice = d.style.plinthH = 0;
    d.style.bands = false;
    d.style.trimGiven = false;
    d.style.feat = new Set();
    d.roof = { ...d.roof, shape: 'other', faces: [], walls: [], flat: [], eaves: [], ridges: [], grid: undefined, slab: undefined, skirt: undefined, backs: undefined, glazing: undefined };
    q.grounded = true;
  });
}

function frame(cx: number, cz: number, ux: number, uz: number) {
  const l = Math.hypot(ux, uz); ux /= l; uz /= l;
  const P = (u: number, v: number, y: number): P3 => [cx + ux * u - uz * v, y, cz + uz * u + ux * v];
  return {
    P, ux, uz,
    box(m: MeshBuf, u0: number, u1: number, v0: number, v1: number, y0: number, y1: number, open = 1) {
      const c = P((u0 + u1) / 2, (v0 + v1) / 2, 0);
      m.box(c[0], y0, c[2], u1 - u0, y1 - y0, v1 - v0, ux, uz, open);
    },
    face(m: MeshBuf, pts: P3[], du: number, dv: number, dy: number) {
      m.faceTo(pts.map(([u, v, y]) => P(u, v, y)), ux * du - uz * dv, dy, uz * du + ux * dv);
    },
  };
}

function both(m: MeshBuf, p: P3[], dx: number, dy: number, dz: number) { m.faceTo(p, dx, dy, dz); m.faceTo(p, -dx, -dy, -dz); }

const CONC = flat(0xa8a49b, SURF.concrete), RISER = flat(0x8c887f, SURF.concrete), WALK = flat(0xc6c2b8, SURF.concrete), OUTER = flat(0xa9a59c, SURF.concrete);
const PAD = flat(0x1e2940), SEAM = flat(0x121a2b), CAP = flat(0xbdb9b0, SURF.concrete);
const ALU = flat(0x9fa4a8), ALU2 = flat(0x979ca1), LIP = flat(0x7c8186), LEG = flat(0x6a6f73);
const IRON = flat(0x2a2c2f), CABLE = flat(0x2b2d30), POLE = flat(0x3b3d40), BIN = flat(0x24503a), FAR = flat(0x9a9c9e);

const FRONT: XZ[] = [[-252.6, 1176], [-252.6, 1193.05], [-252.6, 1202.2], [-247.5, 1209.6], [-239.6, 1214], [-231.5, 1214], [-212, 1214]];
const BACK: XZ[] = [[-255.4, 1176.8], [-257.5, 1181], [-260.2, 1188.2], [-261.8, 1194.8], [-262.8, 1200.8], [-262.7, 1206.5], [-261.5, 1210.6], [-249.4, 1222.5], [-243.4, 1224.8], [-238.5, 1225], [-223.7, 1220.9], [-214, 1215.9]];
const PRESS: [XZ, XZ] = [[-261.5, 1210.6], [-249.4, 1222.5]];

const FW = 0.8, D = 0.7, N = 12, Y0 = 1.0, RISE = 0.2, LANE = 1.2;
const TOPY = Y0 + N * RISE;
const rowD = (i: number) => (i < 0 ? 0 : FW + i * D);
const rowY = (i: number) => Y0 + (i + 1) * RISE;

const sub = (a: XZ, b: XZ): XZ => [a[0] - b[0], a[1] - b[1]];
const unit = (a: XZ): XZ => { const l = Math.hypot(a[0], a[1]) || 1; return [a[0] / l, a[1] / l]; };
const dot = (a: XZ, b: XZ) => a[0] * b[0] + a[1] * b[1];
const p3 = (a: XZ, y: number): P3 => [a[0], y, a[1]];

function clip(poly: XZ[], f: (p: XZ) => number): XZ[] {
  const out: XZ[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], fa = f(a), fb = f(b);
    if (fa >= 0) out.push(a);
    if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}
const area = (p: XZ[]) => { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s) / 2; };

interface Sec {
  o: XZ; t: XZ; n: XZ; len: number; region: XZ[]; first: number;
  rows: Map<number, [number, number]>;
  aisles: number[];
  W(p: XZ): XZ;
}

function tidy(p: XZ[]): XZ[] {
  const q = p.filter((a, i) => { const b = p[(i + 1) % p.length]; return Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.01; });
  return q.filter((b, i) => { const a = q[(i + q.length - 1) % q.length], c = q[(i + 1) % q.length]; return Math.abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) > 1e-3; });
}

let layout: Sec[] | null = null;
function sections(): Sec[] {
  if (layout) return layout;
  const T = FRONT.slice(1).map((b, i) => unit(sub(b, FRONT[i])));
  const Nn = T.map(([x, z]): XZ => [-z, x]);
  const J = FRONT.map((_, i) => unit(i === 0 ? Nn[0] : i === T.length ? Nn[i - 1] : [Nn[i - 1][0] + Nn[i][0], Nn[i - 1][1] + Nn[i][1]]));
  const outline: XZ[] = [[-252.6, 1174], ...FRONT.slice(1, -1), [-210, 1214], ...[...BACK].reverse()];
  layout = T.map((t, j) => {
    const o = FRONT[j], e = FRONT[j + 1], n = Nn[j], len = Math.hypot(e[0] - o[0], e[1] - o[1]);
    const L = (p: XZ): XZ => [dot(sub(p, o), t), dot(sub(p, o), n)];
    const W = (p: XZ): XZ => [o[0] + t[0] * p[0] + n[0] * p[1], o[1] + t[1] * p[0] + n[1] * p[1]];
    const ja = L([o[0] + J[j][0], o[1] + J[j][1]]), jb = L([e[0] + J[j + 1][0], e[1] + J[j + 1][1]]);
    const ka = ja[0] / ja[1], kb = (jb[0] - len) / jb[1];
    const left = (d: number) => ka * d, right = (d: number) => len + kb * d;
    const first = j === 0 ? 3 : j === T.length - 1 ? 2 : -1;
    let region = clip(clip(outline.map(L), (p) => p[0] - left(p[1])), (p) => right(p[1]) - p[0]);
    region = tidy(clip(region, (p) => p[1] - rowD(first)));
    const rows = new Map<number, [number, number]>();
    let prev: [number, number] = [-1e9, 1e9];
    for (let i = first; i < N; i++) {
      const d1 = rowD(i + 1), band = clip(region, (p) => p[1] - (d1 + (i === N - 1 ? 0 : LANE)));
      if (i === first && first < 0) { rows.set(i, [-1e9, 1e9]); continue; }
      if (band.length < 3 || area(band) < 0.05) break;
      let s0 = Math.max(prev[0], Math.min(...band.map((p) => p[0]))), s1 = Math.min(prev[1], Math.max(...band.map((p) => p[0])));
      if (s1 - s0 < 2.4) break;
      prev = [s0, s1];
      if (s0 <= left(d1) + 0.6) s0 = -1e9;
      if (s1 >= right(d1) - 0.6) s1 = 1e9;
      rows.set(i, [s0, s1]);
    }
    if (first >= 0) rows.set(first, [-1e9, 1e9]);
    const aisles = j === 0 ? [len - 0.7] : j === 5 ? [0.7] : j === 1 ? [len - 1.2] : j === 4 ? [1.2] : [len / 2];
    return { o, t, n, len, region, first, rows, aisles, W };
  });
  return layout;
}

const within = (p: XZ[], [a, b]: [number, number]) => clip(clip(p, (q) => q[0] - a), (q) => b - q[0]);
const beyond = (p: XZ[], d: number) => clip(p, (q) => q[1] - d);

function pieces(S: Sec, i: number): XZ[][] {
  const own = beyond(within(S.region, S.rows.get(i)!), rowD(i)), next = S.rows.get(i + 1);
  if (!next) return [tidy(own)];
  const d1 = rowD(i + 1), back = beyond(own, d1);
  return [clip(own, (q) => d1 - q[1]), clip(back, (q) => next[0] - q[0]), clip(back, (q) => q[0] - next[1])].map(tidy).filter((p) => p.length > 2 && area(p) > 0.02);
}

function wall(m: MeshBuf, a: XZ, b: XZ, y0: number, y1: number, nx: number, nz: number) { m.faceTo([p3(a, y0), p3(b, y0), p3(b, y1), p3(a, y1)], nx, 0, nz); }

function heightAt(S: Sec, s: number, d: number) {
  let y = rowY(S.first);
  for (const [i, [a, b]] of S.rows) if (d >= rowD(i) && s >= a && s <= b) y = rowY(i);
  return y;
}

function bench(k: MassSite, S: Sec, s0: number, s1: number, d: number, y: number, alt: boolean) {
  const m = k.m, a = d + 0.36, b = d + 0.62, h = y + 0.43, lo = h - 0.05;
  const Q = (s: number, e: number, v: number) => p3(S.W([s, e]), v);
  const [nx, nz] = S.n, [tx, tz] = S.t;
  m.paint(alt ? ALU2 : ALU).faceTo([Q(s0, a, h), Q(s1, a, h), Q(s1, b, h), Q(s0, b, h)], 0, 1, 0);
  m.paint(LIP).faceTo([Q(s0, a, lo), Q(s1, a, lo), Q(s1, a, h), Q(s0, a, h)], -nx, 0, -nz);
  if (k.close) {
    m.faceTo([Q(s0, b, lo), Q(s1, b, lo), Q(s1, b, h), Q(s0, b, h)], nx, 0, nz);
  }
  m.paint(LEG);
  const c = Math.max(1, Math.round((s1 - s0) / (k.close ? 3 : 5)));
  for (let j = 0; j <= c; j++) {
    const s = s0 + 0.25 + ((s1 - s0 - 0.5) * j) / c;
    both(m, [Q(s, a + 0.09, y), Q(s, b - 0.09, y), Q(s, b - 0.09, lo), Q(s, a + 0.09, lo)], tx, 0, tz);
  }
}

function rail(k: MassSite, path: P3[], solid = false) {
  const m = k.m, H = 1.05;
  m.paint(IRON);
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i], b = path[i + 1], nx = b[2] - a[2], nz = a[0] - b[0], L = Math.hypot(nx, nz);
    if (L < 0.05) continue;
    const u = (p: P3, h: number): P3 => [p[0], p[1] + h, p[2]];
    if (solid) { both(m, [a, b, u(b, H), u(a, H)], nx, 0, nz); continue; }
    if (k.close) m.beam(u(a, H), u(b, H), 0.05); else both(m, [u(a, H - 0.06), u(b, H - 0.06), u(b, H), u(a, H)], nx, 0, nz);
    if (k.lod > 0) continue;
    both(m, [u(a, 0.5), u(b, 0.5), u(b, 0.54), u(a, 0.54)], nx, 0, nz);
    const c = Math.max(1, Math.round(L / 3));
    for (let j = i ? 1 : 0; j <= c; j++) m.box(a[0] + ((b[0] - a[0]) * j) / c, a[1] + ((b[1] - a[1]) * j) / c - 0.1, a[2] + ((b[2] - a[2]) * j) / c, 0.05, H + 0.1, 0.05, 1, 0, 3);
  }
}

function terraces(k: MassSite, S: Sec, j: number, solid: boolean) {
  const m = k.m, B = k.model.base, low = B - 1.2, lod = solid ? 2 : k.lod;
  const [nx, nz] = S.n, [tx, tz] = S.t;
  const Q = (s: number, d: number, y: number) => p3(S.W([s, d]), y);
  const span = (p: XZ[]): [number, number] => [Math.min(...p.map((q) => q[0])), Math.max(...p.map((q) => q[0]))];
  for (const i of S.rows.keys()) {
    const y = B + rowY(i), d = rowD(i), ps = pieces(S, i), prev = i === S.first ? low : y - RISE;
    const own = beyond(within(S.region, S.rows.get(i)!), d);
    const edge = own.filter((q) => Math.abs(q[1] - d) < 1e-4);
    if (edge.length >= 2) {
      const [s0, s1] = span(edge);
      if (i === S.first && i < 0) {
        const top = solid ? y : y + 0.4;
        m.paint(PAD); wall(m, S.W([s0, d]), S.W([s1, d]), low, top, -nx, -nz);
        if (!solid) {
          m.paint(CAP).faceTo([Q(s0, d, top), Q(s1, d, top), Q(s1, d + 0.22, top), Q(s0, d + 0.22, top)], 0, 1, 0);
          m.paint(OUTER); wall(m, S.W([s0, d + 0.22]), S.W([s1, d + 0.22]), y, top, nx, nz);
          if (lod === 0) {
            const c = Math.round((s1 - s0) / 1.8);
            for (let q = 0; q < c; q++) {
              const a = s0 + ((s1 - s0) * q) / c;
              m.paint(SEAM); wall(m, S.W([a, d - 0.024]), S.W([a + 0.05, d - 0.024]), B - 0.3, top, -nx, -nz);
            }
          }
        }
      } else if (i === S.first) {
        const top = solid ? y : Math.max(y, B + 2.1) + 0.25;
        m.paint(OUTER); wall(m, S.W([s0, d]), S.W([s1, d]), low, top, -nx, -nz);
        if (!solid) {
          m.paint(CAP).faceTo([Q(s0, d, top), Q(s1, d, top), Q(s1, d + 0.15, top), Q(s0, d + 0.15, top)], 0, 1, 0);
          m.paint(OUTER); wall(m, S.W([s0, d + 0.15]), S.W([s1, d + 0.15]), y, top, nx, nz);
        }
      } else { m.paint(RISER); wall(m, S.W([s0, d]), S.W([s1, d]), prev, y, -nx, -nz); }
      const [a, b] = S.rows.get(i)!;
      if (i > S.first) for (const [s, dir] of [[a, -1], [b, 1]]) {
        if (Math.abs(s) > 1e8) continue;
        const side = own.filter((q) => Math.abs(q[0] - s) < 1e-4);
        if (side.length >= 2) { m.paint(RISER); wall(m, S.W([s, d]), S.W([s, Math.max(...side.map((q) => q[1]))]), prev, y, tx * dir, tz * dir); }
      }
      if (lod < 2 && i >= 0 && i > (S.first >= 0 ? S.first : -1)) {
        let r0 = s0 + 0.08, r1 = s1 - 0.08;
        const deep = clip(own, (q) => q[1] - (d + D));
        if (deep.length > 2) { const [e0, e1] = span(deep); r0 = Math.max(r0, e0 + 0.1); r1 = Math.min(r1, e1 - 0.1); }
        if (!S.rows.has(i + 1)) { r0 += 0.2; r1 -= 0.2; }
        let cuts: [number, number][] = [[r0, r1]];
        for (const c of S.aisles) {
          cuts = cuts.flatMap(([u, v]): [number, number][] => (c + 0.65 <= u || c - 0.65 >= v ? [[u, v]] : [[u, c - 0.65], [c + 0.65, v]]));
        }
        for (const [u, v] of cuts) if (v - u > 1) bench(k, S, u, v, d, y, (i + j) % 3 === 0);
      }
    }
    for (const [q, p] of ps.entries()) {
      if (p.length < 3) continue;
      m.paint(i < 0 || q > 0 || !S.rows.has(i + 1) ? WALK : CONC);
      m.cap([p.map(S.W)], y);
    }
  }
  if (j === 1 || j === 4) {
    const s = j === 1 ? 0 : S.len, dir = j === 1 ? -1 : 1, stop = rowD(j === 1 ? 3 : 2);
    m.paint(PAD); wall(m, S.W([s, 0]), S.W([s, stop]), low, B + Y0 + (solid ? 0 : 0.4), tx * dir, tz * dir);
    const wing = sections()[j + dir], ws = j === 1 ? wing.len - 0.01 : 0.01, end = Math.max(...S.region.filter((q) => Math.abs(q[0] - s) < 0.01).map((q) => q[1]));
    for (let i = 0; i < N; i++) {
      const d = rowD(i), e = i === N - 1 ? end : d + D, under = d < stop - 1e-6 ? Y0 : heightAt(wing, ws, d + 0.01);
      if (under < rowY(i) - 0.01) { m.paint(OUTER); wall(m, S.W([s, d]), S.W([s, e]), B + under, B + rowY(i), tx * dir, tz * dir); }
    }
  }
}

function shell(k: MassSite, S: Sec, j: number) {
  const m = k.m, B = k.model.base, low = B - 1.2, d0 = rowD(S.first), last = Math.max(...S.rows.keys());
  const y0 = B + rowY(S.first), y1 = B + rowY(last), d1 = rowD(last);
  const Y = (d: number) => y0 + (y1 - y0) * (Math.min(1, Math.max(0, (d - d0) / (d1 - d0 || 1))));
  const ramp = clip(S.region, (q) => d1 - q[1]), flatTop = beyond(S.region, d1);
  if (k.lod === 1) {
    for (const [i, r] of S.rows) {
      if (i < 0 || (i === S.first)) continue;
      const d = rowD(i) + 0.3, e = d + 0.32, band = clip(clip(within(S.region, r), (q) => q[1] - d), (q) => e - q[1]);
      if (band.length < 3) continue;
      const ss = band.map((q) => q[0]), s0 = Math.min(...ss) + 0.3, s1 = Math.max(...ss) - 0.3;
      if (s1 - s0 < 1) continue;
      const Q = (s: number, f: number, h: number) => p3(S.W([s, f]), Y(f) + h);
      m.paint(ALU).faceTo([Q(s0, d, 0.2), Q(s1, d, 0.2), Q(s1, e, 0.3), Q(s0, e, 0.3)], -S.n[0], 2, -S.n[1]);
    }
  }
  if (ramp.length > 2) m.paint(k.lod === 1 ? RISER : FAR).faceTo(ramp.map((q) => p3(S.W(q), Y(q[1]))), -S.n[0] * 0.3, 1, -S.n[1] * 0.3);
  if (flatTop.length > 2) m.paint(WALK).faceTo(flatTop.map((q) => p3(S.W(q), y1)), 0, 1, 0);
  for (let i = 0; i < S.region.length; i++) {
    const a = S.region[i], b = S.region[(i + 1) % S.region.length], A = S.W(a), C = S.W(b);
    const c = S.W([S.len / 2, d0 + 1]), mx = (A[0] + C[0]) / 2 - c[0], mz = (A[1] + C[1]) / 2 - c[1];
    const front = Math.abs(a[1] - d0) < 1e-4 && Math.abs(b[1] - d0) < 1e-4;
    if (!front && Math.abs(a[0] - b[0]) < 0.3 && !((j === 1 && a[0] < 1) || (j === 4 && a[0] > S.len - 1))) continue;
    m.paint(front && S.first < 0 ? PAD : OUTER).faceTo([p3(A, low), p3(C, low), p3(C, Y(b[1])), p3(A, Y(a[1]))], mx, 0, mz);
  }
}

function rim(S: Sec) {
  const out: { a: XZ; b: XZ; y: number; n: XZ }[] = [];
  for (let i = 0; i + 1 < BACK.length; i++) {
    const a = BACK[i], b = BACK[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]), t = unit(sub(b, a)), n: XZ = [-t[1], t[0]];
    const c = Math.ceil(L / 0.35);
    let run: { a: XZ; b: XZ; y: number; n: XZ } | null = null;
    for (let q = 0; q < c; q++) {
      const P = (f: number): XZ => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
      const mid = P((q + 0.5) / c), v = sub([mid[0] - n[0] * 0.05, mid[1] - n[1] * 0.05], S.o), s = dot(v, S.t), d = dot(v, S.n);
      if (!inside(S.region, s, d)) { run = null; continue; }
      const y = heightAt(S, s, d);
      if (run && run.y === y) run.b = P((q + 1) / c);
      else { run = { a: P(q / c), b: P((q + 1) / c), y, n }; out.push(run); }
    }
  }
  return out;
}
function inside(p: XZ[], x: number, z: number) {
  let r = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < ((p[j][0] - p[i][0]) * (z - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) r = !r;
  return r;
}

const STAIRS: { at: XZ; along: XZ; side: number; foot: number }[] = [
  { at: [-261.56, 1210.4], along: unit([-1.2, -4.1]), side: -1, foot: 1.3 },
  { at: [-238.3, 1224.94], along: unit([14.8, -4.1]), side: 1, foot: 0.9 },
];
const SW = 0.6, LAND = 1.3, RUN = 0.3;
const nearStair = (p: XZ) => STAIRS.some((s) => { const v = sub(p, s.at), u = dot(v, s.along); return u > -0.05 && u < LAND + 0.05 && Math.abs(v[0] * s.along[1] - v[1] * s.along[0]) < 0.5; });

function levelAt(p: XZ) {
  for (const S of sections()) { const v = sub(p, S.o), s = dot(v, S.t), d = dot(v, S.n); if (inside(S.region, s, d)) return heightAt(S, s, d); }
  return TOPY;
}

function stairs(k: MassSite, solid: boolean) {
  const m = k.m, B = k.model.base;
  for (const { at, along, side, foot } of STAIRS) {
    const G = frame(at[0], at[1], along[0], along[1]), w = SW * 2;
    const F = {
      P: (u: number, v: number, h: number) => G.P(u, v * side, h),
      box: (b: MeshBuf, u0: number, u1: number, v0: number, v1: number, h0: number, h1: number) => G.box(b, u0, u1, Math.min(v0 * side, v1 * side), Math.max(v0 * side, v1 * side), h0, h1),
      face: (b: MeshBuf, p: P3[], du: number, dv: number, dy: number) => G.face(b, p.map(([u, v, h]): P3 => [u, v * side, h]), du, dv * side, dy),
    };
    const inner = F.P(0.7, -0.5, 0), y = B + levelAt([inner[0], inner[2]]);
    const g = B + foot, n = Math.max(2, Math.ceil((y - g) / 0.19)), end = LAND + (n - 1) * RUN;
    if (solid) {
      F.face(m, [[0, -0.3, y], [LAND, -0.3, y], [LAND, w, y], [0, w, y]], 0, 0, 1);
      F.face(m, [[LAND, 0, y], [end + RUN, 0, g], [end + RUN, w, g], [LAND, w, y]], 0.5, 0, 1);
      F.face(m, [[0, w, g - 1], [end + RUN, w, g - 1], [end + RUN, w, g], [LAND, w, y], [0, w, y]], 0, 1, 0);
      F.face(m, [[0, 0, g - 1], [0, w, g - 1], [0, w, y], [0, 0, y]], -1, 0, 0);
      rail(k, [F.P(0.05, 0, y), F.P(0.05, w - 0.05, y), F.P(LAND, w - 0.05, y), F.P(end, w - 0.05, g + (y - g) / n)], true);
      continue;
    }
    m.paint(RISER); F.box(m, 0, LAND, -0.4, w, g - 1, y);
    const st = [1, 2, 4][k.lod];
    for (let i = 1; i < n; i += st) { m.paint(RISER); F.box(m, LAND + (i - 1) * RUN, Math.min(end, LAND + (i - 1 + st) * RUN), -0.6, w, g - 1, y - ((y - g) * i) / n); }
    if (k.lod < 2) rail(k, [F.P(0.06, 0, y), F.P(0.06, w - 0.06, y), F.P(LAND, w - 0.06, y), F.P(end - 0.1, w - 0.06, g + (y - g) / n)]);
  }
}

function back(k: MassSite, solid: boolean, only = false) {
  const m = k.m, B = k.model.base, low = B - 1.2;
  for (const S of sections()) for (const r of rim(S)) {
    if (!only) { m.paint(OUTER); wall(m, r.a, r.b, low, B + r.y, r.n[0], r.n[1]); }
    if (Math.hypot(r.a[0] - PRESS[0][0], r.a[1] - PRESS[0][1]) + Math.hypot(r.b[0] - PRESS[1][0], r.b[1] - PRESS[1][1]) < Math.hypot(PRESS[1][0] - PRESS[0][0], PRESS[1][1] - PRESS[0][1]) + 0.05) continue;
    const L = Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]), c = Math.ceil(L / 0.25);
    const P = (f: number): XZ => [r.a[0] + (r.b[0] - r.a[0]) * f, r.a[1] + (r.b[1] - r.a[1]) * f];
    let from = -1;
    for (let q = 0; q <= c; q++) {
      const open = q === c || nearStair(P((q + 0.5) / c));
      if (!open && from < 0) from = q;
      if (open && from >= 0) {
        const a = P(from / c), b = P(q / c), I = (p: XZ) => p3([p[0] - r.n[0] * 0.1, p[1] - r.n[1] * 0.1], B + r.y);
        if (((q - from) / c) * L > 0.4) rail(k, [I(a), I(b)], solid);
        from = -1;
      }
    }
  }
}

function bins(k: MassSite) {
  for (const [x, z] of [[-262.1, 1206.6], [-245.5, 1223.2]]) {
    const y = k.model.base + levelAt([x, z]);
    k.m.paint(BIN).cyl(x, y, z, 0.27, 0.31, 0.95, 8);
  }
}

function backstop(k: MassSite, solid: boolean) {
  const m = k.m, B = k.model.base, lod = k.lod, y0 = B + Y0 + 0.4, y1 = B + 13, top = B + 16.5;
  const poles: XZ[] = [[-262.2, 1201], [-242, 1224.2]];
  for (const p of poles) {
    const g = B + levelAt(p);
    m.paint(POLE);
    if (solid) { m.box(p[0], g, p[1], 0.4, 4, 0.4, 1, 0, 3); continue; }
    if (lod === 0) m.cyl(p[0], g, p[1], 0.22, 0.12, top - g, 8);
    else for (const s of [1, -1]) both(m, [[p[0] - 0.18, g, p[1] - 0.18 * s], [p[0] + 0.18, g, p[1] + 0.18 * s], [p[0] + 0.1, top, p[1] + 0.1 * s], [p[0] - 0.1, top, p[1] - 0.1 * s]], -s, 0, 1);
  }
  if (solid) return;
  const hang: P3[] = [p3([-252.5, 1193.3], y1 - 1.5), p3([-252.5, 1202.2], y1), p3([-239.6, 1213.9], y1), p3([-231.8, 1213.9], y1 - 1.5)];
  const w = [0.05, 0.08, 0.12][lod];
  const line = (a: P3, b: P3) => {
    if (Math.hypot(b[0] - a[0], b[2] - a[2]) < 0.1) {
      for (const [x, z] of [[w / 2, 0], [0, w / 2]]) both(m, [[a[0] - x, a[1], a[2] - z], [a[0] + x, a[1], a[2] + z], [b[0] + x, b[1], b[2] + z], [b[0] - x, b[1], b[2] - z]], z, 0, x);
      return;
    }
    both(m, [[a[0], a[1] - w / 2, a[2]], [b[0], b[1] - w / 2, b[2]], [b[0], b[1] + w / 2, b[2]], [a[0], a[1] + w / 2, a[2]]], b[2] - a[2], 0, a[0] - b[0]);
  };
  m.paint(CABLE);
  for (let i = 0; i + 1 < hang.length; i++) line(hang[i], hang[i + 1]);
  for (const h of [hang[0], hang[3]]) line([h[0], y0, h[2]], h);
  const guys: [number, number][] = [[0, 0], [0, 1], [1, 2], [1, 3]];
  for (const [p, h] of guys) if (lod < 2 || h === 1 || h === 2) line(p3(poles[p], top - 0.3), hang[h]);
}

function build(k: MassSite, solid: boolean) {
  if (k.index !== 0) return;
  const coarse = !solid && k.lod > 0;
  sections().forEach((S, j) => (coarse ? shell(k, S, j) : terraces(k, S, j, solid)));
  if (!coarse) back(k, solid);
  else if (k.lod === 1) back(k, false, true);
  stairs(k, solid);
  backstop(k, solid);
  if (!solid && k.lod === 0) {
    bins(k);
    const S = sections()[2], p = S.W([S.len / 2, -0.05]);
    k.signs.push({ text: 'B1G', p: p3(p, k.model.base + Y0 + 0.12), nx: -S.n[0], nz: -S.n[1], w: 1.0, h: 0.45, fg: 0xf0f0ee, bg: 0x1e2940, serif: false, lit: false });
  }
}

export default {
  id: 'osm:way/856838413',
  arrange(_city, model) { hollow(model); },
  draw(k) { build(k, false); },
  collide(k) { build(k, true); },
} satisfies Site;
