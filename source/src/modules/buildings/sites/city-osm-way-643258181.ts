import { MODE, SURF, at, cloneStyle, edgeAB, pt2, shade, type Edge, type Detail, type Door, type MassSite, type MeshBuf, type Model, type P3, type Site, type Surf, type Win, type XZ } from './_api.ts';

const SEAM = 0x6c7073, CAP = 0x666a6d, MULCH = 0x574b40, IRON = 0x1f2122;
const seam: Surf = { s: SURF.seam, c: SEAM };
const hood: Surf = { s: SURF.panel_ribbed, c: SEAM };
const pier: Surf = { s: SURF.concrete, c: 0xcbb894 };
const pave: Surf = { s: SURF.concrete, c: 0xa9a59c };
const soffit: Surf = { s: SURF.plain, c: 0x8f8a80 };
const trim = (c: number): Surf => ({ s: SURF.metal, c });
const matte = (c: number): Surf => ({ s: SURF.plain, c });

function rng(seed: number) {
  let a = (seed * 2654435761) >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

function facing(x: number, z: number, nx: number, nz: number, w: number): Edge {
  const tx = nz, tz = -nx, h = w / 2;
  return edgeAB([x - tx * h, z - tz * h], [x + tx * h, z + tz * h]);
}
const flat = (m: MeshBuf, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up: number) =>
  m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0);
const cheek = (m: MeshBuf, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, k: number) =>
  m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * k, 0, e.tz * k);

function louvers(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, c: number, n: number) {
  const m = k.m;
  m.paint({ s: SURF.louver, c }).wall(e, s0, s1, y0, y1, 0, 0, o);
  if (k.lod > 0) return;
  const f = edgeAB(pt2(e, 0, o), pt2(e, e.len, o)), t = 0.1;
  m.paint(trim(shade(c, 1.08)));
  m.relief(f, s0 - t, s1 + t, y1, y1 + t, 0.08);
  m.relief(f, s0 - t, s1 + t, y0 - t, y0, 0.08);
  for (let i = 0; i <= n; i++) {
    const s = s0 + ((s1 - s0) * i) / n;
    m.relief(f, s - t * 0.6, s + t * 0.6, y0, y1, 0.07);
  }
}

function sinkSlab(m: MeshBuf, e: Edge, s0: number, s1: number, d: number, y: number, to: number) {
  const { f, c } = m;
  for (let v = 0; v < m.nv; v++) {
    const i = v * 10;
    if (Math.abs(f[i + 1] - y) > 0.002 || f[i + 4] < 0.99 || c[v * 4 + 3] !== SURF.concrete) continue;
    const dx = f[i] - e.a[0], dz = f[i + 2] - e.a[1], s = dx * e.tx + dz * e.tz, o = dx * e.nx + dz * e.nz;
    if (s > s0 - 0.01 && s < s1 + 0.01 && o > d - 0.01 && o < 0.01) f[i + 1] = to;
  }
}

const LIFT = 0.06, WALK = 2.6;

const steps = (a: number, b: number, step: number) => {
  if (b - a < 0.01) return [];
  const n = Math.max(1, Math.ceil((b - a) / step - 1e-6));
  return Array.from({ length: n }, (_, i) => (i === n - 1 ? b : a + ((b - a) * (i + 1)) / n));
};

function colonnades(k: MassSite) {
  const m = k.m, col = !!k.col;
  for (const w of k.detail.walls) for (const p of w.fit?.panels ?? []) {
    if (p.depth > -1 || !p.win) continue;
    const e = w.e, L = p.s1 - p.s0, n = Math.max(2, Math.round(p.n / 2)), step = L / n, d = p.depth;
    const head = p.y1, top = k.top;
    const g = (s: number, o: number) => { const [x, z] = pt2(e, s, o); return k.groundY(x, z); };
    for (let i = 0; i <= n; i++) {
      const s = Math.min(p.s1 - 0.17, Math.max(p.s0 + 0.17, p.s0 + i * step)), lo = g(s, 0) - 0.6;
      if (k.lod === 2 && i % 2) continue;
      m.paint(pier).ebox(e, s - 0.17, s + 0.17, lo, head, -0.75, -0.08, 3);
    }
    if (col) continue;
    m.paint(hood).wall(e, p.s0, p.s1, head, top, p.s0, 0, 0.06);
    m.paint(trim(shade(SEAM, 0.8)));
    flat(m, e, p.s0, p.s1, head, -0.8, 0.06, -1);
    flat(m, e, p.s0, p.s1, top, -0.6, 0.06, 1);
    cheek(m, e, p.s0, head, top, -0.1, 0.06, -1); cheek(m, e, p.s1, head, top, -0.1, 0.06, 1);
    m.paint(soffit);
    flat(m, e, p.s0, p.s1, head - 0.02, d, -0.8, -1);
    const sill = p.base + p.win.sill;
    const back = edgeAB(pt2(e, 0, d), pt2(e, e.len, d));
    m.paint({ s: pier.s, c: shade(pier.c, 0.95) });
    if (k.lod < 2) m.relief(back, p.s0, p.s1, p.y0 - 1, sill, 0.08, true);
    if (k.lod === 0) m.paint(trim(shade(SEAM, 0.75))).relief(e, p.s0, p.s1, head, head + 0.12, 0.1, true);
    if (k.lod < 2) {
      m.paint({ s: pier.s, c: shade(pier.c, 0.9) });
      for (let i = 1; i < n; i++) { const s = p.s0 + i * step; m.relief(back, s - 0.14, s + 0.14, sill, head, 0.3, true); }
    }


    const north = e.nz < 0, side = 3.2, a = north ? 0 : p.s0 - 4.4, b = north ? p.s1 + 6.8 : e.len;
    const gap = k.lod === 0 ? 2.4 : k.lod === 1 ? 5 : 1e3;
    const marks = [a, p.s0, ...(north && side > p.s0 && side < p.s1 ? [side] : []), p.s1, b];
    const outer = [a, ...marks.slice(1).flatMap((v, i) => steps(marks[i], v, gap))];
    const inner = outer.filter((s) => s >= p.s0 && s <= p.s1);
    let low = Infinity;
    for (const s of inner) for (const o of [d, 0, WALK]) low = Math.min(low, g(s, o));
    sinkSlab(m, e, p.s0, p.s1, d, p.y0 + 0.03, low - 0.3);
    m.paint(pave);
    const P = (s: number, o: number): P3 => at(e, s, g(s, o) + LIFT, o);
    const strip = (s0: number, s1: number, o0: number, o1: number) => m.faceTo([P(s0, o0), P(s1, o0), P(s1, o1), P(s0, o1)], 0, 1, 0);
    for (let i = 1; i < inner.length; i++) strip(inner[i - 1], inner[i], d, 0);
    if (k.lod === 2) continue;
    for (let i = 1; i < outer.length; i++) {
      const s0 = outer[i - 1], s1 = outer[i];
      strip(s0, s1, 0, WALK);
      if (north && s1 <= side) {
        const run = [WALK, ...steps(WALK, 9, k.lod ? 3.3 : 1.7)];
        for (let j = 1; j < run.length; j++) strip(s0, s1, run[j - 1], run[j]);
      } else m.wall(e, s0, s1, g(s0, WALK) - 0.4, g(s0, WALK) + LIFT, 0, 0, WALK, g(s1, WALK) + LIFT, g(s1, WALK) - 0.4);
    }
  }
}


interface Fill {
    glass?: number; bay?: number;
  panel?: Surf; frame: number;   t: number;
    n?: number; bar?: number; bt?: number;
    back: [number, number];
    lines?: number;
}
interface Hole { a: number; b: number; lo: number; hi: number; fill: Fill }
interface Face {
  part: number; nx: number; nz: number; c: number; run: number; holes: Hole[];
    steep?: [number, number, number];
}

const hole = (u: number, w: number, lo: number, hi: number, fill: Fill): Hole => ({ a: u - w / 2, b: u + w / 2, lo, hi, fill });

const CLER: Fill = { glass: 0x66747a, bay: 0.88, frame: 0x8c9091, t: 0.05, back: [0.16, 0.16] };
const EAST_CLER: Fill = { glass: 0x343d42, bay: 1.0, frame: 0x5a5f62, t: 0.05, back: [0.16, 0.16] };
const WING_CLER: Fill = { glass: 0x2c3438, bay: 1.1, frame: 0x4a4f52, t: 0.05, back: [1.22, 0.1] };
const BLIND: Fill = { panel: matte(0x5f6d7a), frame: 0x26292c, t: 0.08, back: [0.25, 0.15], lines: 7 };
const PALE_BANK: Fill = { panel: trim(0x8e989e), frame: 0x5d6367, t: 0.06, n: 5, bar: 0xa9b0b3, bt: 0.035, back: [0.45, 0.2] };
const LOUVER3: Fill = { panel: { s: SURF.louver, c: 0x555b5f }, frame: 0x3a3e41, t: 0.07, n: 3, bar: 0x4a4f52, bt: 0.05, back: [0.75, 0.2] };
const LOUVER2: Fill = { panel: { s: SURF.louver, c: 0x3b4043 }, frame: 0x2a2d30, t: 0.08, n: 2, bar: 0x80868a, bt: 0.05, back: [0.6, 0.25] };

const tower = (part: number, nx: number, nz: number, c: number, holes: Hole[]): Face => ({ part, nx, nz, c, run: 2, holes });
const FACES: Face[] = [
  { part: 2, nx: 0, nz: 1, c: 1743.9, run: 2.4, steep: [404.5, 437, 0.7], holes: [{ a: 409.5, b: 435.9, lo: 0.4, hi: 2.35, fill: CLER }] },
  { part: 2, nx: 1, nz: 0, c: 452.9, run: 2.4, steep: [1706, 1759, 0.7], holes: [{ a: 1710.6, b: 1754.4, lo: 0.6, hi: 2.2, fill: EAST_CLER }] },
  { part: 2, nx: 1, nz: 0, c: 377.4, run: 2.4, holes: [{ a: 1684, b: 1716, lo: 0.8, hi: 2.2, fill: WING_CLER }] },
  { part: 2, nx: 1, nz: 0, c: 377.4, run: 2.4, holes: [{ a: 1749, b: 1761, lo: 0.8, hi: 2.2, fill: WING_CLER }] },
  tower(8, 0, 1, 1768, [440.2, 444.5, 448.8].map((x) => hole(x, 2.5, 0.5, 2.9, BLIND))),
  tower(8, -1, 0, 435, [hole(1761.5, 6.2, 0.5, 3.0, PALE_BANK)]),
  tower(8, 1, 0, 454, [hole(1761.5, 4.2, 0.3, 3.0, LOUVER3)]),
  tower(6, 0, -1, 1697, [440.2, 444.5, 448.8].map((x) => hole(x, 2.3, 0.5, 3.0, LOUVER2))),
  tower(6, -1, 0, 435, [1701.2, 1705.8].map((z) => hole(z, 2.4, 0.5, 2.9, LOUVER2))),
  tower(6, 1, 0, 454, [hole(1703.5, 4.2, 0.3, 3.0, LOUVER3)]),
];

const onFace = (F: Face, u: number, y: number, d: number): P3 => (F.nz ? [u, y, F.c - F.nz * d] : [F.c - F.nx * d, y, u]);
const along = (F: Face, p: P3) => (F.nz ? p[0] : p[2]);
const inward = (F: Face, p: P3) => (F.nz ? (F.c - p[2]) * F.nz : (F.c - p[0]) * F.nx);

const cut = new WeakMap<Detail, Set<Face>>();

function cutFace(d: Detail, F: Face) {
  const r = d.roof, span = F.steep ? [F.steep[0], F.steep[1]] : [Math.min(...F.holes.map((h) => h.a)), Math.max(...F.holes.map((h) => h.b))];
  const i = r.faces.findIndex((f) => {
    if (f.length !== 4) return false;
    const lo = f.filter((p) => Math.abs(inward(F, p)) < 0.05 && Math.abs(p[1] - r.eave) < 0.05), hi = f.filter((p) => Math.abs(inward(F, p) - F.run) < 0.05);
    if (lo.length !== 2 || hi.length !== 2) return false;
    return [lo, hi].every((q) => Math.min(...q.map((p) => along(F, p))) <= span[0] && Math.max(...q.map((p) => along(F, p))) >= span[1]);
  });
  if (i < 0) return;
  const f = r.faces[i], by = (p: P3, q: P3) => along(F, p) - along(F, q);
  const lo = f.filter((p) => Math.abs(inward(F, p)) < 0.05).sort(by), hi = f.filter((p) => Math.abs(inward(F, p)) >= 0.05).sort(by);
  const y0 = lo[0][1], y1 = hi[0][1];
  if (!(y1 - y0 > 0.5)) return;
  const P = (u: number, y: number) => onFace(F, u, y, (F.run * (y - y0)) / (y1 - y0));
  const quad = (a: number, b: number, ya: number, yb: number): P3[] => [P(a, ya), P(b, ya), P(b, yb), P(a, yb)];
  const holes: [number, number, number, number][] = F.steep ? [[F.steep[0], F.steep[1], y0, y1]] : F.holes.map((h) => [h.a, h.b, y0 + h.lo, y0 + h.hi]);
  holes.sort((p, q) => p[0] - q[0]);
  let u = holes[0][0];
  const out: P3[][] = [[lo[0], P(u, y0), P(u, y1), hi[0]]];
  for (const [a, b, ya, yb] of holes) {
    if (a > u + 0.01) out.push(quad(u, a, y0, y1));
    if (ya > y0 + 0.01) out.push(quad(a, b, y0, ya));
    if (yb < y1 - 0.01) out.push(quad(a, b, yb, y1));
    u = b;
  }
  out.push([P(u, y0), lo[1], hi[1], P(u, y1)]);
  r.faces = [...r.faces.slice(0, i), ...out, ...r.faces.slice(i + 1)];
  let set = cut.get(d);
  if (!set) cut.set(d, (set = new Set()));
  set.add(F);
}

function openings(k: MassSite) {
  const set = cut.get(k.detail);
  if (!set) return;
  const m = k.m, { eave: y0, top: y1 } = k.detail.roof;
  for (const F of set) {
    const run = F.steep ? F.steep[2] : F.run, depth = (y: number) => (run * (y - y0)) / (y1 - y0);
    const S = (u: number, y: number, o = 0) => onFace(F, u, y, depth(y) - o);
    const tx = F.nz ? 1 : 0, tz = F.nz ? 0 : 1;
    const out = (q: P3[]) => m.faceTo(q, F.nx, 0.3, F.nz);
    const band = (a: number, b: number, ya: number, yb: number, o = 0) => out([S(a, ya, o), S(b, ya, o), S(b, yb, o), S(a, yb, o)]);
    if (F.steep) {
      const [a, b] = F.steep;
      m.paint(seam);
      m.faceTo([onFace(F, a, y1, run), onFace(F, b, y1, run), onFace(F, b, y1, F.run), onFace(F, a, y1, F.run)], 0, 1, 0);
      m.faceTo([onFace(F, a, y0, 0), onFace(F, a, y1, run), onFace(F, a, y1, F.run)], -tx, 0, -tz);
      m.faceTo([onFace(F, b, y0, 0), onFace(F, b, y1, run), onFace(F, b, y1, F.run)], tx, 0, tz);
      if (k.col) { band(a, b, y0, y1); continue; }
      let u = a;
      for (const h of F.holes) { band(u, h.a, y0, y1); band(h.a, h.b, y0, y0 + h.lo); band(h.a, h.b, y0 + h.hi, y1); u = h.b; }
      band(u, b, y0, y1);
    }
    for (const h of F.holes) {
      const { a, b, fill } = h, lo = y0 + h.lo, hi = y0 + h.hi, far = k.lod === 2 && !k.col;
      const d0 = depth(lo) + (far ? 0 : fill.back[0]), d1 = depth(hi) + (far ? 0 : fill.back[1]);
      const P = (u: number, y: number, o = 0) => onFace(F, u, y, d0 + ((d1 - d0) * (y - lo)) / (hi - lo) - o);
      const face = (l: number, r: number, ya: number, yb: number, o = 0) => out([P(l, ya, o), P(r, ya, o), P(r, yb, o), P(l, yb, o)]);
      if (!far) {
        m.paint(trim(shade(SEAM, 0.82)));
        m.faceTo([P(a, lo), P(b, lo), S(b, lo), S(a, lo)], 0, 1, 0);
        m.faceTo([P(a, hi), P(b, hi), S(b, hi), S(a, hi)], 0, -1, 0);
        m.faceTo([P(a, lo), S(a, lo), S(a, hi), P(a, hi)], tx, 0, tz);
        m.faceTo([P(b, lo), S(b, lo), S(b, hi), P(b, hi)], -tx, 0, -tz);
      }
      if (k.col) { face(a, b, lo, hi); continue; }
      const t = fill.t;
      if (fill.glass !== undefined) {
        const n = Math.max(1, Math.round((b - a) / fill.bay!)), bw = (b - a) / n, H = hi - lo;
        const w: Win = { ...k.detail.style.win, mode: MODE.punched, floorH: H, w: bw - 0.05, h: H - 0.04, sill: 0.02, recess: 0.03, cols: 1, rows: 1, trim: fill.frame, trimBits: 0, frame: fill.frame, frameW: 0.03, seed: 41.7, lit: 0.4, band: 0, glass: fill.glass, group: 1, lift: 0, fit: 0, uneven: 0, barred: true, deep: undefined, splay: undefined, slab: undefined, base: k.model.base };
        const lean = d1 - d0, l = Math.hypot(lean, H), nx = (F.nx * H) / l, ny = lean / l, nz = (F.nz * H) / l;
        const [L, R] = F.nz - F.nx > 0 ? [a, b] : [b, a], dir = R > L ? 1 : -1;
        const V = (s: number, y: number) => m.v(...P(L + dir * s, y), nx, ny, nz, s, y - lo);
        const key = `vth-cler3|${bw.toFixed(3)}|${H.toFixed(2)}|${fill.glass}`;
        if (far) { m.paint(trim(fill.frame), k.kit.id(key, w), bw); m.q(V(0, lo), V(b - a, lo), V(b - a, hi), V(0, hi)); continue; }
        const rnd = rng(n + 7);
        for (let i = 0, v = 0; i < n;) {
          const j = Math.min(n, i + 1 + Math.floor(rnd() * 3));
          v = (v + 1 + Math.floor(rnd() * 3)) % 4;
          m.paint(trim(fill.frame), k.kit.id(`${key}|${v}`, { ...w, seed: 41.7 + v * 13.3 }), bw);
          m.q(V(i * bw, lo), V(j * bw, lo), V(j * bw, hi), V(i * bw, hi));
          i = j;
        }
        m.paint(trim(fill.frame));
        if (k.lod > 0) { for (let i = 3; i < n; i += 3) face(a + i * bw - 0.04, a + i * bw + 0.04, lo, hi, 0.03); continue; }
        face(a, b, lo, lo + t, 0.035); face(a, b, hi - t, hi, 0.035);
        continue;
      }
      m.paint(fill.panel!);
      face(a, b, lo, hi);
      if (far) continue;
      if (fill.lines && k.lod === 0) {
        m.paint({ s: fill.panel!.s, c: shade(fill.panel!.c, 0.9) });
        for (let i = 1; i < fill.lines; i++) { const y = lo + ((hi - lo) * i) / fill.lines; face(a + t, b - t, y - 0.018, y + 0.018, 0.015); }
      }
      if (fill.n && fill.bar !== undefined) {
        m.paint(trim(fill.bar));
        for (let i = 1; i < fill.n; i++) { const u = a + ((b - a) * i) / fill.n; face(u - fill.bt!, u + fill.bt!, lo + t, hi - t, 0.025); }
      }
      m.paint({ s: fill.panel!.s === SURF.plain ? SURF.plain : SURF.metal, c: fill.frame });
      face(a, b, lo, lo + t, 0.03); face(a, b, hi - t, hi, 0.03);
      face(a, a + t, lo + t, hi - t, 0.03); face(b - t, b, lo + t, hi - t, 0.03);
    }
  }
}

function fins(k: MassSite) {
  const m = k.m, { eave, top } = k.detail.roof, z = 1739.9, run = 1.3, w = 0.45, reach = 1.5, head = top - 0.5;
  const zh = z - (run * (head - eave)) / (top - eave), foot = eave - 0.6;
  for (const x of [482.6, 487.25, 491.9]) {
    const a = x - w, b = x + w;
    m.paint(seam);
    m.faceTo([[a, foot, z + reach], [b, foot, z + reach], [b, head, zh], [a, head, zh]], 0, 0.6, 1);
    m.paint(trim(shade(SEAM, 0.95)));
    for (const [u, s] of [[a, -1], [b, 1]]) m.faceTo([[u, foot, z + reach], [u, foot, zh - 0.2], [u, head, zh - 0.2], [u, head, zh]], s, 0, 0);
  }
}

function pipes(k: MassSite) {
  const m = k.m, { top } = k.detail.roof, B = k.model.base;
  m.paint(trim(0x8a8d8e));
  for (const z of [1732.7, 1733.4]) {
    const path: P3[] = [[460, B + 6.9, z], [453.4, B + 6.9, z], [452.6, top + 0.45, z], [448.5, top + 0.45, z], [448.5, top - 0.1, z]];
    for (let i = 1; i < path.length; i++) m.beam(path[i - 1], path[i], 0.32);
    if (k.lod === 0) m.beam([458, B + 6, z], [458, B + 6.8, z], 0.12);
  }
}


const K = (v: number) => () => v;
const line = (pts: XZ[]) => (x: number) => {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [p, q] = [pts[i - 1], pts[i]]; return p[1] + ((q[1] - p[1]) * (x - p[0])) / (q[0] - p[0]); }
  return pts[pts.length - 1][1];
};
const ground = (k: MassSite, x: number, z: number, up: number): P3 => [x, k.groundY(x, z) + up, z];

function drape(k: MassSite, x0: number, x1: number, za: (x: number) => number, zb: (x: number) => number, surf: Surf, lift: number, fine = 2) {
  const step = k.lod ? 5 : fine, nx = Math.max(1, Math.ceil((x1 - x0) / step)), m = k.m.paint(surf);
  let deep = 0;
  for (let i = 0; i <= nx; i++) { const x = x0 + ((x1 - x0) * i) / nx; deep = Math.max(deep, zb(x) - za(x)); }
  const nz = Math.max(1, Math.ceil(deep / (k.lod ? 5 : 2)));
  const P = (i: number, j: number): P3 => { const x = x0 + ((x1 - x0) * i) / nx, a = za(x); return ground(k, x, a + ((zb(x) - a) * j) / nz, lift); };
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) m.faceTo([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], 0, 1, 0);
}
function smooth(p: XZ[], per = 4): XZ[] {
  const out: XZ[] = [];
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)];
    for (let j = 0; j < per; j++) {
      const t = j / per, f = (q: number) => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t * t * t);
      out.push([f(0), f(1)]);
    }
  }
  out.push(p[p.length - 1]);
  return out;
}

const leafV = (m: MeshBuf, c: number, x: number, y: number, z: number, nx: number, ny: number, nz: number) => {
  const l = Math.hypot(nx, ny, nz) || 1;
  m.paint({ s: SURF.foliage, c });
  return m.v(x, y, z, nx / l, ny / l, nz / l, x + y * 0.6, z - y * 0.8);
};
function face3(m: MeshBuf, a: number, b: number, c: number, nx: number, ny: number, nz: number) {
  const f = m.f, i = a * 10, j = b * 10, q = c * 10;
  const ux = f[j] - f[i], uy = f[j + 1] - f[i + 1], uz = f[j + 2] - f[i + 2], vx = f[q] - f[i], vy = f[q + 1] - f[i + 1], vz = f[q + 2] - f[i + 2];
  if ((uy * vz - uz * vy) * nx + (uz * vx - ux * vz) * ny + (ux * vy - uy * vx) * nz < 0) m.tri(a, c, b); else m.tri(a, b, c);
}

function clump(k: MassSite, x: number, z: number, r: number, h: number, c: number, R: () => number, n = 22, bloom?: number) {
  const m = k.m, y = k.groundY(x, z) + 0.02, turn = R() * 6.28;
  for (let i = 0; i < n; i++) {
    const a = turn + i * 2.39996 + R() * 0.5, f = Math.sqrt((i + 0.5) / n), dx = Math.cos(a), dz = Math.sin(a);
    const tw = a + (R() - 0.5) * 2.2, w = 0.035 + R() * 0.02, px = -Math.sin(tw) * w, pz = Math.cos(tw) * w;
    const bx = x + dx * r * 0.55 * f, bz = z + dz * r * 0.55 * f, out = r * (0.3 + 0.85 * f) * (0.85 + R() * 0.3), up = h * (1.05 - 0.5 * f * f) * (0.8 + R() * 0.3);
    const col = shade(c, 0.85 + R() * 0.25), lo = shade(col, 0.7);
    const p0 = leafV(m, lo, bx - px, y, bz - pz, dx * 0.3, 1, dz * 0.3), p1 = leafV(m, lo, bx + px, y, bz + pz, dx * 0.3, 1, dz * 0.3);
    const tx = x + dx * out, ty = y + up, tz = z + dz * out, tip = leafV(m, shade(col, 1.12), tx, ty, tz, dx * 0.4, 1, dz * 0.4);
    m.tri(p0, p1, tip); m.tri(p0, tip, p1);
    if (bloom !== undefined && i % 6 === 2) {
      const s = 0.055, q = (ox: number, oz: number) => leafV(m, bloom, tx + ox, ty + ox * 0.5, tz + oz, 0, 1, 0);
      const A = q(-s, 0), B = q(0, s), C = q(s, 0), D = q(0, -s);
      face3(m, A, B, C, 0, 1, 0); face3(m, A, C, D, 0, 1, 0);
    }
  }
}

function railing(k: MassSite, path: XZ[], h: number, pickets: boolean) {
  const m = k.m.paint(trim(IRON));
  let run = 9;
  for (let i = 1; i < path.length; i++) {
    const [ax, az] = path[i - 1], [bx, bz] = path[i], L = Math.hypot(bx - ax, bz - az);
    if (L < 1e-3) continue;
    const ya = k.groundY(ax, az), yb = k.groundY(bx, bz), ux = (bx - ax) / L, uz = (bz - az) / L;
    if (k.col) { m.faceTo([[ax, ya - 0.3, az], [bx, yb - 0.3, bz], [bx, yb + h, bz], [ax, ya + h, az]], -uz, 0, ux); continue; }
    const bar = (up: number, t: number) => {
      const q: P3[] = [[ax, ya + up - t, az], [bx, yb + up - t, bz], [bx, yb + up, bz], [ax, ya + up, az]];
      m.faceTo(q, -uz, 0, ux); m.faceTo(q, uz, 0, -ux);
      if (k.lod === 0 && up === h) m.faceTo([[ax - uz * 0.03, ya + up, az + ux * 0.03], [bx - uz * 0.03, yb + up, bz + ux * 0.03], [bx + uz * 0.03, yb + up, bz - ux * 0.03], [ax + uz * 0.03, ya + up, az - ux * 0.03]], 0, 1, 0);
    };
    bar(h, 0.05);
    bar(pickets ? 0.16 : h * 0.5, 0.04);
    if (run > 1.8 || i === 1) { m.box(ax, ya - 0.2, az, 0.06, h + 0.22, 0.06, ux, uz, 3); run = 0; }
    run += L;
    if (i === path.length - 1) m.box(bx, yb - 0.2, bz, 0.06, h + 0.22, 0.06, ux, uz, 3);
    if (pickets && k.lod === 0) {
      const n = Math.max(1, Math.round(L / 0.16));
      for (let j = 0; j < n; j++) {
        const t = (j + 0.5) / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, y = ya + (yb - ya) * t, w = 0.012;
        const q: P3[] = [[x - ux * w, y + 0.14, z - uz * w], [x + ux * w, y + 0.14, z + uz * w], [x + ux * w, y + h, z + uz * w], [x - ux * w, y + h, z - uz * w]];
        m.faceTo(q, -uz, 0, ux); m.faceTo(q, uz, 0, -ux);
      }
    }
  }
}

const soil: Surf = { s: SURF.gravel, c: MULCH };
const SOIL = 0.05;
const COURT: XZ[] = [[402.5, 1713.5], [406.5, 1713.3], [409.4, 1712.6], [411.4, 1711.2], [412.6, 1709.2], [413.2, 1707.6]];
const PATH: XZ[] = [[414.2, 1708.6], [416.5, 1710.4], [419, 1712.1], [421.2, 1713.4], [423.5, 1714.5], [427, 1715.0], [431.4, 1715.3]];
const NORTH_WALK = 1718.95;

function northCourt(k: MassSite) {
  const near = k.lod === 0, rim = smooth(COURT, near ? 4 : 2), edge = line(rim), path = line(smooth(PATH, 3));
  const rail = rim.slice(near ? 2 : 1, near ? -2 : -1).map(([x, z]): XZ => [x - 0.12, z - 0.2]);
  railing(k, rail, 1.0, true);
  if (k.col) return;
  drape(k, 402.5, 413.2, edge, K(NORTH_WALK + 0.2), pave, LIFT - 0.008, 1.2);
  drape(k, 413.2, 416.0, (x) => Math.min(1717, path(x) - 1.2), K(NORTH_WALK + 0.2), pave, LIFT - 0.008);
  const back = line(smooth([[402.5, 1713.3], [404, 1711.9], [407.5, 1711.2], [410, 1709.8], [411.8, 1707.8], [413.2, 1707.4]], 3));
  drape(k, 402.5, 413.2, (x) => Math.min(back(x), edge(x) - 0.05), (x) => edge(x) + 0.1, soil, SOIL - 0.015, 1.2);
  const R = rng(1716);
  if (!near) return;
  for (let i = 2; i < rim.length - 2; i++) {
    const [x, z] = rim[i];
    clump(k, x - 0.5 - R() * 0.3, z - 0.85 - R() * 0.3, 0.5, 0.6, 0x566c30, R, 56, i % 3 ? 0xcfa82a : undefined);
  }
}

const northDoor = (d: Door) => { const [x, z] = pt2(d.wall.e, d.s); return d.wall.e.nx < -0.9 && Math.abs(x - 431.4) < 1 && Math.abs(z - 1715.7) < 1.5; };
const LEAF = 0xb09c74;
function entry(k: MassSite) {
  const d = k.doors.find(northDoor);
  if (!d) return;
  const m = k.m, e = d.wall.e, y = d.ground + d.rise, a = d.s - d.w / 2, b = d.s + d.w / 2, top = y + d.h;
  const l0 = b + 0.22, l1 = l0 + 1.2, L = a - 0.2, R = l1 + 0.2, head = top + 0.35, foot = d.ground - 0.4, dark = matte(0x2c2a27);
  k.pane(e, l0, l1, y + 0.2, top, 0.1, { ...d.wall.style.win, frame: 0x2c2a27 }, MODE.punched, dark);
  m.paint(dark);
  const parts: [number, number, number, number][] = [[L, a, foot, top], [b, l0, foot, top], [l1, R, foot, top], [l0, l1, foot, y + 0.2], [L, R, top, head]];
  if (k.lod) { for (const [s0, s1, y0, y1] of parts) m.wall(e, s0, s1, y0, y1, 0, 0, 0.14); return; }
  for (const [s0, s1, y0, y1] of parts) m.relief(e, s0, s1, y0, y1, 0.2);
  m.paint(matte(LEAF));
  for (const [p, q] of [[a, d.s], [d.s, b]]) {
    m.relief(e, p, p + 0.11, y, top, 0.13, true); m.relief(e, q - 0.11, q, y, top, 0.13, true);
    m.relief(e, p + 0.11, q - 0.11, top - 0.13, top, 0.13, true); m.relief(e, p + 0.11, q - 0.11, y, y + 0.22, 0.13, true);
  }
}

const quiet = (part: number) => part === 1 || part === 2 || part === 5 || part === 8;
function reseam(k: MassSite) {
  const { f, c, nv } = k.m, bx = k.mass.box, r = SEAM >> 16, g = (SEAM >> 8) & 255, b = SEAM & 255;
  for (let v = nv - 1; v >= 0; v--) {
    const j = v * 4;
    if (c[j + 3] !== SURF.metal_corrugated || c[j] !== r || c[j + 1] !== g || c[j + 2] !== b) continue;
    const x = f[v * 10], z = f[v * 10 + 2];
    if (x > bx.minX - 1 && x < bx.maxX + 1 && z > bx.minZ - 1 && z < bx.maxZ + 1) c[j + 3] = SURF.seam;
  }
}

function joints(k: MassSite) {
  if (k.lod > 0) return;
  const m = k.m.paint(trim(shade(CAP, 0.86)));
  for (const w of k.detail.walls) {
    const n = Math.round(w.e.len / 1.5);
    for (let i = 1; i < n; i++) { const s = (w.e.len * i) / n; m.wall(w.e, s - 0.025, s + 0.025, k.mass.y0 + 0.4, k.top - 0.3, 0, 0, 0.015); }
  }
}

function skylight(k: MassSite, x: number, z: number, w: number, d: number) {
  const r = k.detail.roof, m = k.m;
  for (const dx of [-w / 2, w / 2]) for (const dz of [-d / 2, d / 2]) if (!Number.isFinite(r.heightAt(x + dx, z + dz))) return;
  const P = (dx: number, dz: number, up: number): P3 => [x + dx, r.heightAt(x + dx, z + dz) + up, z + dz];
  const q = (hw: number, hd: number, up: number): P3[] => [P(-hw, -hd, up), P(hw, -hd, up), P(hw, hd, up), P(-hw, hd, up)];
  const lo = q(w / 2, d / 2, -0.1), hi = q(w / 2, d / 2, 0.16);
  m.paint(trim(0x8d9194)).faceTo(hi, 0, 1, 0);
  const dirs: XZ[] = [[0, -1], [1, 0], [0, 1], [-1, 0]];
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; m.faceTo([lo[i], lo[j], hi[j], hi[i]], dirs[i][0], 0, dirs[i][1]); }
  m.paint({ s: SURF.glass, c: 0x3a444a }).faceTo(q(w / 2 - 0.1, d / 2 - 0.1, 0.19), 0, 1, 0);
}

function fits(model: Model) {
  const sloped = (part: number) => {
    const i = model.masses.findIndex((q) => q.part === part), r = model.detail?.[i]?.roof;
    return !!r && r.shape !== 'flat' && r.top - r.eave > 1;
  };
  return model.masses.length >= 15 && [2, 6, 8, 10, 11].every(sloped);
}

export default {
  id: 'osm:way/643258181',
  keepCorrections: true,
  arrange(_city, model, reg) {
    if (!fits(model)) return;
    model.masses.forEach((q, i) => {
      const d = model.detail![i];
      if (q.part === 0) for (const w of d.walls) for (const p of w.fit?.panels ?? []) if (p.depth < -1) p.entered = true;
      if (quiet(q.part)) d.style.roof = { s: SURF.metal_corrugated, c: SEAM };
      for (const F of FACES) if (F.part === q.part) cutFace(d, F);
    });
    for (const d of model.doors ?? []) if (northDoor(d)) {
      d.kind = 'store'; d.leaf = 'glass'; d.color = LEAF;
      const bare = cloneStyle(d.wall.style);
      bare.win = { ...bare.win, mode: MODE.none };
      reg(model.detail![d.mass], bare);
      d.wall.style = bare;
    }
  },
  draw(k) {
    if (!fits(k.model)) return;
    const B = k.model.base, part = k.mass.part;
    if (part === 0) {
      colonnades(k);
      if (k.lod < 2) { northCourt(k); entry(k); }
    }
    if (quiet(part)) reseam(k);
    openings(k);
    if (part === 4 || part === 7 || part === 9 || part === 12 || part === 14) joints(k);
    if (part === 7 || part === 9) {
      const z = part === 7 ? 1703.5 : 1761.5;
      louvers(k, facing(452, z, 1, 0, 5.6), 0, 5.6, B + 11.1, k.mass.y1 - 0.45, 0.04, 0x6e7376, 4);
    }
    if (part === 10 && k.lod < 2) for (const x of [461, 466, 471]) skylight(k, x, 1740.6, 1.6, 1.1);
    if (part === 11 && k.lod < 2) fins(k);
    if (part === 2 && k.lod < 2) pipes(k);
  },
  collide(k) {
    if (!fits(k.model)) return;
    if (k.mass.part === 0) { colonnades(k); northCourt(k); }
    openings(k);
  },
} satisfies Site;
