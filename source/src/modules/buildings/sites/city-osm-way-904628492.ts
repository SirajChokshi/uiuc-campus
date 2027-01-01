import { at, edgeAB, pt2, SURF, TRIM, type Edge, type MassSite, type P3, type Site, type Wall } from './_api.ts';


const GAP = 0.45, HIGH = 0.85, THICK = 0.3, DEEP = 2.85, LEN = 9, TREAD = 0.3;
const CONC = { s: SURF.concrete, c: 0x9a948a };
const DECK = { s: SURF.wood, c: 0x8a8478 };
const IRON = { s: SURF.metal, c: 0x2a2a2a };
const WHITE = { s: SURF.plain, c: 0xf0ede6 };
const BRICK = { s: SURF.brick, c: 0x8a6450 };
const MEET = 4.1;
const flat = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => k.m.wall(e, s0, s1, y0, y1, s0, y0, o);
type Dormer = NonNullable<Wall['fit']>['dormers'][number];
const taken = new WeakMap<Wall, Dormer>();

function porch(k: MassSite) {
  if (k.mass.part !== 0) return;
  const o = k.doors.find((d) => d.main);
  if (!o) return;
  const m = k.m, e = o.wall.e, g = o.ground, y = g + o.rise, wall = k.detail.style.wall;
  const K = k.model.columns?.find((c) => c.under);
  const white = K?.surf ?? { s: SURF.plain, c: 0xeeeae0 };
  const l = o.s - o.w / 2 - GAP, r = o.s + o.w / 2 + GAP, n = Math.max(2, Math.round(o.rise / 0.18)), rise = o.rise / n, out = DEEP + (n - 1) * TREAD;
  const runs: [number, number, number, number][] = [[0, l, DEEP - THICK, DEEP], [r, LEN, DEEP - THICK, DEEP], [0, THICK, 0, DEEP - THICK], [LEN - THICK, LEN, 0, DEEP - THICK]];
  if (k.col) {
    m.ebox(e, 0, LEN, g - 1, y, 0, DEEP, 1);
    for (const [s0, s1, o0, o1] of runs) m.ebox(e, s0, s1, y, y + HIGH, o0, o1, 1);
    m.faceTo([at(e, l, y, DEEP), at(e, r, y, DEEP), at(e, r, g, out + TREAD), at(e, l, g, out + TREAD)], 0, 1, 0);
    return;
  }
  m.paint(CONC).ebox(e, -0.02, LEN + 0.02, g - 1, y - 0.4, 0, DEEP + 0.02, 3);
  m.paint(DECK).faceTo([at(e, 0, y, 0), at(e, LEN, y, 0), at(e, LEN, y, DEEP), at(e, 0, y, DEEP)], 0, 1, 0);
  m.paint(wall).wall(e, l, r, y - 0.4, y, l, 0, DEEP + 0.02);
  for (const [s0, s1, o0, o1] of runs) {
    m.paint(wall).ebox(e, s0 - 0.02, s1 + 0.02, y - 0.4, y + HIGH, Math.max(0, o0 - 0.02), o1 + 0.02, 3);
    if (k.lod < 2) m.paint(white).ebox(e, s0 - 0.05, s1 + 0.05, y + HIGH, y + HIGH + 0.07, Math.max(0, o0 - 0.05), o1 + 0.05);
  }
  if (K && k.lod === 2) { const top = K.y0 + K.h, hi = k.model.base + MEET; m.paint(k.detail.style.roof).faceTo([at(e, 0, hi, 0), at(e, LEN, hi, 0), at(e, LEN, top + 0.03, DEEP), at(e, 0, top + 0.03, DEEP)], 0, 1, 0); }
  if (K && k.lod < 2) {
    const top = K.y0 + K.h;
    const hi = k.model.base + MEET, lo = top + 0.05, out2 = DEEP + 0.35;
    m.paint(k.detail.style.roof).faceTo([at(e, 0.9, hi, -0.05), at(e, LEN - 0.9, hi, -0.05), at(e, LEN + 0.3, lo, out2), at(e, -0.3, lo, out2)], e.nx * 0.2, 1, e.nz * 0.2);
    for (const [s, t, sg] of [[-0.3, 0.9, -1], [LEN + 0.3, LEN - 0.9, 1]]) {
      m.paint(k.detail.style.roof).faceTo([at(e, s, lo, -0.05), at(e, t, hi, -0.05), at(e, s, lo, out2)], e.tx * sg * 0.3, 1, e.tz * sg * 0.3);
      m.paint(white).ebox(e, Math.min(s, s - sg * 0.1), Math.max(s, s - sg * 0.1), top - 0.15, top + 0.07, 0, out2, 2);
    }
    m.paint(white);
    m.faceTo([at(e, -0.3, top - 0.04, 0), at(e, LEN + 0.3, top - 0.04, 0), at(e, LEN + 0.3, top - 0.04, out2), at(e, -0.3, top - 0.04, out2)], 0, -1, 0);
    m.paint(white).ebox(e, 0.05, LEN - 0.05, top - 0.22, top, DEEP - 0.32, DEEP - 0.08, 2);
    m.ebox(e, -0.31, LEN + 0.31, top - 0.15, top + 0.07, DEEP + 0.25, DEEP + 0.36, 2);
    for (const s of [0.2, LEN - 0.2]) m.ebox(e, s - 0.12, s + 0.12, top - 0.22, top, 0, DEEP - 0.32, 2);
  }
  m.paint(CONC);
  if (k.lod === 2) { m.faceTo([at(e, l, y, DEEP), at(e, r, y, DEEP), at(e, r, g, out), at(e, l, g, out)], 0, 1, 0); return; }
  for (let i = 1; i < n; i++) m.ebox(e, l, r, g - 1, y - i * rise, DEEP + (i - 1) * TREAD, DEEP + i * TREAD, 1);
  const G = (s: number, d: number, h = 0.06): P3 => { const [x, z] = pt2(e, s, d); return [x, k.groundY(x, z) + h, z]; };
  const end = 6.3, seg = k.lod ? 1 : 4;
  for (let i = 0; i < seg; i++) {
    const u = out - 0.1 + ((end - out + 0.1) * i) / seg, v = out - 0.1 + ((end - out + 0.1) * (i + 1)) / seg;
    m.faceTo([G(l + 0.1, u), G(r - 0.1, u), G(r - 0.1, v), G(l + 0.1, v)], 0, 1, 0);
  }
  m.paint({ s: SURF.gravel, c: 0x6f6a62 });
  for (let i = 0; i < seg; i++) {
    const u = -8.5 + ((end + 8.5) * i) / seg, v = -8.5 + ((end + 8.5) * (i + 1)) / seg;
    m.faceTo([G(LEN + 0.9, u, 0.05), G(LEN + 3.6, u, 0.05), G(LEN + 3.6, v, 0.05), G(LEN + 0.9, v, 0.05)], 0, 1, 0);
  }
  if (k.lod) return;
  m.paint(IRON);
  for (const s of [l + 0.08, r - 0.08]) {
    const p = at(e, s, y + 0.9, DEEP), q = at(e, s, g + rise + 0.9, out - 0.1);
    m.beam(p, q, 0.04); m.beam(q, [q[0], g + rise, q[2]], 0.04); m.beam(p, [p[0], y, p[2]], 0.04);
    m.beam([p[0], p[1] - 0.75, p[2]], [q[0], q[1] - 0.75, q[2]], 0.03);
    for (let i = 1; i < 8; i++) {
      const t = i / 8, top: P3 = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
      for (const sg of [-1, 1]) m.faceTo([[top[0] - 0.012, top[1] - 0.75, top[2]], [top[0] + 0.012, top[1] - 0.75, top[2]], [top[0] + 0.012, top[1], top[2]], [top[0] - 0.012, top[1], top[2]]], 0, 0, sg);
    }
  }
}

function group(k: MassSite, e: Edge, a: number, bw: number, n: number, w: number, y0: number, y1: number, o: number) {
  const m = k.m.paint(WHITE), gap = bw - w, s0 = a + gap / 2, s1 = a + n * bw - gap / 2, t = 0.13, d = o + 0.05;
  const bar = (u: number, v: number, lo: number, hi: number) => (k.lod ? m.wall(e, u, v, lo, hi, 0, 0, d) : m.ebox(e, u, v, lo, hi, o, d));
  bar(s0 - t, s1 + t, y1, y1 + t + 0.03);
  bar(s0 - t - 0.04, s1 + t + 0.04, y0 - 0.1, y0);
  bar(s0 - t, s0, y0, y1); bar(s1, s1 + t, y0, y1);
  for (let i = 1; i < n; i++) bar(a + i * bw - gap / 2 - 0.01, a + i * bw + gap / 2 + 0.01, y0, y1);
}

function sashes(k: MassSite, e: Edge, c: number, n: number, w: number, y0: number, h: number, o: number) {
  const m = k.m, bw = w + 0.14, a = c - (bw * n) / 2, pad = 0.1;
  const id = k.kit.id(`bh|${w}|${h}`, { mode: 1, floorH: h + 2 * pad, w, h, sill: pad, recess: 0.08, cols: 1, rows: 2, trim: WHITE.c, trimBits: TRIM.rail, frame: WHITE.c, frameW: 0.06, seed: 5, lit: 0.5, room: 1, band: 0, glass: 0x34404a, group: 1, shutter: 0, accent: 0, lift: 0, barred: true });
  m.paint(WHITE, id, bw).wall(e, a, a + bw * n, y0 - pad, y0 + h + pad, 0, 0, o);
  if (k.lod === 2) return;
  group(k, e, a, bw, n, w, y0, y0 + h, o);
  if (k.lod) return;
  m.paint(WHITE);
  for (let i = 0; i < n; i++) for (const f of [1 / 3, 2 / 3]) { const s = a + i * bw + 0.07 + w * f; flat(k, e, s - 0.018, s + 0.018, y0 + h / 2, y0 + h, o + 0.015); }
}

function dormer(k: MassSite, w: Wall, D: Dormer) {
  const m = k.m, e = w.e;
  const { s0, s1 } = D, b = k.model.base, y = b + MEET - 0.4, head = b + 6.2, c = (s0 + s1) / 2, hw = (s1 - s0) / 2, T = 4.2;
  const pitch = 0.5, clip = 0.75, top = head + clip, cw = hw - clip / pitch, peak = head + hw * pitch;
  const P = (s: number, h: number, o = 0) => at(e, s, h, o);
  const face: [number, number][] = [[s0, y], [s1, y], [s1, head], [c + cw, top], [c - cw, top], [s0, head]];
  m.paint(D.surf).faceTo(face.map(([s, h]) => P(s, h, 0.02)), e.nx, 0, e.nz);
  for (const [s, sg] of [[s0, -1], [s1, 1]]) m.faceTo([P(s, y), P(s, y, -T), P(s, head, -T), P(s, head)], e.tx * sg, 0, e.tz * sg);
  const roof = k.detail.style.roof, ov = k.col || k.lod === 2 ? 0 : 0.5, lift = k.col ? 0 : 0.12;
  const back = -(peak - top) / 0.9;
  m.paint(roof);
  for (const sg of [-1, 1]) {
    const x = c + sg * (hw + ov), yy = head - ov * pitch + lift;
    m.faceTo([P(x, yy, ov), P(c + sg * cw, top + lift, ov), P(c, peak + lift, back), P(c, peak + lift, -T), P(x, yy, -T)], e.tx * sg * pitch, 1, e.tz * sg * pitch);
  }
  m.faceTo([P(c - cw, top + lift, ov), P(c + cw, top + lift, ov), P(c, peak + lift, back)], e.nx, 1, e.nz);
  if (k.col) return;
  if (k.lod < 2) sashes(k, e, c, 4, 0.74, b + 4.35, 1.6, 0.04);
  if (k.lod === 2) return;
  for (const v of k.detail.roof.eaves) {
    if (v.rake || v.q[0][0] < 938.9) continue;
    for (const [A, B] of [[v.q[0], v.q[3]], [v.q[1], v.q[2]]]) {
      const s = (A[2] - e.a[1]) * e.tz;
      if (Math.abs(Math.abs(s - c) - 1.9) > 0.05) continue;
      const sg = Math.sign(c - s);
      m.paint(WHITE).faceTo([A, B, [B[0], B[1] - 0.25, B[2]], [A[0], B[1] - 0.25, A[2]]], e.tx * sg, 0, e.tz * sg);
    }
  }
  const rim: [number, number][] = [[s0 - ov, head - ov * pitch], [c - cw, top], [c + cw, top], [s1 + ov, head - ov * pitch]];
  m.paint(WHITE);
  for (let i = 0; i < 3; i++) {
    const [u, yu] = rim[i], [v, yv] = rim[i + 1];
    m.faceTo([P(u, yu - 0.14, ov), P(v, yv - 0.14, ov), P(v, yv + lift + 0.01, ov), P(u, yu + lift + 0.01, ov)], e.nx, 0, e.nz);
    m.faceTo([P(u, yu - 0.14, ov), P(v, yv - 0.14, ov), P(v, yv - 0.14, 0), P(u, yu - 0.14, 0)], 0, -1, 0);
  }
  for (const sg of [-1, 1]) {
    const x = c + sg * (hw + ov), yy = head - ov * pitch;
    m.faceTo([P(x, yy - 0.14, ov), P(x, yy - 0.14, -T), P(x, yy + lift + 0.01, -T), P(x, yy + lift + 0.01, ov)], e.tx * sg, 0, e.tz * sg);
    m.faceTo([P(x, yy - 0.14, 0), P(x, yy - 0.14, -T), P(c + sg * hw, head - 0.14, -T), P(c + sg * hw, head - 0.14, 0)], 0, -1, 0);
  }
}

function north(k: MassSite) {
  const m = k.m, b = k.model.base, e = edgeAB([939, 46.9], [930.3, 46.9]), wall = k.detail.style.wall;
  const box = (s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) => { const [x, z] = pt2(e, (s0 + s1) / 2, (o0 + o1) / 2); m.box(x, y0, z, s1 - s0, y1 - y0, o1 - o0, e.tx, e.tz, 1); };
  m.paint(BRICK); if (k.lod < 2) box(3.3, 4.5, b - 0.5, b + 4.2, -0.1, 0.45); box(3.55, 4.25, b + 4.2, b + 8.9, -0.1, 0.4);
  const a = 5.0, z = 7.6, d = 0.75, y1 = b + 3.6;
  if (k.col) { box(a, z, b - 0.5, y1, 0, d); return; }
  if (k.lod < 2) { m.paint(CONC); box(a, z, b - 0.5, b + 0.6, -0.05, d); }
  m.paint(wall); box(a, z, k.lod < 2 ? b + 0.6 : b - 0.5, y1, -0.05, d);
  const P = (s: number, h: number, o: number) => at(e, s, b + h, o);
  const q: P3[] = [P(a - 0.35, 4.25, -0.05), P(z + 0.35, 4.25, -0.05), P(z + 0.35, 3.7, d + 0.4), P(a - 0.35, 3.7, d + 0.4)];
  m.paint(k.detail.style.roof).faceTo(q, 0, 1, -0.3);
  if (k.lod === 2) return;
  m.paint(wall);
  for (const [s, sg] of [[a, -1], [z, 1]]) m.faceTo([P(s, 3.6, 0), P(s, 3.6, d), P(s, 3.85, d), P(s, 4.2, 0)], e.tx * sg, 0, e.tz * sg);
  flat(k, e, a, z, b + 3.6, b + 3.86, d);
  m.paint(WHITE).faceTo(q.map((p): P3 => [p[0], p[1] - 0.16, p[2]]), 0, -1, 0);
  flat(k, e, a - 0.35, z + 0.35, b + 3.54, b + 3.71, d + 0.4);
  for (const [s, sg] of [[a - 0.35, -1], [z + 0.35, 1]]) m.faceTo([P(s, 4.09, 0), P(s, 3.54, d + 0.4), P(s, 3.71, d + 0.4), P(s, 4.26, 0)], e.tx * sg, 0, e.tz * sg);
  m.paint(CONC); box(3.5, 4.3, b + 8.9, b + 9.0, -0.15, 0.45);
  sashes(k, e, (a + z) / 2, 2, 0.8, b + 1.65, 1.55, d + 0.02);
  const side = edgeAB(pt2(e, a, d), pt2(e, a, 0));
  sashes(k, side, 0.4, 1, 0.42, b + 1.65, 1.55, 0.02);
}

function upper(k: MassSite) {
  if (k.mass.part !== 0) return;
  north(k);
  for (const w of k.detail.walls) {
    const D = taken.get(w);
    if (D) dormer(k, w, D);
    if (k.col || k.lod === 2) continue;
    if (w.e.nx < -0.9) { k.m.paint(WHITE); if (k.lod) flat(k, w.e, 0, w.e.len, k.mass.y1 - 0.3, k.mass.y1, 0.03); else k.m.relief(w.e, 0, w.e.len, k.mass.y1 - 0.3, k.mass.y1, 0.04); }
    for (const p of w.fit?.panels ?? []) if (p.win && p.n > 1) group(k, w.e, p.a, p.bw, p.n, p.win.w, p.base + p.win.sill, p.base + p.win.sill + p.win.h, 0);
  }
}

export default {
  id: 'osm:way/904628492',
  keepCorrections: true,
  arrange(_city, model) {
    const o = model.doors?.find((d) => d.main);
    if (!o) return;
    const K = model.columns?.find((c) => c.under);
    if (K) {
      const e = K.wall.e, [x, z] = pt2(o.wall.e, o.s + o.w / 2 + GAP + 0.2, 0);
      if (K.at.length === 3) K.at[1] = (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
      const top = K.y0 + K.h;
      K.y0 = o.ground + o.rise; K.h = top - K.y0;
    }
    const det = model.detail![o.mass];
    for (const w of det.walls) if (w.fit?.dormers.length) {
      const D = w.fit.dormers[0], e = w.e, c = (D.s0 + D.s1) / 2, cut = 1.9;
      taken.set(w, D); w.fit.dormers = [];
      const S = (p: P3) => (p[0] - e.a[0]) * e.tx + (p[2] - e.a[1]) * e.tz, O = (p: P3) => (p[0] - e.a[0]) * e.nx + (p[2] - e.a[1]) * e.nz;
      det.roof.eaves = det.roof.eaves.flatMap((v) => {
        const [A, B, C, E] = v.q;
        if (v.rake || Math.abs(O(A)) > 0.3 || Math.abs(O(B)) > 0.3) return [v];
        const L = (p: P3, q: P3, s: number): P3 => { const f = (s - S(p)) / (S(q) - S(p)); return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, p[2] + (q[2] - p[2]) * f]; };
        const [u, x] = S(A) < S(B) ? [c - cut, c + cut] : [c + cut, c - cut];
        return [{ ...v, q: [A, L(A, B, u), L(E, C, u), E] }, { ...v, q: [L(A, B, x), B, C, L(E, C, x)] }];
      });
    }
    const R = K && model.detail![K.mass].roof;
    if (R) { const dn = (p: P3): P3 => [p[0], Math.min(p[1], R.eave), p[2]]; R.faces = R.faces.map((f) => f.map(dn)); R.ridges = []; }
    model.terraces = [{ at: pt2(o.wall.e, o.s, 1), tx: o.wall.e.tx, tz: o.wall.e.tz, hw: 3, hd: 1 }];
  },
  draw(k) { porch(k); upper(k); },
  collide(k) { porch(k); upper(k); },
} satisfies Site;
