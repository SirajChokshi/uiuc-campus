import { MODE, SURF, at, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';

const paint = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const STEEL = paint(0xdcdcd7), STEEL_IN = paint(0xc4c5c0), JOINT = paint(0x9a9b97);
const WHITE = paint(0xe2e2dd), BACK = paint(0x55585a), SLAT = paint(0xb9bab6);
const SPANDREL = paint(0x8c8f90), MULL = paint(0x454b51), SILL = paint(0x6f7376);
const RIB = paint(0xb9bdbd), RIB_UNDER = paint(0x8f9496);
const PIPE = paint(0x34363a), MOUTH = paint(0x111214), CONC = paint(0xb5b0a5, SURF.concrete);

type Panel = NonNullable<Wall['fit']>['panels'][number];

function frame(k: MassSite, e: Edge) {
  const m = k.m;
  const flat = (c: Surf, s0: number, s1: number, y0: number, y1: number, o: number) => { m.paint(c).wall(e, s0, s1, y0, y1, s0, y0, o); };
  const lid = (s0: number, s1: number, y: number, o0: number, o1: number, up: number) => m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0);
  const side = (s: number, y0: number, y1: number, o0: number, o1: number, d: number) => m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * d, 0, e.tz * d);
  const box = (c: Surf, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, skip = '') => {
    flat(c, s0, s1, y0, y1, o1);
    if (k.lod === 2) return;
    if (!skip.includes('t')) lid(s0, s1, y1, o0, o1, 1);
    if (!skip.includes('b')) lid(s0, s1, y0, o0, o1, -1);
    if (!skip.includes('l')) side(s0, y0, y1, o0, o1, -1);
    if (!skip.includes('r')) side(s1, y0, y1, o0, o1, 1);
  };
  return { flat, box, lid, side };
}

function column(k: MassSite, e: Edge, s0: number, s1: number, foot: number, top: number) {
  const { flat, box } = frame(k, e);
  if (k.lod) { box(STEEL, s0, s1, foot, top, 0, 0.2, 'b'); return; }
  box(STEEL_IN, s0, s1, foot, top, 0, 0.07, 'b');
  for (const s of [s0, s1 - 0.09]) box(STEEL, s, s + 0.09, foot, top, 0.07, 0.26, 'b');
  if (k.close) for (let y = k.model.base + 2.4; y < top - 1; y += 3) flat(JOINT, s0 + 0.09, s1 - 0.09, y, y + 0.02, 0.075);
}

function girder(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, d: number, ends = '') {
  const { flat, box } = frame(k, e);
  if (k.lod) { box(STEEL, s0, s1, y0, y1, o0, o0 + d, ends); return; }
  const f = Math.min(0.09, (y1 - y0) * 0.2);
  box(STEEL_IN, s0, s1, y0, y1, o0, o0 + d * 0.55, ends);
  box(STEEL, s0, s1, y0, y0 + f, o0 + d * 0.55, o0 + d, ends);
  box(STEEL, s0, s1, y1 - f, y1, o0 + d * 0.55, o0 + d, ends);
  if (k.close) for (let s = s0 + 3.8; s < s1 - 1; s += 3.8) flat(JOINT, s, s + 0.02, y0 + f, y1 - f, o0 + d * 0.55 + 0.005);
}

function louver(k: MassSite, e: Edge, p: Panel) {
  const m = k.m, { flat, box } = frame(k, e), base = k.model.base;
  const n = k.lod === 0 ? 40 : k.lod === 1 ? 24 : 12, R = 2.08;
  const c = (p.s0 + p.s1) / 2, y = base + 2.5, o = p.depth + 0.02;
  flat(WHITE, p.s0, p.s1, base - 0.6, p.y1, o);
  const P = (a: number, r: number, d: number): P3 => at(e, c + Math.cos(a) * r, y + Math.sin(a) * r, d);
  const half = (v: number) => Math.sqrt(Math.max(0, R * R - v * v));
  m.paint(k.lod === 2 ? paint(0x8e908f) : BACK).faceTo(Array.from({ length: n }, (_, i) => P((i / n) * Math.PI * 2, R, o + 0.015)), e.nx, 0, e.nz);
  if (k.lod === 2) return;
  const rows = k.lod === 0 ? 26 : 14, step = (2 * R) / rows;
  m.paint(SLAT);
  for (let i = 0; i < rows; i++) {
    const y0 = -R + i * step + step * 0.1, y1 = y0 + step * 0.62, w0 = half(y0), w1 = half(y1);
    m.faceTo([at(e, c - w0, y + y0, o + 0.08), at(e, c + w0, y + y0, o + 0.08), at(e, c + w1, y + y1, o + 0.02), at(e, c - w1, y + y1, o + 0.02)], e.nx, 0, e.nz);
  }
  m.paint(WHITE);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2;
    m.faceTo([P(a, R - 0.04, o + 0.09), P(a, R + 0.05, o + 0.09), P(b, R + 0.05, o + 0.09), P(b, R - 0.04, o + 0.09)], e.nx, 0, e.nz);
    if (k.lod === 0) {
      const t = (a + b) / 2, cs = Math.cos(t), sn = Math.sin(t);
      m.faceTo([P(a, R - 0.04, o), P(b, R - 0.04, o), P(b, R - 0.04, o + 0.09), P(a, R - 0.04, o + 0.09)], -e.tx * cs, -sn, -e.tz * cs);
    }
  }
  for (const d of [-0.7, 0.7]) box(WHITE, c + d - 0.045, c + d + 0.045, y - half(d), y + half(d), o, o + 0.1, 'tb');
  box(WHITE, c - R, c + R, y - 0.06, y + 0.06, o, o + 0.095, 'lr');
  if (k.close) {
    box(CONC, p.s0, p.s1, base - 0.6, base + 0.3, o, o + 0.05, 'blr');
    for (const [u, v] of [[-1.85, -1.8], [1.85, -1.8], [-1.85, 1.8], [1.85, 1.8]]) flat(MULL, c + u - 0.03, c + u + 0.03, y + v - 0.03, y + v + 0.03, o + 0.01);
  }
}

function bay(k: MassSite, e: Edge, p: Panel) {
  const w = p.win!, { flat, box } = frame(k, e), o = p.depth;
  const g0 = p.base + w.sill, g1 = g0 + w.h;
  box(STEEL, p.s0, p.s1, p.y0, g0 - 0.02, o, 0.06, 'lr');
  flat(SPANDREL, p.s0, p.s1, g1, p.y1, o + (k.lod === 2 ? 0.06 : 0.02));
  if (k.lod === 2) return;
  const t = k.lod ? 0.05 : 0.035, d = o + 0.04;
  for (let i = 1; i < p.n; i++) { const s = p.a + i * p.bw; flat(MULL, s - t, s + t, g1, p.y1, d); }
  flat(MULL, p.s0, p.s1, g1 - t, g1 + t, d + 0.01);
  if (k.lod) return;
  flat(MULL, p.s0, p.s0 + 0.07, g1, p.y1, d);
  flat(MULL, p.s1 - 0.07, p.s1, g1, p.y1, d);
  flat(MULL, p.s0, p.s1, p.y1 - 0.1, p.y1, d + 0.01);
}

function light(k: MassSite, e: Edge, p: Panel) {
  if (k.lod) return;
  const w = p.win!, { flat, box } = frame(k, e), c = p.a + p.bw / 2, y0 = p.base + w.sill, y1 = y0 + w.h, h = w.w / 2;
  box(SILL, c - h - 0.05, c + h + 0.05, y0 - 0.1, y0 + 0.01, 0, 0.08);
  flat({ s: p.wall.s, c: shade(p.wall.c, 0.86) }, c - h - 0.05, c + h + 0.05, y1 + 0.02, y1 + 0.24, 0.01);
}

function front(k: MassSite, w: Wall, main: boolean) {
  const e = w.e, foot = k.model.base - 0.6, top = k.top, { box } = frame(k, e);
  if (!main) {
    girder(k, e, 0.8, e.len, top - 0.7, top + 0.02, 0, 0.18, 'l');
    column(k, e, -0.1, 0.8, foot, top + 0.02);
    return;
  }
  for (const p of w.fit?.panels ?? []) {
    if (p.win?.mode === MODE.curtain) bay(k, e, p);
    else if (p.win) light(k, e, p);
    else if (p.depth < 0) louver(k, e, p);
  }
  const pitch = e.len / 3, head = k.model.base + 11.6;
  const cols: [number, number][] = [[0, 0.7], [pitch - 0.33, pitch + 0.33], [2 * pitch - 0.33, 2 * pitch + 0.33], [e.len - 0.7, e.len + 0.26]];
  for (let i = 0; i < 3; i++) girder(k, e, cols[i][1], cols[i + 1][0], head, top + 0.02, 0, 0.18, 'lr');
  for (const [a, b] of cols) column(k, e, a, b, foot, top + 0.02);
  if (k.lod < 2) box(CONC, e.len - 0.75, e.len + 0.32, foot, k.model.base + 0.12, 0, 0.32, 'b');
}

function ribs(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number) {
  const m = k.m, step = k.lod ? 0.6 : 0.3;
  for (let y = y0; y + step <= y1 + 0.01; y += step) {
    m.paint(RIB).faceTo([at(e, s0, y, 0.05), at(e, s1, y, 0.05), at(e, s1, y + step * 0.7, 0.01), at(e, s0, y + step * 0.7, 0.01)], e.nx, 0, e.nz);
    m.paint(RIB_UNDER).faceTo([at(e, s0, y - 0.06, 0.01), at(e, s1, y - 0.06, 0.01), at(e, s1, y, 0.05), at(e, s0, y, 0.05)], e.nx, -0.5, e.nz);
  }
}

function cladding(k: MassSite, w: Wall, main: boolean) {
  const e = w.e, base = k.model.base, { box } = frame(k, e);
  const corner = main && e.nz < -0.9 && e.len > 20;
  for (const r of w.runs) {
    if (r.hide >= k.mass.y1 - 0.5) continue;
    const open = r.hide < base, s0 = corner ? Math.max(r.s0, 0.45) : r.s0;
    if (open) {
      let a = s0;
      const cuts = k.doors.filter((d) => d.wall === w && d.ground + d.rise + d.h > base + 2.3).sort((x, y) => x.s - y.s);
      for (const d of cuts) {
        const l = d.s - d.w / 2 - 0.15, h = d.s + d.w / 2 + 0.15;
        if (h < a || l > r.s1) continue;
        if (l > a) box(STEEL, a, l, base + 2.4, base + 2.55, 0, 0.08);
        a = h;
      }
      if (r.s1 > a) box(STEEL, a, r.s1, base + 2.4, base + 2.55, 0, 0.08);
    }
    box(STEEL, s0, r.s1, k.top - 0.75, k.top + 0.02, 0, 0.1);
    if (k.lod < 2 && e.len > 6) ribs(k, e, s0, r.s1, Math.max(base + 2.65, r.hide + 0.5), k.top - 0.8);
  }
  if (corner) box(STEEL, 0, 0.45, base - 0.6, k.top + 0.02, 0, 0.26, 'bl');
}

function gooseneck(k: MassSite, x: number, z: number, dx: number, dz: number) {
  const m = k.m, y = k.mass.y1, r = 0.16, bend = 0.34, h = 3.3;
  const n = k.lod ? 6 : 10, segs = k.lod ? 4 : 8;
  const l = Math.hypot(dx, dz); dx /= l; dz /= l;
  const path: [number, number, number][] = [[0, -0.1, 0], [0, h, 0]];
  for (let i = 1; i <= segs; i++) { const a = (i / segs) * Math.PI * 0.85; path.push([bend - bend * Math.cos(a), h + bend * Math.sin(a), a]); }
  const [u1, v1, a1] = path[path.length - 1];
  path.push([u1 + Math.sin(a1) * 0.15, v1 + Math.cos(a1) * 0.15, a1]);
  m.paint(PIPE);
  const first = m.nv;
  path.forEach(([u, v, a], j) => {
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * Math.PI * 2, cu = -Math.cos(t) * Math.cos(a), cv = Math.cos(t) * Math.sin(a), cw = Math.sin(t);
      const nx = dx * cu - dz * cw, nz = dz * cu + dx * cw;
      m.v(x + dx * u + nx * r, y + v + cv * r, z + dz * u + nz * r, nx, cv, nz, t * r, j * 0.3);
    }
  });
  for (let j = 0; j + 1 < path.length; j++) for (let i = 0; i < n; i++) {
    const q = first + j * (n + 1) + i;
    m.q(q, q + 1, q + n + 2, q + n + 1);
  }
  const [ue, ve, ae] = path[path.length - 1], tu = Math.sin(ae), tv = Math.cos(ae);
  m.paint(MOUTH).faceTo(Array.from({ length: n }, (_, i): P3 => {
    const t = (i / n) * Math.PI * 2, cu = -Math.cos(t) * Math.cos(ae) * r, cw = Math.sin(t) * r;
    return [x + dx * (ue + cu), y + ve + Math.cos(t) * Math.sin(ae) * r, z + dz * (ue + cu) + dx * cw];
  }), dx * tu, tv, dz * tu);
  if (!k.lod) m.paint(paint(0x6d7072)).cyl(x, y - 0.1, z, 0.3, 0.2, 0.4, 8);
}

export default {
  id: 'osm:way/559791917',
  keepCorrections: true,
  draw(k) {
    const main = k.mass.part === 0;
    for (const w of k.detail.walls) {
      if (w.ring) continue;
      if (w.e.nx > 0.9) front(k, w, main); else cladding(k, w, main);
    }
    if (main && k.lod < 2) for (const [x, z] of [[-1242.5, 646.5], [-1242.5, 661]]) gooseneck(k, x, z, 0.6, 0.8);
  },
} satisfies Site;
